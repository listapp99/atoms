import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Aperture, ChevronDown, ChevronUp } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { fetchTemplates, type GenerationState, type RequirementSummary, type TemplateSample } from '@/lib/studio';
import { useStudioSession } from '@/hooks/useStudioSession';
import { formatDuration } from '@/lib/stages';
import { AgentTimeline, StageRibbon } from '@/components/studio/AgentTimeline';
import { CodePanel } from '@/components/studio/CodePanel';
import { ConversationHeaderMeta, ConversationPanel } from '@/components/studio/ConversationPanel';
import { HistoryButton, HistoryDrawer, NewAppButton } from '@/components/studio/HistoryDrawer';
import { PreviewStage } from '@/components/studio/PreviewStage';
import { RequirementComposer } from '@/components/studio/RequirementComposer';
import { Button } from '@/components/ui/button';

const SKIP_LINK_ID = 'studio-main';

export function StudioWorkspace() {
  const { session, generation, turns, busy, error, restoring, submit, retry, loadGeneration, reset, clearError } =
    useStudioSession();
  const [templates, setTemplates] = useState<TemplateSample[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [errorKey, setErrorKey] = useState(0);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [previewCollapsed, setPreviewCollapsed] = useState(false);
  const lastRequestRef = useRef<string>('');

  useEffect(() => {
    void fetchTemplates().then(setTemplates);
  }, []);

  useEffect(() => {
    if (error) setErrorKey((key) => key + 1);
  }, [error]);

  const isIteration = Boolean(session);

  const handleSubmit = useCallback(
    async ({ text }: { text: string }) => {
      lastRequestRef.current = text;
      setShowCode(false);
      setPreviewCollapsed(false);
      await submit({
        prompt: session?.prompt ?? text,
        requirementId: session?.requirementId,
        instruction: session ? text : undefined,
      });
      setHistoryRefreshKey((key) => key + 1);
    },
    [session, submit],
  );

  const handleRetry = useCallback(async () => {
    await retry();
    setHistoryRefreshKey((key) => key + 1);
  }, [retry]);

  const handleNew = () => {
    reset();
    setShowCode(false);
    setErrorKey((key) => key + 1);
    setHistoryRefreshKey((key) => key + 1);
  };

  const handleOpenRequirement = async (requirement: RequirementSummary) => {
    if (!requirement.generation_id) {
      toast.error('这条记录还没有可查看的版本');
      return;
    }
    setHistoryOpen(false);
    setShowCode(false);
    setPreviewCollapsed(false);
    await loadGeneration(requirement.generation_id, requirement.prompt, requirement.id);
    toast.success(`已载入「${requirement.title}」，可继续调整或复用重新生成`);
  };

  const handleReuseRequirement = async (requirement: RequirementSummary) => {
    setHistoryOpen(false);
    await submit({
      prompt: requirement.prompt,
      requirementId: requirement.id,
      instruction: '复用这条需求，重新生成一版并保持原有范围。',
    });
    setHistoryRefreshKey((key) => key + 1);
  };

  const activeTitle = useMemo(() => {
    if (generation?.plan?.app_name) return generation.plan.app_name;
    if (session?.title) return session.title;
    return '未命名应用';
  }, [generation?.plan?.app_name, session?.title]);

  const statusLine = useMemo(() => {
    if (busy) return '智能体正在生成';
    if (generation?.status === 'completed') {
      return `v${generation.version} · ${formatDuration(generation.duration_ms)}`;
    }
    if (generation?.status === 'failed' || generation?.status === 'interrupted') return '这一版未通过';
    return '还没有生成结果';
  }, [busy, generation]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <a
        href={`#${SKIP_LINK_ID}`}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-[12px] focus:text-primary-foreground"
      >
        跳到主内容
      </a>

      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card text-foreground"
            aria-hidden="true"
          >
            <Aperture className="h-4 w-4" />
          </span>
          <span className="shrink-0 text-[13px] font-semibold tracking-tight">Prompt Studio</span>
          <span className="hidden h-4 w-px shrink-0 bg-border sm:block" aria-hidden="true" />
          <span className="hidden min-w-0 truncate text-[12px] text-muted-foreground sm:block">
            {activeTitle}
            <span className="ml-2 font-mono-token text-[11px]">{statusLine}</span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <HistoryButton onClick={() => setHistoryOpen(true)} />
          <NewAppButton onClick={handleNew} />
        </div>
      </header>

      <main id={SKIP_LINK_ID} className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,300px)_264px_minmax(0,1fr)] lg:gap-3 lg:p-3 xl:grid-cols-[340px_300px_minmax(0,1fr)]">
          {/* Column 1 — conversation */}
          <section
            className="order-2 flex min-h-0 flex-col border-t border-border bg-card/60 lg:order-none lg:rounded-[var(--radius)] lg:border lg:shadow-sm"
            aria-label="需求对话"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">需求对话</p>
              <ConversationHeaderMeta generation={generation} busy={busy} />
            </div>

            <ConversationPanel turns={turns} generation={generation} busy={busy} restoring={restoring} />

            <RequirementComposer
              busy={busy}
              hasSession={isIteration}
              isIteration={isIteration}
              templates={templates}
              error={error}
              errorKey={errorKey}
              onSubmit={handleSubmit}
              onDismissError={clearError}
            />
          </section>

          {/* Column 2 — agent run */}
          <section
            className="order-3 flex min-h-0 flex-col border-t border-border bg-card/60 lg:order-none lg:rounded-[var(--radius)] lg:border lg:shadow-sm"
            aria-label="智能体执行流程"
          >
            <div className="hidden min-h-0 flex-1 lg:block">
              <AgentTimeline generation={generation} busy={busy} />
            </div>
            <div className="lg:hidden">
              <StageRibbon generation={generation} />
              <AgentTimeline generation={generation} busy={busy} />
            </div>
          </section>

          {/* Column 3 — preview + code */}
          <section className="order-1 flex min-h-0 flex-col lg:order-none" aria-label="预览与代码">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-1 py-2 lg:hidden">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">预览</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPreviewCollapsed((value) => !value)}
                className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
                aria-expanded={!previewCollapsed}
              >
                {previewCollapsed ? '展开' : '收起'}
                {previewCollapsed ? (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                )}
              </Button>
            </div>

            <div
              className={cn(
                'min-h-0 flex-1 lg:block',
                previewCollapsed ? 'hidden' : 'block',
                previewCollapsed ? 'lg:block' : '',
              )}
            >
              {showCode ? (
                <CodePanel generation={generation} onBack={() => setShowCode(false)} />
              ) : (
                <PreviewStage
                  generation={generation}
                  busy={busy}
                  error={error}
                  onRetry={() => void handleRetry()}
                  onShowCode={() => setShowCode(true)}
                  showCode={showCode}
                />
              )}
            </div>
          </section>
        </div>
      </main>

      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        activeRequirementId={session?.requirementId}
        refreshKey={historyRefreshKey}
        onOpenRequirement={(requirement) => void handleOpenRequirement(requirement)}
        onReuseRequirement={(requirement) => void handleReuseRequirement(requirement)}
      />
    </div>
  );
}

export type { GenerationState };
