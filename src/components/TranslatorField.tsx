import React, { useEffect, useMemo, useState } from 'react';
import { Languages, X } from 'lucide-react';
import type { Book } from '../types';
import { collectKnownTranslators, filterTranslatorSuggestions } from '../utils/autocomplete';
import { AutocompleteInput, AutocompleteOption } from './AutocompleteInput';

export interface TranslatorFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  books: Book[];
  resetKey?: string | number | boolean;
  inputClassName?: string;
  labelClassName?: string;
}

export const TranslatorField: React.FC<TranslatorFieldProps> = ({
  id,
  value,
  onChange,
  books,
  resetKey,
  inputClassName,
  labelClassName,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [justExpanded, setJustExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setJustExpanded(false);
  }, [resetKey]);

  const knownTranslators = useMemo(() => collectKnownTranslators(books), [books]);

  const options = useMemo<AutocompleteOption[]>(
    () =>
      filterTranslatorSuggestions(knownTranslators, value).map((entry) => ({
        value: entry.name,
        label: entry.name,
        badge: `${entry.bookCount} ${entry.bookCount === 1 ? 'obra' : 'obras'}`,
      })),
    [knownTranslators, value],
  );

  const isVisible = expanded || Boolean(value.trim());

  if (!isVisible) {
    return (
      <div className="-mt-1">
        <button
          type="button"
          onClick={() => {
            setJustExpanded(true);
            setExpanded(true);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors cursor-pointer"
        >
          <Languages size={13} className="text-amber-500/80" />
          <span>Adicionar tradução</span>
          <span className="text-[10px] font-normal text-stone-400 dark:text-stone-500">(opcional)</span>
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label
          htmlFor={id}
          className={`block text-xs font-semibold ${
            labelClassName ?? 'text-stone-700 dark:text-stone-300'
          }`}
        >
          Tradução{' '}
          <span className="font-normal text-[11px] text-stone-400 dark:text-stone-500">(opcional)</span>
        </label>
        <button
          type="button"
          onClick={() => {
            onChange('');
            setExpanded(false);
            setJustExpanded(false);
          }}
          className="inline-flex items-center gap-1 text-[11px] text-stone-400 hover:text-rose-400 transition-colors cursor-pointer"
          title="Remover campo de tradução"
        >
          <X size={12} />
          <span>Remover</span>
        </button>
      </div>
      <AutocompleteInput
        id={id}
        value={value}
        onChange={onChange}
        onSelectOption={(option) => onChange(option.value)}
        options={options}
        autoFocus={justExpanded}
        leadingAdornment={<Languages size={14} className="text-stone-400" />}
        placeholder="Ex: Paulo Bezerra, Rubens Figueiredo"
        inputClassName={inputClassName}
      />
    </div>
  );
};
