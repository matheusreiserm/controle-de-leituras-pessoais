import type { Book, FichamentoData, FichamentoItem, FichamentoSection, SectionStartPage } from '../types';
import { canonicalCountry, normalizeString } from './helpers';
import { escapeHtml, quoteToHtml, quoteToMarkdown, quoteToPlainText } from './quoteText';

/**
 * published: igual ao que está salvo · edited: salvo, mas alterado nesta edição
 * new: ainda não foi salvo · removed: salvo, marcado para sair na próxima publicação
 */
export type FichamentoItemStatus = 'published' | 'edited' | 'new' | 'removed';

export function hasContent(item: Pick<FichamentoItem, 'page' | 'text' | 'translation'>): boolean {
  return !!((item.page || '').trim() || (item.text || '').trim() || (item.translation || '').trim());
}

export function createEmptyItem(): FichamentoItem {
  return { id: crypto.randomUUID(), page: '', text: '' };
}

export function hasFichamentoContent(book: Pick<Book, 'status' | 'fichamento'>): boolean {
  if (book.status === 'fichamento') return true;
  const fichamento = book.fichamento;
  if (!fichamento) return false;
  return Boolean(
    fichamento.items?.some(hasContent) ||
    (fichamento.sections?.length ?? 0) > 0 ||
    fichamento.reference?.trim(),
  );
}

export interface AuthorFichamentoGroup {
  author: string;
  nationality?: string;
  books: Book[];
  totalQuotes: number;
}

function countDiacritics(value: string): number {
  return (value.normalize('NFD').match(/[\u0300-\u036f]/g) || []).length;
}

function pickMostFrequentSpelling(
  groupCounts: ReadonlyMap<string, number>,
  fallbackCounts?: ReadonlyMap<string, number>,
): string {
  const entries = [...groupCounts.entries()];
  entries.sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    const fbDiff = (fallbackCounts?.get(b[0]) ?? 0) - (fallbackCounts?.get(a[0]) ?? 0);
    if (fbDiff !== 0) return fbDiff;
    const accentDiff = countDiacritics(b[0]) - countDiacritics(a[0]);
    if (accentDiff !== 0) return accentDiff;
    return a[0].localeCompare(b[0], 'pt-BR');
  });
  return entries[0]?.[0] ?? '';
}

function pickMostFrequentNationality(counts: ReadonlyMap<string, number>): string | undefined {
  if (counts.size === 0) return undefined;
  const entries = [...counts.entries()];
  entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  return entries[0]?.[0];
}

function bookMatchesFichamentoSearch(book: Book, normSearch: string): boolean {
  if (normalizeString(book.author || '').includes(normSearch)) return true;
  if (normalizeString(book.title || '').includes(normSearch)) return true;
  if (book.translator && normalizeString(book.translator).includes(normSearch)) return true;
  if (book.notes && normalizeString(book.notes).includes(normSearch)) return true;
  const fichamento = book.fichamento;
  if (!fichamento) return false;
  if (fichamento.reference && normalizeString(fichamento.reference).includes(normSearch)) return true;
  if (
    fichamento.sections?.some(
      (sec) =>
        normalizeString(sec.title || '').includes(normSearch) ||
        (sec.author ? normalizeString(sec.author).includes(normSearch) : false),
    )
  ) {
    return true;
  }
  if (
    fichamento.items?.some(
      (item) =>
        normalizeString(item.page || '').includes(normSearch) ||
        normalizeString(item.text || '').includes(normSearch) ||
        normalizeString(quoteToPlainText(item.text || '')).includes(normSearch) ||
        (item.translation
          ? normalizeString(item.translation).includes(normSearch) ||
            normalizeString(quoteToPlainText(item.translation)).includes(normSearch)
          : false),
    )
  ) {
    return true;
  }
  return false;
}

export function groupFichamentosByAuthor(
  books: Book[],
  options?: {
    search?: string;
    filter?: 'all' | 'readings' | 'standalone';
    sort?: 'author' | 'quotes' | 'books';
  },
): AuthorFichamentoGroup[] {
  const filter = options?.filter ?? 'all';
  const sort = options?.sort ?? 'author';
  const normSearch = normalizeString(options?.search || '');

  // Track overall author spellings and nationalities as fallback
  const globalAuthorMeta = new Map<
    string,
    { spellings: Map<string, number>; nationalities: Map<string, number> }
  >();
  for (const book of books) {
    const rawAuthor = (book.author || '').trim();
    const key = normalizeString(rawAuthor);
    if (!key) continue;
    let meta = globalAuthorMeta.get(key);
    if (!meta) {
      meta = { spellings: new Map(), nationalities: new Map() };
      globalAuthorMeta.set(key, meta);
    }
    meta.spellings.set(rawAuthor, (meta.spellings.get(rawAuthor) ?? 0) + 1);
    const nat = canonicalCountry(book.nationality || '');
    if (nat) {
      meta.nationalities.set(nat, (meta.nationalities.get(nat) ?? 0) + 1);
    }
  }

  const quoteCountOf = (book: Book): number =>
    (book.fichamento?.items || []).filter(hasContent).length;

  const grouped = new Map<
    string,
    {
      books: Book[];
      spellings: Map<string, number>;
      nationalities: Map<string, number>;
    }
  >();

  for (const book of books) {
    if (!hasFichamentoContent(book)) continue;
    if (filter === 'standalone' && book.status !== 'fichamento') continue;
    if (filter === 'readings' && book.status === 'fichamento') continue;
    if (normSearch && !bookMatchesFichamentoSearch(book, normSearch)) continue;

    const rawAuthor = (book.author || '').trim() || 'Autor desconhecido';
    const key = normalizeString(rawAuthor) || '__unknown__';

    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        books: [],
        spellings: new Map(),
        nationalities: new Map(),
      };
      grouped.set(key, entry);
    }

    entry.books.push(book);
    entry.spellings.set(rawAuthor, (entry.spellings.get(rawAuthor) ?? 0) + 1);
    const nat = canonicalCountry(book.nationality || '');
    if (nat) {
      entry.nationalities.set(nat, (entry.nationalities.get(nat) ?? 0) + 1);
    }
  }

  const result: AuthorFichamentoGroup[] = [];
  for (const [key, entry] of grouped) {
    const fallbackMeta = globalAuthorMeta.get(key);
    const author = pickMostFrequentSpelling(entry.spellings, fallbackMeta?.spellings);
    const nationality =
      pickMostFrequentNationality(entry.nationalities) ??
      (fallbackMeta ? pickMostFrequentNationality(fallbackMeta.nationalities) : undefined);

    const sortedBooks = [...entry.books].sort(
      (a, b) => quoteCountOf(b) - quoteCountOf(a) || a.title.localeCompare(b.title, 'pt-BR'),
    );
    const totalQuotes = sortedBooks.reduce((sum, b) => sum + quoteCountOf(b), 0);

    result.push({
      author,
      ...(nationality ? { nationality } : {}),
      books: sortedBooks,
      totalQuotes,
    });
  }

  result.sort((a, b) => {
    if (sort === 'quotes') {
      return b.totalQuotes - a.totalQuotes || a.author.localeCompare(b.author, 'pt-BR');
    }
    if (sort === 'books') {
      return b.books.length - a.books.length || a.author.localeCompare(b.author, 'pt-BR');
    }
    return a.author.localeCompare(b.author, 'pt-BR');
  });

  return result;
}

/** Saved items with content and unique ids (old backups may repeat or lack ids). */
export function loadPublishedItems(items: FichamentoItem[] | undefined): FichamentoItem[] {
  const seen = new Set<string>();
  return (items || []).filter(hasContent).map((item) => {
    const id = item.id && !seen.has(item.id) ? item.id : createEmptyItem().id;
    seen.add(id);
    const hasBlankTranslation = typeof item.translation === 'string' && !item.translation.trim();
    if (!hasBlankTranslation) {
      return id === item.id ? item : { ...item, id };
    }
    const { translation: _blank, ...rest } = item;
    return { ...rest, id };
  });
}

export function itemStatus(
  item: FichamentoItem,
  published: ReadonlyMap<string, FichamentoItem>,
  removed: ReadonlySet<string>,
): FichamentoItemStatus {
  const original = published.get(item.id);
  if (!original) return 'new';
  if (removed.has(item.id)) return 'removed';
  return original.page === item.page &&
    original.text === item.text &&
    (original.translation ?? '') === (item.translation ?? '') &&
    (original.sectionId ?? '') === (item.sectionId ?? '')
    ? 'published'
    : 'edited';
}

export interface FichamentoSummary {
  published: number;
  edited: number;
  new: number;
  removed: number;
  /** Mudanças que a próxima publicação grava (trechos novos vazios não contam). */
  pending: number;
}

export function summarize(
  items: FichamentoItem[],
  published: ReadonlyMap<string, FichamentoItem>,
  removed: ReadonlySet<string>,
  referenceChanged = false,
): FichamentoSummary {
  const summary: FichamentoSummary = { published: 0, edited: 0, new: 0, removed: 0, pending: 0 };
  for (const item of items) {
    const status = itemStatus(item, published, removed);
    if (status === 'new' && !hasContent(item)) continue;
    summary[status]++;
  }
  summary.pending = summary.edited + summary.new + summary.removed + (referenceChanged ? 1 : 0);
  return summary;
}

/** What the next publication saves: quotes ordered by section and page, without removed or empty items. */
export function itemsToPublish(
  items: FichamentoItem[],
  removed: ReadonlySet<string>,
  sections?: FichamentoSection[],
): FichamentoItem[] {
  const cleaned = items
    .filter((item) => !removed.has(item.id) && hasContent(item))
    .map((item) => {
      const { translation: rawTranslation, ...rest } = item;
      const trimmedTranslation = (rawTranslation || '').trim();
      return {
        ...rest,
        page: item.page.trim(),
        text: item.text.trim(),
        ...(trimmedTranslation ? { translation: trimmedTranslation } : {}),
      };
    });
  return groupBySection(cleaned, sections).flatMap((group) => group.items);
}

/** "11" → "p. 11", "vii-ix" → "p. vii-ix"; values that already say where they are ("p. 45", "p. xiv", "Kindle 120") stay as typed. */
export function pageLabel(page: string): string {
  const value = page.trim();
  if (!value) return '';
  const parts = value.split(/\s*[-–—,]\s*/);
  const isBarePageList = parts.every((token) => /^\d+$/.test(token) || parseRoman(token) !== undefined);
  return isBarePageList ? `p. ${value}` : value;
}

/** Quotes with text or translation, grouped by the table of contents, numbered in reading order across groups. */
function exportGroups(items: FichamentoItem[], sections?: FichamentoSection[]) {
  let number = 0;
  return groupBySection(
    items.filter(
      (item) => quoteToPlainText(item.text).trim() || quoteToPlainText(item.translation || '').trim(),
    ),
    sections,
  ).map((group) => ({
    section: group.section,
    items: group.items.map((item) => {
      number += 1;
      return { item, label: item.page.trim() ? pageLabel(item.page) : `#${number}`, raw: item.page.trim() || `#${number}` };
    }),
  }));
}

export function formatFichamentoText(
  book: { title: string; author: string },
  reference: string,
  items: FichamentoItem[],
  sections?: FichamentoSection[],
): string {
  let output = `FICHAMENTO: ${book.title.toUpperCase()}\n`;
  output += `Autor: ${book.author}\n`;
  if (reference.trim()) output += `Referência: ${reference.trim()}\n`;
  output += `----------------------------------------\n\n`;
  for (const group of exportGroups(items, sections)) {
    if (group.section) {
      const pageText = sectionPageLabel(group.section.startPage);
      output += `== ${sectionHeading(group.section)}${pageText ? ` (${pageText})` : ''} ==\n\n`;
    }
    for (const { item, raw } of group.items) {
      const mainText = quoteToPlainText(item.text.trim()).trim();
      const transText = quoteToPlainText((item.translation || '').trim()).trim();
      output += `[${raw}]\n`;
      if (mainText) output += `${mainText}\n`;
      if (transText) output += `${mainText ? '\n' : ''}Tradução:\n${transText}\n`;
      output += '\n';
    }
  }
  return output;
}

/** The same text as formatFichamentoText, as HTML for the clipboard: only italic, bold and line breaks. */
export function formatFichamentoClipboardHtml(
  book: { title: string; author: string },
  reference: string,
  items: FichamentoItem[],
  sections?: FichamentoSection[],
): string {
  const lines = [escapeHtml(`FICHAMENTO: ${book.title.toUpperCase()}`), escapeHtml(`Autor: ${book.author}`)];
  if (reference.trim()) lines.push(escapeHtml(`Referência: ${reference.trim()}`));
  lines.push('----------------------------------------', '');
  for (const group of exportGroups(items, sections)) {
    if (group.section) {
      const pageText = sectionPageLabel(group.section.startPage);
      lines.push(escapeHtml(`== ${sectionHeading(group.section)}${pageText ? ` (${pageText})` : ''} ==`), '');
    }
    for (const { item, raw } of group.items) {
      const mainHtml = quoteToPlainText(item.text).trim() ? quoteToHtml(item.text.trim()) : '';
      const transHtml = quoteToPlainText(item.translation || '').trim() ? quoteToHtml((item.translation || '').trim()) : '';
      lines.push(escapeHtml(`[${raw}]`));
      if (mainHtml) lines.push(mainHtml);
      if (transHtml) {
        if (mainHtml) lines.push('');
        lines.push('<strong>Tradução:</strong>', transHtml);
      }
      lines.push('');
    }
  }
  return lines.join('<br>');
}

export function formatFichamentoMarkdown(
  book: { title: string; author: string },
  reference: string,
  items: FichamentoItem[],
  sections?: FichamentoSection[],
): string {
  let output = `# ${book.title}\n\n**${book.author}**\n\n`;
  if (reference.trim()) output += `${reference.trim()}\n\n`;
  const grouped = !!sortSections(sections).length;
  for (const group of exportGroups(items, sections)) {
    if (group.section) output += `## ${sectionHeading(group.section)}\n\n`;
    for (const { item, label } of group.items) {
      const mainMd = quoteToPlainText(item.text).trim()
        ? quoteToMarkdown(item.text.trim()).trim().split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')
        : '';
      const transMd = quoteToPlainText(item.translation || '').trim()
        ? quoteToMarkdown((item.translation || '').trim()).trim().split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')
        : '';
      output += `${grouped ? '###' : '##'} ${label}\n\n`;
      if (mainMd) output += `${mainMd}\n\n`;
      if (transMd) output += `**Tradução:**\n\n${transMd}\n\n`;
    }
  }
  return output;
}

/** Standalone page laid out for printing or "Salvar como PDF". */
export function formatFichamentoHtml(
  book: { title: string; author: string },
  reference: string,
  items: FichamentoItem[],
  sections?: FichamentoSection[],
): string {
  const body = exportGroups(items, sections)
    .map((group) => {
      const heading = group.section ? `<h2 class="text">${escapeHtml(sectionHeading(group.section))}</h2>` : '';
      const quotes = group.items
        .map(({ item, label }) => {
          const mainBlock = quoteToPlainText(item.text).trim()
            ? `<blockquote>${quoteToHtml(item.text.trim())}</blockquote>`
            : '';
          const transBlock = quoteToPlainText(item.translation || '').trim()
            ? `<div class="translation"><p class="translation-label">Tradução</p><blockquote>${quoteToHtml((item.translation || '').trim())}</blockquote></div>`
            : '';
          return `<section><h3>${escapeHtml(label)}</h3>${mainBlock}${transBlock}</section>`;
        })
        .join('\n');
      return heading + quotes;
    })
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fichamento — ${escapeHtml(book.title)}</title>
<style>
  @page { margin: 2cm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #222; line-height: 1.55; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
  h1 { font-size: 1.6rem; margin: 0 0 .2rem; }
  .author { font-style: italic; margin: 0 0 1rem; }
  .reference { font-family: ui-monospace, monospace; font-size: .85rem; color: #555; border-bottom: 1px solid #ccc; padding-bottom: 1rem; margin-bottom: 1.5rem; }
  h2.text { font-size: 1.15rem; margin: 2rem 0 .2rem; padding-bottom: .3rem; border-bottom: 1px solid #e5d3b3; break-after: avoid; }
  h3 { font-family: ui-monospace, monospace; font-size: .8rem; color: #8a5a14; margin: 1.4rem 0 .3rem; }
  blockquote { margin: 0; padding-left: 1rem; border-left: 2px solid #d9b77e; }
  .translation { margin-top: .55rem; }
  .translation-label { font-family: ui-sans-serif, system-ui, sans-serif; font-size: .7rem; letter-spacing: .06em; text-transform: uppercase; color: #78716c; margin: 0 0 .2rem; }
  .translation blockquote { border-left-color: #cbd5e1; color: #444; }
  section { break-inside: avoid; }
</style></head><body>
<h1>${escapeHtml(book.title)}</h1><p class="author">${escapeHtml(book.author)}</p>
${reference.trim() ? `<p class="reference">${escapeHtml(reference.trim())}</p>` : ''}
${body}
</body></html>`;
}

/** File name without extension, e.g. "fichamento-do-assassinio-como-uma-das-belas-artes". */
export function fichamentoFileName(title: string): string {
  const slug = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `fichamento-${slug || 'livro'}`;
}

// ---- Sumário (collections of stories or essays) ----

const ROMAN_REGEX = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/i;
const ROMAN_VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const ROMAN_TABLE: ReadonlyArray<readonly [number, string]> = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

/** Strict canonical Roman numeral (1..3999), case-insensitive; returns undefined otherwise. */
export function parseRoman(token: string): number | undefined {
  const trimmed = token.trim();
  if (!trimmed || !ROMAN_REGEX.test(trimmed)) return undefined;
  const upper = trimmed.toUpperCase();
  let total = 0;
  for (let i = 0; i < upper.length; i++) {
    const current = ROMAN_VALUES[upper[i]] ?? 0;
    const next = ROMAN_VALUES[upper[i + 1]] ?? 0;
    total += current < next ? -current : current;
  }
  return total > 0 ? total : undefined;
}

/** Converts an integer (1..3999) into a Roman numeral string. */
export function toRoman(value: number, uppercase = false): string {
  if (!Number.isFinite(value)) return '';
  let remaining = Math.floor(value);
  if (remaining < 1 || remaining > 3999) return '';
  let out = '';
  for (const [amount, symbol] of ROMAN_TABLE) {
    while (remaining >= amount) {
      out += symbol;
      remaining -= amount;
    }
  }
  return uppercase ? out.toUpperCase() : out;
}

export type PagePosition = { kind: 'roman'; value: number } | { kind: 'arabic'; value: number };

function positionRank(position: PagePosition): number {
  if (position.kind === 'arabic' && position.value === 0) return 0;
  if (position.kind === 'roman') return 1;
  return 2;
}

/** Total ordering: legacy 0 first, then all Roman numerals (i, ii, ...), then Arabic 1, 2, ... */
export function comparePagePosition(left: PagePosition, right: PagePosition): number {
  const rankDiff = positionRank(left) - positionRank(right);
  return rankDiff !== 0 ? rankDiff : left.value - right.value;
}

export interface PageRange {
  start: PagePosition;
  end: PagePosition;
}

function parseSingleToken(token: string): PagePosition | undefined {
  if (/^\d+$/.test(token)) return { kind: 'arabic', value: Number(token) };
  const roman = parseRoman(token);
  return roman !== undefined ? { kind: 'roman', value: roman } : undefined;
}

function makeRange(start: PagePosition, endToken?: string): PageRange {
  const parsedEnd = endToken ? parseSingleToken(endToken) : undefined;
  const end = parsedEnd && comparePagePosition(start, parsedEnd) <= 0 ? parsedEnd : start;
  return { start, end };
}

/**
 * Page range in what was typed:
 * "p. 45" → [arabic 45, arabic 45], "IX-X" → [roman 9, roman 10],
 * "vol. II, p. 45" → [arabic 45, arabic 45], "cap. III" → [roman 3, roman 3].
 */
export function parsePageRange(page: string): PageRange | undefined {
  const explicit = page.match(
    /\bp(?:p\.?|[áa]g\.?|\.)?\s*(\d+|[ivxlcdm]+)(?:\s*[-–—]\s*(\d+|[ivxlcdm]+))?(?![\p{L}\d])/iu,
  );
  if (explicit) {
    const start = parseSingleToken(explicit[1]);
    if (start) return makeRange(start, explicit[2]);
  }

  const bareRoman = page.match(
    /^\s*([ivxlcdm]+)(?:\s*[-–—]\s*([ivxlcdm]+|\d+))?(?:\s*[-–—,]\s*(?:[ivxlcdm]+|\d+))*(?:\s*\([^)]*\))?\s*$/i,
  );
  if (bareRoman) {
    const start = parseRoman(bareRoman[1]);
    if (start !== undefined) return makeRange({ kind: 'roman', value: start }, bareRoman[2]);
  }

  const digits = page.match(/(\d+)(?:\s*[-–—]\s*(\d+))?/);
  if (digits) {
    return makeRange({ kind: 'arabic', value: Number(digits[1]) }, digits[2]);
  }

  const romanTokens = page.matchAll(
    /(?<![\p{L}\d'’])([ivxlcdm]+)(?:\s*[-–—]\s*([ivxlcdm]+|\d+))?(?![\p{L}\d'’\.])/giu,
  );
  for (const match of romanTokens) {
    const start = parseRoman(match[1]);
    if (start !== undefined) return makeRange({ kind: 'roman', value: start }, match[2]);
  }
  return undefined;
}

/**
 * First page position in what was typed:
 * "p. 45" → arabic 45, "p. xiv" → roman 14, "vol. II, p. 45" → arabic 45,
 * "vii-ix" → roman 7, "12-13" → arabic 12, "cap. III" → roman 3.
 */
export function parsePagePosition(page: string): PagePosition | undefined {
  return parsePageRange(page)?.start;
}

/** Compares two quote page strings: Roman before Arabic, ranges tie-break by end, unnumbered last. */
export function compareQuotePages(leftPage: string, rightPage: string): number {
  const left = parsePageRange(leftPage);
  const right = parsePageRange(rightPage);
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  const startDiff = comparePagePosition(left.start, right.start);
  return startDiff !== 0 ? startDiff : comparePagePosition(left.end, right.end);
}

/** Sorts quotes stably by numerical page order (Roman before Arabic, unnumbered last). */
export function sortItemsByPage(
  items: FichamentoItem[],
  overrides?: ReadonlyMap<string, Pick<FichamentoItem, 'page' | 'sectionId'>>,
): FichamentoItem[] {
  return [...items].sort((a, b) =>
    compareQuotePages(overrides?.get(a.id)?.page ?? a.page, overrides?.get(b.id)?.page ?? b.page),
  );
}

/** First page number in what was typed: "p. 45" → 45, "2024, p. 15" → 15, "12-13" → 12, "p. xiv" → 14. */
export function firstPage(page: string): number | undefined {
  return parsePagePosition(page)?.value;
}

function stripPagePrefix(value: string): string {
  return value.trim().replace(/^p(?:p\.?|[áa]g\.?|\.)?\s*/i, '').trim();
}

export function parseSectionStartPage(startPage: SectionStartPage | null | undefined): PagePosition | undefined {
  if (typeof startPage === 'number') {
    return Number.isFinite(startPage) && startPage >= 0 ? { kind: 'arabic', value: Math.floor(startPage) } : undefined;
  }
  if (typeof startPage === 'string') {
    const stripped = stripPagePrefix(startPage);
    if (!stripped) return undefined;
    if (/^\d+$/.test(stripped)) return { kind: 'arabic', value: Number(stripped) };
    const roman = parseRoman(stripped);
    if (roman !== undefined) return { kind: 'roman', value: roman };
  }
  return undefined;
}

/** Normalizes a section startPage: Arabic stored as non-negative integer, Roman preserved as string (case kept). */
export function normalizeSectionStartPage(startPage: unknown): SectionStartPage {
  if (typeof startPage === 'number') {
    return Number.isFinite(startPage) && startPage >= 0 ? Math.floor(startPage) : 0;
  }
  if (typeof startPage === 'string') {
    const stripped = stripPagePrefix(startPage);
    if (!stripped) return 0;
    if (/^\d+$/.test(stripped)) return Number(stripped);
    if (parseRoman(stripped) !== undefined) return stripped;
  }
  return 0;
}

/** Suggests the next starting page after `previous`, preserving Roman casing when possible. */
export function nextSectionStartPage(previous: SectionStartPage): SectionStartPage {
  const parsed = parseSectionStartPage(previous);
  if (!parsed) return 1;
  if (parsed.kind === 'roman') {
    if (parsed.value < 3999) {
      const uppercase = typeof previous === 'string' && stripPagePrefix(previous) === stripPagePrefix(previous).toUpperCase();
      return toRoman(parsed.value + 1, uppercase);
    }
    return 1;
  }
  return parsed.value + 1;
}

/** Display label for a section's starting page: 17 → "p. 17", "vii" → "p. vii", "XIV" → "p. XIV". */
export function sectionPageLabel(startPage: SectionStartPage): string {
  if (typeof startPage === 'number') return `p. ${startPage}`;
  const trimmed = startPage.trim();
  return trimmed ? pageLabel(trimmed) : '';
}

export function sortSections(sections: FichamentoSection[] | undefined): FichamentoSection[] {
  return [...(sections || [])].sort((a, b) =>
    comparePagePosition(
      parseSectionStartPage(a.startPage) ?? { kind: 'arabic', value: 0 },
      parseSectionStartPage(b.startPage) ?? { kind: 'arabic', value: 0 },
    )
  );
}

/** Sections worth saving: titled, trimmed, in page order. */
export function cleanSections(sections: FichamentoSection[]): FichamentoSection[] {
  return sortSections(
    sections
      .filter((section) => section.title.trim())
      .map((section) => ({
        id: section.id,
        title: section.title.trim(),
        startPage: normalizeSectionStartPage(section.startPage),
        ...(section.author?.trim() ? { author: section.author.trim() } : {}),
      }))
  );
}

/** The text a quote belongs to: the one chosen by hand, else the last text starting at or before its page. */
export function sectionOf(item: Pick<FichamentoItem, 'page' | 'sectionId'>, sections: FichamentoSection[] | undefined): FichamentoSection | undefined {
  const sorted = sortSections(sections);
  if (item.sectionId) {
    const chosen = sorted.find((section) => section.id === item.sectionId);
    if (chosen) return chosen;
  }
  const page = parsePagePosition(item.page);
  if (!page) return undefined;
  let found: FichamentoSection | undefined;
  for (const section of sorted) {
    const start = parseSectionStartPage(section.startPage) ?? { kind: 'arabic', value: 0 };
    if (comparePagePosition(start, page) <= 0) found = section;
  }
  return found;
}

export interface FichamentoGroup {
  section?: FichamentoSection;
  items: FichamentoItem[];
}

/**
 * Quotes grouped by text, in table-of-contents order, sorted by page inside each group (Roman before
 * Arabic, unnumbered last); quotes before the first text (or without a page) come first, ungrouped.
 */
export function groupBySection(
  items: FichamentoItem[],
  sections: FichamentoSection[] | undefined,
  overrides?: ReadonlyMap<string, Pick<FichamentoItem, 'page' | 'sectionId'>>,
): FichamentoGroup[] {
  const sorted = sortSections(sections);
  if (!sorted.length) return [{ items: sortItemsByPage(items, overrides) }];
  const loose: FichamentoItem[] = [];
  const bySection = new Map<string, FichamentoItem[]>();
  for (const item of items) {
    const section = sectionOf(overrides?.get(item.id) ?? item, sorted);
    if (!section) loose.push(item);
    else bySection.set(section.id, [...(bySection.get(section.id) || []), item]);
  }
  const groups: FichamentoGroup[] = loose.length ? [{ items: sortItemsByPage(loose, overrides) }] : [];
  for (const section of sorted) {
    const list = bySection.get(section.id);
    if (list?.length) groups.push({ section, items: sortItemsByPage(list, overrides) });
  }
  return groups;
}

export function sectionHeading(section: FichamentoSection): string {
  return section.author ? `${section.title} — ${section.author}` : section.title;
}

// ---- Publishing from more than one device ----

/** Key-order independent comparison (documents come back from the cloud with their keys sorted). */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

const sameItem = (left: FichamentoItem, right: FichamentoItem) =>
  left.page === right.page &&
  left.text === right.text &&
  (left.translation ?? '') === (right.translation ?? '') &&
  (left.sectionId ?? '') === (right.sectionId ?? '');

const sameSection = (left: FichamentoSection, right: FichamentoSection) =>
  left.title === right.title &&
  left.startPage === right.startPage &&
  (left.author ?? '') === (right.author ?? '');

/**
 * What to save when publishing `local`, edited from `base`, while the cloud now holds `remote`.
 * If nobody else changed it, `local` is saved as is. Otherwise both sides are kept, quote by quote
 * and section by section: what was added or edited on either side stays, what was deleted on one side
 * and left untouched on the other goes away, and an edit (or kept quote referencing a section) wins
 * over a deletion so that no text or section link is lost.
 */
export function mergeFichamento(
  base: FichamentoData | undefined,
  local: FichamentoData,
  remote: FichamentoData | undefined
): { fichamento: FichamentoData; merged: boolean } {
  if (stable(remote) === stable(base)) return { fichamento: local, merged: false };

  const baseItems = new Map((base?.items || []).map((item) => [item.id, item]));
  const remoteItems = new Map((remote?.items || []).map((item) => [item.id, item]));
  const localIds = new Set(local.items.map((item) => item.id));
  const items: FichamentoItem[] = [];
  for (const item of local.items) {
    const before = baseItems.get(item.id);
    const there = remoteItems.get(item.id);
    if (!before) items.push(item);
    else if (!sameItem(item, before)) items.push(item);
    else if (there) items.push(there);
  }
  for (const [id, before] of baseItems) {
    const there = remoteItems.get(id);
    if (!localIds.has(id) && there && !sameItem(there, before)) items.push(there);
  }
  for (const there of remote?.items || []) {
    if (!baseItems.has(there.id) && !localIds.has(there.id)) items.push(there);
  }

  const baseSections = new Map((base?.sections || []).map((sec) => [sec.id, sec]));
  const localSections = new Map((local.sections || []).map((sec) => [sec.id, sec]));
  const remoteSections = new Map((remote?.sections || []).map((sec) => [sec.id, sec]));
  const mergedSections = new Map<string, FichamentoSection>();

  for (const sec of local.sections || []) {
    const before = baseSections.get(sec.id);
    const there = remoteSections.get(sec.id);
    if (!before) mergedSections.set(sec.id, sec);
    else if (!sameSection(sec, before)) mergedSections.set(sec.id, sec);
    else if (there) mergedSections.set(sec.id, there);
  }
  for (const [id, before] of baseSections) {
    const there = remoteSections.get(id);
    if (!localSections.has(id) && there && !sameSection(there, before)) {
      mergedSections.set(id, there);
    }
  }
  for (const there of remote?.sections || []) {
    if (!baseSections.has(there.id) && !localSections.has(there.id)) {
      mergedSections.set(there.id, there);
    }
  }
  for (const item of items) {
    if (item.sectionId && !mergedSections.has(item.sectionId)) {
      const referenced =
        remoteSections.get(item.sectionId) ??
        localSections.get(item.sectionId) ??
        baseSections.get(item.sectionId);
      if (referenced) mergedSections.set(referenced.id, referenced);
    }
  }

  const sections = mergedSections.size > 0 ? sortSections([...mergedSections.values()]) : undefined;
  const reference = (local.reference ?? '') !== (base?.reference ?? '') ? local.reference : remote?.reference ?? local.reference;
  return {
    fichamento: {
      ...(reference !== undefined ? { reference } : {}),
      items,
      ...(sections?.length ? { sections } : {}),
    },
    merged: true,
  };
}
