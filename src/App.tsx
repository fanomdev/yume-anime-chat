import { useCallback, useEffect, useState } from 'react';
import { Menu, MoonStar, Settings as SettingsIcon } from 'lucide-react';
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import type { ConversationSummary } from '@shared/types';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Sidebar } from '@/components/Sidebar';
import { GradientBackground } from '@/components/GradientBackground';
import { AuthPage } from '@/pages/Auth';
import { HomePage } from '@/pages/Home';
import { ChatPage } from '@/pages/Chat';
import { SettingsPage } from '@/pages/Settings';

function Splash() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center">
      <div className="flex items-center gap-2.5 text-[rgb(var(--muted))]">
        <MoonStar size={18} className="animate-pulse-soft text-[rgb(var(--accent))]" />
        <span className="text-xs font-medium tracking-[0.2em] uppercase">Yume</span>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/auth" replace />;
  return children;
}

function useConversations(activeId: string | null) {
  const { user } = useAuth();
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const data = await api.get<{ items: ConversationSummary[] }>('/api/conversations');
      setItems(data.items);
    } catch {
      // Offline: keep the list we have.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load, activeId]);

  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, user]);

  return { items, loading, reload: load, setItems };
}

function ChatRoute() {
  const { id } = useParams();
  return <ChatPage key={id} />;
}

function Shell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeId = location.pathname.startsWith('/chat/')
    ? decodeURIComponent(location.pathname.split('/')[2] ?? '')
    : null;
  const { items, loading, reload, setItems } = useConversations(activeId);
  const isChat = Boolean(activeId);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const remove = async (id: string) => {
    if (!window.confirm('Delete this story? This cannot be undone.')) return;
    try {
      await api.del(`/api/conversations/${id}`);
      setItems((current) => current.filter((item) => item.id !== id));
      if (activeId === id) navigate('/', { replace: true });
      else void reload();
    } catch {
      // Keep the item if the server rejected the delete.
    }
  };

  const signOut = async () => {
    await logout();
    navigate('/auth', { replace: true });
  };

  if (!user) return null;

  const sidebar = (
    <Sidebar
      conversations={items}
      activeId={activeId}
      user={user}
      loading={loading}
      onNew={() => navigate('/')}
      onSelect={(id) => navigate(`/chat/${id}`)}
      onDelete={remove}
      onSettings={() => navigate('/settings')}
      onLogout={signOut}
      onClose={drawerOpen ? () => setDrawerOpen(false) : undefined}
    />
  );

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      <div className="hidden w-[272px] shrink-0 border-r border-[rgb(var(--border-soft))] lg:block">
        {sidebar}
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
          />
          <div className="relative z-10 h-full w-[282px] border-r border-[rgb(var(--border-soft))] shadow-2xl">
            {sidebar}
          </div>
        </div>
      ) : null}

      <main className="flex min-w-0 flex-1 flex-col">
        {!isChat ? (
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[rgb(var(--border-soft))] bg-[rgb(var(--bg-2)/0.6)] px-3 backdrop-blur-xl lg:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="btn btn-icon !h-9 !w-9"
              aria-label="Open menu"
            >
              <Menu size={17} />
            </button>
            <span className="flex items-center gap-2">
              <MoonStar size={14} className="text-[rgb(var(--accent))]" />
              <span className="font-display text-base font-semibold tracking-wide">Yume</span>
            </span>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="btn btn-icon !h-9 !w-9"
              aria-label="Settings"
            >
              <SettingsIcon size={16} />
            </button>
          </div>
        ) : null}

        <div className="min-h-0 flex-1">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function App() {
  return (
    <>
      <GradientBackground />
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route
          element={
            <RequireAuth>
              <Shell />
            </RequireAuth>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="/chat/:id" element={<ChatRoute />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
