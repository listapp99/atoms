import { useEffect, useRef } from 'react';
import { CornerDownLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StudioTurn } from '@/hooks/useStudioSession';
import type { GenerationState } from '@/lib/studio';
import { STAGES } from '@/lib/stages';

interface Props {
  turns: StudioTurn[];
  generation: GenerationState | null;
  busy: boolean;
  restoring: boolean;
}

export function ConversationPanel({ turns, generation, busy, restoring }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns.length, generation?.status, generation?.stage_index]);

  const activeStage = generation ? STAGES[generation.stage_index] : null;

  if (restoring) {
    return (
      <div className="flex flex-1 flex-col gap-3 px-4 py-5" aria-busy="true">
        {[92, 68, 80].map((width, index) => (
          <div
            key={index}
            className="h-3 animate-pulse rounded-full bg-border/70"
            style={{ width: `${width}%` }}
          />
        ))}
        <span className="sr-only">正在恢复上次的生成记录</span>
      </div>
    );
  }

  return (
    <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5">
      {turns.length === 0 && (
        <div className="flex flex-col gap-4">
          <p className="font-serif-editorial text-[19px] leading-snug text-foreground">
            写下你想要的应用，它会在这里跑起来。
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            先说清三件事：给谁用、解决什么问题、用户会点击的第一个按钮做什么。剩下的交给智能体。
          </p>
          <ol className="space-y-2.5 border-l border-border pl-4">
            {STAGES.map((stage) => (
              <li key={stage.key} className="text-xs leading-relaxed">
                <span className="font-medium text-foreground">{stage.label}</span>
                <span className="text-muted-foreground"> — {stage.hint}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {turns.map((turn) =>
        turn.role === 'user' ? (
          <div key={turn.id} className="flex justify-end">
            <p className="max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-border bg-secondary px-3.5 py-2.5 text-[13px] leading-relaxed text-secondary-foreground">
              {turn.text}
            </p>
          </div>
        ) : (
          <div key={turn.id} className="border-l-2 border-accent/60 pl-3">
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground">{turn.text}</p>
            {turn.meta && (
              <p className="mt-1 font-mono-token text-[11px] text-muted-foreground">{turn.meta}</p>
            )}
          </div>
        ),
      )}

      {busy && generation && activeStage && (
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground" aria-live="polite">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent/70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          <span>
            {activeStage.label}
            <span className="text-muted-foreground/70"> · 第 {generation.stage_index + 1}/{STAGES.length} 阶段</span>
          </span>
        </div>
      )}

      {generation?.status === 'completed' && (
        <p className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          <CornerDownLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
          在下方继续描述调整，会生成新的版本，旧版本仍保留在历史里。
        </p>
      )}

      <div ref={endRef} />
    </div>
  );
}

export function ConversationHeaderMeta({ generation, busy }: { generation: GenerationState | null; busy: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.1em]',
        busy && 'bg-accent/12 text-accent',
        !busy && generation?.status === 'completed' && 'bg-primary/10 text-foreground',
        !busy && generation?.status === 'failed' && 'bg-destructive/10 text-destructive',
        (!generation || (!busy && generation.status === 'queued')) && 'bg-secondary text-muted-foreground',
      )}
    >
      {busy ? '生成中' : generation?.status === 'completed' ? '已完成' : generation?.status === 'failed' ? '失败' : '待开始'}
    </span>
  );
}
