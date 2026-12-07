/** Small, read-only AniList GraphQL client for user-initiated character imports. */
import type { AniListCandidate } from '../shared/types';

const ANILIST_URL = 'https://graphql.anilist.co';
const ANILIST_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ANILIST_CACHE = new Map<string, { expiresAt: number; items: AniListCandidate[] }>();

const SEARCH_QUERY = `
  query ($search: String!) {
    Page(page: 1, perPage: 12) {
      characters(search: $search) {
        id
        name { full userPreferred native }
        image { large medium }
        description(asHtml: false)
        siteUrl
        media(perPage: 1) { nodes { title { romaji english } } }
      }
    }
  }
`;

interface AniListNode {
  id: number;
  name?: { full?: string | null; userPreferred?: string | null; native?: string | null };
  image?: { large?: string | null; medium?: string | null };
  description?: string | null;
  siteUrl?: string | null;
  media?: { nodes?: Array<{ title?: { romaji?: string | null; english?: string | null } }> };
}

function cleanDescription(input: string | null | undefined): string {
  let text = String(input || '');
  // AniList marks spoilers ~!...!~; don't import spoilers or markup into a profile.
  text = text.replace(/~!.*?!~/gs, '');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/[_*`~]+/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  return text.slice(0, 1200);
}

function sentenceSummary(text: string, fallback: string): string {
  const match = text.match(/(.{20,}?[.!?])(?:\s|$)/);
  let value = match ? match[1] : text;
  if (!value) value = fallback;
  if (value.length > 180) value = `${value.slice(0, 179).replace(/\s+\S*$/, '')}…`;
  return value;
}

function titleCaseName(raw: string): string {
  // AniList often returns family name first ("Luffy Monkey"). Let users correct
  // reversal in the form; prefer an explicitly user-preferred name when present.
  return raw.trim();
}

export async function searchAniList(query: string): Promise<AniListCandidate[]> {
  const trimmed = query.trim().slice(0, 120);
  if (!trimmed) return [];
  const cacheKey = trimmed.toLowerCase().replace(/\s+/g, ' ');
  const cached = ANILIST_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  try {
    response = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: SEARCH_QUERY, variables: { search: trimmed } }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 429) {
    // Retry once after AniList's short rate-limit window; don't hammer it.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    response = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query: SEARCH_QUERY, variables: { search: trimmed } }),
    });
  }

  const payload = (await response.json().catch(() => null)) as
    | { data?: { Page?: { characters?: AniListNode[] } }; errors?: Array<{ message?: string }> }
    | null;
  if (!response.ok || payload?.errors?.length) {
    const message = payload?.errors?.[0]?.message || `AniList request failed (${response.status})`;
    throw new Error(message.slice(0, 300));
  }

  const nodes = payload?.data?.Page?.characters ?? [];
  const items = nodes.slice(0, 12).map((node) => {
    const rawName = node.name?.userPreferred || node.name?.full || node.name?.native || trimmed;
    const name = titleCaseName(rawName);
    const description = cleanDescription(node.description);
    const title = node.media?.nodes?.[0]?.title?.english || node.media?.nodes?.[0]?.title?.romaji || 'Original';
    const imageUrl = node.image?.large || node.image?.medium || '';
    return {
      id: Number(node.id),
      name,
      universe: title,
      tagline: sentenceSummary(description, `${name} from ${title}.`),
      description,
      avatarUrl: imageUrl,
      imageUrl,
      tags: ['Custom', title, name].filter(Boolean),
    };
  });
  ANILIST_CACHE.set(cacheKey, { expiresAt: Date.now() + ANILIST_CACHE_TTL_MS, items });
  if (ANILIST_CACHE.size > 300) {
    const first = ANILIST_CACHE.keys().next().value;
    if (first) ANILIST_CACHE.delete(first);
  }
  return items;
}
