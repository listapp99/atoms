import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import {
  deleteRequirement,
  listRequirements,
  type RequirementSummary,
} from '@/lib/studio';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeRequirementId?: number;
  refreshKey: number;
  onOpenRequirement: (requirement: RequirementSummary) => void;
  onReuseRequirement: (requirement: RequirementSummary) => void;
}

const STATUS_LABEL: Record<string, string> = {
  completed: '已完成',
  running: '生成中',
  queued: '排队中',
  failed: '失败',
  interrupted: '已中断',
  cancelled: '已取消',
};

function statusTone(status: string): string {
  if (status === 'completed') return 'bg-primary/10 text-foreground';
  if (status === 'running' || status === 'queued') return 'bg-accent/12 text-accent';
  if (status === 'failed') return 'bg-destructive/10 text-destructive';
  return 'bg-secondary text-muted-foreground';
}

function formatRelative(value: string | null): string {
  if (!value) return '刚刚';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '刚刚';
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

export function HistoryDrawer({
  open,
  onOpenChange,
  activeRequirementId,
  refreshKey,
  onOpenRequirement,
  onReuseRequirement,
}: Props) {
  const [items, setItems] = useState<RequirementSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listRequirements(30, 0);
      setItems(result.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '无法读取历史记录');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load, refreshKey]);

  const handleDelete = async (id: number) => {
    setPendingDelete(id);
    try {
      await deleteRequirement(id);
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '删除失败');
    } finally {
      setPendingDelete(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 border-border bg-card p-0 sm:max-w-[420px]">
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="text-[15px] font-semibold">历史记录</SheetTitle>
          <SheetDescription className="text-xs leading-relaxed text-muted-foreground">
            每条记录保存需求原文与生成版本，可随时回看或复用重新生成。
          </SheetDescription>
        </SheetHeader>

        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {loading && (
            <ul className="space-y-2">
              {[0, 1, 2].map((index) => (
                <li key={index} className="h-20 animate-pulse rounded-xl bg-secondary/70" />
              ))}
            </ul>
          )}

          {!loading && error && (
            <div className="px-2 py-6 text-xs text-destructive">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2 underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                重新加载
              </button>
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="px-2 py-10 text-center">
              <p className="font-serif-editorial text-base text-foreground">还没有生成记录</p>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                在工作台提交第一个需求，记录会自动保存到这里。
              </p>
            </div>
          )}

          {!loading && !error && items.length > 0 && (
            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    'rounded-xl border p-3 transition-colors',
                    item.id === activeRequirementId
                      ? 'border-foreground/30 bg-secondary/60'
                      : 'border-border bg-card hover:border-foreground/20',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenRequirement(item)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                    >
                      <span className="block truncate text-[13px] font-medium text-foreground">{item.title}</span>
                      <span className="mt-1 line-clamp-2 block text-[11px] leading-relaxed text-muted-foreground">
                        {item.prompt}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      disabled={pendingDelete === item.id}
                      aria-label={`删除「${item.title}」`}
                      className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                    >
                      {pendingDelete === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className={cn('rounded-full px-1.5 py-0.5 text-[10px]', statusTone(item.status))}>
                        {STATUS_LABEL[item.status] ?? item.status}
                      </span>
                      <span className="font-mono-token text-[10px] text-muted-foreground">v{item.version}</span>
                      <span className="text-[10px] text-muted-foreground">· {formatRelative(item.updated_at)}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onReuseRequirement(item)}
                      className="h-6 shrink-0 px-1.5 text-[11px] text-foreground hover:bg-secondary"
                    >
                      复用并重新生成
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function HistoryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      className="h-8 gap-1.5 px-2.5 text-[12px] text-foreground hover:bg-secondary"
    >
      <History className="h-3.5 w-3.5" aria-hidden="true" />
      历史
    </Button>
  );
}

export function NewAppButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      size="sm"
      onClick={onClick}
      className="h-8 gap-1.5 rounded-lg bg-primary px-2.5 text-[12px] text-primary-foreground hover:bg-primary/90"
    >
      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      新建应用
    </Button>
  );
}
