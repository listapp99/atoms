import { useState } from 'react';
import { ArrowLeft, Check, Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { GenerationState } from '@/lib/studio';

interface Props {
  generation: GenerationState | null;
  onBack: () => void;
}

export function CodePanel({ generation, onBack }: Props) {
  const [copied, setCopied] = useState(false);
  const code = generation?.code ?? '';
  const lines = code ? code.split('\n') : [];

  const handleCopy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    if (!code) return;
    const blob = new Blob([code], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(generation?.plan?.app_name || 'app').replace(/[^\w\u4e00-\u9fa5-]+/g, '-')}.html`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--radius)] border border-border bg-primary text-primary-foreground shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-primary-foreground/15 px-3 py-2">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-7 gap-1.5 px-2 text-[11px] text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回预览
          </Button>
          <span className="font-mono-token text-[11px] text-primary-foreground/50">
            {lines.length ? `${lines.length} 行` : '暂无代码'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleCopy()}
            disabled={!code}
            className="h-7 gap-1.5 px-2 text-[11px] text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground"
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? '已复制' : '复制'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDownload}
            disabled={!code}
            className="h-7 gap-1.5 px-2 text-[11px] text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            下载
          </Button>
        </div>
      </div>

      {code ? (
        <div className="min-h-0 flex-1 overflow-auto studio-scroll">
          <pre className="flex min-w-full text-[11.5px] leading-[1.7]">
            <span aria-hidden="true" className="select-none border-r border-primary-foreground/10 px-3 py-3 text-right font-mono-token text-primary-foreground/30">
              {lines.map((_, index) => (
                <span key={index} className="block">
                  {index + 1}
                </span>
              ))}
            </span>
            <code className="block px-4 py-3 font-mono-token text-primary-foreground/90">{code}</code>
          </pre>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <p className="max-w-[36ch] text-center text-xs leading-relaxed text-primary-foreground/60">
            生成完成后，这里会显示完整的单文件 HTML，可复制或下载。
          </p>
        </div>
      )}

      {generation?.checks?.length ? (
        <div className="border-t border-primary-foreground/15 px-4 py-3">
          <p className="text-[10px] uppercase tracking-[0.14em] text-primary-foreground/45">自检结果</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            {generation.checks.map((check) => (
              <li key={check.name} className="flex items-center gap-1.5 text-[11px]">
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    check.passed ? 'bg-emerald-400' : 'bg-destructive',
                  )}
                  aria-hidden="true"
                />
                <span className="truncate text-primary-foreground/75">{check.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
