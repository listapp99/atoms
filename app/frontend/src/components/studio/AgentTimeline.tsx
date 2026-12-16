import { Check, Circle, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GenerationState } from '@/lib/studio';
import { STAGES, stageStatus, stageSummary, type StageStatus } from '@/lib/stages';

interface Props {
  generation: GenerationState | null;
  busy: boolean;
}

function StatusDot({ status }: { status: StageStatus }) {
  if (status === 'done') {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-accent/60 bg-accent/10 text-accent">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border text-muted-foreground">
      <Circle className="h-2 w-2" aria-hidden="true" />
    </span>
  );
}

function statusText(status: StageStatus): string {
  if (status === 'done') return '已完成';
  if (status === 'active') return '进行中';
  if (status === 'failed') return '未通过';
  return '等待中';
}

export function AgentTimeline({ generation, busy }: Props) {
  if (!generation) {
    return (
      <div className="flex h-full flex-col gap-4 px-5 py-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">执行流程</p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          提交需求后，智能体会依次执行五个阶段，每一步的结果都会保留下来。
        </p>
        <ol className="mt-1 space-y-4">
          {STAGES.map((stage, index) => (
            <li key={stage.key} className="flex gap-3">
              <span className="mt-0.5">
                <StatusDot status="idle" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-foreground/80">{stage.label}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{stage.hint}</span>
              </span>
              <span className="sr-only">{index + 1}</span>
            </li>
          ))}
        </ol>
        <p className="mt-auto rounded-xl border border-dashed border-border px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          生成的代码只会运行在沙箱预览里，无法读取本页数据。
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col px-5 py-5">
      <div className="flex items-baseline justify-between">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">执行流程</p>
        <span className="font-mono-token text-[11px] text-muted-foreground">v{generation.version}</span>
      </div>

      <ol className="mt-4 space-y-4" aria-label="智能体执行步骤">
        {STAGES.map((stage, index) => {
          const status = stageStatus(index, generation);
          const isCurrent = status === 'active' || status === 'failed';
          return (
            <li
              key={stage.key}
              className="flex gap-3"
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span className="mt-0.5">
                <StatusDot status={status} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      'text-[13px] font-medium',
                      status === 'idle' ? 'text-muted-foreground' : 'text-foreground',
                    )}
                  >
                    {stage.label}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 text-[10px] uppercase tracking-[0.1em]',
                      status === 'active' && 'text-accent',
                      status === 'failed' && 'text-destructive',
                      (status === 'idle' || status === 'done') && 'text-muted-foreground',
                    )}
                  >
                    {statusText(status)}
                  </span>
                </span>
                <span
                  className={cn(
                    'mt-1 block text-xs leading-relaxed',
                    status === 'idle' ? 'text-muted-foreground/80' : 'text-muted-foreground',
                  )}
                >
                  {stageSummary(index, generation)}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      {generation.error && (
        <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs leading-relaxed text-destructive">
          {generation.error.message}
        </p>
      )}

      <p className="mt-auto pt-4 text-[11px] leading-relaxed text-muted-foreground">
        {busy ? '生成进行中，中途刷新页面也会保留进度。' : '记录已保存，刷新后仍然可以继续查看。'}
      </p>
    </div>
  );
}

export function StageRibbon({ generation }: { generation: GenerationState | null }) {
  return (
    <ol className="flex items-center gap-1 overflow-x-auto px-4 py-2.5" aria-label="执行进度">
      {STAGES.map((stage, index) => {
        const status = stageStatus(index, generation);
        return (
          <li key={stage.key} className="flex shrink-0 items-center gap-1">
            <span
              className={cn(
                'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-medium',
                status === 'done' && 'bg-primary text-primary-foreground',
                status === 'active' && 'border border-accent text-accent',
                status === 'failed' && 'bg-destructive text-destructive-foreground',
                status === 'idle' && 'border border-border text-muted-foreground',
              )}
            >
              {status === 'done' ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
            </span>
            <span
              className={cn(
                'text-[11px]',
                status === 'idle' ? 'text-muted-foreground' : 'text-foreground',
              )}
            >
              {stage.label}
            </span>
            {index < STAGES.length - 1 && <span className="mx-1 h-px w-3 bg-border" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}
