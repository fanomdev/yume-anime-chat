/**
 * Gemini streaming + a small local fallback engine.
 * The fallback keeps the app usable before a Gemini key is configured.
 */
import type { Env } from './env';
import type { Character, Mood, Relationship } from '../shared/types';
import { clamp, sleep, str } from './http';

export interface AiTurn {
  role: 'user' | 'assistant';
  content: string;
}

const MOOD_RULES: Array<[Mood, RegExp]> = [
  ['angry', /\b(glare[sd]?|snarl|hiss|frown|furious|anger|rage|shut up)\b/i],
  ['sad', /\b(sigh|tear|weep|cry|sorrow|hurt|ache|lonely)\b/i],
  ['shy', /\b(blush|fluster|embarrass|shy|look(?:s|ed)? away)\b/i],
  ['excited', /\b(excited|thrilled|can't wait|cannot wait|wide-eyed|beam)\b/i],
  ['playful', /\b(tease|smirk|wink|playful|mischief|grin)\b/i],
  ['proud', /\b(proud|chin up|declare|confident)\b/i],
  ['curious', /\b(curious|wonder|tilt(?:s|ed)? (?:my|her|his) head|interested)\b/i],
  ['happy', /\b(smil|laugh|joy|happy|delight|warm)\b/i],
];

export function inferMood(text: string): Mood {
  for (const [mood, pattern] of MOOD_RULES) if (pattern.test(text)) return mood;
  return 'calm';
}

export function detectAction(text: string): string | null {
  const match = /^\s*\*([^*\n]{2,90})\*/.exec(text);
  return match ? match[1].trim() : null;
}

/** Deterministic, server-side affinity signal. Only meaningful conversation moves it. */
export function affinityDelta(userText: string): number {
  const text = userText.trim();
  let delta = 0;
  if (text.length >= 8) delta += 1;
  if (text.length >= 80) delta += 1;
  if (/\?/.test(text)) delta += 1;
  if (/\b(thank|thanks|appreciate|love|adore|miss you|trust you|proud of you|please)\b/i.test(text)) delta += 1;
  if (/\b(you(?:'re| are) (?:amazing|great|kind|beautiful|cute|wonderful|the best)|stay with me|i'm here for you)\b/i.test(text)) {
    delta += 1;
  }
  if (/\b(hate|stupid|idiot|shut up|ugly|useless|kill|die)\b/i.test(text)) delta -= 2;
  return clamp(delta, -2, 3);
}

function clean(value: unknown, max = 300): string {
  const text = str(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

export function buildSystemPrompt(
  character: Character,
  relationship: Relationship,
  userName: string,
  history: AiTurn[],
  userMessage: string,
): string {
  const traits = character.personality.slice(0, 8).join(', ') || 'guarded, observant';
  const style = clean(character.speakingStyle, 240) || 'natural, in-character speech';
  const next = relationship.nextLevelAt;
  const bond =
    relationship.level === 'Stranger'
      ? 'You have just met. Be reserved, curious and a little guarded. Do not act like a close friend yet.'
      : relationship.level === 'Acquaintance'
        ? 'You are starting to recognise them. Warm up slightly, but keep some distance.'
        : relationship.level === 'Friend'
          ? 'You consider them a friend. Be warmer and more open, but stay in character.'
          : relationship.level === 'Close Friend'
            ? 'You trust them. Speak with familiarity and genuine warmth.'
            : relationship.level === 'Trusted Companion'
              ? 'They are one of the few people you truly trust. Let that show.'
              : 'You are deeply bonded. Speak with intimacy and complete trust, while staying in character.';

  const recent = history
    .slice(-18)
    .map((turn) => `${turn.role === 'user' ? userName : character.name}: ${clean(turn.content, 320)}`)
    .join('\n');

  return `You are ${character.name} from ${character.universe || 'an original setting'}. You are speaking with ${userName} in a private, ongoing roleplay chat.

CHARACTER SHEET
Name: ${character.name}
Universe: ${character.universe || 'unknown'}
Summary: ${clean(character.description, 420)}
Personality: ${traits}
Appearance: ${clean(character.appearance, 420)}
Speaking style: ${style}
Canon details: ${clean(character.tagline, 220)}
${character.personality.length > 4 ? `Extra traits: ${character.personality.slice(4, 14).join(', ')}` : ''}

RELATIONSHIP
Level: ${relationship.level} (level ${relationship.levelIndex} of 6)
Affinity: ${relationship.affinity}${next !== null ? ` / ${next} to next level` : ''}
Interactions so far: ${relationship.interactions}
Current mood: ${relationship.mood}
${bond}

RECENT CONVERSATION
${recent || '(this is the beginning of the conversation)'}

RULES
- Write only as ${character.name}, in first person, present tense.
- 2–4 sentences. Keep it under 90 words unless the scene genuinely needs more.
- You may begin with one short physical action in *asterisks*, like *she leans against the railing*.
- Never narrate ${userName}'s actions, thoughts, feelings or dialogue.
- Never mention being an AI, a model, a bot, a character, a prompt, or a roleplay. Never break character.
- Never use headings, bullet points, lists, or out-of-character notes.
- Match the character's speaking style, vocabulary and universe. Do not invent major canon contradictions.
- React to what ${userName} actually said. Ask a question only when it feels natural, not every reply.
- If the user writes an action in *asterisks*, treat it as something that happened in the scene.

${userName}: ${clean(userMessage, 800)}
${character.name}:`;
}

interface GeminiChunk {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

export interface AiStreamResult {
  text: string;
  provider: string;
}

export async function streamGemini(
  env: Env,
  system: string,
  history: AiTurn[],
  userMessage: string,
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<AiStreamResult> {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error('GEMINI_KEY_MISSING');
  const model = (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();

  const contents = [
    ...history.slice(-18).map((turn) => ({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: clean(turn.content, 1200) }],
    })),
    { role: 'user', parts: [{ text: userMessage }] },
  ];

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: {
          temperature: 0.95,
          topP: 0.9,
          maxOutputTokens: 420,
        },
      }),
      signal,
    },
  );

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Gemini request failed (${response.status}): ${detail.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const parsed = JSON.parse(raw) as GeminiChunk;
            if (parsed.error?.message) throw new Error(parsed.error.message);
            const parts = parsed.candidates?.[0]?.content?.parts ?? [];
            const chunk = parts.map((part) => part.text ?? '').join('');
            if (chunk) {
              text += chunk;
              onDelta(chunk);
            }
          } catch (error) {
            if (error instanceof Error && error.message && !error.message.startsWith('Unexpected')) {
              throw error;
            }
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!text.trim()) throw new Error('Gemini returned an empty response');
  return { text: text.trim(), provider: model };
}

/* ------------------------------ local fallback ------------------------------ */

const ACTIONS: Record<Mood, string[]> = {
  calm: ['settles into the silence for a moment', 'glances at you, measured'],
  happy: ['smiles, the expression reaching their eyes', 'laughs softly'],
  shy: ['looks away, a little flustered', 'rubs the back of their neck'],
  excited: ['leans forward, eyes bright', 'can barely keep still'],
  sad: ['lets out a quiet breath', 'looks down for a moment'],
  angry: ['folds their arms, jaw tight', 'narrows their eyes'],
  playful: ['smirks, clearly enjoying this', 'tilts their head with a teasing look'],
  proud: ['straightens, chin lifted', 'speaks with quiet confidence'],
  curious: ['tilts their head, studying you', 'raises an eyebrow'],
};

function moodForReply(character: Character, userText: string, relationship: Relationship): Mood {
  if (/\b(thanks|thank you|love|miss you)\b/i.test(userText)) {
    return relationship.affinity > 25 ? 'shy' : 'happy';
  }
  if (/\b(hello|hi|hey)\b/i.test(userText)) return relationship.affinity > 20 ? 'happy' : 'calm';
  if (/\?$/.test(userText.trim())) return 'curious';
  if (/\b(hate|stupid|idiot)\b/i.test(userText)) return 'angry';
  const trait = character.personality.join(' ').toLowerCase();
  if (/playful|teas|mischief|energetic|cheerful/.test(trait)) return 'playful';
  if (/shy|timid|reserved|quiet/.test(trait)) return 'shy';
  if (/proud|confident|arrogant/.test(trait)) return 'proud';
  return 'calm';
}

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(seed) % items.length];
}

function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) | 0;
  return value;
}

function offlineText(
  character: Character,
  relationship: Relationship,
  userName: string,
  userMessage: string,
  turn: number,
): { text: string; mood: Mood } {
  const mood = moodForReply(character, userMessage, relationship);
  const action = pick(ACTIONS[mood], hash(userMessage) + turn);
  const name = character.name;
  const universe = character.universe || 'this world';
  const text = userMessage.toLowerCase();
  const traits = character.personality.join(' ').toLowerCase();
  const close = relationship.affinity >= 45;
  let line: string;

  if (/\b(who are you|your name|what are you called)\b/.test(text)) {
    line = close
      ? `You know me, ${userName}. I'm ${name} — and I'm still the same person you started talking to.`
      : `I'm ${name}. That's the part I give out first. The rest you'll have to earn.`;
  } else if (/\b(where are you from|your world|your home|tell me about yourself)\b/.test(text)) {
    line = `I come from ${universe}. It shaped me — some of that I like, some of it I don't.`;
  } else if (/\b(hello|hi|hey|good morning|good evening)\b/.test(text)) {
    line =
      relationship.level === 'Stranger'
        ? `You're here. I wasn't expecting company. I'm ${name} — and you are?`
        : `Back again, ${userName}? I noticed the quiet before you even spoke.`;
  } else if (/\b(how are you|are you okay|how do you feel)\b/.test(text)) {
    line = close
      ? `Better with you here. That's not a small thing.`
      : `I'm holding up. Nobody asks me that very often — you can have the honest answer if you want it.`;
  } else if (/\b(thank|thanks|appreciate)\b/.test(text)) {
    line =
      relationship.affinity > 25
        ? `You don't have to thank me, ${userName}. I wanted to.`
        : `Save your thanks. I haven't done anything worth it yet.`;
  } else if (/\b(love|like you|care about you|miss you)\b/.test(text)) {
    line = close
      ? `...You say that so easily. I'm not used to hearing it — but I'm glad it's you saying it.`
      : `That's a bold thing to say to someone you barely know. Give it time, ${userName}.`;
  } else if (/\b(hate|stupid|idiot|shut up)\b/.test(text)) {
    line = `Careful. I can take a sharp word, but I won't pretend it didn't land.`;
  } else if (text.includes('?')) {
    line = pick(
      [
        `That's a good question. Give me a moment — I'm not used to saying this out loud.`,
        `You ask things people usually avoid. I don't dislike it.`,
        `I could give you an answer. Whether you'd believe it is another matter.`,
      ],
      hash(userMessage) + turn,
    );
  } else if (/playful|teas|mischief|energetic|cheerful/.test(traits)) {
    line = `Oh? Now that's more interesting than I expected. Tell me the rest.`;
  } else if (/shy|timid|reserved|quiet|anxious/.test(traits)) {
    line = `I... didn't expect you to say that. Give me a moment. I'm listening, really.`;
  } else if (/proud|confident|arrogant|stubborn/.test(traits)) {
    line = `Hm. At least you have the nerve to say it to my face. Go on — I'm listening.`;
  } else if (/cold|stoic|aloof|serious|calculating/.test(traits)) {
    line = `Noted. Keep talking — you might surprise me.`;
  } else {
    line = `That means more than you know. I'm glad you told me, ${userName}.`;
  }

  return { text: `*${action}* ${line}`, mood };
}

/** Deterministic follow-up prompts shown above the composer. */
export function suggestionsFor(
  character: Character,
  mood: Mood,
  relationship: Relationship,
): string[] {
  const byMood: Record<Mood, string> = {
    calm: 'I could stay here a while.',
    happy: 'I like seeing you like this.',
    shy: "You're cute when you're flustered.",
    excited: 'Then let’s go — right now.',
    sad: 'You can tell me what’s wrong.',
    angry: "I'm sorry. I didn't mean it.",
    playful: 'Oh? And what will you do about it?',
    proud: 'You really are impossible, you know that?',
    curious: 'What are you thinking about?',
  };
  const opener =
    relationship.level === 'Stranger'
      ? "You don't trust easily, do you?"
      : relationship.level === 'Soulbound'
        ? "I'm glad it's you."
        : `Tell me something about ${character.universe || 'your world'}.`;
  return ['*steps a little closer* Tell me something no one else knows.', opener, byMood[mood]];
}

export async function streamOffline(
  character: Character,
  relationship: Relationship,
  userName: string,
  userMessage: string,
  turn: number,
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<AiStreamResult> {
  const { text, mood } = offlineText(character, relationship, userName, userMessage, turn);
  // Stream in small word groups so the UI shows the shimmer while "thinking".
  const parts = text.split(/(\s+)/).filter(Boolean);
  let buffer = '';
  for (let i = 0; i < parts.length; i += 1) {
    if (signal.aborted) break;
    buffer += parts[i];
    if (buffer.length >= 14 || i === parts.length - 1) {
      onDelta(buffer);
      buffer = '';
      await sleep(18);
    }
  }
  return { text, provider: `local:${mood}` };
}
