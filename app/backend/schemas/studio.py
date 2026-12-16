"""Request and response models for the studio (prompt-to-app) API."""

from typing import List, Optional

from pydantic import BaseModel, Field


class PrepareGenerationRequest(BaseModel):
    visitor_id: str = Field(..., min_length=8, max_length=64)
    prompt: str = Field(..., min_length=8, max_length=4000)
    requirement_id: Optional[int] = None
    instruction: Optional[str] = Field(default=None, max_length=2000)


class PrepareGenerationResponse(BaseModel):
    requirement_id: int
    generation_id: int
    version: int
    title: str


class RunGenerationRequest(BaseModel):
    visitor_id: str = Field(..., min_length=8, max_length=64)
    generation_id: int


class GenerationStateRequest(BaseModel):
    visitor_id: str = Field(..., min_length=8, max_length=64)
    generation_id: int


class RequirementScopeRequest(BaseModel):
    visitor_id: str = Field(..., min_length=8, max_length=64)
    requirement_id: int


class RequirementListRequest(BaseModel):
    visitor_id: str = Field(..., min_length=8, max_length=64)
    limit: int = Field(default=20, ge=1, le=50)
    offset: int = Field(default=0, ge=0)


class PlanFeature(BaseModel):
    name: str
    behavior: str


class GenerationPlan(BaseModel):
    app_name: str
    app_type: str = ""
    summary: str = ""
    features: List[PlanFeature] = []
    blocks: List[str] = []
    fields: List[str] = []
    primary_interaction: str = ""


class GenerationCheck(BaseModel):
    name: str
    passed: bool
    detail: str = ""


class GenerationError(BaseModel):
    code: str
    message: str


class GenerationState(BaseModel):
    id: int
    requirement_id: int
    version: int
    status: str
    stage: str
    stage_index: int
    request_prompt: Optional[str] = None
    plan: Optional[GenerationPlan] = None
    code: Optional[str] = None
    code_lines: Optional[int] = None
    checks: List[GenerationCheck] = []
    error: Optional[GenerationError] = None
    duration_ms: Optional[int] = None
    model: Optional[str] = None
    updated_at: Optional[str] = None


class RequirementSummary(BaseModel):
    id: int
    title: str
    prompt: str
    status: str
    version: int
    generation_id: Optional[int] = None
    updated_at: Optional[str] = None


class RequirementListResponse(BaseModel):
    items: List[RequirementSummary]
    total: int


class RequirementVersion(BaseModel):
    id: int
    version: int
    status: str
    stage_index: int
    created_at: Optional[str] = None


class RequirementDetailResponse(BaseModel):
    requirement: RequirementSummary
    generations: List[RequirementVersion]


class TemplateSample(BaseModel):
    id: str
    label: str
    sample_prompt: str


class TemplateListResponse(BaseModel):
    items: List[TemplateSample]
