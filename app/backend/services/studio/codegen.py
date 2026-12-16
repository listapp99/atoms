"""Single-file HTML generation and one-shot repair."""

import json
from typing import Dict, List, Tuple

from schemas.aihub import ChatMessage, GenTxtRequest
from services.aihub import AIHubService
from services.studio.promptkit import coder_messages, repair_messages
from services.studio.templates import Template
from services.studio.validator import ensure_csp, strip_fences, validate_html

CODE_MODEL = "claude-opus-4.6"
CODE_MAX_TOKENS = 16000


class CodegenError(RuntimeError):
    """Raised when no acceptable document could be produced."""

    def __init__(self, message: str, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


async def _complete(messages: List[Tuple[str, str]], temperature: float, max_tokens: int) -> str:
    service = AIHubService()
    response = await service.gentxt(
        GenTxtRequest(
            messages=[ChatMessage(role=role, content=content) for role, content in messages],
            model=CODE_MODEL,
            stream=False,
            temperature=temperature,
            max_tokens=max_tokens,
        )
    )
    if not response.content or not response.content.strip():
        raise CodegenError("模型返回了空内容")
    return response.content


async def generate_html(
    prompt: str,
    plan: Dict,
    template: Template,
    previous_code: str | None = None,
) -> Tuple[str, List[dict], int]:
    """Generate the document, validate it, repair once, and return (code, checks, repairs)."""
    plan_json = json.dumps(plan, ensure_ascii=False, indent=2)
    raw = await _complete(coder_messages(prompt, plan_json, template, previous_code), temperature=0.5, max_tokens=CODE_MAX_TOKENS)

    html = ensure_csp(strip_fences(raw))
    result = validate_html(html, template.required_markers)
    if result.ok:
        return html, result.as_payload(), 0

    repaired_raw = await _complete(repair_messages(html, result.failures), temperature=0.2, max_tokens=CODE_MAX_TOKENS)
    repaired = ensure_csp(strip_fences(repaired_raw))
    repaired_result = validate_html(repaired, template.required_markers)
    if repaired_result.ok:
        return repaired, repaired_result.as_payload(), 1

    raise CodegenError("生成结果未通过自检：" + "；".join(repaired_result.failures[:3]), code=repaired)
