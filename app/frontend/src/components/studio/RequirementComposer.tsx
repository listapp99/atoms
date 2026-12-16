import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { TemplateSample } from '@/lib/studio';

export interface ComposerSubmission {
  text: string;
}

interface Props {
  busy: boolean;
  disabled?: boolean;
  hasSession: boolean;
  isIteration: boolean;
  templates: TemplateSample[];
  error: string | null;
  errorKey: number;
  onSubmit: (submission: ComposerSubmission) => void;
  onDismissError: () => void;
}

export function RequirementComposer({
  busy,
  disabled,
  hasSession,
  isIteration,
  templates,
  error,
  errorKey,
  onSubmit,
  onDismissError,
}: Props) {
  const [value, setValue] = useState('');
  const [showError, setShowError] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => {
    if (error) setShowError(true);
  }, [error, errorKey]);

  const blocked = busy || disabled;
  const canSubmit = value.trim().length >= 8 && !blocked;

  const handleSubmit = () => {
    if (!canSubmit) {
      if (value.trim().length > 0 && value.trim().length < 8) setShowError(true);
      textareaRef.current?.focus();
      return;
    }
    setShowError(false);
    onSubmit({ text: value.trim() });
    setValue('');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="border-t border-border bg-background/80 px-4 py-3 backdrop-blur-sm">
      <div
        className={cn(
          'rounded-[var(--radius)] border border-border bg-card p-2.5 shadow-md transition-colors',
          'focus-within:border-foreground/30',
        )}
      >
        <label htmlFor="studio-prompt" className="sr-only">
          {isIteration ? '描述要调整的地方' : '描述你想要的应用'}
        </label>
        <textarea
          id="studio-prompt"
          ref={textareaRef}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (showError) setShowError(false);
          }}
          onKeyDown={handleKeyDown}
          disabled={blocked}
          rows={3}
          placeholder={
            isIteration
              ? '继续调整这个应用，例如：加上按月份筛选，并把金额改成两位小数'
              : '描述你想要的应用，例如：做一个记账工具，可以添加支出、按分类统计本月花销，并显示结余'
          }
          className={cn(
            'w-full resize-none border-0 bg-transparent px-1.5 py-1 text-sm leading-relaxed',
            'placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
          )}
        />

        <div className="mt-1 flex items-end justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {!hasSession &&
              templates.slice(0, 3).map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => {
                    setValue(template.sample_prompt);
                    textareaRef.current?.focus();
                  }}
                  disabled={blocked}
                  className={cn(
                    'rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground',
                    'transition-colors hover:border-foreground/30 hover:text-foreground',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                    'disabled:cursor-not-allowed disabled:opacity-50',
                  )}
                >
                  {template.label}
                </button>
              ))}
            {hasSession && (
              <span className="text-[11px] text-muted-foreground">⌘ / Ctrl + Enter 发送</span>
            )}
          </div>

          <Button
            type="button"
            size="icon"
            onClick={handleSubmit}
            disabled={!canSubmit}
            aria-label={isIteration ? '提交调整要求' : '生成应用'}
            className="h-8 w-8 shrink-0 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      {showError && error && (
        <div className="mt-2 flex items-start justify-between gap-2 text-xs text-destructive">
          <p className="leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => {
              setShowError(false);
              onDismissError();
            }}
            className="shrink-0 underline underline-offset-2 hover:text-destructive/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            知道了
          </button>
        </div>
      )}

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {isIteration ? '会在当前记录上生成新版本，历史版本保留。' : '无需登录。生成的应用在沙箱中运行，只保存在当前浏览器记录里。'}
      </p>
    </div>
  );
}
