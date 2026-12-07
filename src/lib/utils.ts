import type { Mood } from '@shared/types';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function initials(name: string): string {
  const words = String(name || '?')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '?';
  const first = words[0][0] ?? '';
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return `${first}${last}`.toUpperCase();
}

function hueFor(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return Math.abs(hash) % 360;
}

export function gradientFor(name: string): string {
  const hue = hueFor(name);
  return `linear-gradient(145deg, hsl(${hue} 40% 26%), hsl(${(hue + 52) % 360} 45% 15%))`;
}

export function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(date);
}

export function relativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 45) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
}

export const MOOD_META: Record<Mood, { label: string; emoji: string }> = {
  calm: { label: 'Calm', emoji: '🌙' },
  happy: { label: 'Happy', emoji: '☀️' },
  shy: { label: 'Shy', emoji: '🌸' },
  excited: { label: 'Excited', emoji: '✨' },
  sad: { label: 'Sad', emoji: '🌧️' },
  angry: { label: 'Angry', emoji: '🔥' },
  playful: { label: 'Playful', emoji: '🎭' },
  proud: { label: 'Proud', emoji: '👑' },
  curious: { label: 'Curious', emoji: '🔍' },
};

export function moodMeta(mood: Mood | null | undefined) {
  return MOOD_META[(mood || 'calm') as Mood] ?? MOOD_META.calm;
}

export function truncate(text: string, max = 80, suffix = '…'): string {
  if (!text || text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - suffix.length)).trimEnd()}${suffix}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
