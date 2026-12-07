import type { Character, Message } from '@shared/types';
import { Avatar } from '@/components/Avatar';
import { cn, moodMeta, timeLabel } from '@/lib/utils';

function RoleplayText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <div className="whitespace-pre-wrap break-words text-[0.94rem] leading-relaxed">
      {parts.map((part, index) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <em key={index} className="text-[rgb(var(--muted))]">
              {part.slice(1, -1)}
            </em>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </div>
  );
}

interface MessageBubbleProps {
  message: Message;
  character: Character;
  streaming?: boolean;
}

export function MessageBubble({ message, character, streaming = false }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const mood = moodMeta(message.mood);

  if (isUser) {
    return (
      <div className="flex animate-rise flex-col items-end gap-1.5">
        <span className="pr-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[rgb(var(--faint))]">
          You
        </span>
        <div className="flex max-w-[86%] items-start gap-2.5 sm:max-w-[74%]">
          <div className="message-user rounded-2xl rounded-tr-md px-4 py-3">
            <RoleplayText text={message.content} />
            <div className="mt-1.5 text-right text-[10px] text-[rgb(var(--faint))]">{timeLabel(message.createdAt)}</div>
          </div>
          <div
            className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[rgb(var(--user-edge)/0.4)] bg-[rgb(var(--panel-2))] text-[10px] font-semibold text-[rgb(var(--user-edge))]"
            aria-hidden
          >
            You
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex animate-rise items-start gap-2.5 sm:gap-3">
      <Avatar src={character.avatarUrl} name={character.name} size={38} rounded="rounded-full" className="mt-1" />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 pl-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[rgb(var(--text))]">
            {character.name}
          </span>
          {streaming ? <span className="text-[10px] text-[rgb(var(--accent))]">typing…</span> : null}
        </div>
        <div className="message-ai max-w-[92%] rounded-2xl rounded-tl-md px-4 py-3 sm:max-w-[78%]">
          {streaming && !message.content ? (
            <span className="shimmer-text text-sm font-medium">Working...</span>
          ) : (
            <div className={cn(streaming && 'typing-caret')}>
              <RoleplayText text={message.content} />
            </div>
          )}
          <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[rgb(var(--faint))]">
            <span>{timeLabel(message.createdAt)}</span>
            {message.mood ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[rgb(var(--border))] px-1.5 py-[1px] text-[9px] text-[rgb(var(--muted))]">
                <span aria-hidden>{mood.emoji}</span>
                {mood.label}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
