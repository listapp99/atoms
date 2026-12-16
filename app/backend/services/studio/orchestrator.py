"""Orchestration of the prompt-to-app pipeline.

Stage contract (persisted on every step so the UI can poll real progress):
0 understand -> 1 plan -> 2 compose -> 3 generate -> 4 validate

A run is resumable: the pipeline writes each stage to the database, so a browser
refresh (or a dropped connection) can re-enter the same generation and continue
from the persisted plan instead of waiting for a stale timeout.
"""

import asyncio
import json
import logging
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Deque, Dict, List, Optional

from core.database import db_manager
from models.studio_generations import StudioGenerations
from models.studio_requirements import StudioRequirements
from services.studio.codegen import CodegenError, generate_html
from services.studio.planner import PlanError, create_plan
from services.studio.templates import match_template
from sqlalchemy import delete, func, select

logger = logging.getLogger(__name__)

STAGES = ["understand", "plan", "compose", "generate", "validate"]
STAGE_LABELS = {
    "understand": "理解需求",
    "plan": "拆解功能",
    "compose": "规划结构",
    "generate": "生成代码",
    "validate": "自检运行",
}
TOTAL_BUDGET = 150
PLAN_TIMEOUT = 40
CODE_TIMEOUT = 100
# Long model calls emit no progress on their own, so a heartbeat keeps the row
# fresh; the stale window stays well under TOTAL_BUDGET to bound stuck runs.
HEARTBEAT_SECONDS = 20
STALE_SECONDS = 75
MAX_GENERATIONS_PER_REQUIREMENT = 12
RATE_LIMIT_PER_MINUTE = 3
RATE_WINDOW_SECONDS = 60.0

QUOTA_MESSAGE = "AI 额度不足，暂时无法生成。请稍后重试，或联系支持补充额度。"

# generation ids this worker is actively advancing (guards against double runs)
_ACTIVE_RUNS: set[int] = set()


class StudioError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class RunGuard:
    """Per-visitor concurrency and submission-rate protection.

    The guard lives in process memory: it is the smallest thing that satisfies
    the "one run at a time, three submissions a minute" product rule without
    adding a new table. A reservation expires on its own lease, so a crashed
    request cannot lock a visitor out forever.
    """

    def __init__(self, lease_seconds: float) -> None:
        self.lease_seconds = lease_seconds
        self._active: Dict[str, int] = {}
        self._since: Dict[int, float] = {}
        self._starts: Dict[str, Deque[float]] = {}

    def _expire(self, visitor_id: str) -> None:
        generation_id = self._active.get(visitor_id)
        if generation_id is None:
            return
        claimed_at = self._since.get(generation_id, 0.0)
        if time.monotonic() - claimed_at > self.lease_seconds:
            self._active.pop(visitor_id, None)
            self._since.pop(generation_id, None)

    def check_submission(self, visitor_id: str) -> None:
        now = time.monotonic()
        self._expire(visitor_id)
        if visitor_id in self._active:
            raise StudioError(429, "上一条需求还在生成，请等它完成后再提交")
        starts = self._starts.setdefault(visitor_id, deque())
        while starts and now - starts[0] > RATE_WINDOW_SECONDS:
            starts.popleft()
        if len(starts) >= RATE_LIMIT_PER_MINUTE:
            raise StudioError(429, "提交太频繁了，请等一分钟后再试")
        starts.append(now)

    def claim(self, visitor_id: str, generation_id: int) -> None:
        self._expire(visitor_id)
        current = self._active.get(visitor_id)
        if current is not None and current != generation_id:
            raise StudioError(429, "上一条需求还在生成，请等它完成后再提交")
        self._active[visitor_id] = generation_id
        self._since[generation_id] = time.monotonic()

    def release(self, visitor_id: str, generation_id: int) -> None:
        if self._active.get(visitor_id) == generation_id:
            self._active.pop(visitor_id, None)
        self._since.pop(generation_id, None)

    def is_active(self, generation_id: int) -> bool:
        return generation_id in self._since


guard = RunGuard(lease_seconds=TOTAL_BUDGET + 30)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: Optional[datetime]) -> Optional[str]:
    return value.isoformat() if value else None


def _derive_title(plan: Optional[Dict], prompt: str) -> str:
    if plan and isinstance(plan.get("app_name"), str) and plan["app_name"].strip():
        return plan["app_name"].strip()[:60]
    compact = " ".join(prompt.split())
    return (compact[:36] + "…") if len(compact) > 36 else compact or "未命名应用"


def _load_plan(raw: Optional[str]) -> Optional[Dict]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _is_quota_error(exc: BaseException) -> bool:
    """Detect an exhausted AI balance so users get a business error, not a traceback name."""
    text = f"{type(exc).__name__}: {exc}".lower()
    markers = ("insufficient_ai_balance", "insufficient balance", "balance is insufficient", "exceeded your current quota")
    if any(marker in text for marker in markers):
        return True
    return getattr(exc, "status_code", None) == 403 and "balance" in text


def _remaining(started: float) -> float:
    """Seconds left in the whole-run budget; raises when the budget is spent."""
    left = TOTAL_BUDGET - (time.monotonic() - started)
    if left <= 1:
        raise asyncio.TimeoutError
    return left


async def _mark(generation_id: int, **fields: Any) -> None:
    """Persist a stage transition in its own short session, then release it."""
    async with db_manager.session() as session:
        row = await session.get(StudioGenerations, generation_id)
        if row is None:
            return
        for key, value in fields.items():
            setattr(row, key, value)
        await session.commit()


async def _heartbeat(generation_id: int) -> None:
    """Refresh updated_at while a long model call runs, so the run is not declared stale."""
    while True:
        await asyncio.sleep(HEARTBEAT_SECONDS)
        try:
            await _mark(generation_id, updated_at=_now())
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - a missed beat is retried on the next tick
            logger.debug("Heartbeat skipped for generation %s", generation_id, exc_info=True)


async def prepare_generation(
    visitor_id: str,
    prompt: str,
    requirement_id: Optional[int] = None,
    instruction: Optional[str] = None,
) -> Dict[str, Any]:
    """Create the requirement (if new) and a queued generation row."""
    guard.check_submission(visitor_id)

    async with db_manager.session() as session:
        if requirement_id:
            requirement = await session.get(StudioRequirements, requirement_id)
            if requirement is None or requirement.visitor_id != visitor_id:
                raise StudioError(404, "找不到该构建记录")
            used = await session.scalar(
                select(func.count()).select_from(StudioGenerations).where(
                    StudioGenerations.requirement_id == requirement_id
                )
            )
            if (used or 0) >= MAX_GENERATIONS_PER_REQUIREMENT:
                raise StudioError(400, "这条记录已经生成较多版本，请新建一个应用继续")
            version = (used or 0) + 1
            request_prompt = instruction or prompt
        else:
            title = " ".join(prompt.split())[:120]
            requirement = StudioRequirements(visitor_id=visitor_id, title=title, prompt=prompt)
            session.add(requirement)
            await session.flush()
            version = 1
            request_prompt = prompt

        generation = StudioGenerations(
            requirement_id=requirement.id,
            visitor_id=visitor_id,
            version=version,
            status="queued",
            stage="understand",
            stage_index=0,
            request_prompt=request_prompt,
        )
        session.add(generation)
        await session.flush()
        requirement.latest_generation_id = generation.id
        await session.commit()

        return {
            "requirement_id": requirement.id,
            "generation_id": generation.id,
            "version": generation.version,
            "title": requirement.title,
        }


async def _context(visitor_id: str, generation_id: int) -> Dict[str, Any]:
    """Load what the pipeline needs, including the previous version for iterations."""
    async with db_manager.session() as session:
        generation = await session.get(StudioGenerations, generation_id)
        if generation is None or generation.visitor_id != visitor_id:
            raise StudioError(404, "找不到这次生成任务")
        requirement = await session.get(StudioRequirements, generation.requirement_id)
        if requirement is None:
            raise StudioError(404, "找不到这次生成任务")

        previous = await session.scalars(
            select(StudioGenerations)
            .where(
                StudioGenerations.requirement_id == requirement.id,
                StudioGenerations.version < generation.version,
                StudioGenerations.status == "completed",
            )
            .order_by(StudioGenerations.version.desc())
            .limit(1)
        )
        prior = previous.first()

        return {
            "requirement_id": requirement.id,
            "version": generation.version,
            "status": generation.status,
            "stage_index": generation.stage_index,
            "plan_json": generation.plan_json,
            "prompt": requirement.prompt,
            "request_prompt": generation.request_prompt or requirement.prompt,
            "previous_plan": prior.plan_json if prior else None,
            "previous_code": prior.code if prior else None,
        }


async def run_generation(visitor_id: str, generation_id: int) -> None:
    """Execute (or resume) the pipeline. Failures are persisted with a readable reason."""
    started = time.monotonic()
    context = await _context(visitor_id, generation_id)

    if context["status"] == "completed":
        return

    # Another coroutine in this worker is already advancing this exact task
    # (duplicate poll, refresh while the first request is still alive).
    if generation_id in _ACTIVE_RUNS:
        return

    try:
        guard.claim(visitor_id, generation_id)
    except StudioError as exc:
        await _fail(generation_id, started, "rate_limited", exc.detail)
        return

    _ACTIVE_RUNS.add(generation_id)
    heartbeat = asyncio.create_task(_heartbeat(generation_id))
    try:
        await _execute(visitor_id, generation_id, context, started)
    finally:
        heartbeat.cancel()
        _ACTIVE_RUNS.discard(generation_id)
        guard.release(visitor_id, generation_id)


async def _execute(visitor_id: str, generation_id: int, context: Dict[str, Any], started: float) -> None:
    prompt = context["prompt"]
    request_prompt = context["request_prompt"]
    is_iteration = context["version"] > 1
    template = match_template(request_prompt)

    # A run that was already past planning resumes from its persisted plan.
    resumed_plan = _load_plan(context["plan_json"]) if context["status"] in ("running", "interrupted") else None

    if resumed_plan is None:
        await _mark(
            generation_id,
            status="running",
            stage="understand",
            stage_index=0,
            error_code=None,
            error_message=None,
            model="claude-opus-4.6",
        )
    else:
        logger.info("Resuming generation %s from persisted plan", generation_id)
        await _mark(
            generation_id,
            status="running",
            stage="compose",
            stage_index=2,
            error_code=None,
            error_message=None,
            model="claude-opus-4.6",
        )

    try:
        plan = resumed_plan
        if plan is None:
            plan = await asyncio.wait_for(
                create_plan(
                    request_prompt,
                    template,
                    previous_plan=context["previous_plan"],
                    previous_code=context["previous_code"],
                ),
                timeout=min(PLAN_TIMEOUT, _remaining(started)),
            )
            await _mark(
                generation_id,
                stage="plan",
                stage_index=1,
                plan_json=json.dumps(plan, ensure_ascii=False),
            )

        await _mark(generation_id, stage="compose", stage_index=2)

        previous_code = context["previous_code"] if is_iteration else None
        html, checks, repairs = await asyncio.wait_for(
            generate_html(request_prompt, plan, template, previous_code=previous_code),
            timeout=min(CODE_TIMEOUT, _remaining(started)),
        )

        await _mark(
            generation_id,
            stage="generate",
            stage_index=3,
            code=html,
            code_lines=html.count("\n") + 1,
        )

        await _mark(
            generation_id,
            stage="validate",
            stage_index=4,
            checks_json=json.dumps({"checks": checks, "repairs": repairs}, ensure_ascii=False),
        )

        duration_ms = int((time.monotonic() - started) * 1000)
        async with db_manager.session() as session:
            row = await session.get(StudioGenerations, generation_id)
            requirement = await session.get(StudioRequirements, context["requirement_id"])
            if row is not None:
                row.status = "completed"
                row.duration_ms = duration_ms
            if requirement is not None:
                requirement.latest_generation_id = generation_id
                requirement.title = _derive_title(plan, prompt)
            await session.commit()

    except asyncio.TimeoutError:
        elapsed_ms = int((time.monotonic() - started) * 1000)
        await _mark(
            generation_id,
            status="failed",
            error_code="timeout",
            error_message="生成超时，请简化需求后重试",
            duration_ms=elapsed_ms,
        )
    except PlanError as exc:
        logger.warning("Plan failed for generation %s: %s", generation_id, exc)
        await _fail(generation_id, started, "invalid_output", "需求规划未通过校验，请调整描述后重试")
    except CodegenError as exc:
        logger.warning("Codegen failed for generation %s: %s", generation_id, exc)
        await _fail(generation_id, started, "invalid_output", str(exc)[:280] or "生成结果未通过自检")
    except StudioError:
        raise
    except Exception as exc:  # noqa: BLE001 - any model/transport error must surface as a failed record
        if _is_quota_error(exc):
            logger.warning("Generation %s blocked by exhausted AI balance", generation_id)
            await _fail(generation_id, started, "quota_exceeded", QUOTA_MESSAGE)
            return
        logger.exception("Generation %s crashed", generation_id)
        await _fail(generation_id, started, "model_error", "生成失败，请稍后重试")


async def _fail(generation_id: int, started: float, code: str, message: str) -> None:
    await _mark(
        generation_id,
        status="failed",
        error_code=code,
        error_message=message[:300],
        duration_ms=int((time.monotonic() - started) * 1000),
    )


def _checks_payload(raw: Optional[str]) -> List[dict]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return []
    items = parsed.get("checks") if isinstance(parsed, dict) else None
    if not isinstance(items, list):
        return []
    return [item for item in items if isinstance(item, dict)]


async def get_generation_state(visitor_id: str, generation_id: int) -> Dict[str, Any]:
    async with db_manager.session() as session:
        row = await session.get(StudioGenerations, generation_id)
        if row is None or row.visitor_id != visitor_id:
            raise StudioError(404, "找不到这次生成任务")

        if (
            row.status == "running"
            and row.updated_at is not None
            and generation_id not in _ACTIVE_RUNS
        ):
            stale_before = _now() - timedelta(seconds=STALE_SECONDS)
            updated = row.updated_at
            if updated.tzinfo is None:
                updated = updated.replace(tzinfo=timezone.utc)
            if updated < stale_before:
                row.status = "interrupted"
                row.error_code = "interrupted"
                row.error_message = "生成过程已中断，可以重新生成"
                await session.commit()

        return {
            "id": row.id,
            "requirement_id": row.requirement_id,
            "version": row.version,
            "status": row.status,
            "stage": row.stage,
            "stage_index": row.stage_index,
            "request_prompt": row.request_prompt,
            "plan": _load_plan(row.plan_json),
            "code": row.code,
            "code_lines": row.code_lines,
            "checks": _checks_payload(row.checks_json),
            "error": (
                {"code": row.error_code or "failed", "message": row.error_message or "生成失败"}
                if row.status == "failed" or (row.status == "interrupted" and row.error_code)
                else None
            ),
            "duration_ms": row.duration_ms,
            "model": row.model,
            "updated_at": _iso(row.updated_at),
        }


async def list_requirements(visitor_id: str, limit: int, offset: int) -> Dict[str, Any]:
    async with db_manager.session() as session:
        total = await session.scalar(
            select(func.count()).select_from(StudioRequirements).where(StudioRequirements.visitor_id == visitor_id)
        )
        requirements = (
            await session.scalars(
                select(StudioRequirements)
                .where(StudioRequirements.visitor_id == visitor_id)
                .order_by(StudioRequirements.updated_at.desc(), StudioRequirements.id.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()

        generation_ids = [item.latest_generation_id for item in requirements if item.latest_generation_id]
        generations: Dict[int, StudioGenerations] = {}
        if generation_ids:
            rows = (
                await session.scalars(
                    select(StudioGenerations).where(StudioGenerations.id.in_(generation_ids))
                )
            ).all()
            generations = {row.id: row for row in rows}

        items: List[Dict[str, Any]] = []
        for requirement in requirements:
            generation = generations.get(requirement.latest_generation_id or -1)
            items.append(
                {
                    "id": requirement.id,
                    "title": requirement.title,
                    "prompt": requirement.prompt,
                    "status": generation.status if generation else "queued",
                    "version": generation.version if generation else 0,
                    "generation_id": generation.id if generation else None,
                    "updated_at": _iso(requirement.updated_at),
                }
            )
        return {"items": items, "total": total or 0}


async def get_requirement_detail(visitor_id: str, requirement_id: int) -> Dict[str, Any]:
    async with db_manager.session() as session:
        requirement = await session.get(StudioRequirements, requirement_id)
        if requirement is None or requirement.visitor_id != visitor_id:
            raise StudioError(404, "找不到该构建记录")

        generations = (
            await session.scalars(
                select(StudioGenerations)
                .where(StudioGenerations.requirement_id == requirement_id)
                .order_by(StudioGenerations.version.desc())
            )
        ).all()

        latest = next((row for row in generations if row.id == requirement.latest_generation_id), None)
        return {
            "requirement": {
                "id": requirement.id,
                "title": requirement.title,
                "prompt": requirement.prompt,
                "status": latest.status if latest else "queued",
                "version": latest.version if latest else 0,
                "generation_id": latest.id if latest else None,
                "updated_at": _iso(requirement.updated_at),
            },
            "generations": [
                {
                    "id": row.id,
                    "version": row.version,
                    "status": row.status,
                    "stage_index": row.stage_index,
                    "created_at": _iso(row.created_at),
                }
                for row in generations
            ],
        }


async def delete_requirement(visitor_id: str, requirement_id: int) -> Dict[str, Any]:
    async with db_manager.session() as session:
        requirement = await session.get(StudioRequirements, requirement_id)
        if requirement is None or requirement.visitor_id != visitor_id:
            raise StudioError(404, "找不到该构建记录")
        await session.execute(delete(StudioGenerations).where(StudioGenerations.requirement_id == requirement_id))
        await session.delete(requirement)
        await session.commit()
        return {"ok": True}
