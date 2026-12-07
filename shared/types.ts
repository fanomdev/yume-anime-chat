/** Domain types shared by the Worker API and the React client. */

export type Theme = 'dark' | 'light';
export type Background = 'aurora' | 'sunset' | 'forest' | 'midnight';
export type Accent = 'violet' | 'cyan' | 'rose' | 'amber';
export type FontSize = 'small' | 'medium' | 'large';
export type Mood =
  | 'calm'
  | 'happy'
  | 'shy'
  | 'excited'
  | 'sad'
  | 'angry'
  | 'playful'
  | 'proud'
  | 'curious';

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface Settings {
  theme: Theme;
  background: Background;
  accent: Accent;
  fontSize: FontSize;
  reducedMotion: boolean;
  streaming: boolean;
}

export interface Character {
  id: string;
  slug: string;
  name: string;
  universe: string;
  category: string;
  avatarUrl: string;
  tagline: string;
  description: string;
  personality: string[];
  appearance: string;
  speakingStyle: string;
  greeting: string;
  tags: string[];
  popularity: number;
  isOfficial: boolean;
  /** True for a private character added by a user, rather than shared source data. */
  isCustom?: boolean;
}

/** A character result returned by the free AniList GraphQL API. */
export interface AniListCandidate {
  id: number;
  name: string;
  universe: string;
  tagline: string;
  description: string;
  avatarUrl: string;
  imageUrl: string;
  tags: string[];
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  mood: Mood | null;
  action: string | null;
  clientId: string | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  characterId: string;
  title: string;
  lastMessage: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
  character: Character;
}

export interface Relationship {
  level: string;
  levelIndex: number;
  affinity: number;
  interactions: number;
  mood: Mood;
  nextLevelAt: number | null;
  progress: number;
  updatedAt: string;
}

export interface ConversationDetail {
  conversation: ConversationSummary;
  messages: Message[];
  relationship: Relationship;
  provider: string;
}

export interface Bootstrap {
  user: User | null;
  settings: Settings;
  config: { streaming: boolean; gemini: boolean };
}

export interface AuthResponse {
  user: User;
  settings: Settings;
}

export interface CharactersResponse {
  items: Character[];
  total: number;
  categories: string[];
}

export interface StreamDone {
  userMessage: Message;
  assistantMessage: Message;
  relationship: Relationship;
  suggestions: string[];
  provider: string;
}

export type StreamFrame =
  | { type: 'start'; data: { assistantId: string } }
  | { type: 'delta'; data: { text: string } }
  | { type: 'done'; data: StreamDone }
  | { type: 'error'; data: { error: string } };
