import React, { useEffect, useId, useRef, useState } from 'react';

export interface AutocompleteOption {
  value: string;
  label: string;
  secondary?: string;
  badge?: string;
  prefix?: React.ReactNode;
}

export interface AutocompleteInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: AutocompleteOption) => void;
  onBlur?: () => void;
  options: AutocompleteOption[];
  placeholder?: string;
  required?: boolean;
  leadingAdornment?: React.ReactNode;
  inputClassName?: string;
  wrapperClassName?: string;
  emptyMessage?: string;
  ariaLabel?: string;
  autoComplete?: string;
  autoFocus?: boolean;
}

export const AutocompleteInput: React.FC<AutocompleteInputProps> = ({
  id,
  value,
  onChange,
  onSelectOption,
  onBlur,
  options,
  placeholder,
  required,
  leadingAdornment,
  inputClassName,
  wrapperClassName,
  emptyMessage,
  ariaLabel,
  autoComplete = 'off',
  autoFocus = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const hasEmptyState = Boolean(emptyMessage && value.trim().length > 0);
  const showDropdown = isOpen && (options.length > 0 || hasEmptyState);

  useEffect(() => {
    if (!isOpen || options.length === 0) {
      setHighlightedIndex(-1);
    } else if (highlightedIndex >= options.length) {
      setHighlightedIndex(0);
    }
  }, [isOpen, options.length, highlightedIndex]);

  useEffect(() => {
    if (!showDropdown || highlightedIndex < 0) return;
    const listEl = listRef.current;
    if (!listEl) return;
    const activeOption = listEl.children[highlightedIndex] as HTMLElement | undefined;
    if (activeOption && typeof activeOption.scrollIntoView === 'function') {
      activeOption.scrollIntoView({ block: 'nearest' });
    }
  }, [showDropdown, highlightedIndex]);

  const selectOption = (option: AutocompleteOption) => {
    onChange(option.value);
    onSelectOption?.(option);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(options.length > 0 ? 0 : -1);
      } else if (options.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(options.length > 0 ? options.length - 1 : -1);
      } else if (options.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === 'Enter') {
      if (showDropdown && highlightedIndex >= 0 && highlightedIndex < options.length) {
        event.preventDefault();
        selectOption(options[highlightedIndex]);
      }
      return;
    }

    if (event.key === 'Escape') {
      if (showDropdown) {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    }
  };

  const activeDescendantId =
    showDropdown && highlightedIndex >= 0 && highlightedIndex < options.length
      ? `${listboxId}-option-${highlightedIndex}`
      : undefined;

  const defaultInputClassName = `w-full ${
    leadingAdornment ? 'pl-9' : 'px-3'
  } pr-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs sm:text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:border-amber-500`;

  return (
    <div className={`relative ${wrapperClassName ?? ''}`}>
      {leadingAdornment && (
        <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          {leadingAdornment}
        </div>
      )}
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel}
        autoComplete={autoComplete}
        value={value}
        placeholder={placeholder}
        required={required}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          onChange(event.target.value);
          setIsOpen(true);
          setHighlightedIndex(-1);
        }}
        onBlur={() => {
          setIsOpen(false);
          setHighlightedIndex(-1);
          onBlur?.();
        }}
        onKeyDown={handleKeyDown}
        className={inputClassName ? `${defaultInputClassName} ${inputClassName}` : defaultInputClassName}
      />

      {showDropdown && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto rounded-xl border border-stone-700 bg-stone-900 py-1 shadow-xl"
        >
          {options.length > 0 ? (
            options.map((option, index) => {
              const isHighlighted = index === highlightedIndex;
              return (
                <li
                  key={`${option.value}-${index}`}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => selectOption(option)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs sm:text-sm cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-stone-100 hover:bg-stone-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {option.prefix && (
                      <span className="shrink-0 flex items-center">{option.prefix}</span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-medium">{option.label}</div>
                      {option.secondary && (
                        <div className="truncate text-[11px] text-stone-400">
                          {option.secondary}
                        </div>
                      )}
                    </div>
                  </div>
                  {option.badge && (
                    <span className="shrink-0 rounded-md border border-stone-700 bg-stone-800 px-1.5 py-0.5 text-[10px] font-medium text-stone-300">
                      {option.badge}
                    </span>
                  )}
                </li>
              );
            })
          ) : (
            <li
              role="presentation"
              className="px-3 py-2 text-xs text-stone-400 select-none"
            >
              {emptyMessage}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
