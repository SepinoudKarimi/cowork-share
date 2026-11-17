import type { Category, RequestView } from "@/types";

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "pack",
  "x",
  "der",
  "die",
  "das",
  "und",
  "ein",
  "eine",
  "packung",
  "و",
  "یک",
  "بسته",
]);

/** Lowercase, strip accents and punctuation, drop tiny/stop words and a plural "s". */
export function itemTokens(name: string): string[] {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w) && !/^\d+[a-z]*$/.test(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

/** 0…1 similarity between two item names (token overlap with prefix matching, e.g. "sourdough" ~ "sour"). */
export function itemSimilarity(a: string, b: string): number {
  const ta = itemTokens(a);
  const tb = itemTokens(b);
  if (!ta.length || !tb.length) return 0;
  const matches = (x: string, ys: string[]) =>
    ys.some((y) => y === x || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))));
  const hits = ta.filter((x) => matches(x, tb)).length;
  const back = tb.filter((y) => matches(y, ta)).length;
  // Symmetric overlap, favouring short queries ("bread" vs "sourdough bread loaf" is still a strong match).
  return Math.max(hits / ta.length, back / tb.length) * 0.75 + (Math.min(hits, back) / Math.max(ta.length, tb.length)) * 0.25;
}

export interface MatchSuggestion {
  request: RequestView;
  score: number;
}

/**
 * Open requests in the SAME Space that look like what the user is about to create.
 * Never crosses Spaces: callers pass only that Space's requests, and this filters again defensively.
 */
export function findSimilarRequests(
  draft: { space_id: string; item_name: string; category?: Category },
  candidates: RequestView[],
  userId: string,
  { threshold = 0.6, limit = 3, now = Date.now() } = {},
): MatchSuggestion[] {
  if (itemTokens(draft.item_name).length === 0) return [];
  return candidates
    .filter(
      (r) =>
        r.space_id === draft.space_id &&
        r.status === "open" &&
        r.remaining_units > 0 &&
        new Date(r.deadline).getTime() > now &&
        !r.participants.some((p) => p.user_id === userId),
    )
    .map((request) => {
      let score = itemSimilarity(draft.item_name, request.item_name);
      if (draft.category && draft.category === request.category && score > 0) score = Math.min(1, score + 0.1);
      return { request, score };
    })
    .filter((m) => m.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
