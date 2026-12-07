import { Heart } from 'lucide-react';
import type { Relationship } from '@shared/types';
import { cn, moodMeta } from '@/lib/utils';

interface RelationshipBarProps {
  relationship: Relationship;
  compact?: boolean;
}

export function RelationshipBar({ relationship, compact = false }: RelationshipBarProps) {
  const hearts = Math.max(1, Math.min(5, relationship.levelIndex));
  const mood = moodMeta(relationship.mood);
  const percent = Math.round(relationship.progress * 100);

  return (
    <div className={cn('flex items-center gap-3', compact ? 'text-[11px]' : 'text-xs')}>
      <span
        className="rounded-full border px-2 py-[3px] font-semibold tracking-wide"
        style={{
          borderColor: 'rgb(var(--accent-strong) / 0.32)',
          background: 'rgb(var(--accent-strong) / 0.10)',
          color: 'rgb(var(--text))',
        }}
        title={`Affinity ${relationship.affinity}${relationship.nextLevelAt ? ` / ${relationship.nextLevelAt}` : ''}`}
      >
        {relationship.level} · Lv {relationship.levelIndex}
      </span>

      <span className="flex items-center gap-[3px]" aria-label={`Bond ${hearts} of 5`}>
        {Array.from({ length: 5 }).map((_, index) => (
          <Heart
            key={index}
            size={compact ? 11 : 13}
            className={index < hearts ? 'text-[rgb(var(--ai-edge))]' : 'text-[rgb(var(--faint))]'}
            fill={index < hearts ? 'currentColor' : 'none'}
            strokeWidth={2}
          />
        ))}
      </span>

      <span className="hidden items-center gap-1.5 sm:flex">
        <span className="relative h-1 w-14 overflow-hidden rounded-full bg-[rgb(var(--panel-3))]">
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-[rgb(var(--accent-strong))] transition-all duration-500"
            style={{ width: `${percent}%` }}
          />
        </span>
      </span>

      <span className="chip !cursor-default !py-[2px] !text-[10px]" title={`Mood: ${mood.label}`}>
        <span aria-hidden>{mood.emoji}</span>
        {mood.label}
      </span>
    </div>
  );
}
