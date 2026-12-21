import React, { useId, useMemo, useState } from 'react';
import { Book, MonthName } from '../types';
import { groupFichamentosByAuthor, hasContent, pageLabel } from '../utils/fichamento';
import {
  collectKnownAuthors,
  filterAuthorSuggestions,
  filterCountrySuggestions,
  suggestClosestCountry,
} from '../utils/autocomplete';
import {
  canonicalCountry,
  getCountryContinent,
  getCoverGradient,
  isKnownCountry,
  MONTHS_LIST,
} from '../utils/helpers';
import { currentYear } from '../utils/readingOrder';
import { quoteToPlainText } from '../utils/quoteText';
import { Modal } from './Modal';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { OptionalBookDetails } from './OptionalBookDetails';
import { CoverImage } from './CoverImage';
import { CoverInput } from './CoverInput';
import { CountryFlag } from './CountryFlag';
import { QuoteText } from './QuoteText';
import {
  ArrowRightCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileText,
  ListTree,
  Maximize2,
  MessageSquareText,
  Plus,
  Quote,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

export interface FichamentosViewProps {
  books: Book[];
  onOpenFichamento: (book: Book) => void;
  onCreateStandaloneFichamento: (
    draft: Omit<Book, 'id' | 'monthId'>,
  ) => Promise<{ error: string | null; book?: Book }>;
  onUpdateStandaloneBook: (book: Book) => Promise<string | null>;
  onDeleteBook: (id: number) => void;
  onPromoteToReading: (book: Book) => Promise<string | null>;
  onMarkAsRead: (book: Book) => void;
  onOpenCover: (book: Book) => void;
}

type OriginFilter = 'all' | 'readings' | 'standalone';
type SortOption = 'author' | 'quotes' | 'books';

function getOriginBadge(book: Book): { label: string; className: string } {
  if (book.status === 'fichamento') {
    return {
      label: 'Avulso',
      className:
        'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
    };
  }
  if (book.status === 'reading') {
    return {
      label: 'Lendo',
      className:
        'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (book.status === 'wishlist') {
    return {
      label: 'Desejos',
      className:
        'bg-sky-500/15 text-sky-300 border-sky-500/30',
    };
  }
  return {
    label: book.readingYear ? `Lido · ${book.readingYear}` : 'Lido',
    className:
      'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  };
}

function getFirstQuoteWithText(book: Book) {
  const items = book.fichamento?.items ?? [];
  return items.find((item) => Boolean(quoteToPlainText(item.text || '').trim()));
}

export const FichamentosView: React.FC<FichamentosViewProps> = ({
  books,
  onOpenFichamento,
  onCreateStandaloneFichamento,
  onUpdateStandaloneBook,
  onDeleteBook,
  onPromoteToReading,
  onMarkAsRead,
  onOpenCover,
}) => {
  const [search, setSearch] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('author');
  const [collapsedAuthors, setCollapsedAuthors] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState('');
  const [promotingId, setPromotingId] = useState<number | null>(null);

  // Create / Edit Standalone Fichamento Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [translator, setTranslator] = useState('');
  const [notes, setNotes] = useState('');
  const [nationality, setNationality] = useState('Brasil');
  const [nationalityDirty, setNationalityDirty] = useState(false);
  const [pubYear, setPubYear] = useState<number>(0);
  const [pages, setPages] = useState<number>(0);
  const [initialReference, setInitialReference] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverFallback, setCoverFallback] = useState<string | undefined>(undefined);
  const [coverPending, setCoverPending] = useState(false);
  const [secondCoverUrl, setSecondCoverUrl] = useState('');
  const [secondCoverFallback, setSecondCoverFallback] = useState<string | undefined>(undefined);
  const [secondCoverPending, setSecondCoverPending] = useState(false);
  const [flippedCovers, setFlippedCovers] = useState<Set<number>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const toggleFlippedCover = (bookId: number) => {
    setFlippedCovers((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  };

  const formId = useId();
  const headingId = `${formId}-heading`;
  const titleId = `${formId}-title`;
  const authorId = `${formId}-author`;
  const nationalityId = `${formId}-nationality`;
  const yearId = `${formId}-year`;
  const pagesId = `${formId}-pages`;
  const referenceId = `${formId}-reference`;
  const searchInputId = `${formId}-search`;
  const sortSelectId = `${formId}-sort`;

  const allGroups = useMemo(() => groupFichamentosByAuthor(books), [books]);

  const groups = useMemo(
    () =>
      groupFichamentosByAuthor(books, {
        search,
        filter: originFilter,
        sort: sortBy,
      }),
    [books, search, originFilter, sortBy],
  );

  const kpis = useMemo(() => {
    let totalFichamentos = 0;
    let totalQuotes = 0;
    let standaloneCount = 0;
    for (const group of allGroups) {
      totalFichamentos += group.books.length;
      totalQuotes += group.totalQuotes;
      for (const b of group.books) {
        if (b.status === 'fichamento') standaloneCount += 1;
      }
    }
    return {
      totalFichamentos,
      authorsCount: allGroups.length,
      totalQuotes,
      standaloneCount,
    };
  }, [allGroups]);

  const knownAuthors = useMemo(() => collectKnownAuthors(books), [books]);

  const extraCountries = useMemo(
    () =>
      Array.from(
        new Set(
          books
            .map((b) => canonicalCountry(b.nationality || ''))
            .filter(Boolean),
        ),
      ),
    [books],
  );

  const authorOptions: AutocompleteOption[] = useMemo(() => {
    return filterAuthorSuggestions(knownAuthors, author, 8).map((suggestion) => ({
      value: suggestion.name,
      label: suggestion.name,
      secondary: suggestion.primaryNationality,
      badge: `${suggestion.bookCount} ${suggestion.bookCount === 1 ? 'obra' : 'obras'}`,
      prefix: suggestion.primaryNationality ? (
        <CountryFlag country={suggestion.primaryNationality} size="xs" />
      ) : undefined,
    }));
  }, [knownAuthors, author]);

  const countryOptions: AutocompleteOption[] = useMemo(() => {
    return filterCountrySuggestions(nationality, extraCountries, 10).map((suggestion) => ({
      value: suggestion.name,
      label: suggestion.name,
      secondary: suggestion.aliasMatched ? `Alias: ${suggestion.aliasMatched}` : undefined,
      badge: suggestion.continent,
      prefix: <CountryFlag country={suggestion.name} size="xs" />,
    }));
  }, [nationality, extraCountries]);

  const trimmedNationality = nationality.trim();
  const isUnknownEnteredCountry =
    Boolean(trimmedNationality) && !isKnownCountry(trimmedNationality);

  const closestCountry = useMemo(
    () =>
      isUnknownEnteredCountry
        ? suggestClosestCountry(trimmedNationality, extraCountries)
        : null,
    [isUnknownEnteredCountry, trimmedNationality, extraCountries],
  );

  const openCreateModal = (prefillAuthor?: string, prefillNationality?: string) => {
    setEditingBook(null);
    setTitle('');
    setAuthor(prefillAuthor ?? '');
    setTranslator('');
    setNotes('');
    setNationality(prefillNationality ? canonicalCountry(prefillNationality) : 'Brasil');
    setNationalityDirty(false);
    setPubYear(0);
    setPages(0);
    setInitialReference('');
    setCoverUrl('');
    setCoverFallback(undefined);
    setCoverPending(false);
    setSecondCoverUrl('');
    setSecondCoverFallback(undefined);
    setSecondCoverPending(false);
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditModal = (book: Book) => {
    setEditingBook(book);
    setTitle(book.title);
    setAuthor(book.author);
    setTranslator(book.translator || '');
    setNotes(book.notes || '');
    setNationality(book.nationality || 'Brasil');
    setNationalityDirty(false);
    setPubYear(book.year > 0 ? book.year : 0);
    setPages(book.pages > 0 ? book.pages : 0);
    setInitialReference('');
    setCoverUrl(book.coverUrl || '');
    setCoverFallback(book.coverFallback);
    setCoverPending(false);
    setSecondCoverUrl(book.secondCoverUrl || '');
    setSecondCoverFallback(book.secondCoverFallback);
    setSecondCoverPending(false);
    setFormError('');
    setIsFormOpen(true);
  };

  const closeFormModal = () => {
    if (saving) return;
    setIsFormOpen(false);
  };

  const handleAuthorSelect = (option: AutocompleteOption) => {
    const matched = knownAuthors.find((item) => item.name === option.value);
    setAuthor(option.value);
    const shouldAutofillNationality =
      !nationalityDirty &&
      (!editingBook || !editingBook.nationality || editingBook.nationality === 'Brasil');
    if (matched?.primaryNationality && shouldAutofillNationality) {
      setNationality(matched.primaryNationality);
    }
  };

  const handleFormSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !author.trim() || saving || coverPending || secondCoverPending) return;

    const finalNationality = canonicalCountry(nationality) || 'Brasil';
    const continent = getCountryContinent(finalNationality);
    const trimmedCover = coverUrl.trim();
    const trimmedSecondCover = secondCoverUrl.trim();
    const cleanYear = Math.max(0, Number(pubYear) || 0);
    const cleanPages = Math.max(0, Number(pages) || 0);
    const cleanTranslator = translator.trim() || undefined;
    const cleanNotes = notes.trim() || undefined;

    setSaving(true);
    setFormError('');

    try {
      if (editingBook) {
        const updatedBook: Book = {
          ...editingBook,
          title: title.trim(),
          author: author.trim(),
          translator: cleanTranslator,
          notes: cleanNotes,
          nationality: finalNationality,
          continent,
          year: cleanYear,
          pages: cleanPages,
          coverUrl: trimmedCover || undefined,
          coverFallback: trimmedCover ? coverFallback : undefined,
          secondCoverUrl: trimmedSecondCover || undefined,
          secondCoverFallback: trimmedSecondCover ? secondCoverFallback : undefined,
        };
        const error = await onUpdateStandaloneBook(updatedBook);
        if (error) {
          setFormError(error);
          return;
        }
        setIsFormOpen(false);
      } else {
        const currentMonth: MonthName =
          MONTHS_LIST[new Date().getMonth()] ?? 'Janeiro';
        const trimmedRef = initialReference.trim();
        const draft: Omit<Book, 'id' | 'monthId'> = {
          title: title.trim(),
          author: author.trim(),
          translator: cleanTranslator,
          notes: cleanNotes,
          year: cleanYear,
          pages: cleanPages,
          nationality: finalNationality,
          continent,
          format: 'Físico',
          language: 'Português',
          rating: 0,
          readingYear: currentYear(),
          month: currentMonth,
          status: 'fichamento',
          coverUrl: trimmedCover || undefined,
          coverFallback: trimmedCover ? coverFallback : undefined,
          secondCoverUrl: trimmedSecondCover || undefined,
          secondCoverFallback: trimmedSecondCover ? secondCoverFallback : undefined,
          fichamento: {
            items: [],
            ...(trimmedRef ? { reference: trimmedRef } : {}),
          },
        };
        const result = await onCreateStandaloneFichamento(draft);
        if (result.error) {
          setFormError(result.error);
          return;
        }
        setIsFormOpen(false);
        if (result.book) {
          onOpenFichamento(result.book);
        }
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Falha ao salvar o fichamento.',
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleAuthorGroup = (authorName: string) => {
    setCollapsedAuthors((prev) => {
      const next = new Set(prev);
      if (next.has(authorName)) next.delete(authorName);
      else next.add(authorName);
      return next;
    });
  };

  const expandAll = () => setCollapsedAuthors(new Set());
  const collapseAll = () =>
    setCollapsedAuthors(new Set(groups.map((g) => g.author)));

  const handlePromote = async (book: Book) => {
    if (promotingId !== null) return;
    setPromotingId(book.id);
    setActionError('');
    try {
      const error = await onPromoteToReading(book);
      if (error) setActionError(error);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível mover para Lendo.',
      );
    } finally {
      setPromotingId(null);
    }
  };

  const displayNationality = canonicalCountry(nationality) || 'Brasil';
  const detectedContinent = getCountryContinent(displayNationality);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-stone-900/90 border border-stone-800 px-5 py-4 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500/15 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
            <FileText size={20} />
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-stone-100">
              Fichamentos
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Citações e anotações organizadas por autor, reunindo leituras do diário e fichamentos avulsos
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-on-accent font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
        >
          <Plus size={16} />
          <span>+ Novo Fichamento Avulso</span>
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-stone-400 text-xs font-medium">
            <span>Total de Fichamentos</span>
            <span className="p-1.5 bg-amber-50 dark:bg-amber-950/50 text-amber-500 rounded-lg">
              <FileText size={16} />
            </span>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-100 font-mono">
              {kpis.totalFichamentos}
            </span>
            <p className="text-[11px] text-stone-400 mt-0.5">Obras fichadas</p>
          </div>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-stone-400 text-xs font-medium">
            <span>Autores</span>
            <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-500 rounded-lg">
              <Users size={16} />
            </span>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-100 font-mono">
              {kpis.authorsCount}
            </span>
            <p className="text-[11px] text-stone-400 mt-0.5">Autores representados</p>
          </div>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-stone-400 text-xs font-medium">
            <span>Citações/Trechos</span>
            <span className="p-1.5 bg-sky-50 dark:bg-sky-950/50 text-sky-500 rounded-lg">
              <Quote size={16} />
            </span>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-100 font-mono">
              {kpis.totalQuotes}
            </span>
            <p className="text-[11px] text-stone-400 mt-0.5">Registros no acervo</p>
          </div>
        </div>

        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200/80 dark:border-stone-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-stone-400 text-xs font-medium">
            <span>Avulsos</span>
            <span className="p-1.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-400 rounded-lg">
              <BookOpen size={16} />
            </span>
          </div>
          <div className="mt-2">
            <span className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-stone-100 font-mono">
              {kpis.standaloneCount}
            </span>
            <p className="text-[11px] text-stone-400 mt-0.5">Fora do diário mensal</p>
          </div>
        </div>
      </div>

      {/* Action error banner */}
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="Fechar aviso"
            className="text-rose-300 hover:text-rose-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Controls Bar */}
      <div className="bg-stone-900/80 border border-stone-800 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search input */}
          <div className="relative flex-1">
            <label htmlFor={searchInputId} className="sr-only">
              Buscar fichamentos
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-500"
            />
            <input
              id={searchInputId}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por autor, título, referência, seção ou trecho..."
              className="w-full pl-9 pr-8 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs sm:text-sm text-stone-100 placeholder-stone-500 focus:outline-none focus:border-amber-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Origin filter */}
          <div
            role="group"
            aria-label="Filtrar por origem"
            className="inline-flex items-center rounded-xl bg-stone-950 border border-stone-800 p-1 shrink-0"
          >
            {(
              [
                { key: 'all', label: 'Todos' },
                { key: 'readings', label: 'De Leituras' },
                { key: 'standalone', label: 'Avulsos' },
              ] as const
            ).map((option) => {
              const active = originFilter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setOriginFilter(option.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-on-accent shadow-xs'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {/* Sort selector */}
          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor={sortSelectId}
              className="text-xs font-medium text-stone-400 whitespace-nowrap"
            >
              Ordenar:
            </label>
            <select
              id={sortSelectId}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              <option value="author">Autor A-Z</option>
              <option value="quotes">Mais citações</option>
              <option value="books">Mais obras</option>
            </select>
          </div>

          {/* Expand / Collapse all */}
          {groups.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-2 bg-stone-950 hover:bg-stone-800 border border-stone-800 rounded-xl text-xs font-medium text-stone-300 transition-colors cursor-pointer"
              >
                Expandir todos
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-2 bg-stone-950 hover:bg-stone-800 border border-stone-800 rounded-xl text-xs font-medium text-stone-300 transition-colors cursor-pointer"
              >
                Recolher todos
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Empty States or Author Groups */}
      {allGroups.length === 0 ? (
        <div className="text-center py-16 px-4 bg-stone-900/40 border border-dashed border-stone-800 rounded-3xl space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-stone-800/80 text-stone-500 flex items-center justify-center mx-auto border border-stone-700/50">
            <FileText size={24} />
          </div>
          <h3 className="text-sm font-medium text-stone-300">
            Nenhum fichamento registrado ainda
          </h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            Registre citações em qualquer leitura do Diário ou da aba Lendo, ou crie um fichamento avulso para livros consultados fora da fila de leitura.
          </p>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-on-accent font-bold text-xs rounded-xl transition-all cursor-pointer shadow-sm mt-2"
          >
            <Plus size={14} /> Novo Fichamento Avulso
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="text-center py-12 px-4 bg-stone-900/40 border border-dashed border-stone-800 rounded-2xl space-y-3">
          <p className="text-sm text-stone-300 font-medium">
            Nenhum fichamento encontrado para os filtros atuais.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setOriginFilter('all');
            }}
            className="px-3.5 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const isExpanded = !collapsedAuthors.has(group.author);
            return (
              <section
                key={group.author}
                className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 shadow-sm overflow-hidden"
              >
                {/* Author Section Header */}
                <div className="px-4 sm:px-5 py-3.5 bg-stone-50 dark:bg-stone-950/60 border-b border-stone-200/70 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleAuthorGroup(group.author)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer group/toggle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
                  >
                    <span className="p-1 rounded-lg text-stone-400 group-hover/toggle:text-amber-400 group-hover/toggle:bg-stone-800/70 transition-colors shrink-0">
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100 truncate">
                        {group.author}
                      </h3>
                      {group.nationality && (
                        <CountryFlag
                          country={group.nationality}
                          size="sm"
                          className="shrink-0"
                        />
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-stone-200/70 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-300/60 dark:border-stone-700">
                        {group.books.length} {group.books.length === 1 ? 'obra' : 'obras'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-amber-500/15 text-amber-400 border border-amber-500/30">
                        {group.totalQuotes} {group.totalQuotes === 1 ? 'citação' : 'citações'}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCreateModal(group.author, group.nationality)}
                    className="px-3 py-1.5 bg-stone-800 hover:bg-amber-500 text-amber-300 hover:text-on-accent border border-stone-700 hover:border-amber-400 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    <Plus size={13} />
                    <span>+ Novo deste autor</span>
                  </button>
                </div>

                {/* Author Books Grid */}
                {isExpanded && (
                  <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {group.books.map((book) => {
                      const coverBg = getCoverGradient(book.id, book.title);
                      const origin = getOriginBadge(book);
                      const quoteCount = (book.fichamento?.items ?? []).filter(hasContent).length;
                      const sectionCount = (book.fichamento?.sections ?? []).length;
                      const firstQuote = getFirstQuoteWithText(book);
                      const isStandalone = book.status === 'fichamento';
                      const hasSecondCover = Boolean(book.secondCoverUrl?.trim());
                      const showingSecond = hasSecondCover && flippedCovers.has(book.id);

                      return (
                        <article
                          key={book.id}
                          className="bg-stone-50/70 dark:bg-stone-950/50 rounded-xl border border-stone-200/80 dark:border-stone-800 p-4 flex flex-col justify-between gap-3 hover:border-stone-300 dark:hover:border-stone-700 transition-colors"
                        >
                          <div className="flex gap-3.5 items-start">
                            {/* Clickable Cover Thumbnail */}
                            <div className="shrink-0 w-16 sm:w-20 self-start relative">
                              <button
                                type="button"
                                onClick={() => onOpenCover(book)}
                                title={`Ver capa de ${book.title}`}
                                aria-label={`Ver capa destacada de ${book.title}`}
                                className="block w-full rounded-md shadow-inner overflow-hidden border border-stone-300/40 dark:border-stone-700 relative cursor-pointer group/cover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                              >
                                <CoverImage
                                  src={showingSecond ? book.secondCoverUrl : book.coverUrl}
                                  fallbackSrc={showingSecond ? book.secondCoverFallback : book.coverFallback}
                                  alt={showingSecond ? `${book.title} (segunda capa)` : book.title}
                                  className="block w-full h-auto"
                                  fallback={
                                    <div
                                      className={`w-full h-24 sm:h-28 bg-gradient-to-br ${coverBg} p-2 flex flex-col justify-between select-none text-left`}
                                    >
                                      <div className="text-[9px] font-bold uppercase tracking-wider line-clamp-2 leading-tight opacity-90">
                                        {book.title}
                                      </div>
                                      <div>
                                        <div className="text-[8px] opacity-80 line-clamp-1 italic">
                                          {book.author}
                                        </div>
                                        {book.year > 0 && (
                                          <div className="text-[8px] font-mono mt-0.5 opacity-70">
                                            {book.year}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  }
                                />
                                <div className="pointer-events-none absolute inset-0 bg-stone-950/50 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-amber-300">
                                  <Maximize2 size={15} className="drop-shadow-md" />
                                </div>
                              </button>

                              {hasSecondCover && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFlippedCover(book.id);
                                  }}
                                  title={showingSecond ? 'Mostrar capa 1' : 'Mostrar capa 2'}
                                  aria-label={showingSecond ? 'Mostrar capa 1' : 'Mostrar capa 2'}
                                  className="absolute bottom-1 right-1 z-10 px-1.5 py-0.5 rounded bg-stone-950/85 hover:bg-amber-500 text-amber-300 hover:text-on-accent border border-amber-500/40 text-[9px] font-mono font-bold leading-none shadow-sm transition-colors cursor-pointer"
                                >
                                  {showingSecond ? '2/2' : '1/2'}
                                </button>
                              )}
                            </div>

                            {/* Book Info & Quote Snippet */}
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100 leading-snug">
                                  {book.title}
                                </h4>
                                <span
                                  className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold ${origin.className}`}
                                >
                                  {origin.label}
                                </span>
                              </div>

                              {book.translator && (
                                <p className="text-[11px] italic text-stone-500 dark:text-stone-400/90 -mt-1">
                                  Trad. {book.translator}
                                </p>
                              )}

                              {/* Metadata badges */}
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                                {book.year > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-200/60 dark:bg-stone-800/80 border border-stone-300/50 dark:border-stone-700/60 font-mono">
                                    <Calendar size={11} className="text-stone-400" />
                                    {book.year}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono">
                                  <Quote size={11} />
                                  {quoteCount} {quoteCount === 1 ? 'citação' : 'citações'}
                                </span>
                                {sectionCount > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-200/60 dark:bg-stone-800/80 border border-stone-300/50 dark:border-stone-700/60 font-mono">
                                    <ListTree size={11} className="text-stone-400" />
                                    {sectionCount} {sectionCount === 1 ? 'seção' : 'seções'}
                                  </span>
                                )}
                              </div>

                              {/* First quote preview */}
                              {firstQuote ? (
                                <div className="rounded-lg bg-stone-900/60 border border-stone-800/80 px-3 py-2 space-y-1">
                                  {firstQuote.page.trim() && (
                                    <span className="inline-block font-mono text-[10px] font-semibold text-amber-300">
                                      {pageLabel(firstQuote.page)}
                                    </span>
                                  )}
                                  <blockquote className="border-l-2 border-amber-500/40 pl-2.5 font-serif text-xs leading-relaxed text-stone-300 line-clamp-3 break-words">
                                    <QuoteText text={firstQuote.text} />
                                  </blockquote>
                                </div>
                              ) : (
                                <p className="text-xs italic text-stone-500">
                                  Nenhuma citação registrada ainda.
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Card Actions */}
                          <div className="pt-2.5 border-t border-stone-200/70 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenFichamento(book)}
                                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-on-accent font-bold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                              >
                                <FileText size={13} />
                                <span>Abrir Fichamento</span>
                              </button>
                              {book.notes?.trim() && (
                                <button
                                  type="button"
                                  onClick={() => onOpenCover(book)}
                                  className="p-1.5 rounded-lg text-amber-400/85 hover:text-amber-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                                  title={book.notes.trim()}
                                  aria-label="Ver comentário da obra"
                                >
                                  <MessageSquareText size={14} />
                                </button>
                              )}
                            </div>

                            {isStandalone && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(book)}
                                  className="px-2.5 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1"
                                  title="Editar dados da obra"
                                >
                                  <Edit3 size={12} />
                                  <span>Editar dados</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={promotingId === book.id}
                                  onClick={() => void handlePromote(book)}
                                  className="px-2.5 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                  title="Mover para a aba Lendo"
                                >
                                  <ArrowRightCircle size={12} />
                                  <span>Mover para Lendo</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMarkAsRead(book)}
                                  className="px-2.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1"
                                  title="Marcar como Lido no Diário"
                                >
                                  <CheckCircle2 size={12} />
                                  <span>Marcar como Lido</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteBook(book.id)}
                                  className="p-1.5 text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                                  title="Excluir fichamento"
                                  aria-label={`Excluir ${book.title}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Standalone Fichamento Create / Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={closeFormModal}
        labelledBy={headingId}
        maxWidthClass="max-w-xl"
      >
        <div className="px-6 py-4 bg-stone-900 text-stone-100 flex items-center justify-between border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
              <FileText size={18} />
            </span>
            <div>
              <h3 id={headingId} className="font-serif font-bold text-lg text-amber-100">
                {editingBook ? 'Editar Dados do Fichamento' : 'Novo Fichamento Avulso'}
              </h3>
              <p className="text-xs text-stone-400">
                {editingBook
                  ? 'Atualize os dados bibliográficos da obra avulsa'
                  : 'Cadastre a obra para iniciar o fichamento sem adicioná-la às leituras'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeFormModal}
            aria-label="Fechar"
            className="p-1 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4 overflow-y-auto">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor={titleId}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Título do Livro *
            </label>
            <input
              id={titleId}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Grande Sertão: Veredas"
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor={authorId}
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Autor *
              </label>
              <AutocompleteInput
                id={authorId}
                value={author}
                onChange={setAuthor}
                onSelectOption={handleAuthorSelect}
                options={authorOptions}
                placeholder="Ex: João Guimarães Rosa"
                required
              />
            </div>

            <div>
              <label
                htmlFor={nationalityId}
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Nacionalidade
              </label>
              <AutocompleteInput
                id={nationalityId}
                value={nationality}
                onChange={(val) => {
                  setNationality(val);
                  setNationalityDirty(true);
                }}
                onSelectOption={(option) => {
                  setNationality(canonicalCountry(option.value));
                  setNationalityDirty(true);
                }}
                onBlur={() => {
                  const canonical = canonicalCountry(nationality);
                  if (canonical && canonical !== nationality) {
                    setNationality(canonical);
                  }
                }}
                options={countryOptions}
                leadingAdornment={<CountryFlag country={nationality} size="xs" />}
                placeholder="Ex: Brasil, Rússia, França..."
              />
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-[10px] text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 font-medium">
                  <CountryFlag country={displayNationality} size="xs" />
                  <span>{displayNationality}</span>
                  <span>&bull;</span>
                  <span>{detectedContinent}</span>
                </span>
              </div>
              {closestCountry && (
                <button
                  type="button"
                  onClick={() => {
                    setNationality(closestCountry);
                    setNationalityDirty(true);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                >
                  Você quis dizer <strong>{closestCountry}</strong>?
                </button>
              )}
            </div>
          </div>

          <OptionalBookDetails
            baseId={`${formId}-optional`}
            translator={translator}
            onTranslatorChange={setTranslator}
            notes={notes}
            onNotesChange={setNotes}
            secondCoverUrl={secondCoverUrl}
            onSecondCoverUrlChange={setSecondCoverUrl}
            onSecondCoverFallbackChange={setSecondCoverFallback}
            onSecondCoverPendingChange={setSecondCoverPending}
            books={books}
            resetKey={`${isFormOpen}-${editingBook?.id ?? 'new'}`}
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={yearId}
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Ano Publicação
              </label>
              <input
                id={yearId}
                type="number"
                min={0}
                value={pubYear || ''}
                onChange={(e) => setPubYear(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Desconhecido"
                className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>

            <div>
              <label
                htmlFor={pagesId}
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Páginas
              </label>
              <input
                id={pagesId}
                type="number"
                min={0}
                value={pages || ''}
                onChange={(e) => setPages(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Páginas"
                className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>
          </div>

          {!editingBook && (
            <div>
              <label
                htmlFor={referenceId}
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Referência Bibliográfica inicial
              </label>
              <input
                id={referenceId}
                type="text"
                value={initialReference}
                onChange={(e) => setInitialReference(e.target.value)}
                placeholder="Opcional — ex: ROSA, João Guimarães. Grande Sertão: Veredas. 1956."
                className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>
          )}

          <CoverInput
            value={coverUrl}
            onChange={setCoverUrl}
            onFallbackChange={setCoverFallback}
            onPendingChange={setCoverPending}
          />

          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeFormModal}
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || coverPending || secondCoverPending}
              className="flex items-center gap-2 px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow transition-all cursor-pointer disabled:opacity-50"
            >
              <Save size={15} />
              <span>
                {saving
                  ? 'Salvando...'
                  : editingBook
                    ? 'Salvar Alterações'
                    : 'Criar e Abrir Fichamento'}
              </span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
