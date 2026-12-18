import type { Book, ContinentType } from '../types';
import {
  canonicalCountry,
  COUNTRY_NAMES_LIST,
  getCountryContinent,
  getCountryFlag,
  isKnownCountry,
  normalizeString,
} from './helpers';

export interface AuthorSuggestion {
  name: string;
  bookCount: number;
  primaryNationality?: string;
}

export interface CountrySuggestion {
  name: string;
  continent: ContinentType;
  flag: string;
  aliasMatched?: string;
}

const KNOWN_COUNTRY_ALIASES: Record<string, string[]> = {
  'Estados Unidos': ['EUA'],
  'Holanda': ['Países Baixos'],
  'República Tcheca': ['Tchequia'],
  'Suíça': ['Suiça'],
};

function countAccents(value: string): number {
  return (value.normalize('NFD').match(/[\u0300-\u036f]/g) || []).length;
}

function pickCanonicalSpelling(counts: ReadonlyMap<string, number>): string {
  const entries = [...counts.entries()];
  entries.sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    const accentDiff = countAccents(b[0]) - countAccents(a[0]);
    if (accentDiff !== 0) return accentDiff;
    return a[0].localeCompare(b[0], 'pt-BR');
  });
  return entries[0]?.[0] ?? '';
}

function pickMostFrequent(counts: ReadonlyMap<string, number>): string | undefined {
  if (counts.size === 0) return undefined;
  const entries = [...counts.entries()];
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  return entries[0]?.[0];
}

/**
 * Match rank for accent/case-insensitive search:
 * 0 = exact, 1 = prefix, 2 = word-start, 3 = substring, Infinity = no match.
 */
function matchRank(targetNorm: string, queryNorm: string): number {
  if (!targetNorm || !queryNorm) return Infinity;
  if (targetNorm === queryNorm) return 0;
  if (targetNorm.startsWith(queryNorm)) return 1;
  let idx = targetNorm.indexOf(queryNorm);
  while (idx >= 0) {
    if (idx === 0 || /[\s\-.'’/]/.test(targetNorm[idx - 1] ?? '')) {
      return 2;
    }
    idx = targetNorm.indexOf(queryNorm, idx + 1);
  }
  if (targetNorm.includes(queryNorm)) return 3;
  return Infinity;
}

export function collectKnownAuthors(books: Book[]): AuthorSuggestion[] {
  const groups = new Map<
    string,
    {
      bookCount: number;
      spellings: Map<string, number>;
      nationalities: Map<string, number>;
    }
  >();

  for (const book of books) {
    const rawName = (book.author || '').trim();
    const key = normalizeString(rawName);
    if (!key) continue;

    let group = groups.get(key);
    if (!group) {
      group = {
        bookCount: 0,
        spellings: new Map<string, number>(),
        nationalities: new Map<string, number>(),
      };
      groups.set(key, group);
    }

    group.bookCount += 1;
    group.spellings.set(rawName, (group.spellings.get(rawName) ?? 0) + 1);

    const country = canonicalCountry(book.nationality || '');
    if (country) {
      group.nationalities.set(country, (group.nationalities.get(country) ?? 0) + 1);
    }
  }

  const result: AuthorSuggestion[] = [];
  for (const group of groups.values()) {
    const name = pickCanonicalSpelling(group.spellings);
    if (!name) continue;
    const primaryNationality = pickMostFrequent(group.nationalities);
    result.push({
      name,
      bookCount: group.bookCount,
      ...(primaryNationality ? { primaryNationality } : {}),
    });
  }

  return result.sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name, 'pt-BR'));
}

export function filterAuthorSuggestions(
  authors: AuthorSuggestion[],
  query: string,
  limit = 8,
): AuthorSuggestion[] {
  const maxItems = Math.max(0, limit);
  if (maxItems === 0) return [];

  const normQuery = normalizeString(query || '');
  if (!normQuery) {
    return [...authors]
      .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, maxItems);
  }

  const ranked: { author: AuthorSuggestion; rank: number }[] = [];
  for (const author of authors) {
    const rank = matchRank(normalizeString(author.name), normQuery);
    if (rank < Infinity) {
      ranked.push({ author, rank });
    }
  }

  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      b.author.bookCount - a.author.bookCount ||
      a.author.name.localeCompare(b.author.name, 'pt-BR'),
  );

  return ranked.slice(0, maxItems).map((entry) => entry.author);
}

export interface TranslatorSuggestion {
  name: string;
  bookCount: number;
}

export function collectKnownTranslators(books: Book[]): TranslatorSuggestion[] {
  const groups = new Map<
    string,
    {
      bookCount: number;
      spellings: Map<string, number>;
    }
  >();

  for (const book of books) {
    const rawName = (book.translator || '').trim();
    const key = normalizeString(rawName);
    if (!key) continue;

    let group = groups.get(key);
    if (!group) {
      group = {
        bookCount: 0,
        spellings: new Map<string, number>(),
      };
      groups.set(key, group);
    }

    group.bookCount += 1;
    group.spellings.set(rawName, (group.spellings.get(rawName) ?? 0) + 1);
  }

  const result: TranslatorSuggestion[] = [];
  for (const group of groups.values()) {
    const name = pickCanonicalSpelling(group.spellings);
    if (!name) continue;
    result.push({
      name,
      bookCount: group.bookCount,
    });
  }

  return result.sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name, 'pt-BR'));
}

export function filterTranslatorSuggestions(
  translators: TranslatorSuggestion[],
  query: string,
  limit = 8,
): TranslatorSuggestion[] {
  const maxItems = Math.max(0, limit);
  if (maxItems === 0) return [];

  const normQuery = normalizeString(query || '');
  if (!normQuery) {
    return [...translators]
      .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, maxItems);
  }

  const ranked: { translator: TranslatorSuggestion; rank: number }[] = [];
  for (const translator of translators) {
    const rank = matchRank(normalizeString(translator.name), normQuery);
    if (rank < Infinity) {
      ranked.push({ translator, rank });
    }
  }

  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      b.translator.bookCount - a.translator.bookCount ||
      a.translator.name.localeCompare(b.translator.name, 'pt-BR'),
  );

  return ranked.slice(0, maxItems).map((entry) => entry.translator);
}

function collectCandidateCountries(extraCountries: string[]): string[] {
  const candidates: string[] = [...COUNTRY_NAMES_LIST];
  const seen = new Set<string>(COUNTRY_NAMES_LIST.map(normalizeString));

  for (const extra of extraCountries) {
    const canonical = canonicalCountry(extra || '');
    const norm = normalizeString(canonical);
    if (canonical && norm && !seen.has(norm)) {
      seen.add(norm);
      candidates.push(canonical);
    }
  }

  return candidates;
}

export function filterCountrySuggestions(
  query: string,
  extraCountries: string[] = [],
  limit = 10,
): CountrySuggestion[] {
  const maxItems = Math.max(0, limit);
  if (maxItems === 0) return [];

  const candidates = collectCandidateCountries(extraCountries);
  const normQuery = normalizeString(query || '');

  if (!normQuery) {
    return candidates
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .slice(0, maxItems)
      .map((name) => ({
        name,
        continent: getCountryContinent(name),
        flag: getCountryFlag(name),
      }));
  }

  const ranked: { suggestion: CountrySuggestion; rank: number }[] = [];

  for (const name of candidates) {
    const nameRank = matchRank(normalizeString(name), normQuery);
    let bestAliasRank = Infinity;
    let bestAlias: string | undefined;

    for (const alias of KNOWN_COUNTRY_ALIASES[name] ?? []) {
      const aRank = matchRank(normalizeString(alias), normQuery);
      if (aRank < bestAliasRank) {
        bestAliasRank = aRank;
        bestAlias = alias;
      }
    }

    const bestRank = Math.min(nameRank, bestAliasRank);
    if (bestRank === Infinity) continue;

    const aliasMatched = bestAliasRank < nameRank ? bestAlias : undefined;
    ranked.push({
      rank: bestRank,
      suggestion: {
        name,
        continent: getCountryContinent(name),
        flag: getCountryFlag(name),
        ...(aliasMatched ? { aliasMatched } : {}),
      },
    });
  }

  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.suggestion.name.localeCompare(b.suggestion.name, 'pt-BR'),
  );

  return ranked.slice(0, maxItems).map((entry) => entry.suggestion);
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }

  return prev[b.length] ?? 0;
}

export function suggestClosestCountry(
  input: string,
  extraCountries: string[] = [],
): string | null {
  const trimmed = (input || '').trim();
  const normInput = normalizeString(trimmed);
  if (!normInput || isKnownCountry(trimmed)) return null;

  const candidates = collectCandidateCountries(extraCountries);
  if (candidates.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
    return null;
  }

  const maxDistance = normInput.length >= 4 ? 2 : 1;
  const searchPool: { norm: string; canonical: string }[] = candidates.map((name) => ({
    norm: normalizeString(name),
    canonical: name,
  }));
  for (const [canonical, aliases] of Object.entries(KNOWN_COUNTRY_ALIASES)) {
    for (const alias of aliases) {
      const norm = normalizeString(alias);
      if (norm.length >= 4) {
        searchPool.push({ norm, canonical });
      }
    }
  }

  let bestMatch: string | null = null;
  let bestDistance = Infinity;
  let bestLengthDiff = Infinity;
  let bestSameStart = false;

  for (const entry of searchPool) {
    const lengthDiff = Math.abs(entry.norm.length - normInput.length);
    if (lengthDiff > maxDistance) continue;

    const dist = levenshteinDistance(normInput, entry.norm);
    if (dist > maxDistance) continue;

    const sameStart = entry.norm[0] === normInput[0];
    if (
      dist < bestDistance ||
      (dist === bestDistance &&
        (sameStart !== bestSameStart
          ? sameStart
          : lengthDiff < bestLengthDiff ||
            (lengthDiff === bestLengthDiff &&
              bestMatch !== null &&
              entry.canonical.localeCompare(bestMatch, 'pt-BR') < 0)))
    ) {
      bestDistance = dist;
      bestLengthDiff = lengthDiff;
      bestSameStart = sameStart;
      bestMatch = entry.canonical;
    }
  }

  return bestMatch;
}
