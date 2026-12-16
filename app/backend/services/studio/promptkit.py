"""Prompt assembly for the two model calls: planning and code generation."""

import json
from typing import List, Tuple

from services.studio.templates import Template

PLANNER_SYSTEM = """You plan small, self-contained web applications.
Return ONLY a JSON object, no prose, no markdown fences.
Never add features the user did not ask for or that are not strictly required to make the
requested behaviour work. Prefer 3 to 6 features.
Write every user-facing string in the same language as the user's request.
Schema:
{
  "app_name": string,            // 2-14 characters, concrete
  "app_type": string,            // short category, e.g. 记账工具
  "summary": string,             // one sentence describing what it does
  "features": [{"name": string, "behavior": string}],
  "blocks": [string],            // ordered page sections, 3-6 items
  "fields": [string],            // data fields the app needs
  "primary_interaction": string  // the one interaction a user will try first
}"""

CODER_SYSTEM = """You write one complete, runnable HTML document.

Hard rules:
- Output the document only. No explanation, no markdown fences.
- Start with <!DOCTYPE html> and end with </html>.
- All CSS inside a single <style> tag, all JS inside a single <script> tag at the end of body.
- No external resources of any kind: no http(s) links, no CDN, no @import, no web fonts,
  no <img src="http...">. Use inline SVG or CSS shapes if a graphic is needed.
- No localStorage, sessionStorage, cookies or network requests. Keep state in JavaScript variables.
- Every interactive control must actually work: give elements ids, query them in the script,
  and update the DOM. A button that does nothing is a bug.
- Use semantic elements (header, main, section, form, button, ul/li, table).
- Write all visible copy in the same language as the user's request. No lorem ipsum,
  no placeholder text like "示例" unless it is real sample data.
- The page must be usable at 390px wide and at 1440px wide.
- Body margin 0; use a system font stack including "PingFang SC" and "Noto Sans SC".
- Keep the document under 120 KB and under 700 lines.
- Put a <title> in the head.
- Do not use alert() as the only feedback path; update the page instead."""


def planner_messages(prompt: str, template: Template, previous_plan: str | None) -> List[Tuple[str, str]]:
    context = [
        "User request:",
        prompt,
        "",
        f"Suggested application shape: {template.label}",
        f"Suggested sections: {template.scaffold}",
        f"Suggested data: {template.data_hint}",
        f"Suggested interactions: {template.interaction_hint}",
    ]
    if previous_plan:
        context += ["", "Previous version plan (use it as context, improve rather than restart):", previous_plan[:2000]]
    context += ["", "Return the JSON object now."]
    return [("system", PLANNER_SYSTEM), ("user", "\n".join(context))]


def coder_messages(prompt: str, plan_json: str, template: Template, previous_code: str | None) -> List[Tuple[str, str]]:
    parts = [
        "Build this application.",
        "",
        "User request:",
        prompt,
        "",
        "Approved plan (implement exactly this scope):",
        plan_json,
        "",
        f"Reference shape: {template.scaffold}",
        f"Data hint: {template.data_hint}",
        f"Interaction hint: {template.interaction_hint}",
        f"Design hint: {template.design_hint}",
    ]
    if previous_code:
        parts += [
            "",
            "The previous version follows. Keep what still satisfies the request, apply the change,",
            "and return the full updated document:",
            previous_code[:12000],
        ]
    parts += ["", "Return the complete HTML document only."]
    return [("system", CODER_SYSTEM), ("user", "\n".join(parts))]


def repair_messages(code: str, failures: List[str]) -> List[Tuple[str, str]]:
    return [
        ("system", CODER_SYSTEM + "\nThe previous attempt failed checks. Fix exactly those problems."),
        (
            "user",
            "\n".join(
                [
                    "Failed checks:",
                    *[f"- {failure}" for failure in failures],
                    "",
                    "Document to repair:",
                    code[:20000],
                    "",
                    "Return the complete corrected HTML document only.",
                ]
            ),
        ),
    ]


def plan_to_json(plan: dict) -> str:
    return json.dumps(plan, ensure_ascii=False, indent=2)
