"""Studio API: prompt-to-app generation, progress polling, and history."""

import logging
from typing import List

from core.database import get_db
from fastapi import APIRouter, HTTPException
from schemas.studio import (
    GenerationState,
    GenerationStateRequest,
    PrepareGenerationRequest,
    PrepareGenerationResponse,
    RequirementDetailResponse,
    RequirementListRequest,
    RequirementListResponse,
    RequirementScopeRequest,
    RunGenerationRequest,
    TemplateListResponse,
    TemplateSample,
)
from services.studio import orchestrator
from services.studio.orchestrator import StudioError
from services.studio.templates import template_samples
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import Depends

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/studio", tags=["studio"])


def _raise(exc: StudioError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.get("/templates", response_model=TemplateListResponse)
async def list_templates() -> TemplateListResponse:
    """Quick-start examples shared by the composer and the planner."""
    items: List[TemplateSample] = [
        TemplateSample(id=template.id, label=template.label, sample_prompt=template.sample_prompt)
        for template in template_samples()
    ]
    return TemplateListResponse(items=items)


@router.post("/generations/prepare", response_model=PrepareGenerationResponse)
async def prepare_generation(data: PrepareGenerationRequest) -> PrepareGenerationResponse:
    """Create the requirement row and a queued generation; returns immediately."""
    try:
        created = await orchestrator.prepare_generation(
            visitor_id=data.visitor_id,
            prompt=data.prompt,
            requirement_id=data.requirement_id,
            instruction=data.instruction,
        )
    except StudioError as exc:
        _raise(exc)
    return PrepareGenerationResponse(**created)


@router.post("/generations/run", response_model=GenerationState)
async def run_generation(data: RunGenerationRequest) -> GenerationState:
    """Execute the pipeline synchronously, persisting each stage as it advances."""
    try:
        await orchestrator.run_generation(data.visitor_id, data.generation_id)
        state = await orchestrator.get_generation_state(data.visitor_id, data.generation_id)
    except StudioError as exc:
        _raise(exc)
    return GenerationState(**state)


@router.post("/generations/state", response_model=GenerationState)
async def generation_state(data: GenerationStateRequest) -> GenerationState:
    """Poll the real persisted progress of one generation."""
    try:
        state = await orchestrator.get_generation_state(data.visitor_id, data.generation_id)
    except StudioError as exc:
        _raise(exc)
    return GenerationState(**state)


@router.post("/requirements/list", response_model=RequirementListResponse)
async def requirements_list(data: RequirementListRequest) -> RequirementListResponse:
    result = await orchestrator.list_requirements(data.visitor_id, data.limit, data.offset)
    return RequirementListResponse(**result)


@router.post("/requirements/detail", response_model=RequirementDetailResponse)
async def requirement_detail(data: RequirementScopeRequest) -> RequirementDetailResponse:
    try:
        result = await orchestrator.get_requirement_detail(data.visitor_id, data.requirement_id)
    except StudioError as exc:
        _raise(exc)
    return RequirementDetailResponse(**result)


@router.post("/requirements/delete")
async def requirement_delete(data: RequirementScopeRequest) -> dict:
    try:
        return await orchestrator.delete_requirement(data.visitor_id, data.requirement_id)
    except StudioError as exc:
        _raise(exc)
