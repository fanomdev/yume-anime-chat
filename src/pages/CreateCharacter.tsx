import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Loader2, Search, Sparkles } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { AniListCandidate, Character, ConversationSummary } from '@shared/types';
import { api } from '@/lib/api';
import { Avatar } from '@/components/Avatar';

interface FormState {
  name: string;
  universe: string;
  category: string;
  tagline: string;
  description: string;
  personality: string;
  appearance: string;
  speakingStyle: string;
  greeting: string;
  avatarUrl: string;
}

const EMPTY: FormState = {
  name: '',
  universe: 'Original',
  category: 'Custom',
  tagline: '',
  description: '',
  personality: '',
  appearance: '',
  speakingStyle: 'natural, in-character speech',
  greeting: '',
  avatarUrl: '',
};

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-[rgb(var(--faint))]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[10px] text-[rgb(var(--muted))]">{hint}</span> : null}
    </label>
  );
}

export function CreateCharacterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [anilistQuery, setAnilistQuery] = useState('');
  const [results, setResults] = useState<AniListCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof FormState, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const searchAniList = async () => {
    if (!anilistQuery.trim()) return;
    setSearching(true);
    setError('');
    try {
      const data = await api.get<{ items: AniListCandidate[] }>(`/api/anilist/search?q=${encodeURIComponent(anilistQuery.trim())}`);
      setResults(data.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'AniList search failed.');
    } finally {
      setSearching(false);
    }
  };

  const applyCandidate = (candidate: AniListCandidate) => {
    setForm((current) => ({
      ...current,
      name: candidate.name,
      universe: candidate.universe || 'Original',
      category: 'Anime',
      tagline: candidate.tagline,
      description: candidate.description,
      avatarUrl: candidate.imageUrl || candidate.avatarUrl || '',
      greeting: `*meets your eyes, unhurried* I'm ${candidate.name}. You're welcome to stay a while.`,
      speakingStyle: 'natural, in-character speech; match canon vocabulary and temperament',
    }));
    setResults([]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    setError('');
    try {
      const created = await api.post<Character>('/api/characters', {
        ...form,
        personality: form.personality.split(',').map((trait) => trait.trim()).filter(Boolean),
      });
      const conversation = await api.post<ConversationSummary>('/api/conversations', { characterId: created.id, new: true });
      navigate(`/chat/${conversation.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create character.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="scroll-slim h-full overflow-y-auto px-4 py-6 sm:px-7">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex items-center gap-3">
          <Link to="/" className="btn btn-icon !h-9 !w-9" aria-label="Back to characters"><ArrowLeft size={16} /></Link>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[rgb(var(--faint))]">Your character</p>
            <h1 className="font-display text-2xl">Add someone new</h1>
          </div>
        </div>

        <section className="panel mb-4 rounded-2xl p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Sparkles size={15} className="text-[rgb(var(--accent))]" /> Find from AniList</h2>
          <p className="mt-1 text-[11px] text-[rgb(var(--muted))]">Search AniList to prefill name, artwork, bio, source anime, and profile. Edit anything before saving.</p>
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[rgb(var(--faint))]" />
              <input
                value={anilistQuery}
                onChange={(event) => setAnilistQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchAniList(); } }}
                placeholder="Character name…"
                className="input !py-2.5 pl-9 !text-xs"
                aria-label="Search AniList"
              />
            </div>
            <button type="button" onClick={() => void searchAniList()} disabled={searching || !anilistQuery.trim()} className="btn btn-ghost !px-4 !py-2 !text-xs">
              {searching ? <Loader2 size={13} className="animate-spin" /> : 'Search'}
            </button>
          </div>

          {results.length ? (
            <div className="mt-3 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
              {results.map((candidate) => (
                <button key={candidate.id} type="button" onClick={() => applyCandidate(candidate)} className="flex items-start gap-3 rounded-xl border border-[rgb(var(--border))] bg-[rgb(var(--panel-2)/0.7)] p-2.5 text-left hover:bg-[rgb(var(--panel-3))]">
                  <Avatar src={candidate.imageUrl || candidate.avatarUrl} name={candidate.name} size={42} rounded="rounded-lg" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium">{candidate.name}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-[rgb(var(--muted))]">{candidate.universe}</span>
                    <span className="mt-1 line-clamp-2 block text-[10px] leading-relaxed text-[rgb(var(--faint))]">{candidate.tagline}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <form onSubmit={submit} className="panel space-y-4 rounded-2xl p-4 sm:p-5">
          <h2 className="text-sm font-semibold">Character details</h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input required maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} className="input !text-xs" placeholder="Character name" /></Field>
            <Field label="Source / universe"><input maxLength={120} value={form.universe} onChange={(e) => set('universe', e.target.value)} className="input !text-xs" placeholder="Original" /></Field>
            <Field label="Category"><input maxLength={32} value={form.category} onChange={(e) => set('category', e.target.value)} className="input !text-xs" placeholder="Custom" /></Field>
            <Field label="Tagline"><input maxLength={180} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} className="input !text-xs" placeholder="One-line introduction" /></Field>
          </div>

          <Field label="Bio / description" hint="Canon facts, relationships, setting, role, boundaries, or anything you want the AI to remember.">
            <textarea maxLength={1200} rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} className="input !text-xs" placeholder="Who are they? What drives them?" />
          </Field>
          <Field label="Personality traits" hint="Comma-separated, e.g. kind, sarcastic, protective, curious.">
            <input maxLength={500} value={form.personality} onChange={(e) => set('personality', e.target.value)} className="input !text-xs" placeholder="kind, brave, teasing" />
          </Field>
          <Field label="Appearance"><textarea maxLength={800} rows={3} value={form.appearance} onChange={(e) => set('appearance', e.target.value)} className="input !text-xs" placeholder="Hair, outfit, species, age, expression…" /></Field>
          <Field label="Speaking style"><input maxLength={300} value={form.speakingStyle} onChange={(e) => set('speakingStyle', e.target.value)} className="input !text-xs" /></Field>
          <Field label="Opening greeting"><input maxLength={300} value={form.greeting} onChange={(e) => set('greeting', e.target.value)} className="input !text-xs" placeholder="*smiles* Hello!" /></Field>
          <Field label="Avatar URL" hint="Public HTTPS image URL. Leave blank for generated artwork."><input maxLength={500} value={form.avatarUrl} onChange={(e) => set('avatarUrl', e.target.value)} className="input !text-xs" placeholder="https://…" /></Field>

          {error ? <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p> : null}
          <button type="submit" disabled={saving || !form.name.trim()} className="btn btn-primary w-full">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Create + start chatting
          </button>
        </form>
      </div>
    </div>
  );
}
