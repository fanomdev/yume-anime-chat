import { LogOut, MessageCirclePlus, MoonStar, Settings, Sparkles, Trash2, X } from 'lucide-react';
import type { ConversationSummary, User } from '@shared/types';
import { Avatar } from '@/components/Avatar';
import { cn, relativeTime, truncate } from '@/lib/utils';

interface SidebarProps {
  conversations: ConversationSummary[];
  activeId: string | null;
  user: User;
  loading?: boolean;
  onNew(): void;
  onSelect(id: string): void;
  onDelete(id: string): void;
  onSettings(): void;
  onLogout(): void;
  onClose?(): void;
}

export function Sidebar({
  conversations,
  activeId,
  user,
  loading = false,
  onNew,
  onSelect,
  onDelete,
  onSettings,
  onLogout,
  onClose,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-full flex-col bg-[rgb(var(--bg-2)/0.72)] backdrop-blur-2xl">
      <div className="flex items-center justify-between px-4 pt-5">
        <button type="button" onClick={onNew} className="group flex items-center gap-2.5 text-left">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-2xl border border-[rgb(var(--accent-strong)/0.35)] bg-[rgb(var(--accent-strong)/0.16)] text-[rgb(var(--accent))]">
            <MoonStar size={17} />
            <Sparkles size={8} className="absolute -right-0.5 -top-0.5 text-[rgb(var(--accent))]" />
          </span>
          <span>
            <span className="block font-display text-lg font-semibold leading-none tracking-wide">Yume</span>
            <span className="mt-0.5 block text-[10px] uppercase tracking-[0.22em] text-[rgb(var(--faint))]">
              anime stories
            </span>
          </span>
        </button>
        {onClose ? (
          <button type="button" onClick={onClose} className="btn btn-icon md:hidden" aria-label="Close menu">
            <X size={16} />
          </button>
        ) : null}
      </div>

      <div className="px-3 pt-5">
        <button type="button" onClick={onNew} className="btn btn-primary w-full !rounded-xl !py-2.5 !text-[13px]">
          <MessageCirclePlus size={15} /> New story
        </button>
      </div>

      <div className="mt-5 flex items-center justify-between px-4">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[rgb(var(--faint))]">
          Recent
        </span>
        <span className="text-[10px] text-[rgb(var(--faint))]">{conversations.length}</span>
      </div>

      <div className="scroll-slim mt-1.5 flex-1 overflow-y-auto px-2 pb-3">
        {loading ? (
          <div className="space-y-2 px-2 py-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="flex items-center gap-2.5 rounded-xl px-1 py-2">
                <div className="h-9 w-9 animate-pulse rounded-full bg-[rgb(var(--panel-3))]" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-[rgb(var(--panel-3))]" />
                  <div className="h-2 w-full animate-pulse rounded bg-[rgb(var(--panel-3))]" />
                </div>
              </div>
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="mx-2 mt-4 rounded-xl border border-dashed border-[rgb(var(--border))] px-4 py-6 text-center">
            <p className="text-xs font-medium">No stories yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[rgb(var(--faint))]">
              Pick a character and say hello. They'll remember you next time.
            </p>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(conversation.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') onSelect(conversation.id);
                  }}
                  className={cn('nav-item group', activeId === conversation.id && 'bg-[rgb(var(--panel-2)/0.8)]')}
                  data-active={activeId === conversation.id}
                >
                  <Avatar
                    src={conversation.character.avatarUrl}
                    name={conversation.character.name}
                    size={38}
                    rounded="rounded-full"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium">{conversation.character.name}</span>
                      <span className="shrink-0 text-[9.5px] text-[rgb(var(--faint))]">
                        {relativeTime(conversation.updatedAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[rgb(var(--muted))]">
                      {truncate(conversation.lastMessage || 'New story', 46)}
                    </span>
                  </span>
                  <button
                    type="button"
                    title="Delete conversation"
                    aria-label={`Delete conversation with ${conversation.character.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onDelete(conversation.id);
                    }}
                    className="btn btn-icon !h-7 !w-7 shrink-0 opacity-0 transition group-hover:opacity-100"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-[rgb(var(--border-soft))] p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-1 py-1">
          <Avatar src={user.avatarUrl} name={user.displayName} size={34} rounded="rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">{user.displayName}</p>
            <p className="truncate text-[10px] text-[rgb(var(--faint))]">@{user.username}</p>
          </div>
          <button type="button" onClick={onSettings} className="btn btn-icon !h-8 !w-8" title="Settings">
            <Settings size={14} />
          </button>
          <button type="button" onClick={onLogout} className="btn btn-icon !h-8 !w-8" title="Sign out">
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
