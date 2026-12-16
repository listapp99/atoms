import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Expand, Monitor, RefreshCw, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { GenerationState } from '@/lib/studio';

type Viewport = 'desktop' | 'mobile';

interface Props {
  generation: GenerationState | null;
  busy: boolean;
  error: string | null;
  onRetry?: () => void;
  onShowCode: () => void;
  showCode: boolean;
}

const VIEWPORTS: Record<Viewport, { width: number; height: number; label: string }> = {
  desktop: { width: 1280, height: 800, label: '桌面视图' },
  mobile: { width: 390, height: 844, label: '移动视图' },
};

const EMPTY_HINT = '生成完成后，应用会在这里运行。';

export function PreviewStage({ generation, busy, error, onRetry, onShowCode, showCode }: Props) {
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [frameKey, setFrameKey] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  // Keep the last rendered document visible while a new version is being
  // generated or has failed, instead of blanking the sandbox.
  const [lastCode, setLastCode] = useState<string | null>(null);

  const completedCode = generation?.status === 'completed' ? generation.code ?? null : null;

  useEffect(() => {
    if (completedCode) setLastCode(completedCode);
  }, [completedCode]);

  // Starting a brand-new app must not inherit the previous app's frame.
  useEffect(() => {
    if (!generation) setLastCode(null);
  }, [generation]);

  const code = completedCode ?? lastCode;
  const stale = Boolean(code) && !completedCode;
  const running = busy || generation?.status === 'running' || generation?.status === 'queued';
  const failed = generation?.status === 'failed' || generation?.status === 'interrupted';

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const scale = useMemo(() => {
    const target = VIEWPORTS[viewport];
    return { ...target };
  }, [viewport]);

  const handleExpand = async () => {
    const element = stageRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setExpanded(false);
      } else {
        await element.requestFullscreen();
        setExpanded(true);
      }
    } catch {
      setExpanded((current) => !current);
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  return (
    <div
      ref={stageRef}
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card',
        expanded ? 'rounded-none' : 'rounded-[var(--radius)] shadow-sm',
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border bg-primary px-3 py-2 text-primary-foreground">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex gap-1" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-primary-foreground/25" />
            <span className="h-2 w-2 rounded-full bg-primary-foreground/25" />
            <span className="h-2 w-2 rounded-full bg-primary-foreground/25" />
          </span>
          <span className="truncate text-[11px] font-medium tracking-wide text-primary-foreground/70">
            {code ? `沙箱预览 · ${generation?.plan?.app_name ?? '生成的应用'}` : '沙箱预览'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <div className="mr-1 flex items-center rounded-lg bg-primary-foreground/10 p-0.5">
            {(['desktop', 'mobile'] as Viewport[]).map((mode) => {
              const Icon = mode === 'desktop' ? Monitor : Smartphone;
              const active = viewport === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewport(mode)}
                  aria-label={VIEWPORTS[mode].label}
                  aria-pressed={active}
                  className={cn(
                    'flex h-6 w-7 items-center justify-center rounded-md transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-primary',
                    active ? 'bg-primary-foreground text-primary' : 'text-primary-foreground/60 hover:text-primary-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <ToolbarButton label="刷新预览" onClick={() => setFrameKey((key) => key + 1)} disabled={!code}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarButton
            label={expanded ? '退出全屏' : '全屏查看'}
            onClick={() => void handleExpand()}
          >
            {expanded ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <Expand className="h-3.5 w-3.5" aria-hidden="true" />}
          </ToolbarButton>

          <ToolbarButton label={showCode ? '返回预览' : '查看代码'} onClick={onShowCode} pressed={showCode}>
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-secondary/40 p-3">
        {!code && (
          <div className="paper-grid flex h-full flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border p-6 text-center">
            {running ? (
              <>
                <div className="flex flex-col items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-accent/50 bg-accent/10">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
                  </span>
                  <p className="text-sm font-medium text-foreground">正在生成应用</p>
                  <p className="max-w-[38ch] text-xs leading-relaxed text-muted-foreground">
                    代码写入完成后会自动开始渲染，不需要手动刷新。
                  </p>
                </div>
                <div className="w-full max-w-sm space-y-2" aria-hidden="true">
                  {[0, 1, 2].map((index) => (
                    <div
                      key={index}
                      className="h-2.5 rounded-full bg-border/70"
                      style={{ width: `${88 - index * 18}%` }}
                    />
                  ))}
                </div>
              </>
            ) : failed ? (
              <>
                <p className="text-sm font-medium text-foreground">这一版没有生成成功</p>
                <p className="max-w-[40ch] text-xs leading-relaxed text-muted-foreground">
                  {generation?.error?.message ?? '生成过程被中断。'}
                </p>
                {onRetry && (
                  <Button size="sm" onClick={onRetry} className="bg-primary text-primary-foreground hover:bg-primary/90">
                    重新生成这一版
                  </Button>
                )}
              </>
            ) : (
              <>
                <p className="font-serif-editorial max-w-[26ch] text-xl leading-snug text-foreground">
                  {error ? '这次生成没有完成' : '先把想法写下来，剩下的交给智能体。'}
                </p>
                <p className="max-w-[42ch] text-xs leading-relaxed text-muted-foreground">
                  {error ?? EMPTY_HINT}
                </p>
              </>
            )}
          </div>
        )}

        {code && (
          <div className="flex h-full items-start justify-center overflow-auto studio-scroll">
            <div
              className={cn(
                'relative mx-auto bg-white transition-[width] duration-200',
                viewport === 'mobile' ? 'rounded-2xl border border-border shadow-md' : 'w-full',
              )}
              style={
                viewport === 'mobile'
                  ? { width: 390, height: '100%', maxHeight: '100%', minHeight: 480 }
                  : { width: '100%', height: '100%' }
              }
            >
              <iframe
                key={`${generation?.id ?? 0}-${frameKey}`}
                title={`${generation?.plan?.app_name ?? '生成的应用'}预览`}
                srcDoc={code}
                sandbox="allow-scripts allow-forms allow-modals"
                referrerPolicy="no-referrer"
                className="h-full w-full rounded-[inherit] bg-white"
                style={{ minHeight: viewport === 'mobile' ? 480 : 320 }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="font-mono-token">
            {viewport === 'desktop' ? `${scale.width} × ${scale.height}` : `${scale.width} × ${scale.height}`}
          </span>
          {generation?.code_lines ? <span className="font-mono-token">{generation.code_lines} 行</span> : null}
          {generation?.checks?.length ? (
            <span className="font-mono-token">
              {generation.checks.filter((check) => check.passed).length}/{generation.checks.length} 自检通过
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.1em]',
            code && !running && !failed && 'bg-primary/10 text-foreground',
            running && 'bg-accent/12 text-accent',
            failed && 'bg-destructive/10 text-destructive',
            !code && !running && !failed && 'bg-secondary text-muted-foreground',
          )}
        >
          {running ? (stale ? '生成中 · 上一版' : '生成中') : failed ? (stale ? '未通过 · 上一版' : '未通过') : code ? '运行中' : '待生成'}
        </span>
      </div>
    </div>
  );
}

function ToolbarButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        'flex h-6 w-7 items-center justify-center rounded-md transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-primary',
        'disabled:cursor-not-allowed disabled:opacity-40',
        pressed
          ? 'bg-primary-foreground text-primary'
          : 'text-primary-foreground/60 hover:text-primary-foreground',
      )}
    >
      {children}
    </button>
  );
}
