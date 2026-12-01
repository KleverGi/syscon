import type { Product } from '../types';
import { normalize } from './catalog';

/** Characters typed before suggestions appear. */
export const SUGGEST_MIN_CHARS = 2;

const CONNECTORS = new Set([
  'a',
  'al',
  'con',
  'de',
  'del',
  'el',
  'en',
  'la',
  'las',
  'los',
  'o',
  'para',
  'por',
  'sin',
  'y',
]);

/**
 * What the search box suggests while the customer types: categories, brands and short phrases of
 * product names ("Cámara IP", "Cámara IP Hikvision") that start with what was typed, accents
 * ignored. Phrases that begin with it come first, then those with a word that begins with it;
 * among them, the ones shared by more products, then the shorter ones.
 */
export function searchSuggestions(products: Product[], query: string, limit = 8): string[] {
  const asked = normalize(query).replace(/\s+/g, ' ').trimStart();
  if (asked.trim().length < SUGGEST_MIN_CHARS) return [];
  const found = new Map<string, { text: string; count: number; rank: number }>();
  const add = (raw: string | null | undefined) => {
    const text = (raw ?? '').replace(/\s+/g, ' ').trim();
    const key = normalize(text);
    if (!key || key === asked.trim()) return;
    const rank = key.startsWith(asked) ? 0 : key.includes(` ${asked}`) ? 1 : -1;
    if (rank < 0) return;
    const current = found.get(key);
    if (current) current.count += 1;
    else found.set(key, { text, count: 1, rank });
  };
  for (const product of products) {
    add(product.category);
    add(product.brand);
    // Name without notes in parentheses, cut into its first two, three and four words.
    const words = product.name
      .replace(/\(.*?\)/g, ' ')
      .split(/\s+/)
      .filter((word) => word && !/^[-–,.:;/]+$/.test(word));
    for (const size of [2, 3, 4]) {
      // "Cámara 4G con" is not a search: a phrase cannot end in a connector.
      if (words.length >= size && !CONNECTORS.has(normalize(words[size - 1])))
        add(
          words
            .slice(0, size)
            .join(' ')
            .replace(/[,.:;-]+$/, ''),
        );
    }
  }
  return [...found.values()]
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.count - a.count ||
        a.text.length - b.text.length ||
        a.text.localeCompare(b.text, 'es'),
    )
    .slice(0, limit)
    .map(({ text }) => text.charAt(0).toUpperCase() + text.slice(1));
}

export type SuggestionPart = { text: string; typed: boolean };

/**
 * Splits a suggestion into what the customer typed (shown normal) and the rest (shown in bold).
 * Accents are ignored to find it, but the suggestion keeps its own spelling.
 */
export function suggestionParts(suggestion: string, query: string): SuggestionPart[] {
  const asked = normalize(query).replace(/\s+/g, ' ').trim();
  const folded = normalize(suggestion);
  // Removing accents keeps one character per letter, so positions match the original text.
  const at =
    asked && folded.length === suggestion.length
      ? folded.startsWith(asked)
        ? 0
        : folded.indexOf(` ${asked}`) + 1
      : 0;
  if (!asked || (at === 0 && !folded.startsWith(asked)))
    return [{ text: suggestion, typed: false }];
  const end = at + asked.length;
  return [
    { text: suggestion.slice(0, at), typed: false },
    { text: suggestion.slice(at, end), typed: true },
    { text: suggestion.slice(end), typed: false },
  ].filter((part) => part.text);
}
