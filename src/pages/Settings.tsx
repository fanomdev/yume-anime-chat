import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Loader2, LogOut, Moon, Sun } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { Accent, Background, FontSize, Settings, Theme } from '@shared/types';
import { useAuth } from '@/lib/auth';
import { BACKGROUND_LABELS, backgroundPreview } from '@/lib/backgrounds';
import { cn } from '@/lib/utils';

const THEMES: Array<{ value: Theme; label: string; icon: typeof Sun }> = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
];

const BACKGROUNDS: Array<{ value: Background; label: string; preview: string }> = (
  ['aurora', 'sunset', 'forest', 'midnight'] as Background[]
).map((value) => ({ value, label: BACKGROUND_LABELS[value], preview: backgroundPreview(value) }));

const ACCENTS: Array<{ value: Accent; label: string; color: string }> = [
  { value: 'violet', label: 'Violet', color: '#7c3aed' },
  { value: 'cyan', label: 'Cyan', color: '#0891b2' },
  { value: 'rose', label: 'Rose', color: '#e11d48' },
  { value: 'amber', label: 'Amber', color: '#d97706' },
];

const FONT_SIZES: Array<{ value: FontSize; label: string }> = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange(value: boolean): void;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className="mt-0.5 text-[11px] text-[rgb(var(--muted))]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full border transition',
          checked
            ? 'border-[rgb(var(--accent-strong))] bg-[rgb(var(--accent-strong))]'
            : 'border-[rgb(var(--border))] bg-[rgb(var(--panel-3))]',
        )}
      >
        <span
          className={cn(
            'absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all',
            checked ? 'left-[22px]' : 'left-[3px]',
          )}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { user, settings, saveSettings, updateDisplayName, logout } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(user?.displayName ?? '');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    setName(user?.displayName ?? '');
  }, [user?.displayName]);

  const apply = async (patch: Partial<Settings>) => {
    setStatus('saving');
    setError('');
    try {
      await saveSettings(patch);
      setStatus('saved');
      window.setTimeout(() => setStatus((current) => (current === 'saved' ? 'idle' : current)), 1500);
    } catch (caught) {
      setStatus('error');
      setError(caught instanceof Error ? caught.message : 'Could not save settings.');
    }
  };

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || name.trim() === user?.displayName) return;
    setStatus('saving');
    setError('');
    try {
      await updateDisplayName(name.trim());
      setStatus('saved');
      window.setTimeout(() => setStatus((current) => (current === 'saved' ? 'idle' : current)), 1500);
    } catch (caught) {
      setStatus('error');
      setError(caught instanceof Error ? caught.message : 'Could not update your name.');
    }
  };

  return (
    <div className="scroll-slim h-full overflow-y-auto">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[rgb(var(--border-soft))] bg-[rgb(var(--bg-2)/0.72)] px-4 py-3 backdrop-blur-xl sm:px-7">
        <Link to="/" className="btn btn-icon !h-9 !w-9" aria-label="Back to characters">
          <ArrowLeft size={16} />
        </Link>
        <div className="flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[rgb(var(--faint))]">Your space</p>
          <h1 className="font-display text-xl font-medium">Settings</h1>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 text-[11px] transition',
            status === 'error' ? 'text-rose-400' : 'text-[rgb(var(--muted))]',
          )}
        >
          {status === 'saving' ? <Loader2 size={12} className="animate-spin" /> : null}
          {status === 'saved' ? <Check size={12} className="text-emerald-400" /> : null}
          {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved to your account' : ''}
        </span>
      </header>

      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-7">
        {error ? (
          <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>
        ) : null}

        <section className="panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold">Appearance</h2>
          <p className="mt-0.5 text-[11px] text-[rgb(var(--muted))]">Synced to your account on every device.</p>

          <div className="mt-4 space-y-5">
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[rgb(var(--faint))]">Theme</p>
              <div className="grid grid-cols-2 gap-2">
                {THEMES.map((theme) => (
                  <button
                    key={theme.value}
                    type="button"
                    onClick={() => void apply({ theme: theme.value })}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                      settings.theme === theme.value
                        ? 'border-[rgb(var(--accent-strong)/0.55)] bg-[rgb(var(--accent-strong)/0.12)]'
                        : 'border-[rgb(var(--border))] hover:bg-[rgb(var(--panel-2))]',
                    )}
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[rgb(var(--panel-3))]">
                      <theme.icon size={14} />
                    </span>
                    <span className="text-xs font-medium">{theme.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[rgb(var(--faint))]">
                Background
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BACKGROUNDS.map((background) => (
                  <button
                    key={background.value}
                    type="button"
                    onClick={() => void apply({ background: background.value })}
                    className={cn(
                      'overflow-hidden rounded-xl border text-left transition',
                      settings.background === background.value
                        ? 'border-[rgb(var(--accent-strong)/0.65)] ring-2 ring-[rgb(var(--accent-strong)/0.25)]'
                        : 'border-[rgb(var(--border))] hover:border-[rgb(var(--border))]',
                    )}
                  >
                    <span className="block h-14 w-full" style={{ background: background.preview }} />
                    <span className="block px-2.5 py-2 text-[11px] font-medium">{background.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[rgb(var(--faint))]">Accent</p>
              <div className="flex gap-2">
                {ACCENTS.map((accent) => (
                  <button
                    key={accent.value}
                    type="button"
                    onClick={() => void apply({ accent: accent.value })}
                    title={accent.label}
                    aria-label={accent.label}
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-full border-2 transition',
                      settings.accent === accent.value ? 'border-white/80' : 'border-transparent',
                    )}
                    style={{ backgroundColor: accent.color }}
                  >
                    {settings.accent === accent.value ? <Check size={14} className="text-white" /> : null}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[rgb(var(--faint))]">Text size</p>
              <div className="flex gap-1 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-2)/0.6)] p-1">
                {FONT_SIZES.map((size) => (
                  <button
                    key={size.value}
                    type="button"
                    onClick={() => void apply({ fontSize: size.value })}
                    className={cn(
                      'flex-1 rounded-lg py-1.5 text-[11px] font-medium transition',
                      settings.fontSize === size.value
                        ? 'bg-[rgb(var(--accent-strong))] text-[rgb(var(--on-accent))]'
                        : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]',
                    )}
                  >
                    {size.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[rgb(var(--border-soft))] border-t border-[rgb(var(--border-soft))] pt-1">
              <Toggle
                label="Reduce motion"
                description="Stop shimmer, orb motion and entrance animations."
                checked={settings.reducedMotion}
                onChange={(value) => void apply({ reducedMotion: value })}
              />
              <Toggle
                label="Streaming replies"
                description="Show words as the character writes them."
                checked={settings.streaming}
                onChange={(value) => void apply({ streaming: value })}
              />
            </div>
          </div>
        </section>

        <section className="panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold">Profile</h2>
          <form onSubmit={saveName} className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              placeholder="Your display name"
              aria-label="Display name"
            />
            <button type="submit" className="btn btn-ghost !py-2.5 sm:w-auto" disabled={!name.trim() || name.trim() === user?.displayName}>
              Save name
            </button>
          </form>
          <p className="mt-2 text-[11px] text-[rgb(var(--faint))]">
            Characters use this name in conversation. Your username @{user?.username} stays the same.
          </p>
        </section>

        <section className="panel rounded-2xl p-5">
          <h2 className="text-sm font-semibold">Account</h2>
          <dl className="mt-3 grid gap-2 text-[12px]">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[rgb(var(--muted))]">Username</dt>
              <dd className="font-medium">@{user?.username}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[rgb(var(--muted))]">Joined</dt>
              <dd className="font-medium">
                {user?.createdAt
                  ? new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(
                      new Date(user.createdAt),
                    )
                  : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[rgb(var(--muted))]">Sync</dt>
              <dd className="text-right text-[11px] text-[rgb(var(--muted))]">
                Chats, bonds and settings live in Cloudflare D1 — sign in anywhere.
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/auth', { replace: true });
            }}
            className="btn btn-ghost mt-4 !text-xs"
          >
            <LogOut size={13} /> Sign out
          </button>
        </section>

        <p className="pb-8 text-center text-[10px] leading-relaxed text-[rgb(var(--faint))]">
          Yume stores character metadata from AniPersonaCaps and your conversations in your own Cloudflare account.
          <br />
          Characters are fictional. Be kind to the people behind the screen.
        </p>
      </div>
    </div>
  );
}
