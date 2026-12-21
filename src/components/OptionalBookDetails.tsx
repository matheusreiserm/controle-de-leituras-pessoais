import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Languages, MessageSquareText, X } from 'lucide-react';
import type { Book } from '../types';
import { collectKnownTranslators, filterTranslatorSuggestions } from '../utils/autocomplete';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';
import { CoverInput } from './CoverInput';

export interface OptionalBookDetailsProps {
  baseId: string;
  translator?: string;
  onTranslatorChange?: (value: string) => void;
  notes: string;
  onNotesChange: (value: string) => void;
  secondCoverUrl?: string;
  onSecondCoverUrlChange?: (value: string) => void;
  onSecondCoverFallbackChange?: (fallback: string | undefined) => void;
  onSecondCoverPendingChange?: (pending: boolean) => void;
  books?: Book[];
  showTranslator?: boolean;
  showSecondCover?: boolean;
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
  secondCoverUrl = '',
  onSecondCoverUrlChange,
  onSecondCoverFallbackChange,
  onSecondCoverPendingChange,
  books = EMPTY_BOOKS,
  showTranslator = true,
  showSecondCover = true,
  resetKey,
  inputClassName,
  labelClassName,
}) => {
  const [translatorExpanded, setTranslatorExpanded] = useState(false);
  const [justExpandedTranslator, setJustExpandedTranslator] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [justExpandedNotes, setJustExpandedNotes] = useState(false);
  const [secondCoverExpanded, setSecondCoverExpanded] = useState(false);
  const [justExpandedSecondCover, setJustExpandedSecondCover] = useState(false);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  const onSecondCoverPendingRef = useRef(onSecondCoverPendingChange);
  onSecondCoverPendingRef.current = onSecondCoverPendingChange;

  const handleSecondCoverPending = useCallback((pending: boolean) => {
    onSecondCoverPendingRef.current?.(pending);
  }, []);

  useEffect(() => {
    setTranslatorExpanded(false);
    setJustExpandedTranslator(false);
    setNotesExpanded(false);
    setJustExpandedNotes(false);
    setSecondCoverExpanded(false);
    setJustExpandedSecondCover(false);
    onSecondCoverPendingRef.current?.(false);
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
  const canShowSecondCover = Boolean(showSecondCover && onSecondCoverUrlChange);
  const isSecondCoverVisible = Boolean(
    canShowSecondCover && (secondCoverExpanded || Boolean(secondCoverUrl.trim())),
  );
  const hasCollapsedChips =
    (canShowTranslator && !isTranslatorVisible) ||
    !isNotesVisible ||
    (canShowSecondCover && !isSecondCoverVisible);

  const baseTextareaClass =
    'w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-amber-500 resize-y';

  return (
    <div className="space-y-3">
      {hasCollapsedChips && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-stone-400">Campos opcionais:</span>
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
              <span>+ Comentário</span>
            </button>
          )}
          {canShowSecondCover && !isSecondCoverVisible && (
            <button
              type="button"
              onClick={() => {
                setJustExpandedSecondCover(true);
                setSecondCoverExpanded(true);
              }}
              className="border border-dashed border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400 px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ImagePlus size={14} />
              <span>+ Segunda capa</span>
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
              Comentário{' '}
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
              title="Remover campo de comentário"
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

      {isSecondCoverVisible && onSecondCoverUrlChange && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/40 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`${baseId}-second-cover`}
              className={`block text-xs font-semibold ${
                labelClassName ?? 'text-stone-700 dark:text-stone-300'
              }`}
            >
              Segunda capa{' '}
              <span className="font-normal text-[11px] text-stone-400">(opcional)</span>
            </label>
            <button
              type="button"
              onClick={() => {
                onSecondCoverUrlChange('');
                onSecondCoverFallbackChange?.(undefined);
                onSecondCoverPendingRef.current?.(false);
                setSecondCoverExpanded(false);
                setJustExpandedSecondCover(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-stone-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Remover segunda capa"
            >
              <X size={12} />
              <span>Remover</span>
            </button>
          </div>
          <CoverInput
            id={`${baseId}-second-cover`}
            label="Segunda capa"
            hideHeader
            autoFocus={justExpandedSecondCover}
            previewAlt="Prévia da segunda capa"
            fileInputLabel="Enviar segunda capa do dispositivo"
            removeLabel="Remover segunda capa"
            value={secondCoverUrl}
            onChange={(next) => {
              if (!next) setSecondCoverExpanded(true);
              onSecondCoverUrlChange(next);
            }}
            onFallbackChange={onSecondCoverFallbackChange}
            onPendingChange={handleSecondCoverPending}
          />
        </div>
      )}
    </div>
  );
};
