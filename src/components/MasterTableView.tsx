import React, { useState, useMemo, useDeferredValue, useEffect, useId } from 'react';
import { Book } from '../types';
import { MONTHS_LIST, canonicalCountry, languageOptions, normalizeString } from '../utils/helpers';
import { compareReadingOrder } from '../utils/readingOrder';
import { StarRating } from './StarRating';
import { CountryFlag } from './CountryFlag';
import {
  Search,
  Filter,
  ArrowUpDown,
  Edit3,
  Trash2,
  Plus,
  FileText,
  Image,
  MessageSquareText,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const PAGE_SIZE = 50;

type SortField = 'id' | 'title' | 'author' | 'year' | 'pages' | 'rating';

interface MasterTableViewProps {
  books: Book[];
  onEditBook: (book: Book) => void;
  onDeleteBook: (id: number) => void;
  onAddBook: () => void;
  onOpenCover?: (book: Book) => void;
  onOpenFichamento?: (book: Book) => void;
}

export const MasterTableView: React.FC<MasterTableViewProps> = ({
  books,
  onEditBook,
  onDeleteBook,
  onAddBook,
  onOpenCover,
  onOpenFichamento,
}) => {
  const controlId = useId();
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);

  const [filterMonth, setFilterMonth] = useState<string>('Todos');
  const [filterFormat, setFilterFormat] = useState<string>('Todos');
  const [filterRating, setFilterRating] = useState<string>('Todos');
  const [filterLanguage, setFilterLanguage] = useState<string>('Todos');

  const [sortField, setSortField] = useState<SortField>('id');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [currentPage, setCurrentPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterMonth, filterFormat, filterRating, filterLanguage]);

  const availableLanguageOptions = useMemo(
    () => languageOptions(...books.map((book) => book.language)),
    [books]
  );

  // Filtered & Sorted list
  const filteredBooks = useMemo(() => {
    const normalizedQuery = normalizeString(deferredSearchTerm);

    return books
      .filter((book) => {
        const canonicalNat = canonicalCountry(book.nationality);
        const matchesSearch =
          !normalizedQuery ||
          normalizeString(book.title).includes(normalizedQuery) ||
          normalizeString(book.author).includes(normalizedQuery) ||
          normalizeString(book.translator || '').includes(normalizedQuery) ||
          normalizeString(book.notes || '').includes(normalizedQuery) ||
          normalizeString(canonicalNat).includes(normalizedQuery) ||
          normalizeString(book.nationality).includes(normalizedQuery) ||
          normalizeString(String(book.year)).includes(normalizedQuery);

        const matchesMonth = filterMonth === 'Todos' || book.month === filterMonth;
        const matchesFormat = filterFormat === 'Todos' || book.format === filterFormat;
        const matchesRating = filterRating === 'Todos' || String(book.rating) === filterRating;
        const matchesLanguage = filterLanguage === 'Todos' || book.language === filterLanguage;

        return matchesSearch && matchesMonth && matchesFormat && matchesRating && matchesLanguage;
      })
      .sort((a, b) => {
        // "#" follows reading order (year, month, position), not the order the books were created.
        if (sortField === 'id') {
          return sortOrder === 'asc' ? compareReadingOrder(a, b) : compareReadingOrder(b, a);
        }
        // Unknown publication year (0) stays at the end in both directions.
        if (sortField === 'year' && a.year !== b.year && (!a.year || !b.year)) {
          return a.year ? -1 : 1;
        }

        if (sortField === 'title' || sortField === 'author') {
          const cmp = a[sortField].localeCompare(b[sortField], 'pt-BR', { sensitivity: 'base' });
          return sortOrder === 'asc' ? cmp : -cmp;
        }

        const valA = a[sortField];
        const valB = b[sortField];
        if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
        if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
        return 0;
      });
  }, [
    books,
    deferredSearchTerm,
    filterMonth,
    filterFormat,
    filterRating,
    filterLanguage,
    sortField,
    sortOrder,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredBooks.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const visibleBooks = useMemo(() => {
    if (showAll) return filteredBooks;
    const startIndex = (safePage - 1) * PAGE_SIZE;
    return filteredBooks.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filteredBooks, showAll, safePage]);

  const handleSortToggle = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const getAriaSort = (field: SortField): 'ascending' | 'descending' | 'none' => {
    if (sortField !== field) return 'none';
    return sortOrder === 'asc' ? 'ascending' : 'descending';
  };

  const rangeStart = filteredBooks.length === 0 ? 0 : showAll ? 1 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = showAll
    ? filteredBooks.length
    : Math.min(safePage * PAGE_SIZE, filteredBooks.length);

  return (
    <div className="space-y-4">
      {/* Search & Filter Header Bar */}
      <div className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200/80 dark:border-stone-800 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <label htmlFor={`${controlId}-search`} className="sr-only">
              Buscar por título, autor, tradução, comentário, país ou ano
            </label>
            <Search size={16} className="absolute left-3 top-2.5 text-stone-400 pointer-events-none" />
            <input
              id={`${controlId}-search`}
              type="text"
              placeholder="Buscar por título, autor, tradução, comentário, país ou ano..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Quick Add Button */}
          <button
            type="button"
            onClick={onAddBook}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold shadow transition-all cursor-pointer shrink-0"
          >
            <Plus size={15} />
            <span>Adicionar Leitura</span>
          </button>
        </div>

        {/* Filter Dropdowns Row */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs">
          <span className="flex items-center gap-1 font-semibold text-stone-500 mr-1">
            <Filter size={13} /> Filtros:
          </span>

          {/* Month Filter */}
          <label htmlFor={`${controlId}-month`} className="sr-only">
            Filtrar por mês
          </label>
          <select
            id={`${controlId}-month`}
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="px-2.5 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 focus:outline-none focus:border-amber-500"
          >
            <option value="Todos">Mês: Todos</option>
            {MONTHS_LIST.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {/* Format Filter */}
          <label htmlFor={`${controlId}-format`} className="sr-only">
            Filtrar por formato
          </label>
          <select
            id={`${controlId}-format`}
            value={filterFormat}
            onChange={(e) => setFilterFormat(e.target.value)}
            className="px-2.5 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 focus:outline-none focus:border-amber-500"
          >
            <option value="Todos">Formato: Todos</option>
            <option value="Físico">Físico</option>
            <option value="Kindle">Kindle</option>
            <option value="PDF">PDF</option>
            <option value="Archive.org">Archive.org</option>
            <option value="Audible">Audible</option>
            <option value="Físico/Audible">Físico/Audible</option>
          </select>

          {/* Rating Filter */}
          <label htmlFor={`${controlId}-rating`} className="sr-only">
            Filtrar por avaliação
          </label>
          <select
            id={`${controlId}-rating`}
            value={filterRating}
            onChange={(e) => setFilterRating(e.target.value)}
            className="px-2.5 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 focus:outline-none focus:border-amber-500"
          >
            <option value="Todos">Avaliação: Todas</option>
            <option value="6">6★ (Excepcional)</option>
            <option value="5">5★ (Excelente)</option>
            <option value="4">4★ (Muito Bom)</option>
            <option value="3">3★ (Bom)</option>
            <option value="2">2★ (Regular)</option>
            <option value="1">1★ (Ruim)</option>
          </select>

          {/* Language Filter */}
          <label htmlFor={`${controlId}-language`} className="sr-only">
            Filtrar por idioma
          </label>
          <select
            id={`${controlId}-language`}
            value={filterLanguage}
            onChange={(e) => setFilterLanguage(e.target.value)}
            className="px-2.5 py-1.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-700 dark:text-stone-300 focus:outline-none focus:border-amber-500"
          >
            <option value="Todos">Idioma: Todos</option>
            {availableLanguageOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          {/* Clear Filters Button */}
          {(filterMonth !== 'Todos' ||
            filterFormat !== 'Todos' ||
            filterRating !== 'Todos' ||
            filterLanguage !== 'Todos' ||
            searchTerm) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterMonth('Todos');
                setFilterFormat('Todos');
                setFilterRating('Todos');
                setFilterLanguage('Todos');
              }}
              className="px-2.5 py-1.5 text-xs text-amber-600 dark:text-amber-400 hover:underline cursor-pointer font-medium ml-auto"
            >
              Limpar Filtros
            </button>
          )}

          <span className="text-[11px] text-stone-400 font-mono ml-auto">
            {filteredBooks.length} de {books.length} leituras
          </span>
        </div>
      </div>

      {/* Main Linear Table */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-stone-100 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 font-mono uppercase text-[10px] tracking-wider">
                <th scope="col" aria-sort={getAriaSort('id')} className="p-0">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('id')}
                    className="w-full py-3 px-3 flex items-center gap-1 uppercase tracking-wider font-mono text-[10px] text-left cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>ID (#)</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3">
                  Mês
                </th>
                <th scope="col" aria-sort={getAriaSort('title')} className="p-0">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('title')}
                    className="w-full py-3 px-3 flex items-center gap-1 uppercase tracking-wider font-mono text-[10px] text-left cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>Título</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" aria-sort={getAriaSort('author')} className="p-0">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('author')}
                    className="w-full py-3 px-3 flex items-center gap-1 uppercase tracking-wider font-mono text-[10px] text-left cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>Autor</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" aria-sort={getAriaSort('year')} className="p-0 text-center">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('year')}
                    className="w-full py-3 px-3 flex items-center justify-center gap-1 uppercase tracking-wider font-mono text-[10px] cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>Ano</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" aria-sort={getAriaSort('pages')} className="p-0 text-center">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('pages')}
                    className="w-full py-3 px-3 flex items-center justify-center gap-1 uppercase tracking-wider font-mono text-[10px] cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>Pág</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3">
                  Nacionalidade
                </th>
                <th scope="col" className="py-3 px-3">
                  Formato
                </th>
                <th scope="col" className="py-3 px-3">
                  Idioma
                </th>
                <th scope="col" aria-sort={getAriaSort('rating')} className="p-0 text-center">
                  <button
                    type="button"
                    onClick={() => handleSortToggle('rating')}
                    className="w-full py-3 px-3 flex items-center justify-center gap-1 uppercase tracking-wider font-mono text-[10px] cursor-pointer hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
                  >
                    <span>Nota</span>
                    <ArrowUpDown size={11} />
                  </button>
                </th>
                <th scope="col" className="py-3 px-3 text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {visibleBooks.map((book) => {
                const displayCountry = canonicalCountry(book.nationality);
                return (
                  <tr
                    key={book.id}
                    className="hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-colors"
                  >
                    {/* ID */}
                    <td className="py-2.5 px-3 font-mono font-bold text-amber-800 dark:text-amber-400">
                      #{String(book.id).padStart(2, '0')}
                    </td>

                    {/* Month */}
                    <td className="py-2.5 px-3 text-stone-600 dark:text-stone-400 font-medium">
                      {book.month}
                    </td>

                    {/* Title */}
                    <td className="py-2.5 px-3 font-semibold text-stone-900 dark:text-stone-100 max-w-xs truncate">
                      {book.title}
                    </td>

                    {/* Author */}
                    <td className="py-2.5 px-3 text-stone-700 dark:text-stone-300">
                      <div>{book.author}</div>
                      {book.translator && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 italic">
                          Trad. {book.translator}
                        </div>
                      )}
                    </td>

                    {/* Year */}
                    <td className="py-2.5 px-3 text-center font-mono text-stone-600 dark:text-stone-400">
                      {book.year}
                    </td>

                    {/* Pages */}
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-stone-800 dark:text-stone-200">
                      {book.pages}
                    </td>

                    {/* Nationality */}
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200/60 dark:border-stone-700/60 font-medium text-stone-800 dark:text-stone-200">
                        <CountryFlag country={displayCountry} size="xs" />
                        <span>{displayCountry}</span>
                      </span>
                    </td>

                    {/* Format */}
                    <td className="py-2.5 px-3">
                      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                        {book.format}
                      </span>
                    </td>

                    {/* Language */}
                    <td className="py-2.5 px-3">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/50 dark:border-amber-900/50">
                        {book.language}
                      </span>
                    </td>

                    {/* Rating */}
                    <td className="py-2.5 px-3 text-center">
                      <StarRating rating={book.rating} size="sm" />
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {book.notes?.trim() && onOpenCover && (
                          <button
                            type="button"
                            onClick={() => onOpenCover(book)}
                            className="p-1 rounded text-amber-500/85 hover:text-amber-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title={book.notes.trim()}
                            aria-label="Ver comentário"
                          >
                            <MessageSquareText size={14} />
                          </button>
                        )}
                        {onOpenCover && (
                          <button
                            type="button"
                            onClick={() => onOpenCover(book)}
                            className="p-1 rounded text-stone-500 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors relative cursor-pointer"
                            title={book.secondCoverUrl?.trim() ? 'Ver capas destacadas (2 capas)' : 'Ver capa destacada'}
                          >
                            <Image size={14} />
                            {book.secondCoverUrl?.trim() && (
                              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                            )}
                          </button>
                        )}
                        {onOpenFichamento && (
                          <button
                            type="button"
                            onClick={() => onOpenFichamento(book)}
                            className="p-1 rounded text-stone-500 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors relative cursor-pointer"
                            title="Fichamento de leitura"
                          >
                            <FileText size={14} />
                            {book.fichamento?.items?.some((i) => i.text || i.page) && (
                              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditBook(book)}
                          className="p-1 rounded text-stone-500 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Editar registro"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBook(book.id)}
                          className="p-1 rounded text-stone-500 hover:text-rose-600 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Excluir registro"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredBooks.length > PAGE_SIZE && (
          <div className="px-4 py-3 bg-stone-50 dark:bg-stone-900/80 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-stone-500 dark:text-stone-400 font-mono">
              Exibindo {rangeStart}–{rangeEnd} de {filteredBooks.length} leituras
            </span>

            <div className="flex items-center gap-2">
              {!showAll && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={14} />
                    <span>Anterior</span>
                  </button>
                  <span className="px-2 font-mono text-stone-600 dark:text-stone-400">
                    Página {safePage} de {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <span>Próxima</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}

              <button
                type="button"
                aria-pressed={showAll}
                onClick={() => setShowAll((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 font-semibold transition-colors cursor-pointer"
              >
                {showAll ? `Paginar (${PAGE_SIZE} por página)` : 'Mostrar todos'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
