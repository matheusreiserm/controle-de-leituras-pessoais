import { Book, ContinentType, FichamentoData, FormatType, LanguageType, MonthName } from '../types';
import { MONTHS_LIST } from './helpers';
import { normalizeSectionStartPage } from './fichamento';

export const CURRENT_BACKUP_VERSION = '1.0.0';

const VALID_FORMATS: FormatType[] = ['Físico', 'Kindle', 'PDF', 'Archive.org', 'Audible', 'Físico/Audible'];
const VALID_LANGUAGES: LanguageType[] = ['Português', 'Inglês', 'Espanhol', 'Francês', 'Outros', 'Não informado'];

export interface BackupValidationResult {
  isValid: boolean;
  books?: Book[];
  error?: string;
  totalRecords?: number;
  statsByYear?: Record<number, number>;
  version?: string;
}

export interface BackupPayload {
  formatVersion: string;
  exportedAt: string;
  totalBooks: number;
  app: string;
  books: Book[];
}

/**
 * Creates a versioned, structured backup payload for export.
 */
export function createBackupPayload(books: Book[]): BackupPayload {
  return {
    formatVersion: CURRENT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    totalBooks: books.length,
    app: 'Controle de Leituras Pessoais',
    books,
  };
}

/**
 * Rigorously validates an imported backup dataset.
 * Supports both direct arrays of books and structured versioned backup objects.
 */
export function validateBackupPayload(raw: unknown): BackupValidationResult {
  if (!raw || (typeof raw !== 'object' && !Array.isArray(raw))) {
    return {
      isValid: false,
      error: 'O arquivo importado não contém um formato JSON válido.',
    };
  }

  let booksArray: any[] = [];
  let version = 'legacy';

  if (Array.isArray(raw)) {
    booksArray = raw;
  } else {
    const obj = raw as Record<string, any>;
    if (Array.isArray(obj.books)) {
      booksArray = obj.books;
      version = typeof obj.formatVersion === 'string' ? obj.formatVersion : '1.0.0';
    } else {
      return {
        isValid: false,
        error: 'O arquivo JSON não contém uma lista de livros válida (propriedade "books" ausente ou inválida).',
      };
    }
  }

  if (booksArray.length === 0) {
    return {
      isValid: false,
      error: 'O backup não contém nenhuma leitura registrada (lista vazia).',
    };
  }

  const validatedBooks: Book[] = [];
  const seenIds = new Set<number>();
  const statsByYear: Record<number, number> = {};

  for (let i = 0; i < booksArray.length; i++) {
    const item = booksArray[i];
    const itemIndex = i + 1;

    if (!item || typeof item !== 'object') {
      return {
        isValid: false,
        error: `Registro #${itemIndex} inválido: não é um objeto válido.`,
      };
    }

    // ID validation
    const id = Number(item.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return {
        isValid: false,
        error: `Registro #${itemIndex} inválido: campo 'id' deve ser um número positivo (recebido: ${item.id}).`,
      };
    }

    if (seenIds.has(id)) return { isValid: false, error: `ID ${id} duplicado no backup. Nenhum dado foi restaurado.` };
    seenIds.add(id);

    // Title validation
    if (typeof item.title !== 'string' || !item.title.trim()) {
      return {
        isValid: false,
        error: `Registro #${itemIndex} (ID ${id}): campo 'title' é obrigatório e não pode ser vazio.`,
      };
    }

    // Author validation
    if (typeof item.author !== 'string' || !item.author.trim()) {
      return {
        isValid: false,
        error: `Registro #${itemIndex} (ID ${id}): campo 'author' é obrigatório e não pode ser vazio.`,
      };
    }

    // Reading Year validation
    const readingYear = Number(item.readingYear);
    if (!Number.isFinite(readingYear) || readingYear < 1900 || readingYear > 2100) {
      return {
        isValid: false,
        error: `Registro #${itemIndex} (ID ${id}): campo 'readingYear' inválido (${item.readingYear}).`,
      };
    }

    // Month validation
    const month = typeof item.month === 'string' && MONTHS_LIST.includes(item.month as MonthName)
      ? (item.month as MonthName)
      : 'Janeiro';

    // Format validation
    let format: FormatType = 'Físico';
    if (typeof item.format === 'string' && VALID_FORMATS.includes(item.format as FormatType)) {
      format = item.format as FormatType;
    }

    // Language validation
    let language: LanguageType = 'Não informado';
    if (typeof item.language === 'string' && VALID_LANGUAGES.includes(item.language as LanguageType)) {
      language = item.language as LanguageType;
    }

    // Rating validation
    const rating = Number(item.rating);
    const validRating = Number.isFinite(rating) ? Math.min(6, Math.max(0, rating)) : 0;

    // Pages validation
    const pages = Number(item.pages);
    const validPages = Number.isFinite(pages) && pages >= 0 ? pages : 0;

    // Status validation
    let status: 'read' | 'reading' | 'wishlist' | 'fichamento' = 'read';
    if (
      item.status === 'reading' ||
      item.status === 'wishlist' ||
      item.status === 'fichamento' ||
      item.status === 'read'
    ) {
      status = item.status;
    }

    // Fichamento validation
    let fichamento: FichamentoData | undefined = undefined;
    if (item.fichamento && typeof item.fichamento === 'object' && !Array.isArray(item.fichamento)) {
      const items = Array.isArray(item.fichamento.items)
        ? item.fichamento.items
            .filter((fi: unknown): fi is Record<string, unknown> => Boolean(fi) && typeof fi === 'object' && !Array.isArray(fi))
            .map((fi) => ({
              id: typeof fi.id === 'string' && fi.id.trim() ? fi.id : crypto.randomUUID(),
              page: typeof fi.page === 'string' ? fi.page : '',
              text: typeof fi.text === 'string' ? fi.text : '',
              ...(typeof fi.translation === 'string' && fi.translation.trim() ? { translation: fi.translation.trim() } : {}),
              ...(typeof fi.sectionId === 'string' && fi.sectionId ? { sectionId: fi.sectionId } : {}),
            }))
        : [];
      const sections = Array.isArray(item.fichamento.sections)
        ? item.fichamento.sections
            .filter((section: any) => section && typeof section === 'object' && typeof section.title === 'string' && section.title.trim() && typeof section.id === 'string')
            .map((section: any) => ({
              id: section.id,
              title: section.title.trim(),
              startPage: normalizeSectionStartPage(section.startPage),
              ...(typeof section.author === 'string' && section.author.trim() ? { author: section.author.trim() } : {}),
            }))
        : [];
      fichamento = {
        items,
        ...(typeof item.fichamento.reference === 'string' ? { reference: item.fichamento.reference } : {}),
        ...(sections.length ? { sections } : {}),
      };
    }

    const m = Number(item.monthId);
    const validMonthId = Number.isFinite(m) && m >= 1 ? Math.floor(m) : 1;
    const validYearBookId =
      typeof item.yearBookId === 'number' && Number.isFinite(item.yearBookId) && item.yearBookId >= 1
        ? item.yearBookId
        : undefined;

    const secondCoverUrl =
      typeof item.secondCoverUrl === 'string' && item.secondCoverUrl.trim()
        ? item.secondCoverUrl.trim()
        : undefined;

    const validatedBook: Book = {
      id,
      title: item.title.trim(),
      author: item.author.trim(),
      translator: typeof item.translator === 'string' && item.translator.trim() ? item.translator.trim() : undefined,
      year: Number.isFinite(Number(item.year)) ? Number(item.year) : 0,
      pages: validPages,
      nationality: typeof item.nationality === 'string' ? item.nationality.trim() : 'Brasil',
      continent: (typeof item.continent === 'string' && item.continent.trim() ? item.continent.trim() : 'América do Sul') as ContinentType,
      format,
      language,
      rating: validRating,
      month,
      monthId: validMonthId,
      readingYear,
      yearBookId: validYearBookId,
      coverUrl: typeof item.coverUrl === 'string' ? item.coverUrl.trim() : undefined,
      coverFallback: typeof item.coverFallback === 'string' && item.coverFallback.startsWith('data:image/') ? item.coverFallback : undefined,
      secondCoverUrl,
      secondCoverFallback:
        secondCoverUrl &&
        typeof item.secondCoverFallback === 'string' &&
        item.secondCoverFallback.startsWith('data:image/')
          ? item.secondCoverFallback
          : undefined,
      activeCover: secondCoverUrl && item.activeCover === 2 ? 2 : undefined,
      genre: typeof item.genre === 'string' && item.genre.trim() ? item.genre.trim() : undefined,
      dataSource: typeof item.dataSource === 'string' && item.dataSource.trim() ? item.dataSource.trim() : undefined,
      notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
      status,
      fichamento,
    };

    validatedBooks.push(validatedBook);
    statsByYear[readingYear] = (statsByYear[readingYear] || 0) + 1;
  }

  return {
    isValid: true,
    books: validatedBooks,
    totalRecords: validatedBooks.length,
    statsByYear,
    version,
  };
}
