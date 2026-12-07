import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, Bootstrap, Settings, User } from '@shared/types';
import { api } from '@/lib/api';

interface AuthContextValue {
  user: User | null;
  settings: Settings;
  config: { gemini: boolean };
  loading: boolean;
  login(username: string, password: string): Promise<void>;
  register(username: string, password: string, displayName?: string): Promise<void>;
  logout(): Promise<void>;
  saveSettings(patch: Partial<Settings>): Promise<void>;
  updateDisplayName(displayName: string): Promise<void>;
  refresh(): Promise<void>;
}

const FALLBACK_SETTINGS: Settings = {
  theme: 'dark',
  background: 'aurora',
  accent: 'violet',
  fontSize: 'medium',
  reducedMotion: false,
  streaming: true,
};

const AuthContext = createContext<AuthContextValue | null>(null);

function applyAppearance(settings: Settings) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.bg = settings.background;
  root.dataset.accent = settings.accent;
  root.dataset.font = settings.fontSize;
  root.classList.toggle('reduce-motion', settings.reducedMotion);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<Settings>(FALLBACK_SETTINGS);
  const [config, setConfig] = useState({ gemini: false });
  const [loading, setLoading] = useState(true);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    applyAppearance(settings);
  }, [settings]);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<Bootstrap>('/api/bootstrap');
      setUser(data.user);
      setSettings(data.settings ?? FALLBACK_SETTINGS);
      setConfig({ gemini: Boolean(data.config?.gemini) });
    } catch {
      // Offline: keep the current session state.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const data = await api.post<AuthResponse>('/api/auth/login', { username, password });
    setUser(data.user);
    setSettings(data.settings);
  }, []);

  const register = useCallback(async (username: string, password: string, displayName?: string) => {
    const data = await api.post<AuthResponse>('/api/auth/register', {
      username,
      password,
      ...(displayName ? { displayName } : {}),
    });
    setUser(data.user);
    setSettings(data.settings);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setUser(null);
      setSettings(FALLBACK_SETTINGS);
    }
  }, []);

  const saveSettings = useCallback(async (patch: Partial<Settings>) => {
    const previous = settingsRef.current;
    const optimistic = { ...previous, ...patch };
    setSettings(optimistic);
    try {
      const saved = await api.patch<Settings>('/api/settings', patch);
      setSettings(saved);
    } catch (error) {
      setSettings(previous);
      throw error;
    }
  }, []);

  const updateDisplayName = useCallback(async (displayName: string) => {
    const data = await api.patch<{ user: User }>('/api/profile', { displayName });
    setUser(data.user);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      settings,
      config,
      loading,
      login,
      register,
      logout,
      saveSettings,
      updateDisplayName,
      refresh,
    }),
    [user, settings, config, loading, login, register, logout, saveSettings, updateDisplayName, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
