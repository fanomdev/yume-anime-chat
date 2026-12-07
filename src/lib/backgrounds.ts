import type { GradientConfigInput } from 'gradflow';
import type { Background } from '@shared/types';

/**
 * Four Caustics palettes for the GradFlow background. Keys keep the legacy
 * background ids so saved per-account settings keep working. `aurora` is the
 * default: the exact Caustics palette. Every palette shares the same motion.
 */
const MOTION = { type: 'caustics', speed: 0.5, scale: 1, noise: 0.12 } as const;

export const BACKGROUND_PRESETS: Record<Background, GradientConfigInput> = {
  aurora: {
    ...MOTION,
    color1: '#00355c',
    color2: '#50e6b7',
    color3: '#f4de8b',
  },
  sunset: {
    ...MOTION,
    color1: '#00355c',
    color2: '#50e6b7',
    color3: '#96d7ff',
  },
  forest: {
    ...MOTION,
    color1: '#063c32',
    color2: '#50e6b7',
    color3: '#f4de8b',
  },
  midnight: {
    ...MOTION,
    color1: '#06081e',
    color2: '#1e3cc8',
    color3: '#96d7ff',
  },
};

export const BACKGROUND_LABELS: Record<Background, string> = {
  aurora: 'Caustics',
  sunset: 'Lagoon',
  forest: 'Emerald',
  midnight: 'Midnight',
};

export function backgroundPreview(background: Background): string {
  const preset = BACKGROUND_PRESETS[background] ?? BACKGROUND_PRESETS.aurora;
  const color1 = (preset.color1 as string) ?? '#00355c';
  const color2 = (preset.color2 as string) ?? '#50e6b7';
  const color3 = (preset.color3 as string) ?? '#f4de8b';
  return `linear-gradient(135deg, ${color1} 0%, ${color2} 55%, ${color3} 100%)`;
}
