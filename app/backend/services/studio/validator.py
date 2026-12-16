"""Validation of generated HTML before it is allowed into the preview frame."""

import re
from dataclasses import dataclass
from typing import List

MAX_BYTES = 256 * 1024
# Guards against a blank page only. A timer or calculator legitimately ships a
# handful of words, so the floor stays low and structural checks carry the rest.
MIN_BODY_TEXT = 8

_EXTERNAL_REF = re.compile(r"""(?:src|href|action)\s*=\s*["']?\s*(?:https?:)?//""", re.IGNORECASE)
_CSS_URL = re.compile(r"url\(\s*['\"]?(?:https?:)?//", re.IGNORECASE)
_IMPORT_RULE = re.compile(r"@import", re.IGNORECASE)
_STORAGE_USE = re.compile(r"\b(?:localStorage|sessionStorage|document\.cookie)\b")
_OPEN_BODY = re.compile(r"<body[^>]*>(.*)</body>", re.IGNORECASE | re.DOTALL)
_TAG_STRIP = re.compile(r"<[^>]+>")
_INTERACTIVE = re.compile(r"<(input|button|select|textarea)\b", re.IGNORECASE)


@dataclass
class CheckResult:
    name: str
    passed: bool
    detail: str = ""


@dataclass
class ValidationResult:
    ok: bool
    checks: List[CheckResult]
    failures: List[str]

    def as_payload(self) -> List[dict]:
        return [{"name": check.name, "passed": check.passed, "detail": check.detail} for check in self.checks]


def strip_fences(raw: str) -> str:
    """Normalise a model response into a bare HTML document."""
    text = raw.strip()
    if text.startswith("```"):
        match = re.search(r"```(?:html)?\s*(.*?)```", text, re.DOTALL)
        if match:
            text = match.group(1).strip()
    lowered = text.lower()
    start = lowered.find("<!doctype")
    if start < 0:
        start = lowered.find("<html")
    if start > 0:
        text = text[start:]
    end = text.lower().rfind("</html>")
    if end >= 0:
        text = text[: end + len("</html>")]
    return text.strip()


def ensure_csp(html: str) -> str:
    """Inject a restrictive CSP right after <head> so the frame cannot fetch anything."""
    meta = (
        '<meta http-equiv="Content-Security-Policy" '
        'content="default-src \'none\'; style-src \'unsafe-inline\'; '
        'script-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'">'
    )
    if "Content-Security-Policy" in html:
        return html
    match = re.search(r"<head[^>]*>", html, re.IGNORECASE)
    if match:
        index = match.end()
        return html[:index] + meta + html[index:]
    return html.replace("<html", "<html><head>" + meta + "</head>", 1) if "<html" in html else meta + html


def _body_text(html: str) -> str:
    match = _OPEN_BODY.search(html)
    body = match.group(1) if match else html
    body = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", body, flags=re.IGNORECASE | re.DOTALL)
    return re.sub(r"\s+", " ", _TAG_STRIP.sub(" ", body)).strip()


def validate_html(html: str, required_markers: tuple[str, ...] = ()) -> ValidationResult:
    """Structural and safety checks. Every failure is reported back to the user."""
    checks: List[CheckResult] = []

    def record(name: str, passed: bool, detail: str = "") -> None:
        checks.append(CheckResult(name=name, passed=passed, detail=detail))

    document_ok = html.lower().startswith("<!doctype html") and html.lower().rstrip().endswith("</html>")
    record("文档结构", document_ok, "以 doctype 开始并以 </html> 结束" if document_ok else "缺少完整的 HTML 文档结构")

    record("脚本区存在", "<script" in html.lower(), "包含可执行脚本" if "<script" in html.lower() else "没有找到脚本，交互无法生效")

    interactive = bool(_INTERACTIVE.search(html))
    record("交互控件", interactive, "包含可操作控件" if interactive else "没有任何可操作的控件")

    if required_markers:
        missing = [marker for marker in required_markers if f"<{marker}" not in html.lower()]
        record("模板必需元素", not missing, "模板要求的控件齐全" if not missing else f"缺少 {', '.join(missing)}")

    has_title = bool(re.search(r"<title[^>]*>\s*\S", html, re.IGNORECASE))
    record("页面标题", has_title, "已设置标题" if has_title else "缺少非空 <title>")

    external = bool(_EXTERNAL_REF.search(html) or _CSS_URL.search(html) or _IMPORT_RULE.search(html))
    record("无外部资源", not external, "全部资源内联" if not external else "包含外部链接或字体请求")

    storage = bool(_STORAGE_USE.search(html))
    record("无本地存储依赖", not storage, "状态保存在内存" if not storage else "引用了 localStorage 等不可用存储")

    size_ok = len(html.encode("utf-8")) <= MAX_BYTES
    record("体积限制", size_ok, f"{len(html.encode('utf-8')) // 1024} KB" if size_ok else "超过 256 KB")

    text = _body_text(html)
    content_ok = len(text) >= MIN_BODY_TEXT
    record("正文内容", content_ok, f"{len(text)} 字" if content_ok else "可见正文过少，可能是空页面")

    failures = [f"{check.name}：{check.detail}" for check in checks if not check.passed]
    return ValidationResult(ok=not failures, checks=checks, failures=failures)
