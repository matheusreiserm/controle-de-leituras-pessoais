import React, { useState, useMemo, useId } from 'react';
import { CoverInput } from './CoverInput';
import { CoverImage } from './CoverImage';
import { Modal } from './Modal';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { OptionalBookDetails } from './OptionalBookDetails';
import { Book, FormatType, LanguageType, MonthName } from '../types';
import {
  MONTHS_LIST,
  getCountryContinent,
  canonicalCountry,
  isKnownCountry,
  getCoverGradient,
  getContinentColors,
  languageOptions,
} from '../utils/helpers';
import {
  collectKnownAuthors,
  filterAuthorSuggestions,
  filterCountrySuggestions,
  suggestClosestCountry,
} from '../utils/autocomplete';
import { StarRating } from './StarRating';
import { CountryFlag } from './CountryFlag';
import {
  Plus,
  BookOpen,
  Calendar,
  Edit3,
  Trash2,
  Globe,
  FileText,
  Smartphone,
  HardDrive,
  Headphones,
  Maximize2,
  CheckCircle2,
  MessageSquareText,
  X,
  Sparkles,
} from 'lucide-react';

interface ReadingViewProps {
  books: Book[];
  onAddReading: (bookData: Omit<Book, 'id' | 'monthId'>) => Promise<string | null>;
  onEditReading: (book: Book) => void;
  onDeleteReading: (id: number) => void;
  onCompleteReading: (bookId: number, rating: number, month: MonthName, year: number, notes?: string) => void;
  onOpenCover: (book: Book) => void;
  onOpenFichamento: (book: Book) => void;
}

export const ReadingView: React.FC<ReadingViewProps> = ({
  books,
  onAddReading,
  onEditReading,
  onDeleteReading,
  onCompleteReading,
  onOpenCover,
  onOpenFichamento,
}) => {
  const baseId = useId();
  const readingBooks = useMemo(() => books.filter((b) => b.status === 'reading'), [books]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [completingBook, setCompletingBook] = useState<Book | null>(null);

  // Completion modal state
  const getCurrentMonthName = (): MonthName => {
    const monthIdx = new Date().getMonth();
    return MONTHS_LIST[monthIdx] || 'Agosto';
  };
  const getCurrentYear = () => new Date().getFullYear();
  const currentYear = getCurrentYear();

  const [completionRating, setCompletionRating] = useState<number>(5);
  const [completionMonth, setCompletionMonth] = useState<MonthName>(getCurrentMonthName());
  const [completionYear, setCompletionYear] = useState<number>(currentYear);
  const [completionNotes, setCompletionNotes] = useState('');
  const [flippedCovers, setFlippedCovers] = useState<Set<number>>(() => new Set());

  const toggleFlippedCover = (bookId: number) => {
    setFlippedCovers((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  };

  // Add Reading Form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [translator, setTranslator] = useState('');
  const [notes, setNotes] = useState('');
  const [pubYear, setPubYear] = useState<number>(0);
  const [pages, setPages] = useState<number>(0);
  const [nationality, setNationality] = useState('Brasil');
  const [nationalityEdited, setNationalityEdited] = useState(false);
  const [format, setFormat] = useState<FormatType>('Físico');
  const [language, setLanguage] = useState<LanguageType>('Português');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverFallback, setCoverFallback] = useState<string | undefined>(undefined);
  const [coverPending, setCoverPending] = useState(false);
  const [secondCoverUrl, setSecondCoverUrl] = useState('');
  const [secondCoverFallback, setSecondCoverFallback] = useState<string | undefined>(undefined);
  const [secondCoverPending, setSecondCoverPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const knownAuthors = useMemo(() => collectKnownAuthors(books), [books]);

  const authorLookup = useMemo(
    () => new Map(knownAuthors.map((entry) => [entry.name, entry])),
    [knownAuthors]
  );

  const authorOptions = useMemo<AutocompleteOption[]>(
    () =>
      filterAuthorSuggestions(knownAuthors, author).map((entry) => ({
        value: entry.name,
        label: entry.name,
        secondary: entry.primaryNationality,
        badge: `${entry.bookCount} ${entry.bookCount === 1 ? 'obra' : 'obras'}`,
      })),
    [knownAuthors, author]
  );

  const extraCountries = useMemo(
    () => books.map((b) => b.nationality).filter((c): c is string => Boolean(c && c.trim())),
    [books]
  );

  const countryOptions = useMemo<AutocompleteOption[]>(
    () =>
      filterCountrySuggestions(nationality, extraCountries).map((entry) => ({
        value: entry.name,
        label: entry.name,
        secondary: entry.aliasMatched ? `Alias: ${entry.aliasMatched}` : undefined,
        badge: entry.continent,
        prefix: <CountryFlag country={entry.name} size="xs" />,
      })),
    [nationality, extraCountries]
  );

  const countryTypoSuggestion = useMemo(
    () =>
      nationality.trim() && !isKnownCountry(nationality)
        ? suggestClosestCountry(nationality, extraCountries)
        : null,
    [nationality, extraCountries]
  );

  const handleOpenAdd = () => {
    setTitle('');
    setAuthor('');
    setTranslator('');
    setNotes('');
    setPubYear(0);
    setPages(0);
    setNationality('Brasil');
    setNationalityEdited(false);
    setFormat('Físico');
    setLanguage('Português');
    setCoverUrl('');
    setCoverFallback(undefined);
    setCoverPending(false);
    setSecondCoverUrl('');
    setSecondCoverFallback(undefined);
    setSecondCoverPending(false);
    setSaveError('');
    setIsAddModalOpen(true);
  };

  const handleSelectAuthor = (option: AutocompleteOption) => {
    setAuthor(option.value);
    const primaryNat = authorLookup.get(option.value)?.primaryNationality ?? option.secondary;
    if (primaryNat && !nationalityEdited) {
      setNationality(canonicalCountry(primaryNat));
    }
  };

  const handleNationalityBlur = () => {
    if (nationality.trim()) {
      setNationality(canonicalCountry(nationality));
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || saving || coverPending || secondCoverPending) return;

    const canonical = canonicalCountry(nationality);
    const continent = getCountryContinent(canonical);
    setSaving(true);
    setSaveError('');
    try {
      const error = await onAddReading({
        title: title.trim(),
        author: author.trim(),
        translator: translator.trim() || undefined,
        notes: notes.trim() || undefined,
        year: Number(pubYear) || 0,
        pages: Number(pages) || 0,
        nationality: canonical,
        continent,
        format,
        language,
        rating: 0,
        readingYear: getCurrentYear(),
        month: getCurrentMonthName(),
        status: 'reading',
        coverUrl: coverUrl.trim() || undefined,
        coverFallback: coverUrl.trim() ? coverFallback : undefined,
        secondCoverUrl: secondCoverUrl.trim() || undefined,
        secondCoverFallback: secondCoverUrl.trim() ? secondCoverFallback : undefined,
      });

      if (error) {
        setSaveError(error);
        return;
      }
      setIsAddModalOpen(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Falha ao salvar o livro.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartComplete = (book: Book) => {
    setCompletingBook(book);
    setCompletionRating(5);
    setCompletionMonth(getCurrentMonthName());
    setCompletionYear(getCurrentYear());
    setCompletionNotes(book.notes || '');
  };

  const handleConfirmComplete = () => {
    if (!completingBook) return;
    onCompleteReading(completingBook.id, completionRating, completionMonth, completionYear, completionNotes);
    setCompletingBook(null);
  };

  const getFormatIcon = (fmt: string) => {
    switch (fmt) {
      case 'Kindle':
        return <Smartphone size={13} className="text-cyan-600 dark:text-cyan-400" />;
      case 'PDF':
        return <FileText size={13} className="text-red-600 dark:text-red-400" />;
      case 'Archive.org':
        return <HardDrive size={13} className="text-amber-600 dark:text-amber-400" />;
      case 'Audible':
      case 'Físico/Audible':
        return <Headphones size={13} className="text-purple-600 dark:text-purple-400" />;
      default:
        return <BookOpen size={13} className="text-emerald-600 dark:text-emerald-400" />;
    }
  };

  const addHeadingId = `${baseId}-add-heading`;
  const completeHeadingId = `${baseId}-complete-heading`;
  const canonicalPreview = canonicalCountry(nationality);

  return (
    <div className="space-y-6 pb-12">
      {/* Discreet Header Toolbar */}
      <div className="flex items-center justify-between bg-stone-900/90 border border-stone-800 px-5 py-3.5 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-amber-500/15 text-amber-400 rounded-xl border border-amber-500/30">
            <BookOpen size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-serif font-bold text-stone-100">Lendo</h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {readingBooks.length} {readingBooks.length === 1 ? 'leitura' : 'leituras'} em andamento
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Acompanhe suas leituras atuais e registre fichamentos em tempo real
            </p>
          </div>
        </div>

        {/* Discreet '+' Button */}
        <button
          type="button"
          onClick={handleOpenAdd}
          className="p-2.5 bg-stone-800 hover:bg-amber-500 hover:text-on-accent text-amber-400 border border-stone-700 hover:border-amber-400 rounded-xl transition-all shadow-sm cursor-pointer flex items-center gap-1.5 text-xs font-semibold group"
          title="Adicionar leitura em andamento"
        >
          <Plus size={16} className="transition-transform group-hover:scale-110" />
          <span className="hidden sm:inline">Nova Leitura</span>
        </button>
      </div>

      {/* Book Grid */}
      {readingBooks.length === 0 ? (
        <div className="text-center py-16 px-4 bg-stone-900/40 border border-dashed border-stone-800 rounded-3xl space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-stone-800/80 text-stone-500 flex items-center justify-center mx-auto border border-stone-700/50">
            <BookOpen size={24} />
          </div>
          <h3 className="text-sm font-medium text-stone-300">Nenhuma leitura em andamento</h3>
          <p className="text-xs text-stone-500 max-w-sm mx-auto">
            Clique no botão <strong>+</strong> no topo para adicionar o livro que você está lendo agora e começar a registrar seus fichamentos.
          </p>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-on-accent font-bold text-xs rounded-xl transition-all cursor-pointer shadow-sm mt-2"
          >
            <Plus size={14} /> Adicionar Leitura
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {readingBooks.map((book) => {
            const coverBg = getCoverGradient(book.id, book.title);
            const fichamentoCount =
              book.fichamento?.items?.filter((i) => i.text.trim() || i.page.trim()).length || 0;
            const displayCountry = canonicalCountry(book.nationality);
            const hasSecondCover = Boolean(book.secondCoverUrl?.trim());
            const showingSecond = hasSecondCover && flippedCovers.has(book.id);

            return (
              <div
                key={book.id}
                className="group relative bg-white dark:bg-stone-900 rounded-xl border border-stone-200/80 dark:border-stone-800 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                {/* Top Header Tag */}
                <div className="flex items-center justify-between px-3 py-2 bg-stone-50 dark:bg-stone-900/60 border-b border-stone-100 dark:border-stone-800/80 text-xs text-stone-600 dark:text-stone-400 font-mono">
                  <span className="font-bold text-amber-800 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200/60 dark:border-amber-900/50 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                    Lendo
                  </span>
                  <div className="flex items-center gap-1.5 font-sans font-medium text-stone-500">
                    <span>{book.format}</span>
                    <span className="text-stone-300 dark:text-stone-700">•</span>
                    <span className="text-stone-400">{book.pages} pág</span>
                  </div>
                </div>

                {/* Main Body */}
                <div className="p-3.5 flex gap-3 items-start flex-1">
                  {/* Cover Thumbnail - Clickable */}
                  <div
                    onClick={() => onOpenCover(book)}
                    className="shrink-0 w-20 self-start rounded-md shadow-inner overflow-hidden border border-stone-300/40 dark:border-stone-700 relative group-hover:scale-102 transition-transform cursor-pointer group/cover"
                    title="Clique para ver a capa destacada ou abrir o fichamento"
                  >
                    <CoverImage
                      src={showingSecond ? book.secondCoverUrl : book.coverUrl}
                      fallbackSrc={showingSecond ? book.secondCoverFallback : book.coverFallback}
                      alt={showingSecond ? `${book.title} (segunda capa)` : book.title}
                      className="block w-full h-auto"
                      fallback={
                        <div
                          className={`w-full h-28 bg-gradient-to-br ${coverBg} p-2 flex flex-col justify-between select-none text-left`}
                        >
                          <div className="text-[10px] font-bold uppercase tracking-wider line-clamp-2 leading-tight opacity-90">
                            {book.title}
                          </div>
                          <div>
                            <div className="text-[9px] opacity-80 line-clamp-1 italic">{book.author}</div>
                            <div className="text-[8px] font-mono mt-1 opacity-70">{book.year}</div>
                          </div>
                        </div>
                      }
                    />

                    {/* Hover Overlay */}
                    <div className="pointer-events-none absolute inset-0 bg-stone-950/50 opacity-0 group-hover/cover:opacity-100 transition-opacity flex items-center justify-center text-amber-300">
                      <Maximize2 size={16} className="drop-shadow-md" />
                    </div>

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

                  {/* Info */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[7rem] space-y-1.5">
                    <div>
                      <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm leading-snug line-clamp-2">
                        {book.title}
                      </h3>
                      <p className="text-xs font-medium text-stone-600 dark:text-stone-400 mt-0.5 line-clamp-1">
                        {book.author}
                      </p>
                      {book.translator && (
                        <p
                          className="text-[11px] italic text-stone-500 dark:text-stone-400/90 line-clamp-1"
                          title={`Tradução: ${book.translator}`}
                        >
                          Trad. {book.translator}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 my-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-400">
                        <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200/50 dark:border-stone-700/50">
                          <CountryFlag country={displayCountry} size="xs" />
                          <span className="font-medium">{displayCountry}</span>
                        </span>

                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200/50 dark:border-stone-700/50">
                          <Calendar size={11} className="text-stone-400" />
                          <span>{book.year}</span>
                        </span>
                      </div>
                    </div>

                    {/* Footer format & language */}
                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-stone-100 dark:border-stone-800/80">
                      <span className="inline-flex items-center gap-1 font-medium text-stone-600 dark:text-stone-400">
                        {getFormatIcon(book.format)}
                        <span>{book.format}</span>
                      </span>

                      <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/40 dark:border-amber-800/40">
                        {book.language}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action buttons bar */}
                <div className="px-3 py-2 bg-stone-50/80 dark:bg-stone-950/40 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between text-xs text-stone-500 mt-auto">
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                      getContinentColors(book.continent).badgeLight
                    }`}
                  >
                    <Globe size={10} /> {book.continent}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {book.notes?.trim() && (
                      <button
                        type="button"
                        onClick={() => onOpenCover(book)}
                        className="p-1.5 rounded-lg text-amber-400/85 hover:text-amber-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                        title={book.notes.trim()}
                        aria-label="Ver comentário da leitura"
                      >
                        <MessageSquareText size={14} />
                      </button>
                    )}

                    {/* Fichamento button */}
                    <button
                      type="button"
                      onClick={() => onOpenFichamento(book)}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer relative"
                      title="Fichamento de leitura (anotações e citações)"
                    >
                      <FileText size={14} />
                      {fichamentoCount > 0 && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 text-[8px] text-on-accent font-bold flex items-center justify-center">
                          {fichamentoCount}
                        </span>
                      )}
                    </button>

                    {/* Edit button */}
                    <button
                      type="button"
                      onClick={() => onEditReading(book)}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      title="Editar informações"
                    >
                      <Edit3 size={14} />
                    </button>

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={() => onDeleteReading(book.id)}
                      className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 size={14} />
                    </button>

                    {/* Discreet 'Concluir Leitura' Button */}
                    <button
                      type="button"
                      onClick={() => handleStartComplete(book)}
                      className="ml-1 px-2.5 py-1 bg-emerald-500/15 hover:bg-emerald-500 text-emerald-400 hover:text-on-accent border border-emerald-500/30 hover:border-emerald-400 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                      title="Concluir leitura e enviar para o Diário Mensal"
                    >
                      <CheckCircle2 size={13} />
                      <span>Concluir</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Reading Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        labelledBy={addHeadingId}
        panelClassName="bg-stone-900 border border-stone-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh] focus:outline-none"
      >
        <div className="px-6 py-4 bg-stone-950/80 border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
              <BookOpen size={18} />
            </span>
            <div>
              <h3 id={addHeadingId} className="font-serif font-bold text-base text-amber-100">
                Adicionar Leitura em Andamento
              </h3>
              <p className="text-xs text-stone-400">
                Registre o livro para acompanhar o progresso e fichamento
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            aria-label="Fechar"
            className="p-1 text-stone-400 hover:text-stone-200 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleAddSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="space-y-1">
            <label htmlFor={`${baseId}-title`} className="block text-xs font-semibold text-stone-300">
              Título do Livro *
            </label>
            <input
              id={`${baseId}-title`}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Dom Quixote"
              className="w-full px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 placeholder-stone-600 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor={`${baseId}-author`} className="block text-xs font-semibold text-stone-300">
                Autor *
              </label>
              <AutocompleteInput
                id={`${baseId}-author`}
                required
                value={author}
                onChange={setAuthor}
                onSelectOption={handleSelectAuthor}
                options={authorOptions}
                placeholder="Ex: Miguel de Cervantes"
                inputClassName="!bg-stone-950 !border-stone-800 !text-xs !text-stone-100 !placeholder-stone-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${baseId}-nationality`} className="block text-xs font-semibold text-stone-300">
                Nacionalidade do Autor
              </label>
              <AutocompleteInput
                id={`${baseId}-nationality`}
                value={nationality}
                onChange={(val) => {
                  setNationality(val);
                  setNationalityEdited(true);
                }}
                onSelectOption={(opt) => {
                  setNationality(canonicalCountry(opt.value));
                  setNationalityEdited(true);
                }}
                onBlur={handleNationalityBlur}
                options={countryOptions}
                placeholder="Ex: Espanha, Brasil, Rússia..."
                leadingAdornment={<CountryFlag country={canonicalPreview} size="xs" />}
                inputClassName="!bg-stone-950 !border-stone-800 !text-xs !text-stone-100 !placeholder-stone-600"
              />
              {nationality.trim() && !isKnownCountry(nationality) && countryTypoSuggestion && (
                <div className="pt-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setNationality(countryTypoSuggestion);
                      setNationalityEdited(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                  >
                    <CountryFlag country={countryTypoSuggestion} size="xs" />
                    <span>
                      Você quis dizer <strong>{countryTypoSuggestion}</strong>?
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <OptionalBookDetails
            baseId={`${baseId}-optional`}
            translator={translator}
            onTranslatorChange={setTranslator}
            notes={notes}
            onNotesChange={setNotes}
            secondCoverUrl={secondCoverUrl}
            onSecondCoverUrlChange={setSecondCoverUrl}
            onSecondCoverFallbackChange={setSecondCoverFallback}
            onSecondCoverPendingChange={setSecondCoverPending}
            books={books}
            resetKey={isAddModalOpen}
            inputClassName="!bg-stone-950 !border-stone-800 !text-xs !text-stone-100 !placeholder-stone-600"
            labelClassName="text-stone-300"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label htmlFor={`${baseId}-pub-year`} className="block text-xs font-semibold text-stone-300">
                Ano Publicação
              </label>
              <input
                id={`${baseId}-pub-year`}
                type="number"
                min={0}
                max={currentYear + 1}
                value={pubYear || ''}
                placeholder="Desconhecido"
                onChange={(e) => setPubYear(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${baseId}-pages`} className="block text-xs font-semibold text-stone-300">
                Total Páginas
              </label>
              <input
                id={`${baseId}-pages`}
                type="number"
                value={pages || ''}
                min={0}
                placeholder="Páginas"
                onChange={(e) => setPages(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${baseId}-format`} className="block text-xs font-semibold text-stone-300">
                Formato
              </label>
              <select
                id={`${baseId}-format`}
                value={format}
                onChange={(e) => setFormat(e.target.value as FormatType)}
                className="w-full px-2 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="Físico">Físico</option>
                <option value="Kindle">Kindle</option>
                <option value="PDF">PDF</option>
                <option value="Audible">Audible</option>
                <option value="Archive.org">Archive.org</option>
                <option value="Físico/Audible">Físico/Audible</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor={`${baseId}-language`} className="block text-xs font-semibold text-stone-300">
                Idioma
              </label>
              <select
                id={`${baseId}-language`}
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageType)}
                className="w-full px-2 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {languageOptions(language).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <CoverInput
            value={coverUrl}
            onChange={setCoverUrl}
            onFallbackChange={setCoverFallback}
            onPendingChange={setCoverPending}
          />
          {saveError && (
            <p role="alert" className="text-xs text-rose-400">
              {saveError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 text-stone-400 hover:text-white text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || coverPending || secondCoverPending}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-on-accent text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50"
            >
              Iniciar Leitura
            </button>
          </div>
        </form>
      </Modal>

      {/* Completion Modal with Star Rating */}
      <Modal
        isOpen={Boolean(completingBook)}
        onClose={() => setCompletingBook(null)}
        labelledBy={completeHeadingId}
        panelClassName="bg-stone-900 border border-stone-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col focus:outline-none"
      >
        {completingBook && (
          <>
            {/* Header */}
            <div className="p-5 border-b border-stone-800/80 bg-stone-950/70 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="p-2 bg-emerald-500/15 text-emerald-400 rounded-xl border border-emerald-500/30">
                  <CheckCircle2 size={20} />
                </span>
                <div>
                  <h3 id={completeHeadingId} className="font-serif font-bold text-base text-stone-100">
                    Concluir Leitura
                  </h3>
                  <p className="text-xs text-stone-400 truncate max-w-[260px]">
                    {completingBook.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletingBook(null)}
                aria-label="Fechar"
                className="p-1 text-stone-400 hover:text-stone-200 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form body */}
            <div className="p-6 space-y-5">
              {/* Star Rating selector */}
              <div
                role="group"
                aria-labelledby={`${baseId}-complete-rating-label`}
                className="bg-stone-950/80 p-4 rounded-xl border border-stone-800/80 text-center space-y-2.5"
              >
                <span
                  id={`${baseId}-complete-rating-label`}
                  className="block text-xs font-bold uppercase tracking-wider text-amber-300"
                >
                  Avaliação da Leitura
                </span>
                <div className="flex justify-center py-1">
                  <StarRating
                    rating={completionRating}
                    onChange={(r) => setCompletionRating(r)}
                    readOnly={false}
                    size="lg"
                    maxStars={6}
                  />
                </div>
                <p className="text-[11px] text-stone-400 font-mono">
                  {completionRating === 6
                    ? '★ Obra-prima / Destaque absoluto'
                    : completionRating >= 5
                    ? '★★★★★ Excelente'
                    : completionRating >= 4
                    ? '★★★★ Muito Bom'
                    : completionRating >= 3
                    ? '★★★ Bom'
                    : '★ Regular'}
                </p>
              </div>

              {/* Month and Year of conclusion */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-complete-month`}
                    className="block text-xs font-semibold text-stone-300"
                  >
                    Mês de Conclusão
                  </label>
                  <select
                    id={`${baseId}-complete-month`}
                    value={completionMonth}
                    onChange={(e) => setCompletionMonth(e.target.value as MonthName)}
                    className="w-full px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  >
                    {MONTHS_LIST.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`${baseId}-complete-year`}
                    className="block text-xs font-semibold text-stone-300"
                  >
                    Ano de Conclusão
                  </label>
                  <input
                    id={`${baseId}-complete-year`}
                    type="number"
                    min={0}
                    max={currentYear + 1}
                    value={completionYear}
                    onChange={(e) => setCompletionYear(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-stone-950 border border-stone-800 rounded-xl text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <OptionalBookDetails
                baseId={`${baseId}-complete-optional`}
                notes={completionNotes}
                onNotesChange={setCompletionNotes}
                showTranslator={false}
                showSecondCover={false}
                resetKey={completingBook.id}
                inputClassName="!bg-stone-950 !border-stone-800 !text-xs !text-stone-100 !placeholder-stone-600"
                labelClassName="text-stone-300"
              />

              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-200/90 leading-relaxed flex items-start gap-2">
                <Sparkles size={16} className="text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Ao confirmar, esta leitura será salva permanentemente no seu <strong>Diário Mensal</strong> com todos os fichamentos associados e removida da aba Lendo.
                </span>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-stone-800/80 bg-stone-950/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletingBook(null)}
                className="px-4 py-2 text-stone-400 hover:text-stone-200 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmComplete}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-on-accent text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 size={15} />
                <span>Concluir e Salvar no Diário</span>
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
};
