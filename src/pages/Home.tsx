import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Search, Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { Character, CharactersResponse, ConversationSummary } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CharacterCard } from '@/components/CharacterCard';
import { Thinking } from '@/components/Thinking';

export function HomePage() {
  const { user, config } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<Character[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Character | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 260);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '60' });
      if (debounced) params.set('q', debounced);
      if (category !== 'All') params.set('category', category);
      const data = await api.get<CharactersResponse>(`/api/characters?${params.toString()}`);
      setItems(data.items);
      setTotal(data.total);
      if (!debounced) setCategories(data.categories);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load characters.');
    } finally {
      setLoading(false);
    }
  }, [debounced, category]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (character: Character) => {
    if (busyId) return;
    if (!user) {
      setPreview(character);
      return;
    }
    setBusyId(character.id);
    setError('');
    try {
      const conversation = await api.post<ConversationSummary>('/api/conversations', {
        characterId: character.id,
      });
      navigate(`/chat/${conversation.id}`);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) navigate('/auth');
      else setError(caught instanceof Error ? caught.message : 'Could not start the chat.');
    } finally {
      setBusyId(null);
    }
  };

  const chips = ['All', ...categories];

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-[rgb(var(--border-soft))] bg-[rgb(var(--bg-2)/0.55)] px-4 pb-3 pt-4 backdrop-blur-xl sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[rgb(var(--faint))]">Discover</p>
            <h1 className="mt-1 font-display text-2xl font-medium tracking-tight sm:text-3xl">
              Who do you want to meet?
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <button type="button" onClick={() => navigate('/create-character')} className="btn btn-ghost !px-3 !py-2 !text-[11px]">
                <Plus size={13} /> Add character
              </button>
            ) : (
              <button type="button" onClick={() => navigate('/auth')} className="btn btn-primary !px-3 !py-2 !text-[11px]">
                Sign in
              </button>
            )}
            {!config.gemini ? (
              <span
                className="chip !cursor-default !border-amber-400/25 !bg-amber-400/10 !text-[10px] !text-amber-200"
                title="Add GEMINI_API_KEY to .dev.vars to enable Gemini replies. The local engine is active until then."
              >
                <Sparkles size={10} /> demo engine
              </span>
            ) : (
              <span className="chip !cursor-default !border-[rgb(var(--accent-strong)/0.3)] !text-[10px]">
                <Sparkles size={10} /> Gemini connected
              </span>
            )}
            {loading ? (
              <Thinking label="Working..." size={16} />
            ) : (
              <span className="hidden text-[11px] text-[rgb(var(--faint))] sm:block">{total} characters</span>
            )}
          </div>
        </div>

        <div className="relative mt-4">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[rgb(var(--faint))]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, anime or personality…"
            className="input !rounded-xl !py-2.5 pl-10 pr-10"
            aria-label="Search characters"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[rgb(var(--faint))] hover:text-[rgb(var(--text))]"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>

        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
          {chips.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setCategory(value)}
              className="chip"
              data-active={category === value}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-slim flex-1 overflow-y-auto px-4 py-5 sm:px-7">
        {error ? (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            <span>{error}</span>
            <button type="button" onClick={() => void load()} className="btn btn-ghost !py-1.5 !text-[11px]">
              Retry
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, index) => (
              <div key={index} className="overflow-hidden rounded-2xl border border-[rgb(var(--border-soft))]">
                <div className="aspect-[3/4] animate-pulse bg-[rgb(var(--panel-2))]" />
                <div className="space-y-2 p-3">
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-[rgb(var(--panel-3))]" />
                  <div className="h-2 w-full animate-pulse rounded bg-[rgb(var(--panel-3))]" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mx-auto mt-16 max-w-sm text-center">
            <p className="text-sm font-medium">No one by that description</p>
            <p className="mt-1 text-xs leading-relaxed text-[rgb(var(--muted))]">
              Try another name, anime, or personality trait — or clear the filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('All');
              }}
              className="btn btn-ghost mt-4 !py-2 !text-xs"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {items.map((character) => (
              <div key={character.id} className="relative">
                <CharacterCard character={character} onOpen={open} busy={busyId === character.id} />
                {busyId === character.id ? (
                  <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/45 backdrop-blur-sm">
                    <Loader2 size={22} className="animate-spin text-white" />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {!user && preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button type="button" aria-label="Close preview" className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => setPreview(null)} />
          <div className="panel relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-5">
            <button type="button" onClick={() => setPreview(null)} className="absolute right-3 top-3 rounded-lg p-1.5 text-[rgb(var(--muted))] hover:bg-[rgb(var(--panel-3))]" aria-label="Close">
              <X size={16} />
            </button>
            <div className="flex gap-4">
              {preview.avatarUrl ? (
                <img src={preview.avatarUrl} alt="" className="h-24 w-20 shrink-0 rounded-xl object-cover object-top" />
              ) : null}
              <div className="min-w-0 pr-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[rgb(var(--faint))]">Guest preview</p>
                <h2 className="mt-1 font-display text-xl">{preview.name}</h2>
                <p className="mt-1 text-xs text-[rgb(var(--muted))]">{preview.universe}</p>
                {preview.tagline ? <p className="mt-2 text-xs leading-relaxed">{preview.tagline}</p> : null}
              </div>
            </div>
            {preview.description ? <p className="mt-4 max-h-44 overflow-y-auto text-xs leading-relaxed text-[rgb(var(--muted))]">{preview.description}</p> : null}
            {preview.personality.length ? (
              <div className="mt-4 flex flex-wrap gap-1.5">{preview.personality.slice(0, 12).map((trait) => <span key={trait} className="chip !cursor-default !text-[10px]">{trait}</span>)}</div>
            ) : null}
            {preview.greeting ? <p className="mt-4 rounded-xl bg-[rgb(var(--panel-2))] p-3 text-xs italic leading-relaxed">{preview.greeting}</p> : null}
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <button type="button" onClick={() => navigate('/auth')} className="btn btn-primary !text-xs">Sign in to chat</button>
              <button type="button" onClick={() => { setPreview(null); }} className="btn btn-ghost !text-xs">Keep browsing</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
