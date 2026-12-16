import { client } from '@/lib/api';

const VISITOR_KEY = 'studio.visitor';
const LAST_KEY = 'studio.last';

export interface PlanFeature {
  name: string;
  behavior: string;
}

export interface GenerationPlan {
  app_name: string;
  app_type?: string;
  summary?: string;
  features: PlanFeature[];
  blocks: string[];
  fields: string[];
  primary_interaction?: string;
}

export interface GenerationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface GenerationState {
  id: number;
  requirement_id: number;
  version: number;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  stage: string;
  stage_index: number;
  request_prompt?: string | null;
  plan?: GenerationPlan | null;
  code?: string | null;
  code_lines?: number | null;
  checks: GenerationCheck[];
  error?: { code: string; message: string } | null;
  duration_ms?: number | null;
  model?: string | null;
  updated_at?: string | null;
}

export interface PreparedGeneration {
  requirement_id: number;
  generation_id: number;
  version: number;
  title: string;
}

export interface TemplateSample {
  id: string;
  label: string;
  sample_prompt: string;
}

export interface LastSession {
  requirementId: number;
  generationId: number;
  prompt: string;
}

function createVisitorId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Stable anonymous identity. No account is required anywhere in this product. */
export function getVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
    const created = createVisitorId();
    window.localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return createVisitorId();
  }
}

export function readLastSession(): LastSession | null {
  try {
    const raw = window.localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastSession;
    if (typeof parsed?.generationId !== 'number' || typeof parsed?.requirementId !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLastSession(session: LastSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(LAST_KEY);
      return;
    }
    window.localStorage.setItem(LAST_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable — the session simply will not be restored */
  }
}

function message(error: unknown, fallback: string): string {
  const anyError = error as { data?: { detail?: string }; response?: { data?: { detail?: string } }; message?: string };
  return anyError?.data?.detail || anyError?.response?.data?.detail || anyError?.message || fallback;
}

export async function fetchTemplates(): Promise<TemplateSample[]> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/templates',
      method: 'GET',
    });
    const data = response.data as { items?: TemplateSample[] };
    return data?.items ?? [];
  } catch {
    return [];
  }
}

export async function prepareGeneration(params: {
  prompt: string;
  requirementId?: number;
  instruction?: string;
}): Promise<PreparedGeneration> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/generations/prepare',
      method: 'POST',
      data: {
        visitor_id: getVisitorId(),
        prompt: params.prompt,
        requirement_id: params.requirementId ?? null,
        instruction: params.instruction ?? null,
      },
    });
    return response.data as PreparedGeneration;
  } catch (error) {
    throw new Error(message(error, '无法创建生成任务'));
  }
}

export async function runGeneration(generationId: number): Promise<GenerationState> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/generations/run',
      method: 'POST',
      data: { visitor_id: getVisitorId(), generation_id: generationId },
      options: { timeout: 300_000 },
    });
    return response.data as GenerationState;
  } catch (error) {
    throw new Error(message(error, '生成失败，请重试'));
  }
}

export async function fetchGenerationState(generationId: number): Promise<GenerationState> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/generations/state',
      method: 'POST',
      data: { visitor_id: getVisitorId(), generation_id: generationId },
    });
    return response.data as GenerationState;
  } catch (error) {
    throw new Error(message(error, '无法读取生成进度'));
  }
}

export const TERMINAL_STATUSES: GenerationState['status'][] = ['completed', 'failed', 'interrupted', 'cancelled'];

export function isTerminal(status: GenerationState['status'] | undefined): boolean {
  return !!status && TERMINAL_STATUSES.includes(status);
}

export interface RequirementSummary {
  id: number;
  title: string;
  prompt: string;
  status: GenerationState['status'];
  version: number;
  generation_id: number | null;
  updated_at: string | null;
}

export interface RequirementVersionRef {
  id: number;
  version: number;
  status: GenerationState['status'];
  stage_index: number;
  created_at: string | null;
}

export interface RequirementDetail {
  requirement: RequirementSummary;
  generations: RequirementVersionRef[];
}

export async function listRequirements(limit = 20, offset = 0): Promise<{ items: RequirementSummary[]; total: number }> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/requirements/list',
      method: 'POST',
      data: { visitor_id: getVisitorId(), limit, offset },
    });
    return response.data as { items: RequirementSummary[]; total: number };
  } catch (error) {
    throw new Error(message(error, '无法读取历史记录'));
  }
}

export async function fetchRequirementDetail(requirementId: number): Promise<RequirementDetail> {
  try {
    const response = await client.apiCall.invoke({
      url: '/api/v1/studio/requirements/detail',
      method: 'POST',
      data: { visitor_id: getVisitorId(), requirement_id: requirementId },
    });
    return response.data as RequirementDetail;
  } catch (error) {
    throw new Error(message(error, '无法读取这条记录'));
  }
}

export async function deleteRequirement(requirementId: number): Promise<void> {
  try {
    await client.apiCall.invoke({
      url: '/api/v1/studio/requirements/delete',
      method: 'POST',
      data: { visitor_id: getVisitorId(), requirement_id: requirementId },
    });
  } catch (error) {
    throw new Error(message(error, '删除失败'));
  }
}
