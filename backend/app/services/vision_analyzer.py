"""
Vision Analyzer — calls GPT-4o-vision to analyze venue floor plan images.
Returns a structured JSON spatial analysis consumed by the Layout Planner agent.
"""

import base64
import json
import os
from pathlib import Path
from typing import Any, List, Optional

from openai import AsyncOpenAI

from .agent_prompts import VISUAL_INTERPRETER_PROMPT


class VisionAnalyzer:
    """
    Wraps GPT-4o-vision to analyze floor plan images.
    Accepts either a file path (local) or a public URL.
    """

    MODEL = "gpt-4o"

    def __init__(self, api_key: Optional[str] = None):
        self.client = AsyncOpenAI(api_key=api_key or os.environ["OPENAI_API_KEY"])

    # ------------------------------------------------------------------
    # Public interface
    # ------------------------------------------------------------------

    async def analyze(
        self,
        image_source: str,
        coordinates: List[dict],
        rules: Optional[List[str]] = None,
    ) -> dict:
        """
        Analyze a floor plan image.

        Args:
            image_source: Either a file path (absolute or relative) or a public HTTPS URL.
            coordinates: User-placed annotations, e.g.
                         [{"type": "entrance", "x": 120, "y": 50, "label": "Main door"}]
            rules: Optional organizer rules as plain-text strings.

        Returns:
            Parsed JSON dict from the Visual Interpreter agent, or an error dict.
        """
        image_part = await self._build_image_part(image_source)
        user_message = self._build_user_message(coordinates, rules or [])

        response = await self.client.chat.completions.create(
            model=self.MODEL,
            messages=[
                {"role": "system", "content": VISUAL_INTERPRETER_PROMPT},
                {
                    "role": "user",
                    "content": [image_part, {"type": "text", "text": user_message}],
                },
            ],
            max_tokens=2048,
            temperature=0.2,
            response_format={"type": "json_object"},
        )

        raw = response.choices[0].message.content or "{}"
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {"error": "Invalid JSON from model", "raw": raw}

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    async def _build_image_part(self, source: str) -> dict:  # noqa: E501
        """Return an OpenAI content part for the image (URL or base64)."""
        if source.startswith("http://") or source.startswith("https://"):
            return {"type": "image_url", "image_url": {"url": source, "detail": "high"}}

        # Local file — encode as base64 data URL
        path = Path(source)
        if not path.exists():
            raise FileNotFoundError(f"Image file not found: {source}")

        mime = self._mime_from_suffix(path.suffix.lower())
        data = base64.b64encode(path.read_bytes()).decode("utf-8")
        return {
            "type": "image_url",
            "image_url": {"url": f"data:{mime};base64,{data}", "detail": "high"},
        }

    @staticmethod
    def _mime_from_suffix(suffix: str) -> str:
        return {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}.get(
            suffix, "image/jpeg"
        )

    @staticmethod
    def _build_user_message(coordinates: List[dict], rules: List[str]) -> str:
        """Format user annotations and rules into a concise prompt addendum."""
        lines = ["Please analyze this floor plan image."]

        entrances = [c for c in coordinates if c.get("type") == "entrance"]
        exits = [c for c in coordinates if c.get("type") == "exit"]
        obstacles = [c for c in coordinates if c.get("type") == "obstacle"]

        if entrances:
            pts = ", ".join(f"({c['x']},{c['y']})" for c in entrances)
            lines.append(f"User-marked ENTRANCES at pixel coords: {pts}")
        if exits:
            pts = ", ".join(f"({c['x']},{c['y']})" for c in exits)
            lines.append(f"User-marked EXITS at pixel coords: {pts}")
        if obstacles:
            pts = ", ".join(f"({c['x']},{c['y']}) label={c.get('label','?')}" for c in obstacles)
            lines.append(f"User-marked OBSTACLES at pixel coords: {pts}")

        if rules:
            lines.append("Organizer rules: " + " | ".join(rules))

        lines.append("Return ONLY the JSON block described in your system prompt.")
        return "\n".join(lines)
