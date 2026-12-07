import { Orb } from '@yogesharc/thinking-orbs';
import { cn } from '@/lib/utils';

interface ThinkingProps {
  label?: string;
  className?: string;
  size?: number;
}

/** Animated thinking orb from @yogesharc/thinking-orbs. */
export function Thinking({ label = 'Working...', className, size = 18 }: ThinkingProps) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-[rgb(var(--muted))]', className)}>
      <span className="text-[rgb(var(--accent))]">
        <Orb state="working" size={size} label={label} />
      </span>
      <span className="shimmer-text text-xs font-medium tracking-wide">{label}</span>
    </span>
  );
}

export function ThinkingOrb({ state = 'working', size = 20 }: { state?: 'working' | 'reasoning' | 'searching'; size?: number }) {
  return (
    <span className="text-[rgb(var(--accent))]">
      <Orb state={state} size={size} label="Yume is thinking" />
    </span>
  );
}
