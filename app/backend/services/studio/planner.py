"""Structured planning: turn a natural-language request into a validated plan."""

import json
import re
from typing import Any, Dict, List

from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService
from services.studio.promptkit import planner_messages
from services.studio.templates import Template

PLAN_MODEL = "claude-opus-4.6"
MAX_FEATURES = 8


class PlanError(ValueError):
    """Raised when the model output cannot be turned into a valid plan."""


def _extract_json(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```"):
        match = re.search(r"```(?:json)?\s*(.*?)```", stripped, re.DOTALL)
        if match:
            stripped = match.group(1).strip()
    start = stripped.find("{")
    end = stripped.rfind("}")
    if start >= 0 and end > start:
        return stripped[start : end + 1]
    return stripped


def validate_plan(payload: Any) -> Dict[str, Any]:
    """Validate the plan shape and normalise it, mirroring the backend contract."""
    if not isinstance(payload, dict):
        raise PlanError("plan root must be an object")

    app_name = payload.get("app_name")
    if not isinstance(app_name, str) or not app_name.strip():
        raise PlanError("app_name must be a non-empty string")

    features = payload.get("features")
    if not isinstance(features, list) or not 1 <= len(features) <= MAX_FEATURES:
        raise PlanError("features must be an array with 1 to 8 entries")

    clean_features: List[Dict[str, str]] = []
    for index, feature in enumerate(features):
        if not isinstance(feature, dict):
            raise PlanError(f"features[{index}] must be an object")
        name = feature.get("name")
        behavior = feature.get("behavior")
        if not isinstance(name, str) or not name.strip():
            raise PlanError(f"features[{index}].name must be a non-empty string")
        if behavior is not None and not isinstance(behavior, str):
            raise PlanError(f"features[{index}].behavior must be a string")
        clean_features.append({"name": name.strip()[:60], "behavior": (behavior or "").strip()[:160]})

    def string_list(key: str, limit: int) -> List[str]:
        value = payload.get(key)
        if not isinstance(value, list):
            return []
        return [item.strip()[:80] for item in value if isinstance(item, str) and item.strip()][:limit]

    return {
        "app_name": app_name.strip()[:40],
        "app_type": str(payload.get("app_type") or "").strip()[:40],
        "summary": str(payload.get("summary") or "").strip()[:300],
        "features": clean_features,
        "blocks": string_list("blocks", 8),
        "fields": string_list("fields", 12),
        "primary_interaction": str(payload.get("primary_interaction") or "").strip()[:160],
    }


def parse_plan(raw: str) -> Dict[str, Any]:
    try:
        payload = json.loads(_extract_json(raw))
    except json.JSONDecodeError as exc:
        raise PlanError(f"invalid JSON: {exc.msg}") from exc
    return validate_plan(payload)


async def create_plan(
    prompt: str,
    template: Template,
    previous_plan: str | None = None,
    previous_code: str | None = None,
) -> Dict[str, Any]:
    """Call the model once, then repair once if the payload is invalid."""
    service = AIHubService()
    messages = planner_messages(prompt, template, previous_plan)
    request = GenTxtRequest(
        messages=[ChatMessage(role=role, content=content) for role, content in messages],
        model=PLAN_MODEL,
        stream=False,
        temperature=0.4,
        max_tokens=1200,
    )
    response = await service.gentxt(request)

    try:
        return parse_plan(response.content)
    except PlanError as first_error:
        repair = GenTxtRequest(
            messages=[
                ChatMessage(role="system", content="Return corrected JSON only. No prose, no fences."),
                ChatMessage(
                    role="user",
                    content=(
                        'Expected schema: {"app_name": string, "app_type": string, "summary": string, '
                        '"features": [{"name": string, "behavior": string}], "blocks": [string], '
                        '"fields": [string], "primary_interaction": string}; features length 1-8.\n'
                        f"Validation error: {first_error}\nOriginal output:\n{response.content[:4000]}"
                    ),
                ),
            ],
            model=PLAN_MODEL,
            stream=False,
            temperature=0.2,
            max_tokens=1200,
        )
        repaired = await service.gentxt(repair)
        try:
            return parse_plan(repaired.content)
        except PlanError as exc:
            raise PlanError(f"plan validation failed: {exc}") from exc
