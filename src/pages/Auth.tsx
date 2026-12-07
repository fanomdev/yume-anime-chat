import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Loader2, MoonStar, Sparkles } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type Mode = 'login' | 'register';

export function AuthPage() {
  const { user, loading, login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      if (mode === 'login') await login(username.trim(), password);
      else await register(username.trim(), password, displayName.trim() || undefined);
      navigate('/', { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
        setFields(caught.fields ?? {});
      } else {
        setError('Could not reach the server. Is the app running?');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-enter flex min-h-[100dvh] flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/" className="btn btn-icon !h-9 !w-9" aria-label="Back">
          <ArrowLeft size={17} />
        </Link>
        <div className="flex items-center gap-2">
          <MoonStar size={16} className="text-[rgb(var(--accent))]" />
          <span className="font-display text-lg font-semibold tracking-wide">Yume</span>
        </div>
        <span className="w-9" />
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[rgb(var(--accent-strong)/0.35)] bg-[rgb(var(--accent-strong)/0.14)] text-[rgb(var(--accent))]">
              <Sparkles size={20} />
            </span>
            <h1 className="mt-4 font-display text-3xl font-medium tracking-tight">
              {mode === 'login' ? 'Welcome back' : 'Begin your story'}
            </h1>
            <p className="mt-2 text-sm text-[rgb(var(--muted))]">
              {mode === 'login'
                ? 'Your characters and memories are waiting.'
                : 'One account keeps every chat in sync across your devices.'}
            </p>
          </div>

          <div className="panel rounded-2xl p-5 sm:p-6">
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[rgb(var(--border-soft))] bg-[rgb(var(--panel-2)/0.6)] p-1">
              {(['login', 'register'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setMode(value);
                    setError('');
                    setFields({});
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    mode === value
                      ? 'bg-[rgb(var(--accent-strong))] text-[rgb(var(--on-accent))]'
                      : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--text))]'
                  }`}
                >
                  {value === 'login' ? 'Sign in' : 'Create account'}
                </button>
              ))}
            </div>

            <form onSubmit={submit} className="space-y-3.5">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[rgb(var(--faint))]">
                  Username
                </span>
                <input
                  className="input"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="your_username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
                {fields.username ? <span className="mt-1 block text-[11px] text-rose-400">{fields.username}</span> : null}
              </label>

              {mode === 'register' ? (
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[rgb(var(--faint))]">
                    Display name <span className="normal-case tracking-normal text-[rgb(var(--faint))]">(optional)</span>
                  </span>
                  <input
                    className="input"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="What characters should call you"
                    autoComplete="nickname"
                    maxLength={40}
                  />
                </label>
              ) : null}

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.14em] text-[rgb(var(--faint))]">
                  Password
                </span>
                <span className="relative block">
                  <input
                    className="input pr-11"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[rgb(var(--faint))] hover:text-[rgb(var(--text))]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </span>
                {fields.password ? <span className="mt-1 block text-[11px] text-rose-400">{fields.password}</span> : null}
              </label>

              {error ? (
                <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
                  {error}
                </p>
              ) : null}

              <button type="submit" disabled={busy} className="btn btn-primary mt-1 w-full">
                {busy ? <Loader2 size={15} className="animate-spin" /> : null}
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-[rgb(var(--faint))]">
              {mode === 'login' ? (
                <>
                  New here?{' '}
                  <button type="button" onClick={() => setMode('register')} className="text-[rgb(var(--accent))] hover:underline">
                    Create an account
                  </button>
                </>
              ) : (
                <>Your username is public. Your password is hashed and never stored in plain text.</>
              )}
            </p>
          </div>

          <p className="mt-5 text-center text-[10px] text-[rgb(var(--faint))]">
            Signing in on another device? Use the same username and password — the story continues there.
          </p>
        </div>
      </main>
    </div>
  );
}
