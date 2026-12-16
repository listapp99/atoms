import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchGenerationState,
  isTerminal,
  prepareGeneration,
  readLastSession,
  runGeneration,
  writeLastSession,
  type GenerationState,
} from '@/lib/studio';

export interface StudioSession {
  requirementId: number;
  generationId: number;
  prompt: string;
  title: string;
}

export interface StudioTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

const POLL_INTERVAL = 1200;

let turnSeed = 0;
function nextTurnId(): string {
  turnSeed += 1;
  return `turn-${Date.now()}-${turnSeed}`;
}

export interface SubmitOptions {
  prompt: string;
  requirementId?: number;
  instruction?: string;
}

export function useStudioSession() {
  const [session, setSession] = useState<StudioSession | null>(null);
  const [generation, setGeneration] = useState<GenerationState | null>(null);
  const [turns, setTurns] = useState<StudioTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(true);

  const activeIdRef = useRef<number | null>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const last = readLastSession();
      if (!last) {
        if (!cancelled) setRestoring(false);
        return;
      }
      try {
        const state = await fetchGenerationState(last.generationId);
        if (cancelled) return;
        setSession({
          requirementId: state.requirement_id,
          generationId: state.id,
          prompt: last.prompt,
          title: (state.plan?.app_name as string) || last.prompt.slice(0, 40),
        });
        setGeneration(state);
        setTurns(buildTurnsFromState(state, last.prompt));
        activeIdRef.current = state.id;
        if (!isTerminal(state.status)) {
          // A refresh mid-run re-enters the same generation; the backend resumes
          // from its persisted plan, so the UI keeps polling instead of idling.
          settledRef.current = false;
          setBusy(true);
          void (async () => {
            try {
              const final = await runGeneration(state.id);
              if (cancelled) return;
              setGeneration(final);
              if (isTerminal(final.status)) {
                settledRef.current = true;
                setBusy(false);
                setTurns(buildTurnsFromState(final, last.prompt));
              }
            } catch {
              // The run may live in another worker; polling keeps reading the
              // persisted state until it becomes terminal.
              if (!cancelled) void poll(state.id, last.prompt);
            }
          })();
        }
      } catch {
        writeLastSession(null);
      } finally {
        if (!cancelled) setRestoring(false);
      }
    };

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const poll = useCallback(async (generationId: number, prompt: string) => {
    try {
      const state = await fetchGenerationState(generationId);
      if (activeIdRef.current !== generationId || settledRef.current) return;
      setGeneration(state);
      if (isTerminal(state.status)) {
        settledRef.current = true;
        setBusy(false);
        setTurns(buildTurnsFromState(state, prompt));
      }
    } catch {
      /* transient polling failure — the next tick retries */
    }
  }, []);

  useEffect(() => {
    if (!busy || !session) return;
    const { generationId, prompt } = session;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void poll(generationId, prompt);
    }, POLL_INTERVAL);
    return () => window.clearInterval(timer);
  }, [busy, session, poll]);

  const submit = useCallback(
    async ({ prompt, requirementId, instruction }: SubmitOptions) => {
      const trimmed = prompt.trim();
      if (trimmed.length < 8) {
        setError('请再具体一些，至少 8 个字描述你想要的应用');
        return;
      }

      setBusy(true);
      setError(null);
      settledRef.current = false;
      setTurns((current) => [...current, { id: nextTurnId(), role: 'user', text: trimmed }]);

      let activeRequirement = requirementId;
      let activeGeneration = 0;

      try {
        const prepared = await prepareGeneration({ prompt: trimmed, requirementId, instruction });
        activeRequirement = prepared.requirement_id;
        activeGeneration = prepared.generation_id;
        activeIdRef.current = prepared.generation_id;

        setSession({
          requirementId: prepared.requirement_id,
          generationId: prepared.generation_id,
          prompt: trimmed,
          title: prepared.title,
        });
        writeLastSession({
          requirementId: prepared.requirement_id,
          generationId: prepared.generation_id,
          prompt: trimmed,
        });
        setGeneration({
          id: prepared.generation_id,
          requirement_id: prepared.requirement_id,
          version: prepared.version,
          status: 'queued',
          stage: 'understand',
          stage_index: 0,
          checks: [],
        });

        const finalState = await runGeneration(prepared.generation_id);
        settledRef.current = true;
        activeIdRef.current = prepared.generation_id;
        setGeneration(finalState);
        setTurns((current) => [...current, ...buildTurnsFromState(finalState, trimmed).slice(1)]);
      } catch (caught) {
        settledRef.current = true;
        const detail = caught instanceof Error ? caught.message : '生成失败，请重试';
        setError(detail);
        setTurns((current) => [
          ...current,
          { id: nextTurnId(), role: 'assistant', text: `这次没有生成成功：${detail}` },
        ]);
        if (activeGeneration) {
          try {
            const state = await fetchGenerationState(activeGeneration);
            setGeneration(state);
          } catch {
            /* keep the transient error message the user already sees */
          }
        }
        if (!activeRequirement) setSession(null);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const retry = useCallback(async () => {
    if (!session) return;
    setError(null);
    setTurns((current) => [
      ...current,
      { id: nextTurnId(), role: 'user', text: '重新生成这一版' },
    ]);
    await submit({ prompt: session.prompt, requirementId: session.requirementId, instruction: '重新生成一版，修复上一版的问题。' });
  }, [session, submit]);

  /** Load an existing version for viewing only — no generation is triggered. */
  const loadGeneration = useCallback(
    async (generationId: number, prompt: string, requirementId: number) => {
      setError(null);
      setBusy(false);
      settledRef.current = true;
      try {
        const state = await fetchGenerationState(generationId);
        activeIdRef.current = state.id;
        setSession({
          requirementId,
          generationId: state.id,
          prompt,
          title: state.plan?.app_name || prompt.slice(0, 40),
        });
        setGeneration(state);
        setTurns(buildTurnsFromState(state, prompt));
        writeLastSession({ requirementId, generationId: state.id, prompt });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : '无法读取这条记录');
      }
    },
    [],
  );

  const reset = useCallback(() => {
    activeIdRef.current = null;
    settledRef.current = false;
    writeLastSession(null);
    setSession(null);
    setGeneration(null);
    setTurns([]);
    setError(null);
    setBusy(false);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    session,
    generation,
    turns,
    busy,
    error,
    restoring,
    submit,
    retry,
    loadGeneration,
    reset,
    clearError,
  };
}

function buildTurnsFromState(state: GenerationState, prompt: string): StudioTurn[] {
  const first: StudioTurn = { id: nextTurnId(), role: 'user', text: prompt };
  if (state.status === 'completed') {
    return [
      first,
      {
        id: nextTurnId(),
        role: 'assistant',
        text: `已生成「${state.plan?.app_name ?? '应用'}」，可以在右侧直接操作。v${state.version} · ${state.code_lines ?? 0} 行代码`,
        meta: `v${state.version}`,
      },
    ];
  }
  if (state.status === 'failed' || state.status === 'interrupted') {
    return [
      first,
      {
        id: nextTurnId(),
        role: 'assistant',
        text: state.error?.message ?? '生成被中断，可以重新生成',
      },
    ];
  }
  return [first];
}
