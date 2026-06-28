"""
Multi-provider multi-agent orchestrator for SmartFair AI.

Runs the four expert agents (Visual Interpreter -> Layout Planner ->
Risk & Flow Expert -> Fairness Arbiter), streaming each agent's reasoning back
to the client as a live "推演日志".

Provider routing (per agent):
- Visual Interpreter (识图): SiliconFlow Qwen3-VL (OpenAI-compatible) when
  SILICONFLOW_API_KEY is set; otherwise Anthropic Claude vision; otherwise mock.
- The three reasoning agents: Anthropic Claude when ANTHROPIC_API_KEY is set;
  otherwise the SiliconFlow text model; otherwise mock.

If no provider key is configured (or a live call fails), the orchestrator falls
back to the deterministic mock in `multi_agent.py` so the demo always produces
a result.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from .agent_prompts import AGENT_PROMPTS
from .multi_agent import MultiAgentOrchestrator

MAX_TOKENS = 8000

# --- Anthropic (Claude) config -------------------------------------------------
VISION_MODEL = os.environ.get("ANTHROPIC_VISION_MODEL", "claude-opus-4-8")
REASONING_MODEL = os.environ.get(
    "ANTHROPIC_REASONING_MODEL", os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-6")
)

# --- SiliconFlow (OpenAI-compatible) config -----------------------------------
SILICONFLOW_BASE_URL = os.environ.get("SILICONFLOW_BASE_URL", "https://api.siliconflow.cn/v1")
SILICONFLOW_VISION_MODEL = os.environ.get("SILICONFLOW_VISION_MODEL", "Qwen/Qwen3-VL-32B-Thinking")
SILICONFLOW_REASONING_MODEL = os.environ.get(
    "SILICONFLOW_REASONING_MODEL", "Qwen/Qwen3-VL-32B-Instruct"
)

AGENT_SEQUENCE = [
    ("visual_interpreter", "Visual Interpreter", "视觉解析员"),
    ("layout_planner", "Layout Planner", "布局规划师"),
    ("risk_flow_expert", "Risk & Flow Expert", "风险与流控专家"),
    ("fairness_arbiter", "Fairness Arbiter", "公平性与补偿仲裁"),
]


def _anthropic_key() -> Optional[str]:
    return os.environ.get("ANTHROPIC_API_KEY")


def _siliconflow_key() -> Optional[str]:
    return os.environ.get("SILICONFLOW_API_KEY")


def _provider_for(agent_key: str) -> Tuple[Optional[str], str]:
    """Return (provider, model) for an agent. provider is 'siliconflow', 'anthropic', or None."""
    is_vision = agent_key == "visual_interpreter"
    if is_vision:
        # 识图优先用硅基流动的 VL 模型
        if _siliconflow_key():
            return "siliconflow", SILICONFLOW_VISION_MODEL
        if _anthropic_key():
            return "anthropic", VISION_MODEL
        return None, ""
    # 推理三件套优先用 Claude，没有则回退硅基流动文本模型
    if _anthropic_key():
        return "anthropic", REASONING_MODEL
    if _siliconflow_key():
        return "siliconflow", SILICONFLOW_REASONING_MODEL
    return None, ""


def _any_provider() -> bool:
    return bool(_anthropic_key() or _siliconflow_key())


def _extract_json(text: str) -> Optional[dict]:
    """Best-effort extraction of the first JSON object from a model response."""
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    candidate = fenced.group(1) if fenced else None
    if candidate is None:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidate = text[start : end + 1]
    if candidate is None:
        return None
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        return None


def _parse_data_url(data_url: str) -> Optional[Dict[str, str]]:
    """Turn a `data:image/png;base64,....` URL into an Anthropic image source."""
    m = re.match(r"data:(?P<mime>[^;]+);base64,(?P<data>.+)", data_url, re.DOTALL)
    if not m:
        return None
    return {"type": "base64", "media_type": m.group("mime"), "data": m.group("data")}


def _summarize(agent_key: str, data: dict) -> str:
    if not isinstance(data, dict):
        return ""
    if agent_key == "visual_interpreter":
        return data.get("interpretation_notes", "") or "已完成空间解析"
    if agent_key == "layout_planner":
        stats = data.get("coverage_stats", {}) or {}
        assigned = stats.get("assigned", len(data.get("assignments", []) or []))
        return f"已为 {assigned} 支队伍分配摊位"
    if agent_key == "risk_flow_expert":
        return data.get("summary", "") or "已完成人流推演"
    if agent_key == "fairness_arbiter":
        return data.get("fairness_report", "") or "已完成公平性评估"
    return ""


class Orchestrator:
    """Coordinates the four agents across providers, streaming reasoning."""

    def __init__(self) -> None:
        self._mock = MultiAgentOrchestrator()

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def run_stream(
        self, request: Dict[str, Any]
    ) -> AsyncGenerator[Dict[str, Any], None]:
        if not _any_provider():
            async for ev in self._mock_stream(request):
                yield ev
            return

        # Lazily construct only the clients we need.
        an_client = None
        sf_client = None
        needs_anthropic = any(_provider_for(k)[0] == "anthropic" for k, _, _ in AGENT_SEQUENCE)
        needs_sf = any(_provider_for(k)[0] == "siliconflow" for k, _, _ in AGENT_SEQUENCE)

        try:
            if needs_anthropic:
                from anthropic import AsyncAnthropic

                an_client = AsyncAnthropic()
            if needs_sf:
                from openai import AsyncOpenAI

                sf_client = AsyncOpenAI(
                    base_url=SILICONFLOW_BASE_URL, api_key=_siliconflow_key()
                )
        except Exception:
            async for ev in self._mock_stream(request):
                yield ev
            return

        vp, vm = _provider_for("visual_interpreter")
        rp, rm = _provider_for("layout_planner")
        yield {
            "type": "mode",
            "mode": "live",
            "model": rm,
            "vision_model": f"{vm}（{vp}）",
            "reasoning_model": f"{rm}（{rp}）",
        }

        coordinates = request.get("coordinates", [])
        teams = request.get("teams", [])
        rules = request.get("rules", [])
        image_base64 = request.get("image_base64")
        width = request.get("image_width", 800)
        height = request.get("image_height", 600)

        results: Dict[str, dict] = {}

        for index, (key, name, name_cn) in enumerate(AGENT_SEQUENCE, start=1):
            provider, agent_model = _provider_for(key)
            yield {
                "type": "agent_start",
                "agent": name,
                "agent_cn": name_cn,
                "index": index,
                "total": len(AGENT_SEQUENCE),
                "model": agent_model,
            }

            text, image_url = self._build_inputs(
                key, coordinates, teams, rules, results, width, height, image_base64
            )

            try:
                if provider == "siliconflow":
                    streamer = self._stream_siliconflow(
                        sf_client, agent_model, AGENT_PROMPTS[key], text, image_url
                    )
                else:
                    streamer = self._stream_anthropic(
                        an_client, agent_model, AGENT_PROMPTS[key], text, image_url
                    )

                final_text = ""
                async for ev in streamer:
                    if ev["type"] == "thinking":
                        yield {"type": "thinking", "agent": name, "text": ev["text"]}
                    elif ev["type"] == "__final__":
                        final_text = ev["text"]

                data = _extract_json(final_text) or {}
                results[key] = data
                yield {
                    "type": "agent_done",
                    "agent": name,
                    "agent_cn": name_cn,
                    "summary": _summarize(key, data),
                    "data": data,
                }
            except Exception as exc:  # noqa: BLE001
                yield {
                    "type": "warning",
                    "message": f"{name} 实时调用失败，已切换到本地推演：{exc}",
                }
                async for ev in self._mock_stream(request, mode_announced=True):
                    yield ev
                return

        layout = self._assemble_final(results, width, height)
        yield {"type": "final", "layout": layout}

    async def run(self, request: Dict[str, Any]) -> Dict[str, Any]:
        layout: Dict[str, Any] = {}
        async for ev in self.run_stream(request):
            if ev.get("type") == "final":
                layout = ev["layout"]
        return layout

    # ------------------------------------------------------------------
    # Provider-specific streamers (yield {"type":"thinking"|"__final__", ...})
    # ------------------------------------------------------------------

    async def _stream_anthropic(
        self, client, model: str, system: str, text: str, image_url: Optional[str]
    ) -> AsyncGenerator[Dict[str, str], None]:
        if image_url:
            source = _parse_data_url(image_url) or {"type": "url", "url": image_url}
            content: Any = [
                {"type": "image", "source": source},
                {"type": "text", "text": text},
            ]
        else:
            content = text

        full = ""
        async with client.messages.stream(
            model=model,
            max_tokens=MAX_TOKENS,
            system=system,
            thinking={"type": "adaptive", "display": "summarized"},
            output_config={"effort": "medium"},
            messages=[{"role": "user", "content": content}],
        ) as stream:
            async for event in stream:
                if event.type == "content_block_delta":
                    delta = event.delta
                    if delta.type == "thinking_delta":
                        yield {"type": "thinking", "text": delta.thinking}
                    elif delta.type == "text_delta":
                        full += delta.text
            final = await stream.get_final_message()

        if not full:
            full = "".join(
                b.text for b in final.content if getattr(b, "type", "") == "text"
            )
        yield {"type": "__final__", "text": full}

    async def _stream_siliconflow(
        self, client, model: str, system: str, text: str, image_url: Optional[str]
    ) -> AsyncGenerator[Dict[str, str], None]:
        if image_url:
            user_content: Any = [
                {"type": "image_url", "image_url": {"url": image_url}},
                {"type": "text", "text": text},
            ]
        else:
            user_content = text

        full = ""
        stream = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user_content},
            ],
            max_tokens=MAX_TOKENS,
            temperature=0.2,
            stream=True,
        )
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            # Qwen "thinking" models stream their reasoning in `reasoning_content`.
            reasoning = getattr(delta, "reasoning_content", None)
            if reasoning:
                yield {"type": "thinking", "text": reasoning}
            if getattr(delta, "content", None):
                full += delta.content
        yield {"type": "__final__", "text": full}

    # ------------------------------------------------------------------
    # Prompt construction -> (text, image_data_url)
    # ------------------------------------------------------------------

    def _build_inputs(
        self,
        key: str,
        coordinates: List[dict],
        teams: List[dict],
        rules: List[str],
        results: Dict[str, dict],
        width: int,
        height: int,
        image_base64: Optional[str],
    ) -> Tuple[str, Optional[str]]:
        space = (
            f"The image/venue is {width}px wide by {height}px tall. "
            f"Express ALL coordinates and sizes in this pixel space."
        )

        if key == "visual_interpreter":
            lines = [space, self._format_annotations(coordinates)]
            if rules:
                lines.append("Organizer rules: " + " | ".join(rules))
            lines.append("Return ONLY the JSON described in your system prompt.")
            text = "\n".join(lines)
            if image_base64:
                return text, image_base64
            text = (
                "No image bytes were provided; reason from the annotation "
                "coordinates and rules below.\n" + text
            )
            return text, None

        if key == "layout_planner":
            return (
                f"{space}\n"
                f"visual_analysis = {json.dumps(results.get('visual_interpreter', {}))}\n"
                f"teams = {json.dumps(teams, ensure_ascii=False)}\n"
                f"rules = {json.dumps(rules, ensure_ascii=False)}\n"
                "Assign every team to a booth in pixel coordinates. "
                "Return ONLY the JSON described in your system prompt."
            ), None

        if key == "risk_flow_expert":
            attendance = max(50, len(teams) * 30)
            return (
                f"{space}\n"
                f"visual_analysis = {json.dumps(results.get('visual_interpreter', {}))}\n"
                f"layout_plan = {json.dumps(results.get('layout_planner', {}))}\n"
                f"expected_attendance = {attendance}\n"
                "Return ONLY the JSON described in your system prompt."
            ), None

        if key == "fairness_arbiter":
            return (
                f"{space}\n"
                f"visual_analysis = {json.dumps(results.get('visual_interpreter', {}))}\n"
                f"layout_plan = {json.dumps(results.get('layout_planner', {}))}\n"
                f"risk_analysis = {json.dumps(results.get('risk_flow_expert', {}))}\n"
                "Return ONLY the JSON described in your system prompt."
            ), None

        return "", None

    @staticmethod
    def _format_annotations(coordinates: List[dict]) -> str:
        if not coordinates:
            return "No user annotations were provided."
        parts = []
        for c in coordinates:
            label = c.get("label", "")
            parts.append(
                f"{c.get('type', 'point')} at ({c.get('x')},{c.get('y')})"
                + (f" [{label}]" if label else "")
            )
        return "User annotations: " + "; ".join(parts)

    # ------------------------------------------------------------------
    # Final assembly
    # ------------------------------------------------------------------

    def _assemble_final(
        self, results: Dict[str, dict], width: int, height: int
    ) -> Dict[str, Any]:
        layout = results.get("layout_planner", {}) or {}
        risk = results.get("risk_flow_expert", {}) or {}
        fairness = results.get("fairness_arbiter", {}) or {}

        assignments = list(layout.get("assignments", []) or [])

        fairness_by_booth: Dict[str, dict] = {}
        for entry in fairness.get("exposure_scores", []) or []:
            bid = entry.get("booth_id")
            if bid:
                fairness_by_booth[bid] = entry

        merged: List[dict] = []
        for a in assignments:
            booth_id = a.get("booth_id")
            f = fairness_by_booth.get(booth_id, {})
            comp = f.get("compensation", {}) or {}
            merged.append(
                {
                    "team_name": a.get("team_name"),
                    "booth_id": booth_id,
                    "category": a.get("category", "general"),
                    "x": a.get("x", 0),
                    "y": a.get("y", 0),
                    "width": a.get("width", 2.0),
                    "height": a.get("height", 2.0),
                    "zone_id": a.get("zone_id"),
                    "exposure_score": f.get("exposure_score", a.get("exposure_score", 0.5)),
                    "needs_compensation": bool(f.get("is_disadvantaged")),
                    "h5_priority": bool(comp.get("h5_priority")),
                    "h5_badge": comp.get("h5_badge"),
                    "h5_feature_video": bool(comp.get("h5_feature_video")),
                }
            )

        warnings: List[str] = []
        suggestions: List[str] = []
        for issue in risk.get("issues", []) or []:
            desc = issue.get("description")
            if desc:
                sev = issue.get("severity", "info")
                warnings.append(f"[{sev}] {desc}")
            remedy = (issue.get("remedy") or {}).get("detail")
            if remedy:
                suggestions.append(remedy)

        for entry in fairness.get("exposure_scores", []) or []:
            if entry.get("is_disadvantaged"):
                team = entry.get("team_name", entry.get("booth_id", ""))
                suggestions.append(f"在虚拟展中置顶推荐「{team}」以补偿偏远位置")

        stats = layout.get("coverage_stats", {}) or {}
        total_area = stats.get("total_area_used") or (len(merged) * 4.0)

        return {
            "assignments": merged,
            "warnings": warnings,
            "optimization_suggestions": suggestions,
            "total_area_used": total_area,
            "image_width": width,
            "image_height": height,
            "flow_score": risk.get("flow_score"),
            "fairness_grade": fairness.get("overall_fairness_grade"),
            "fairness_report": fairness.get("fairness_report", ""),
        }

    # ------------------------------------------------------------------
    # Mock fallback
    # ------------------------------------------------------------------

    async def _mock_stream(
        self, request: Dict[str, Any], mode_announced: bool = False
    ) -> AsyncGenerator[Dict[str, Any], None]:
        if not mode_announced:
            yield {"type": "mode", "mode": "mock"}

        width = request.get("image_width", 800)
        height = request.get("image_height", 600)
        mock_request = {
            "image_url": request.get("image_base64", ""),
            "coordinates": request.get("coordinates", []),
            "teams": request.get("teams", []),
            "rules": [{"rule_text": r} for r in request.get("rules", [])],
        }
        result = self._mock.process(mock_request)

        summaries = {
            "Visual Interpreter": "已估算可用面积与主动线（本地推演）",
            "Layout Planner": "已完成网格化摊位分配（本地推演）",
            "Risk & Flow Expert": "已模拟入口人流并给出预警（本地推演）",
            "Fairness Arbiter": "已计算曝光权重并标记需补偿摊位（本地推演）",
        }
        for index, (_, name, name_cn) in enumerate(AGENT_SEQUENCE, start=1):
            yield {
                "type": "agent_start",
                "agent": name,
                "agent_cn": name_cn,
                "index": index,
                "total": len(AGENT_SEQUENCE),
            }
            yield {
                "type": "agent_done",
                "agent": name,
                "agent_cn": name_cn,
                "summary": summaries.get(name, ""),
                "data": {},
            }

        final_layout = result["final_layout"]
        assignments = []
        for a in final_layout.get("assignments", []):
            assignments.append(
                {
                    **a,
                    "needs_compensation": a.get("needs_compensation", False),
                    "h5_priority": a.get("needs_compensation", False),
                    "h5_badge": "推荐" if a.get("needs_compensation") else None,
                }
            )

        yield {
            "type": "final",
            "layout": {
                "assignments": assignments,
                "warnings": final_layout.get("warnings", []),
                "optimization_suggestions": final_layout.get("optimization_suggestions", []),
                "total_area_used": final_layout.get("total_area_used", 0),
                "image_width": width,
                "image_height": height,
                "flow_score": None,
                "fairness_grade": None,
                "fairness_report": "",
            },
        }


orchestrator = Orchestrator()
