import { useEffect, useRef } from 'react';
import { Send, Square } from 'lucide-react';
import { Thinking } from '@/components/Thinking';
import { cn } from '@/lib/utils';

interface ComposerProps {
  value: string;
  onChange(value: string): void;
  onSend(): void;
  onStop(): void;
  generating: boolean;
  characterName: string;
}

export function Composer({ value, onChange, onSend, onStop, generating, characterName }: ComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 160)}px`;
  }, [value]);

  const send = () => {
    if (generating || !value.trim()) return;
    onSend();
  };

  return (
    <div className="border-t border-[rgb(var(--border-soft))] bg-[rgb(var(--bg-2)/0.72)] px-3 py-3 backdrop-blur-xl sm:px-5 sm:py-4">
      <div className="mx-auto w-full max-w-3xl">
        {generating ? (
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <Thinking label={`${characterName} is working...`} />
            <button type="button" onClick={onStop} className="btn btn-ghost !py-1.5 !text-xs">
              <Square size={11} fill="currentColor" /> Stop
            </button>
          </div>
        ) : null}

        <div className="flex items-end gap-2 rounded-2xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-2)/0.85)] p-2 shadow-[0_18px_40px_-28px_rgb(0_0_0/0.9)] focus-within:border-[rgb(var(--accent-strong)/0.55)]">
          <textarea
            ref={ref}
            rows={1}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={`Message ${characterName}…`}
            aria-label={`Message ${characterName}`}
            className="max-h-40 min-h-[42px] flex-1 resize-none bg-transparent px-2 py-2.5 text-sm leading-relaxed text-[rgb(var(--text))] outline-none placeholder:text-[rgb(var(--faint))]"
          />
          <button
            type="button"
            onClick={generating ? onStop : send}
            disabled={!generating && !value.trim()}
            className={cn(
              'mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition',
              generating
                ? 'bg-[rgb(var(--panel-3))] text-[rgb(var(--text))] hover:brightness-110'
                : 'bg-[rgb(var(--accent-strong))] text-[rgb(var(--on-accent))] hover:brightness-110 disabled:opacity-35',
            )}
            aria-label={generating ? 'Stop generating' : 'Send message'}
          >
            {generating ? <Square size={15} fill="currentColor" /> : <Send size={16} />}
          </button>
        </div>

        <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-[rgb(var(--faint))]">
          <span>
            Use <code className="rounded bg-[rgb(var(--panel-3))] px-1 py-[1px]">*action*</code> for actions · Enter to send
          </span>
          <span className="hidden sm:inline">Shift + Enter for a new line</span>
        </div>
      </div>
    </div>
  );
}
