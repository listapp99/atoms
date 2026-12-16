import json
from datetime import date, datetime
from typing import Optional

from core.database import get_db
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from services.studio_generations import StudioGenerationsService
from sqlalchemy.ext.asyncio import AsyncSession


router = APIRouter(prefix="/api/v1/entities/studio_generations", tags=["studio_generations"])


class StudioGenerationsData(BaseModel):
    requirement_id: int
    visitor_id: str
    version: int
    status: str
    stage: str
    stage_index: int
    request_prompt: Optional[str] = None
    plan_json: Optional[str] = None
    code: Optional[str] = None
    code_lines: Optional[int] = None
    checks_json: Optional[str] = None
    model: Optional[str] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    duration_ms: Optional[int] = None


class StudioGenerationsUpdateData(BaseModel):
    requirement_id: Optional[int] = None
    visitor_id: Optional[str] = None
    version: Optional[int] = None
    status: Optional[str] = None
    stage: Optional[str] = None
    stage_index: Optional[int] = None
    request_prompt: Optional[str] = None
    plan_json: Optional[str] = None
    code: Optional[str] = None
    code_lines: Optional[int] = None
    checks_json: Optional[str] = None
    model: Optional[str] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    duration_ms: Optional[int] = None


class StudioGenerationsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    requirement_id: int
    visitor_id: str
    version: int
    status: str
    stage: str
    stage_index: int
    request_prompt: Optional[str] = None
    plan_json: Optional[str] = None
    code: Optional[str] = None
    code_lines: Optional[int] = None
    checks_json: Optional[str] = None
    model: Optional[str] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None
    duration_ms: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class StudioGenerationsListResponse(BaseModel):
    items: list[StudioGenerationsResponse]
    total: int
    skip: int
    limit: int


def parse_query(value: str | None) -> dict | None:
    if not value:
        return None
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid query JSON") from exc
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="Query must be a JSON object")
    return parsed


@router.get("", response_model=StudioGenerationsListResponse)
async def query_items(
    query: str | None = Query(None),
    sort: str | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=2000),
    fields: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    try:
        return await StudioGenerationsService(db).get_list(
            skip=skip, limit=limit, query=parse_query(query), sort=sort, user_id=None
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/all", response_model=StudioGenerationsListResponse)
async def query_all_items(
    query: str | None = Query(None),
    sort: str | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=2000),
    fields: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    try:
        return await StudioGenerationsService(db).get_list(
            skip=skip, limit=limit, query=parse_query(query), sort=sort
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{item_id}", response_model=StudioGenerationsResponse)
async def get_item(
    item_id: int,
    db: AsyncSession = Depends(get_db),
):
    item = await StudioGenerationsService(db).get_by_id(item_id, None)
    if item is None:
        raise HTTPException(status_code=404, detail="StudioGenerations not found")
    return item


@router.post("", response_model=StudioGenerationsResponse, status_code=201)
async def create_item(
    data: StudioGenerationsData,
    db: AsyncSession = Depends(get_db),
):
    return await StudioGenerationsService(db).create(data.model_dump(exclude_unset=True), None)


@router.put("/{item_id}", response_model=StudioGenerationsResponse)
async def update_item(
    item_id: int,
    data: StudioGenerationsUpdateData,
    db: AsyncSession = Depends(get_db),
):
    item = await StudioGenerationsService(db).update(
        item_id, data.model_dump(exclude_unset=True), None
    )
    if item is None:
        raise HTTPException(status_code=404, detail="StudioGenerations not found")
    return item


@router.delete("/{item_id}")
async def delete_item(
    item_id: int,
    db: AsyncSession = Depends(get_db),
):
    deleted = await StudioGenerationsService(db).delete(item_id, None)
    if not deleted:
        raise HTTPException(status_code=404, detail="StudioGenerations not found")
    return {"id": item_id, "deleted": True}
