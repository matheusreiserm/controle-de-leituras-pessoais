import React, { useState, useMemo, useId } from 'react';
import { resolveCoverUrl } from '../utils/covers';
import { collectKnownAuthors, filterAuthorSuggestions } from '../utils/autocomplete';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { Book } from '../types';
import { Bookmark, Plus, CheckCircle2, Trash2, BookOpen } from 'lucide-react';

interface WishlistViewProps {
  books: Book[];
  onAddWish: (title: string, author: string) => void;
  onMarkAsRead: (book: Book) => void;
  onDeleteWish: (id: number) => void;
  onOpenCover?: (book: Book) => void;
}

export const WishlistView: React.FC<WishlistViewProps> = ({
  books,
  onAddWish,
  onMarkAsRead,
  onDeleteWish,
  onOpenCover,
}) => {
  const formId = useId();
  const wishBooks = useMemo(() => books.filter((b) => b.status === 'wishlist'), [books]);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const knownAuthors = useMemo(() => collectKnownAuthors(books), [books]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddWish(title.trim(), author.trim() || 'Desconhecido');
    setTitle('');
    setAuthor('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between bg-stone-900 border border-stone-800 p-5 rounded-3xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center font-bold">
            <Bookmark size={20} />
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-amber-100">Lista de Desejos / Pendentes</h2>
            <p className="text-xs text-stone-400">Livros que pretende ler em breve</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((prev) => !prev)}
          className="py-2 px-4 bg-amber-500 hover:bg-amber-400 text-on-accent font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
        >
          <Plus size={16} /> Adicionar
        </button>
      </div>

      {/* Add Form (Minimal & Clean) */}
      {showAdd && (
        <form onSubmit={handleSubmit} className="bg-stone-900 border border-amber-500/30 p-4 rounded-2xl space-y-3 shadow-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${formId}-title`} className="sr-only">
                Título do livro
              </label>
              <input
                id={`${formId}-title`}
                type="text"
                placeholder="Título do livro *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label htmlFor={`${formId}-author`} className="sr-only">
                Autor
              </label>
              <AutocompleteInput
                id={`${formId}-author`}
                placeholder="Autor"
                value={author}
                onChange={setAuthor}
                onSelectOption={(opt) => setAuthor(opt.value)}
                options={authorOptions}
                inputClassName="!bg-stone-950 !border-stone-800 !text-xs !text-white !placeholder-stone-500"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 text-stone-400 hover:text-white text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-on-accent text-xs font-bold rounded-xl cursor-pointer"
            >
              Salvar na Lista
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {wishBooks.length === 0 ? (
        <div className="text-center py-12 bg-stone-900/40 border border-dashed border-stone-800 rounded-3xl space-y-2">
          <BookOpen size={32} className="mx-auto text-stone-600" />
          <p className="text-xs text-stone-400 font-mono">Sua lista de desejos está vazia.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {wishBooks.map((b) => (
            <div
              key={b.id}
              className="bg-stone-900 border border-stone-800 hover:border-stone-700 p-4 rounded-2xl flex items-center justify-between gap-3 group transition-all"
            >
              <div
                onClick={() => onOpenCover && onOpenCover(b)}
                className="flex items-center gap-3 overflow-hidden cursor-pointer"
                title="Clique para ver a capa destacada"
              >
                {b.coverUrl ? (
                  <img
                    src={resolveCoverUrl(b.coverUrl)}
                    key={b.coverUrl}
                    alt={b.title}
                    className="w-10 h-auto max-h-16 object-contain rounded shrink-0 hover:scale-105 transition-transform"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-10 h-14 bg-stone-950 rounded-lg shrink-0 flex items-center justify-center text-stone-600 font-serif font-bold text-sm">
                    {b.title.charAt(0)}
                  </div>
                )}
                <div className="truncate">
                  <h4 className="text-xs font-bold font-serif text-white truncate">{b.title}</h4>
                  <p className="text-[11px] text-stone-400 truncate">{b.author}</p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onMarkAsRead(b)}
                  className="p-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-on-accent text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1"
                  title="Marcar como Lido"
                >
                  <CheckCircle2 size={16} />
                  <span className="hidden sm:inline text-[11px]">Concluir</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteWish(b.id)}
                  className="p-2 text-stone-500 hover:text-rose-400 rounded-xl transition-all cursor-pointer"
                  title="Remover"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
