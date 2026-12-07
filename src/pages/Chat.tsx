import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Heart, Loader2, MessageSquarePlus, Sparkles, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ConversationDetail, Message, Relationship, StreamDone } from '@shared/types';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Avatar } from '@/components/Avatar';
import { Composer } from '@/components/Composer';
import { MessageBubble } from '@/components/MessageBubble';
import { RelationshipBar } from '@/components/RelationshipBar';
import { Thinking } from '@/components/Thinking';
import { cn, truncate } from '@/lib/utils';

function localMessage(partial: Partial<Message> & Pick<Message, 'id' | 'conversationId' | 'role' | 'content'>): Message {
  return {
    mood: null,
    action: null,
    clientId: null,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

export function ChatPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { config } = useAuth();

  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [levelUp, setLevelUp] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const generatingRef = useRef(false);
  const streamRef = useRef<{ abort(): void } | null>(null);
  const relationshipRef = useRef<Relationship | null>(null);
  const levelTimerRef = useRef<number | null>(null);

  relationshipRef.current = relationship;

  const fetchDetail = useCallback(async (): Promise<ConversationDetail | null> => {
    try {
      const data = await api.get<ConversationDetail>(`/api/conversations/${id}`);
      setDetail(data);
      setMessages(data.messages);
      setRelationship(data.relationship);
      return data;
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        navigate('/', { replace: true });
        return null;
      }
      if (caught instanceof ApiError && caught.status === 401) {
        navigate('/auth', { replace: true });
        return null;
      }
      setError(caught instanceof Error ? caught.message : 'Could not load this conversation.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    setLoading(true);
    setDetail(null);
    setMessages([]);
    setSuggestions([]);
    setError('');
    setLevelUp(null);
    void fetchDetail();
  }, [fetchDetail]);

  // Cross-device sync: poll the server while the tab is visible.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || generatingRef.current) return;
      void api
        .get<ConversationDetail>(`/api/conversations/${id}`)
        .then((data) => {
          if (generatingRef.current) return;
          setDetail(data);
          setMessages(data.messages);
          setRelationship(data.relationship);
        })
        .catch(() => undefined);
    }, 6000);

    const onVisible = () => {
      if (document.visibilityState === 'visible' && !generatingRef.current) void fetchDetail();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      streamRef.current?.abort();
      if (levelTimerRef.current) window.clearTimeout(levelTimerRef.current);
    };
  }, [id, fetchDetail]);

  useEffect(() => {
    if (!nearBottomRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: generating ? 'auto' : 'smooth', block: 'end' });
  }, [messages, generating]);

  const showLevelUp = (level: string) => {
    setLevelUp(level);
    if (levelTimerRef.current) window.clearTimeout(levelTimerRef.current);
    levelTimerRef.current = window.setTimeout(() => setLevelUp(null), 6000);
  };

  const send = useCallback(
    async (raw?: string) => {
      const content = (raw ?? input).trim();
      if (!content || generatingRef.current || !detail) return;

      const conversationId = detail.conversation.id;
      const clientId = crypto.randomUUID();
      const optimisticId = `local_user_${clientId}`;
      const pendingId = `local_ai_${clientId}`;
      const previousLevel = relationshipRef.current?.levelIndex ?? 1;

      const optimistic = localMessage({
        id: optimisticId,
        conversationId,
        role: 'user',
        content,
        clientId,
        action: /^\s*\*[^*]+\*/.test(content) ? content.replace(/^\s*\*([^*]+)\*.*$/s, '$1') : null,
      });
      const pending = localMessage({
        id: pendingId,
        conversationId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
      });

      setInput('');
      setError('');
      setSuggestions([]);
      nearBottomRef.current = true;
      setMessages((current) => [...current, optimistic, pending]);
      setGenerating(true);
      generatingRef.current = true;

      const handle = api.stream(`/api/conversations/${conversationId}/stream`, { content, clientId }, {
        onDelta: (chunk) => {
          setMessages((current) =>
            current.map((message) =>
              message.id === pendingId ? { ...message, content: message.content + chunk } : message,
            ),
          );
        },
        onDone: (data: StreamDone) => {
          setMessages((current) => {
            const next: Message[] = [];
            for (const message of current) {
              if (message.id === optimisticId) next.push(data.userMessage);
              else if (message.id === pendingId) next.push(data.assistantMessage);
              else next.push(message);
            }
            return next;
          });
          setRelationship(data.relationship);
          setSuggestions(data.suggestions ?? []);
          setDetail((current) =>
            current
              ? {
                  ...current,
                  relationship: data.relationship,
                  conversation: {
                    ...current.conversation,
                    lastMessage: data.assistantMessage.content,
                    messageCount: current.conversation.messageCount + 2,
                    updatedAt: data.assistantMessage.createdAt,
                  },
                }
              : current,
          );
          if (data.relationship.levelIndex > previousLevel) {
            showLevelUp(data.relationship.level);
          }
          setGenerating(false);
          generatingRef.current = false;
          streamRef.current = null;
        },
        onError: (message) => {
          setError(message);
          setGenerating(false);
          generatingRef.current = false;
          streamRef.current = null;
          setMessages((current) => current.filter((entry) => entry.id !== pendingId || entry.content.trim().length > 0));
          window.setTimeout(() => {
            if (!generatingRef.current) void fetchDetail();
          }, 700);
        },
      });

      streamRef.current = handle;
    },
    [detail, fetchDetail, input],
  );

  const stop = () => {
    streamRef.current?.abort();
    streamRef.current = null;
    setGenerating(false);
    generatingRef.current = false;
    window.setTimeout(() => {
      if (!generatingRef.current) void fetchDetail();
    }, 600);
  };

  const remove = async () => {
    if (!detail) return;
    if (!window.confirm(`Delete your story with ${detail.conversation.character.name}? This cannot be undone.`)) {
      return;
    }
    try {
      await api.del(`/api/conversations/${detail.conversation.id}`);
      navigate('/', { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete this conversation.');
    }
  };

  const startOver = async () => {
    if (!detail || generating) return;
    if (
      !window.confirm(
        `Start a new story with ${detail.conversation.character.name}? Your current chat stays in your history.`,
      )
    ) {
      return;
    }
    try {
      const created = await api.post<{ id: string }>('/api/conversations', {
        characterId: detail.conversation.characterId,
        new: true,
      });
      navigate(`/chat/${created.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start a new story.');
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 size={20} className="animate-spin text-[rgb(var(--accent))]" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-medium">This story could not be opened.</p>
        <Link to="/" className="btn btn-ghost !text-xs">
          Back to characters
        </Link>
      </div>
    );
  }

  const character = detail.conversation.character;
  const isDemo = !config.gemini || detail.provider === 'local';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-[rgb(var(--border-soft))] bg-[rgb(var(--bg-2)/0.66)] px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2.5">
          <Link to="/" className="btn btn-icon !h-9 !w-9 shrink-0" aria-label="Back to characters">
            <ArrowLeft size={17} />
          </Link>
          <Avatar src={character.avatarUrl} name={character.name} size={42} rounded="rounded-full" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-[17px] font-semibold leading-tight">{character.name}</h1>
              {isDemo ? (
                <span
                  className="chip !cursor-default !border-amber-400/25 !bg-amber-400/10 !py-[1px] !text-[9px] !text-amber-200"
                  title="Add GEMINI_API_KEY to .dev.vars for full Gemini replies."
                >
                  demo
                </span>
              ) : (
                <span className="hidden items-center gap-1 text-[9px] text-[rgb(var(--faint))] sm:inline-flex">
                  <Sparkles size={9} /> {detail.provider}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-[rgb(var(--muted))]">
              {character.universe || 'Original story'}
              {character.tagline ? ` · ${truncate(character.tagline, 56)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void startOver()}
            className="btn btn-icon !h-9 !w-9 shrink-0"
            title="Start a new story with them"
            aria-label="Start a new story"
          >
            <MessageSquarePlus size={15} />
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            className="btn btn-icon !h-9 !w-9 shrink-0"
            title="Delete conversation"
            aria-label="Delete conversation"
          >
            <Trash2 size={15} />
          </button>
        </div>

        <div className="mx-auto mt-2 flex w-full max-w-3xl items-center justify-between gap-2 pl-11">
          {relationship ? (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <RelationshipBar relationship={relationship} compact />
            </div>
          ) : null}
        </div>
      </header>

      {levelUp ? (
        <div className="border-b border-[rgb(var(--accent-strong)/0.25)] bg-[rgb(var(--accent-strong)/0.12)] px-4 py-2 text-center text-[11px] font-medium text-[rgb(var(--text))]">
          <Heart size={11} className="mr-1.5 inline text-[rgb(var(--ai-edge))]" fill="currentColor" />
          Your bond deepened — you are now <strong>{levelUp}</strong>.
        </div>
      ) : null}

      <div
        ref={listRef}
        onScroll={() => {
          const element = listRef.current;
          if (!element) return;
          nearBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 140;
        }}
        className="scroll-slim min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6"
      >
        <div className="mx-auto w-full max-w-3xl space-y-5">
          {messages.length <= 1 ? (
            <div className="mx-auto mb-2 max-w-md rounded-xl border border-dashed border-[rgb(var(--border))] px-4 py-3 text-center">
              <p className="text-[11px] text-[rgb(var(--muted))]">
                You've just met. {character.name} starts as a <strong>Stranger</strong> — what you say shapes the bond.
              </p>
            </div>
          ) : null}

          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              character={character}
              streaming={generating && message.role === 'assistant' && message.id.startsWith('local_ai_')}
            />
          ))}

          {generating && !messages.some((message) => message.role === 'assistant' && message.id.startsWith('local_ai_') && message.content) ? (
            <div className="flex items-center gap-2 pl-1">
              <Thinking label={`${character.name} is working...`} />
            </div>
          ) : null}

          <div ref={bottomRef} className="h-1" />
        </div>
      </div>

      {error ? (
        <div className="mx-auto flex w-full max-w-3xl items-start gap-2 px-4 pt-2 text-[11px] text-rose-300">
          <AlertCircle size={13} className="mt-[1px] shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="text-[rgb(var(--muted))] underline">
            dismiss
          </button>
        </div>
      ) : null}

      {suggestions.length > 0 && !generating ? (
        <div className="no-scrollbar mx-auto flex w-full max-w-3xl gap-1.5 overflow-x-auto px-3 pt-2 sm:px-5">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void send(suggestion)}
              className={cn('chip shrink-0 !bg-[rgb(var(--panel-2)/0.9)] !text-[11px]')}
              title="Send this reply"
            >
              {truncate(suggestion, 48)}
            </button>
          ))}
        </div>
      ) : null}

      <Composer
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        onStop={stop}
        generating={generating}
        characterName={character.name}
      />
    </div>
  );
}
