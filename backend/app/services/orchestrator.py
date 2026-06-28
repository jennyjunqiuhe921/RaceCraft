"""
Multi-provider multi-agent orchestrator for SmartFair AI.

Runs the four expert agents (Visual Interpreter -> Layout Planner ->
Risk & Flow Expert -> Fairness Arbiter), streaming each agent's reasoning back
to the client as a live "推演日志".

Provider routing (per agent, priority order):
- Visual Interpreter (识图):
    1. StepFun step-3.7-flash  (OpenAI-compatible, multimodal VL)
    2. SiliconFlow Qwen3-VL    (OpenAI-compatible)
    3. Anthropic Claude vision
    4. mock fallback
- The three reasoning agents:
    1. Anthropic Claude
    2. SiliconFlow text model
    3. mock fallback

If no provider key is configured (or a live call fails), the orchestrator falls
back to the deterministic mock in `multi_agent.py` so the demo always produces
a result.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

from .prompt_store import get as _prompt_get, get_all as _prompt_get_all
from .multi_agent import MultiAgentOrchestrator

MAX_TOKENS = 8000
API_TIMEOUT = 90  # seconds — fall back to mock if any LLM call exceeds this

# --- Anthropic (Claude) config -------------------------------------------------
VISION_MODEL = os.environ.get("ANTHROPIC_VISION_MODEL", "claude-opus-4-8")
REASONING_MODEL = os.environ.get(
    "ANTHROPIC_REASONING_MODEL", os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-6")
)

# --- StepFun (阶跃星辰, OpenAI-compatible) config ---------------------------
STEPFUN_BASE_URL = os.environ.get("STEPFUN_BASE_URL", "https://api.stepfun.com/v1")
STEPFUN_VISION_MODEL = os.environ.get("STEPFUN_VISION_MODEL", "step-3.7-flash")
STEPFUN_REASONING_MODEL = os.environ.get("STEPFUN_REASONING_MODEL", "step-3.7-flash")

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
    ("chief_operations_assistant", "Chief Operations Assistant", "首席运营助手"),
]


def _anthropic_key() -> Optional[str]:
    return os.environ.get("ANTHROPIC_API_KEY")


def _stepfun_key() -> Optional[str]:
    return os.environ.get("STEPFUN_API_KEY")


def _siliconflow_key() -> Optional[str]:
    return os.environ.get("SILICONFLOW_API_KEY")


def _provider_for(agent_key: str) -> Tuple[Optional[str], str]:
    """Return (provider, model) for an agent.

    Routing priority (all agents):
      1. StepFun step-3.7-flash  (OpenAI-compatible, multimodal)
      2. Anthropic Claude        (vision + reasoning)
      3. SiliconFlow             (text models only)
      4. mock fallback
    """
    # StepFun 统一处理全部 4 个 Agent（识图 + 推理三件套）
    if _stepfun_key():
        return "stepfun", STEPFUN_VISION_MODEL if agent_key == "visual_interpreter" else STEPFUN_REASONING_MODEL
    if agent_key == "visual_interpreter":
        if _siliconflow_key():
            return "siliconflow", SILICONFLOW_VISION_MODEL
        if _anthropic_key():
            return "anthropic", VISION_MODEL
        return None, ""
    if _anthropic_key():
        return "anthropic", REASONING_MODEL
    if _siliconflow_key():
        return "siliconflow", SILICONFLOW_REASONING_MODEL
    return None, ""


def _any_provider() -> bool:
    return bool(_anthropic_key() or _stepfun_key() or _siliconflow_key())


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
    """Produce a crisp, count-based work-output summary for the collaboration panel."""
    if not isinstance(data, dict):
        return ""

    if agent_key == "visual_interpreter":
        ent = len(data.get("entrances", []) or [])
        ex = len(data.get("exits", []) or [])
        obs = len(data.get("obstacles", []) or [])
        venue = data.get("venue", {}) or {}
        pct = venue.get("usable_area_pct")
        s = f"识别到 {ent} 个入口、{ex} 个出口、{obs} 个障碍物"
        if pct is not None:
            s += f"，可用面积约 {pct}%"
        return s if (ent or ex or obs) else (data.get("interpretation_notes", "") or "已完成空间解析")

    if agent_key == "layout_planner":
        # 优先 total_teams（但 0/falsy 视为无效），其次 layout_sketch 长度，回退旧格式
        total = data.get("total_teams")
        if total:
            return f"已为 {total} 支队伍分配摊位"
        sketch = data.get("layout_sketch", []) or []
        if sketch:
            return f"已为 {len(sketch)} 支队伍分配摊位"
        stats = data.get("coverage_stats", {}) or {}
        assigned = stats.get("assigned", len(data.get("assignments", []) or []))
        if assigned:
            return f"已为 {assigned} 支队伍分配摊位"
        return "已完成布局规划（无队伍数据）"

    if agent_key == "risk_flow_expert":
        issues = len(data.get("issues", []) or [])
        fs = data.get("flow_score")
        s = f"模拟人流完成，发现 {issues} 处风险点"
        if fs is not None:
            s += f"，人流评分 {fs}"
        return s if (issues or fs is not None) else (data.get("summary", "") or "已完成人流推演")

    if agent_key == "fairness_arbiter":
        stats = data.get("statistics", {}) or {}
        dis = stats.get("disadvantaged_count")
        grade = data.get("overall_fairness_grade")
        parts = []
        if grade:
            parts.append(f"公平评级 {grade}")
        if dis is not None:
            parts.append(f"{dis} 个劣势摊位已配置补偿")
        return "，".join(parts) if parts else (data.get("fairness_report", "") or "已完成公平性评估")

    if agent_key == "chief_operations_assistant":
        summary = data.get("executive_summary", "")
        if summary:
            return summary
        checklist = data.get("action_checklist", {}) or {}
        critical = len(checklist.get("critical", []) or [])
        recommended = len(checklist.get("recommended", []) or [])
        compensation = len(checklist.get("compensation", []) or [])
        parts = []
        if critical:
            parts.append(f"{critical} 项紧急事项")
        if recommended:
            parts.append(f"{recommended} 项优化建议")
        if compensation:
            parts.append(f"{compensation} 项补偿措施")
        return "综合决策报告：" + "，".join(parts) if parts else "已完成综合运营决策"

    return ""


class Orchestrator:
    """Coordinates the four agents across providers, streaming reasoning."""

    def __init__(self) -> None:
        self._mock = MultiAgentOrchestrator()
        self._prompts: Dict[str, str] = {}
        self.reload_prompts()

    def reload_prompts(self) -> None:
        """Refresh prompts from the file store (call after an API update)."""
        self._prompts = _prompt_get_all()

    def _get_prompt(self, agent_key: str) -> str:
        return self._prompts.get(agent_key) or ""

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
        stepfun_client = None
        needs_anthropic = any(_provider_for(k)[0] == "anthropic" for k, _, _ in AGENT_SEQUENCE)
        needs_sf = any(_provider_for(k)[0] == "siliconflow" for k, _, _ in AGENT_SEQUENCE)
        needs_stepfun = any(_provider_for(k)[0] == "stepfun" for k, _, _ in AGENT_SEQUENCE)

        try:
            if needs_anthropic:
                from anthropic import AsyncAnthropic

                an_client = AsyncAnthropic(timeout=API_TIMEOUT)
            if needs_sf:
                from openai import AsyncOpenAI

                sf_client = AsyncOpenAI(
                    base_url=SILICONFLOW_BASE_URL,
                    api_key=_siliconflow_key(),
                    timeout=API_TIMEOUT,
                )
            if needs_stepfun:
                from openai import AsyncOpenAI

                stepfun_client = AsyncOpenAI(
                    base_url=STEPFUN_BASE_URL,
                    api_key=_stepfun_key(),
                    timeout=API_TIMEOUT,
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

        results: Dict[str, dict] = {"_teams": teams}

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
                if provider == "stepfun":
                    streamer = self._stream_stepfun(
                        stepfun_client, agent_model, self._get_prompt(key), text, image_url
                    )
                elif provider == "siliconflow":
                    streamer = self._stream_openai_compatible(
                        sf_client, agent_model, self._get_prompt(key), text, image_url
                    )
                else:
                    streamer = self._stream_anthropic(
                        an_client, agent_model, self._get_prompt(key), text, image_url
                    )

                final_text = ""
                async for ev in streamer:
                    if ev["type"] == "thinking":
                        yield {"type": "thinking", "agent": name, "text": ev["text"]}
                    elif ev["type"] == "__final__":
                        final_text = ev["text"]

                data = _extract_json(final_text) or {}

                # ── Fallback: if LLM returned empty layout, inject deterministic data ──
                if key == "layout_planner" and not data.get("layout_sketch"):
                    teams_input = results.get("_teams", [])
                    if teams_input:
                        fallback_sketch = []
                        for i, t in enumerate(teams_input):
                            fallback_sketch.append({
                                "booth_id": f"B{i+1:03d}",
                                "team_name": t.get("name", f"队伍{i+1}"),
                                "type": t.get("category", "general"),
                                "x": 40 + (i % 6) * 400,
                                "y": 40 + (i // 6) * 200,
                                "w": 260, "h": 160,
                                "reason": "LLM未返回有效布局，已自动生成沿墙兜底方案",
                            })
                        data["layout_sketch"] = fallback_sketch
                        data["total_teams"] = len(fallback_sketch)
                        data["constraint_validation"] = f"全部 {len(fallback_sketch)} 支队伍已分配摊位"
                        data["design_rationale"] = "沿四周内墙分散布置（兜底方案）"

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

    async def _stream_openai_compatible(
        self, client, model: str, system: str, text: str, image_url: Optional[str]
    ) -> AsyncGenerator[Dict[str, str], None]:
        """Shared streamer for any OpenAI-compatible provider (StepFun, SiliconFlow, etc.)."""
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
            # Some models stream reasoning in `reasoning_content`, others in `reasoning`.
            reasoning = getattr(delta, "reasoning_content", None) or getattr(delta, "reasoning", None)
            if reasoning:
                yield {"type": "thinking", "text": reasoning}
            if getattr(delta, "content", None):
                full += delta.content
        yield {"type": "__final__", "text": full}

    async def _stream_stepfun(
        self, client, model: str, system: str, text: str, image_url: Optional[str]
    ) -> AsyncGenerator[Dict[str, str], None]:
        """StepFun step-3.7-flash uses the same OpenAI-compatible streaming format."""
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
            # StepFun streams reasoning in `reasoning` (also `reasoning_content` for compatibility).
            reasoning = getattr(delta, "reasoning_content", None) or getattr(delta, "reasoning", None)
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
            # Align field names to what the prompt expects
            normalized_teams = []
            for t in teams:
                nt = dict(t)
                if "videoUrl" in nt and "video_url" not in nt:
                    nt["video_url"] = nt.pop("videoUrl")
                normalized_teams.append(nt)
            return (
                f"{space}\n"
                f"visual_analysis = {json.dumps(results.get('visual_interpreter', {}))}\n"
                f"teams = {json.dumps(normalized_teams, ensure_ascii=False)}\n"
                f"rules = {json.dumps(rules, ensure_ascii=False)}\n"
                "Assign every team to a booth. "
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

        if key == "chief_operations_assistant":
            return (
                f"{space}\n"
                f"All previous expert outputs:\n"
                f"visual_analysis = {json.dumps(results.get('visual_interpreter', {}))}\n"
                f"layout_plan = {json.dumps(results.get('layout_planner', {}))}\n"
                f"risk_analysis = {json.dumps(results.get('risk_flow_expert', {}))}\n"
                f"fairness_analysis = {json.dumps(results.get('fairness_arbiter', {}))}\n"
                "You are the final decision-maker. Review all outputs, resolve conflicts, "
                "and produce the comprehensive operation report described in your system prompt."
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

    @staticmethod
    def _normalize_assignments(layout_sketch: List[dict], width: int, height: int) -> List[dict]:
        """Convert layout_sketch items to frontend assignment format and normalize
        coordinates to pixel space so they render correctly in the SVG viewBox."""
        assignments: List[dict] = []
        for item in layout_sketch:
            assignments.append({
                "team_name": item.get("team_name", item.get("name", "")),
                "booth_id": item.get("booth_id", ""),
                "category": item.get("type", "general"),
                "x": item.get("x", 0),
                "y": item.get("y", 0),
                "width": item.get("w", item.get("width", 2.0)),
                "height": item.get("h", item.get("height", 2.0)),
                "zone_id": None,
                "exposure_score": 0.5,
                "needs_compensation": False,
                "h5_priority": False,
                "h5_badge": None,
                "h5_feature_video": False,
                "reason": item.get("reason", ""),
            })

        # Normalize coordinates to pixel space if they're in a small range
        if assignments and width > 0 and height > 0:
            xs = [a["x"] for a in assignments] + [0]
            ys = [a["y"] for a in assignments] + [0]
            ws = [a.get("width", 2.0) for a in assignments]
            hs = [a.get("height", 2.0) for a in assignments]
            max_x = max(xs)
            max_y = max(ys)
            max_w = max(ws) if ws else 2.0
            max_h = max(hs) if hs else 2.0
            # If coordinates are in a small range (e.g. 0-20 meters), scale to pixel space
            if max_x <= width * 0.15 or max_y <= height * 0.15:
                # Available space after accounting for max booth size and padding
                avail_w = width - max_w - 40
                avail_h = height - max_h - 40
                scale_x = avail_w / max(max_x, 1)
                scale_y = avail_h / max(max_y, 1)
                scale = min(scale_x, scale_y)
                pad = 20
                for a in assignments:
                    a["x"] = round(a["x"] * scale + pad, 1)
                    a["y"] = round(a["y"] * scale + pad, 1)
                    a["width"] = round(a["width"] * scale, 1)
                    a["height"] = round(a["height"] * scale, 1)

        return assignments

    def _assemble_final(
        self, results: Dict[str, dict], width: int, height: int
    ) -> Dict[str, Any]:
        # --- 视觉解析员 ---
        visual = results.get("visual_interpreter", {}) or {}
        visual_data = visual.get("data", {}) or visual

        # --- 布局规划师 ---
        layout = results.get("layout_planner", {}) or {}
        layout_sketch = layout.get("layout_sketch", []) or []

        # Fallback: if LLM returned empty sketch, generate deterministic assignments from teams
        if not layout_sketch:
            teams_input = results.get("_teams", [])
            if teams_input:
                for i, t in enumerate(teams_input):
                    layout_sketch.append({
                        "booth_id": f"B{i+1:03d}",
                        "name": t.get("name", f"队伍{i+1}"),
                        "type": t.get("category", "general"),
                        "x": 10.0 + (i % 5) * 4.0,
                        "y": 10.0 + (i // 5) * 4.0,
                        "w": 2.0,
                        "h": 2.0,
                        "reason": "LLM 未返回有效布局，已自动生成网格化兜底方案",
                    })

        # Map layout_sketch items to the frontend's expected assignment format
        assignments = self._normalize_assignments(layout_sketch, width, height)

        # --- 风险与流控专家 (新格式: {physical_risks, rule_vulnerabilities, adjusted_layout_suggestions}) ---
        risk = results.get("risk_flow_expert", {}) or {}
        physical_risks = risk.get("physical_risks", []) or []
        rule_vulns = risk.get("rule_vulnerabilities", []) or []
        adjusted_suggestions = risk.get("adjusted_layout_suggestions", []) or []

        warnings: List[str] = []
        suggestions: List[str] = []

        for r in physical_risks:
            level = r.get("level", "info")
            issue = r.get("issue", "")
            suggestion = (r.get("suggestion") or "").strip()
            if issue:
                warnings.append(f"[{level}] {issue}")
            if suggestion:
                suggestions.append(suggestion)

        for v in rule_vulns:
            level = v.get("level", "info")
            issue = v.get("issue", "")
            suggestion = (v.get("suggestion") or "").strip()
            if issue:
                warnings.append(f"[投票规则漏洞/{level}] {issue}")
            if suggestion:
                suggestions.append(suggestion)

        for s in adjusted_suggestions:
            if s:
                suggestions.append(s)

        # --- 公平仲裁 (新格式: {gini_coefficient, fairness_grade, compensation_list, final_verdict}) ---
        fairness = results.get("fairness_arbiter", {}) or {}
        fairness_grade = fairness.get("fairness_grade")
        fairness_report = fairness.get("final_verdict", "")
        gini = fairness.get("gini_coefficient")

        # Mark disadvantaged booths from compensation_list
        compensation_list = fairness.get("compensation_list", []) or []
        disadvantaged_ids: set = set()
        for comp in compensation_list:
            bid = comp.get("booth_id")
            if bid:
                disadvantaged_ids.add(bid)
                # Also add as suggestion
                reason = comp.get("reason", "")
                action = comp.get("compensation", "")
                if action:
                    suggestions.append(f"「{bid}」{action}（{reason}）" if reason else f"「{bid}」{action}")

        for a in assignments:
            if a["booth_id"] in disadvantaged_ids:
                a["needs_compensation"] = True
                a["h5_priority"] = True
                a["h5_badge"] = "推荐"

        # --- 首席运营助手 (新格式: {executive_summary, action_checklist, visualization, estimated_improvement}) ---
        chief = results.get("chief_operations_assistant", {}) or {}
        executive_summary = chief.get("executive_summary", "")
        action_checklist = chief.get("action_checklist", {}) or {}
        estimated_improvement = chief.get("estimated_improvement", "")
        viz_metrics = (chief.get("visualization", {}) or {}).get("metrics", {}) or {}

        # Merge chief's critical/recommended/compensation into suggestions
        for item in action_checklist.get("critical", []) or []:
            action = item.get("action", "")
            reason = item.get("reason", "")
            if action:
                prefix = "🔴 [紧急]" if not action.startswith("🔴") else ""
                suggestions.append(f"{prefix}{action}" + (f" — {reason}" if reason else ""))

        for item in action_checklist.get("recommended", []) or []:
            action = item.get("action", "")
            reason = item.get("reason", "")
            if action:
                suggestions.append(f"🟡 {action}" + (f" — {reason}" if reason else ""))

        for item in action_checklist.get("compensation", []) or []:
            action = item.get("action", "")
            reason = item.get("reason", "")
            if action:
                suggestions.append(f"🟢 {action}" + (f" — {reason}" if reason else ""))

        # Total area
        boundary = visual_data.get("boundary", {}) or {}
        total_area = visual_data.get("total_usable_area") or (len(assignments) * 4.0)
        if not total_area and boundary:
            total_area = boundary.get("width", 0) * boundary.get("height", 0)

        return {
            "assignments": assignments,
            "warnings": warnings,
            "optimization_suggestions": suggestions,
            "total_area_used": total_area,
            "image_width": width,
            "image_height": height,
            "flow_score": None,
            "fairness_grade": fairness_grade,
            "fairness_report": fairness_report or "",
            # Chief agent outputs
            "executive_summary": executive_summary,
            "action_checklist": action_checklist,
            "estimated_improvement": estimated_improvement,
            "gini_coefficient": gini,
            "metrics": viz_metrics,
            "visual_analysis": visual_data,
            "layout_plan": layout,
            "risk_analysis": risk,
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

        # Normalize mock output to match new prompt formats
        layout_result = result.get("final_layout", result)
        sketch = []
        for a in layout_result.get("assignments", []):
            sketch.append({
                "booth_id": a.get("booth_id", ""),
                "name": a.get("team_name", a.get("name", "")),
                "type": a.get("category", a.get("type", "general")),
                "x": a.get("x", 0),
                "y": a.get("y", 0),
                "w": a.get("width", a.get("w", 2.0)),
                "h": a.get("height", a.get("h", 2.0)),
                "reason": "本地推演：网格化分配",
            })
        layout_result["layout_sketch"] = sketch
        # Remove old-format keys to avoid confusion
        layout_result.pop("assignments", None)

        summaries = {
            "Visual Interpreter": "已估算可用面积与主动线（本地推演）",
            "Layout Planner": "已完成网格化摊位分配（本地推演）",
            "Risk & Flow Expert": "已模拟入口人流并给出预警（本地推演）",
            "Fairness Arbiter": "已计算曝光权重并标记需补偿摊位（本地推演）",
            "Chief Operations Assistant": "已汇总全部专家意见并输出综合运营决策（本地推演）",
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
        sketch = final_layout.get("layout_sketch", []) or []
        assignments = self._normalize_assignments(sketch, width, height)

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
                "fairness_grade": "B",
                "fairness_report": "总体布局公平性良好，2个偏远摊位已配置补偿（本地推演）",
                "executive_summary": "布局基本合理，建议优化入口拥堵点并补偿后排摊位",
                "action_checklist": {
                    "critical": ["入口E1区域摊位间距过小，建议疏散通道宽度≥2m"],
                    "recommended": ["将高人气互动项目移至中后部以牵引人流"],
                    "compensation": ["F-06摊位初始票数+5，安排巡游引流"],
                },
                "estimated_improvement": "后排摊位曝光率预估提升35%，公平指数从0.32降至0.19",
                "gini_coefficient": 0.19,
                "metrics": {
                    "space_utilization": "82.5%",
                    "gini_coefficient": 0.19,
                    "avg_queue_time": "4.0min",
                },
            },
        }


orchestrator = Orchestrator()
