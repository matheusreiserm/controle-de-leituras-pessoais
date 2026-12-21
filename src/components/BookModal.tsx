import React, { useState, useEffect, useId, useMemo } from 'react';
import { CoverInput } from './CoverInput';
import { Modal } from './Modal';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { OptionalBookDetails } from './OptionalBookDetails';
import { Book, FormatType, LanguageType, MonthName } from '../types';
import {
  MONTHS_LIST,
  getCountryContinent,
  canonicalCountry,
  isKnownCountry,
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
import { X, Save, BookOpen } from 'lucide-react';

interface BookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (bookData: Omit<Book, 'id' | 'monthId'> & { id?: number }) => Promise<string | null>;
  initialData?: Book | null;
  totalBooksCount: number;
  allBooks?: Book[];
}

const EMPTY_BOOKS: Book[] = [];

export const BookModal: React.FC<BookModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialData,
  totalBooksCount,
  allBooks = EMPTY_BOOKS,
}) => {
  const formId = useId();
  const getCurrentYear = () => new Date().getFullYear();
  const getCurrentMonthName = (): MonthName => {
    const monthIdx = new Date().getMonth();
    return MONTHS_LIST[monthIdx] || 'Agosto';
  };

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [translator, setTranslator] = useState('');
  const [notes, setNotes] = useState('');
  const [readingYear, setReadingYear] = useState<number>(getCurrentYear());
  const [year, setYear] = useState<number>(0);
  const [pages, setPages] = useState<number>(0);
  const [month, setMonth] = useState<MonthName>(getCurrentMonthName());
  const [nationality, setNationality] = useState('Brasil');
  const [nationalityEdited, setNationalityEdited] = useState(false);
  const [format, setFormat] = useState<FormatType>('Físico');
  const [language, setLanguage] = useState<LanguageType>('Português');
  const [rating, setRating] = useState<number>(5);
  const [coverUrl, setCoverUrl] = useState('');
  const [coverFallback, setCoverFallback] = useState<string | undefined>(undefined);
  const [coverPending, setCoverPending] = useState(false);
  const [secondCoverUrl, setSecondCoverUrl] = useState('');
  const [secondCoverFallback, setSecondCoverFallback] = useState<string | undefined>(undefined);
  const [secondCoverPending, setSecondCoverPending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    setSaveError('');
    setNationalityEdited(false);
    if (initialData) {
      setReadingYear(initialData.readingYear || getCurrentYear());
      setTitle(initialData.title);
      setAuthor(initialData.author);
      setTranslator(initialData.translator || '');
      setNotes(initialData.notes || '');
      setYear(initialData.year);
      setPages(initialData.pages);
      setMonth(initialData.month || getCurrentMonthName());
      setNationality(canonicalCountry(initialData.nationality) || initialData.nationality);
      setFormat(initialData.format);
      // Languages outside the list (old records) become "Outros", never another language.
      setLanguage(
        ['Português', 'Inglês', 'Espanhol', 'Francês', 'Outros', 'Não informado'].includes(initialData.language)
          ? initialData.language
          : 'Outros'
      );
      setRating(initialData.rating);
      setCoverUrl(initialData.coverUrl || '');
      setCoverFallback(initialData.coverFallback);
      setSecondCoverUrl(initialData.secondCoverUrl || '');
      setSecondCoverFallback(initialData.secondCoverFallback);
      setSecondCoverPending(false);
    } else {
      // New book: reading in the current month; publication year and pages stay empty until typed.
      setReadingYear(getCurrentYear());
      setTitle('');
      setAuthor('');
      setTranslator('');
      setNotes('');
      setYear(0);
      setPages(0);
      setMonth(getCurrentMonthName());
      setNationality('Brasil');
      setFormat('Físico');
      setLanguage('Português');
      setRating(5);
      setCoverUrl('');
      setCoverFallback(undefined);
      setSecondCoverUrl('');
      setSecondCoverFallback(undefined);
      setSecondCoverPending(false);
    }
  }, [initialData, isOpen]);

  const knownAuthors = useMemo(() => collectKnownAuthors(allBooks), [allBooks]);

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
    () => allBooks.map((b: Book) => b.nationality).filter((c): c is string => Boolean(c && c.trim())),
    [allBooks]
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

  const handleSelectAuthor = (option: AutocompleteOption) => {
    setAuthor(option.value);
    const primaryNat = authorLookup.get(option.value)?.primaryNationality ?? option.secondary;
    if (
      primaryNat &&
      !nationalityEdited &&
      (!initialData || !nationality.trim() || nationality === 'Brasil')
    ) {
      setNationality(canonicalCountry(primaryNat));
    }
  };

  const handleNationalityBlur = () => {
    if (nationality.trim()) {
      setNationality(canonicalCountry(nationality));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim() || isSaving || coverPending || secondCoverPending) return;

    const canonical = canonicalCountry(nationality);
    const continent = getCountryContinent(canonical);
    setIsSaving(true);
    setSaveError('');
    try {
      const error = await onSave({
        id: initialData?.id,
        status: initialData?.status,
        readingYear: Number(readingYear) || getCurrentYear(),
        title: title.trim(),
        author: author.trim(),
        translator: translator.trim() || undefined,
        notes: notes.trim() || undefined,
        year: Number(year) || 0,
        pages: Number(pages) || 0,
        month,
        nationality: canonical,
        continent,
        format,
        language,
        rating,
        coverUrl: coverUrl.trim(),
        coverFallback: coverUrl.trim() ? coverFallback : undefined,
        secondCoverUrl: secondCoverUrl.trim() || undefined,
        secondCoverFallback: secondCoverUrl.trim() ? secondCoverFallback : undefined,
      });
      if (error) {
        setSaveError(error);
        return;
      }
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Não foi possível salvar o livro.');
    } finally {
      setIsSaving(false);
    }
  };

  const canonicalPreview = canonicalCountry(nationality);
  const detectedContinent = getCountryContinent(canonicalPreview);
  const currentYear = getCurrentYear();
  // From the current year back to 2021, plus the book's own year when it is older.
  const readingYearOptions = Array.from(
    new Set([...Array.from({ length: currentYear - 2020 }, (_, index) => currentYear - index), readingYear])
  ).sort((a, b) => b - a);

  const headingId = `${formId}-heading`;

  return (
    <Modal isOpen={isOpen} onClose={onClose} labelledBy={headingId} maxWidthClass="max-w-xl">
      {/* Modal Header */}
      <div className="px-6 py-4 bg-stone-900 text-stone-100 flex items-center justify-between border-b border-stone-800">
        <div className="flex items-center gap-2">
          <span className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
            <BookOpen size={18} />
          </span>
          <div>
            <h3 id={headingId} className="font-serif font-bold text-lg text-amber-100">
              {initialData ? `Editar Leitura #${initialData.id}` : 'Adicionar Nova Leitura'}
            </h3>
            <p className="text-xs text-stone-400">
              {initialData
                ? 'Atualize as informações do livro'
                : `Será registrado como a leitura #${totalBooksCount + 1}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="p-1 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      {/* Modal Form */}
      <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
        {saveError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
          >
            {saveError}
          </div>
        )}
        {/* Title & Author */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={`${formId}-title`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Título do Livro *
            </label>
            <input
              id={`${formId}-title`}
              type="text"
              required
              placeholder="Ex: Noites Brancas"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label
              htmlFor={`${formId}-author`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Autor *
            </label>
            <AutocompleteInput
              id={`${formId}-author`}
              required
              placeholder="Ex: Fiódor Dostoiévski"
              value={author}
              onChange={setAuthor}
              onSelectOption={handleSelectAuthor}
              options={authorOptions}
            />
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
          books={allBooks}
          resetKey={`${isOpen}-${initialData?.id ?? 'new'}`}
        />

        {/* Reading Year, Month, Publication Year, Pages */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor={`${formId}-reading-year`}
              className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1"
            >
              Ano da Leitura *
            </label>
            <select
              id={`${formId}-reading-year`}
              value={readingYear}
              onChange={(e) => setReadingYear(Number(e.target.value))}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-bold"
            >
              {readingYearOptions.map((option) => (
                <option key={option} value={option}>
                  {option === currentYear ? `${option} (Atual)` : option}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${formId}-month`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Mês de Leitura
            </label>
            <select
              id={`${formId}-month`}
              value={month}
              onChange={(e) => setMonth(e.target.value as MonthName)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
            >
              {MONTHS_LIST.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${formId}-pub-year`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Ano Publicação
            </label>
            <input
              id={`${formId}-pub-year`}
              type="number"
              min={0}
              max={currentYear + 1}
              value={year || ''}
              placeholder="Desconhecido"
              onChange={(e) => setYear(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>

          <div>
            <label
              htmlFor={`${formId}-pages`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Páginas
            </label>
            <input
              id={`${formId}-pages`}
              type="number"
              min={0}
              value={pages || ''}
              placeholder="Páginas"
              onChange={(e) => setPages(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>
        </div>

        {/* Nationality, Format, Language */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor={`${formId}-nationality`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Nacionalidade do Autor
            </label>
            <AutocompleteInput
              id={`${formId}-nationality`}
              placeholder="Ex: Suíça, Rússia, Brasil"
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
              leadingAdornment={<CountryFlag country={canonicalPreview} size="xs" />}
            />
            {nationality.trim() && !isKnownCountry(nationality) && countryTypoSuggestion && (
              <div className="mt-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setNationality(countryTypoSuggestion);
                    setNationalityEdited(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                >
                  <CountryFlag country={countryTypoSuggestion} size="xs" />
                  <span>
                    Você quis dizer <strong>{countryTypoSuggestion}</strong>?
                  </span>
                </button>
              </div>
            )}
            <span className="text-[10px] text-amber-700 dark:text-amber-400 mt-1 flex items-center gap-1 font-medium">
              <CountryFlag country={canonicalPreview} size="xs" /> {canonicalPreview || 'País'} &bull;{' '}
              {detectedContinent}
            </span>
          </div>

          <div>
            <label
              htmlFor={`${formId}-format`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Formato
            </label>
            <select
              id={`${formId}-format`}
              value={format}
              onChange={(e) => setFormat(e.target.value as FormatType)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
            >
              <option value="Físico">Físico</option>
              <option value="Kindle">Kindle</option>
              <option value="PDF">PDF</option>
              <option value="Archive.org">Archive.org</option>
              <option value="Audible">Audible</option>
              <option value="Físico/Audible">Físico/Audible</option>
            </select>
          </div>

          <div>
            <label
              htmlFor={`${formId}-language`}
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Idioma da Leitura
            </label>
            <select
              id={`${formId}-language`}
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageType)}
              className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
            >
              {languageOptions(language).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rating (1 to 6 Stars) */}
        <div
          role="group"
          aria-labelledby={`${formId}-rating-label`}
          className="bg-amber-50/50 dark:bg-amber-950/20 p-4 rounded-xl border border-amber-200/50 dark:border-amber-900/40"
        >
          <span
            id={`${formId}-rating-label`}
            className="block text-xs font-bold text-amber-900 dark:text-amber-300 mb-2"
          >
            Avaliação Pessoal (1 a 6 Estrelas)
          </span>
          <div className="flex items-center gap-3">
            <StarRating rating={rating} onChange={(r) => setRating(r)} readOnly={false} size="lg" />
            <span className="text-xs text-stone-500 font-medium">
              {rating === 6
                ? '6★ Obra-prima'
                : rating === 5
                ? '5★ Excelente'
                : rating === 4
                ? '4★ Muito Bom'
                : rating === 3
                ? '3★ Bom'
                : rating === 2
                ? '2★ Regular'
                : '1★ Ruim'}
            </span>
          </div>
        </div>

        <CoverInput
          value={coverUrl}
          onChange={setCoverUrl}
          onFallbackChange={setCoverFallback}
          onPendingChange={setCoverPending}
        />

        {/* Modal Footer Actions */}
        <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSaving || coverPending || secondCoverPending}
            className="flex items-center gap-2 px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow transition-all cursor-pointer disabled:opacity-50"
          >
            <Save size={15} />
            <span>{initialData ? 'Salvar Alterações' : 'Adicionar ao Diário'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
