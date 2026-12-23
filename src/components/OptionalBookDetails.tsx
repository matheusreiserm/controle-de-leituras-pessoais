import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Languages, MessageSquareText, X } from 'lucide-react';
import type { Book } from '../types';
import { collectKnownTranslators, filterTranslatorSuggestions } from '../utils/autocomplete';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';

export interface OptionalBookDetailsProps {
  baseId: string;
  translator?: string;
  onTranslatorChange?: (value: string) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  books?: Book[];
  showTranslator?: boolean;
  resetKey?: string | number | boolean;
  inputClassName?: string;
  labelClassName?: string;
}

const EMPTY_BOOKS: Book[] = [];

export const OptionalBookDetails: React.FC<OptionalBookDetailsProps> = ({
  baseId,
  translator = '',
  onTranslatorChange,
  notes,
  onNotesChange,
  books = EMPTY_BOOKS,
  showTranslator = true,
  resetKey,
  inputClassName,
  labelClassName,
}) => {
  const [translatorExpanded, setTranslatorExpanded] = useState(false);
  const [justExpandedTranslator, setJustExpandedTranslator] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [justExpandedNotes, setJustExpandedNotes] = useState(false);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setTranslatorExpanded(false);
    setJustExpandedTranslator(false);
    setNotesExpanded(false);
    setJustExpandedNotes(false);
  }, [resetKey]);

  useEffect(() => {
    if (justExpandedNotes) {
      notesRef.current?.focus();
    }
  }, [justExpandedNotes]);

  const knownTranslators = useMemo(
    () => (showTranslator ? collectKnownTranslators(books) : []),
    [showTranslator, books],
  );

  const translatorOptions = useMemo<AutocompleteOption[]>(
    () =>
      showTranslator
        ? filterTranslatorSuggestions(knownTranslators, translator).map((entry) => ({
            value: entry.name,
            label: entry.name,
            badge: `${entry.bookCount} ${entry.bookCount === 1 ? 'obra' : 'obras'}`,
          }))
        : [],
    [showTranslator, knownTranslators, translator],
  );

  const canShowTranslator = Boolean(showTranslator && onTranslatorChange);
  const isTranslatorVisible = Boolean(
    canShowTranslator && (translatorExpanded || Boolean(translator.trim())),
  );
  const isNotesVisible = notesExpanded || Boolean(notes.trim());
  const hasCollapsedChips = (canShowTranslator && !isTranslatorVisible) || !isNotesVisible;

  const baseTextareaClass =
    'w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-amber-500 resize-y';

  return (
    <div className="space-y-3">
      {hasCollapsedChips && (
        <div className="flex flex-wrap items-center gap-2">
          {canShowTranslator && (
            <span className="text-[11px] font-medium text-stone-400">Campos opcionais:</span>
          )}
          {canShowTranslator && !isTranslatorVisible && (
            <button
              type="button"
              onClick={() => {
                setJustExpandedTranslator(true);
                setTranslatorExpanded(true);
              }}
              className="border border-dashed border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Languages size={14} />
              <span>+ Tradução</span>
            </button>
          )}
          {!isNotesVisible && (
            <button
              type="button"
              onClick={() => {
                setJustExpandedNotes(true);
                setNotesExpanded(true);
              }}
              className="border border-dashed border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MessageSquareText size={14} />
              <span>+ Comentários</span>
            </button>
          )}
        </div>
      )}

      {isTranslatorVisible && onTranslatorChange && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor={`${baseId}-translator`}
              className={`block text-xs font-semibold ${
                labelClassName ?? 'text-stone-700 dark:text-stone-300'
              }`}
            >
              Tradução{' '}
              <span className="font-normal text-[11px] text-stone-400">(opcional)</span>
            </label>
            <button
              type="button"
              onClick={() => {
                onTranslatorChange('');
                setTranslatorExpanded(false);
                setJustExpandedTranslator(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-stone-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Remover campo de tradução"
            >
              <X size={12} />
              <span>Remover</span>
            </button>
          </div>
          <AutocompleteInput
            id={`${baseId}-translator`}
            value={translator}
            onChange={onTranslatorChange}
            onSelectOption={(option) => onTranslatorChange(option.value)}
            options={translatorOptions}
            autoFocus={justExpandedTranslator}
            leadingAdornment={<Languages size={14} className="text-stone-400" />}
            placeholder="Ex: Paulo Bezerra, Rubens Figueiredo"
            inputClassName={inputClassName}
          />
        </div>
      )}

      {isNotesVisible && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor={`${baseId}-notes`}
              className={`block text-xs font-semibold ${
                labelClassName ?? 'text-stone-700 dark:text-stone-300'
              }`}
            >
              Comentários{' '}
              <span className="font-normal text-[11px] text-stone-400">(opcional)</span>
            </label>
            <button
              type="button"
              onClick={() => {
                onNotesChange('');
                setNotesExpanded(false);
                setJustExpandedNotes(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-stone-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Remover campo de comentários"
            >
              <X size={12} />
              <span>Remover</span>
            </button>
          </div>
          <textarea
            ref={notesRef}
            id={`${baseId}-notes`}
            rows={3}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Impressões pessoais, lembretes ou comentários sobre a leitura..."
            className={inputClassName ? `${baseTextareaClass} ${inputClassName}` : baseTextareaClass}
          />
        </div>
      )}
    </div>
  );
};
