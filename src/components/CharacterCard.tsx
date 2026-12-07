import { ArrowUpRight } from 'lucide-react';
import type { Character } from '@shared/types';
import { Avatar } from '@/components/Avatar';

interface CharacterCardProps {
  character: Character;
  onOpen(character: Character): void;
  busy?: boolean;
}

export function CharacterCard({ character, onOpen, busy = false }: CharacterCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(character)}
      disabled={busy}
      className="card-lift group relative flex w-full flex-col overflow-hidden rounded-2xl border border-[rgb(var(--border-soft))] bg-[rgb(var(--panel)/0.7)] text-left disabled:opacity-60"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[rgb(var(--panel-2))]">
        <Avatar
          src={character.avatarUrl}
          name={character.name}
          fluid
          rounded="rounded-none"
          className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[rgb(var(--bg))] via-[rgb(var(--bg)/0.15)] to-transparent opacity-95" />
        <div className="absolute inset-x-0 bottom-0 p-3">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-white drop-shadow">{character.name}</h3>
              <p className="truncate text-[11px] text-white/65">{character.universe || 'Original'}</p>
            </div>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/25 text-white/80 opacity-0 transition group-hover:opacity-100">
              <ArrowUpRight size={13} />
            </span>
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 px-3 py-2.5">
        <p className="line-clamp-2 min-h-[2.1rem] text-[11.5px] leading-relaxed text-[rgb(var(--muted))]">
          {character.tagline || character.description}
        </p>
        <div className="mt-auto flex items-center gap-1.5 pt-1">
          <span className="chip !cursor-default !px-2 !py-[2px] !text-[9px]">{character.category}</span>
          {character.personality.slice(0, 1).map((trait) => (
            <span key={trait} className="truncate text-[9px] uppercase tracking-wider text-[rgb(var(--faint))]">
              {trait}
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}
