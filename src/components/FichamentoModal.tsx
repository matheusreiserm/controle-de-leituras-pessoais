import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Book, FichamentoData, FichamentoItem, FichamentoSection } from '../types';
import type { FichamentoMetaPatch } from '../lib/firestoreBooks';
import { X, Plus, Trash2, FileText, Copy, Check, BookOpen, Pencil, Undo2, Download, ListTree, ChevronDown, Languages, type LucideIcon } from 'lucide-react';
import {
  cleanSections,
  createEmptyItem,
  groupBySection,
  nextSectionStartPage,
  sectionOf,
  sectionPageLabel,
  sortSections,
  fichamentoFileName,
  formatFichamentoHtml,
  formatFichamentoMarkdown,
  formatFichamentoClipboardHtml,
  formatFichamentoText,
  hasContent,
  itemStatus,
  itemsToPublish,
  loadPublishedItems,
  pageLabel,
  summarize,
} from '../utils/fichamento';
import { quoteToPlainText } from '../utils/quoteText';
import { copyFromQuoteField, copyShownQuotes, pasteIntoQuote, quoteFieldShortcut } from '../utils/quoteClipboard';
import { QuoteText } from './QuoteText';
import { OptionalBookDetails } from './OptionalBookDetails';

interface FichamentoModalProps {
  book: Book | null;
  books?: Book[];
  isOpen: boolean;
  onClose: () => void;
  /** Returns the error, or the fichamento and optional translator/notes metadata as stored. */
  onSave: (
    bookId: number,
    fichamento: FichamentoData | undefined,
    meta?: FichamentoMetaPatch
  ) => Promise<{ error?: string; saved?: FichamentoData; savedMeta?: FichamentoMetaPatch }>;
  /** Shown above the quotes, e.g. after merging edits made on another device. */
  notice?: string;
}

function getDefaultReference(b: Book): string {
  const authorUpper = b.author ? b.author.trim().toUpperCase() : 'AUTOR';
  const title = (b.title || '').trim();
  const parts = [`${authorUpper}.`, `${title}.`];
  if (b.translator?.trim()) parts.push(`Trad. ${b.translator.trim()}.`);
  if (b.year > 0) parts.push(`${b.year}.`);
  if (b.pages > 0) parts.push(`(${b.pages} pág.)`);
  return parts.join(' ');
}

interface AutoGrowTextareaProps {
  value: string;
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
  rows?: number;
  focusOnMount?: boolean;
  focusKey?: number;
  onPaste?: React.ClipboardEventHandler<HTMLTextAreaElement>;
  onCopy?: React.ClipboardEventHandler<HTMLTextAreaElement>;
  onCut?: React.ClipboardEventHandler<HTMLTextAreaElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
}

/** Grows with its content, so a long quote is always shown in full while it is edited. */
function AutoGrowTextarea({ rows = 3, focusOnMount, focusKey, className = '', value, ...props }: AutoGrowTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const lastFocusKey = useRef<number | undefined>(undefined);
  const fit = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    // Re-measuring collapses the box for a moment; keep the modal from jumping while typing.
    const scroller = element.closest<HTMLElement>('[data-fichamento-scroll]');
    const scrollTop = scroller?.scrollTop ?? 0;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
    if (scroller) scroller.scrollTop = scrollTop;
  }, []);

  useLayoutEffect(fit, [value, fit]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (focusOnMount) {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }
    if (typeof ResizeObserver === 'undefined') return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
    // Focus runs once, when the field appears; later changes to the request must not steal the cursor.
  }, [fit]);

  useEffect(() => {
    const element = ref.current;
    if (!element || focusKey === undefined || lastFocusKey.current === focusKey) return;
    lastFocusKey.current = focusKey;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, [focusKey]);

  return <textarea ref={ref} rows={rows} value={value} {...props} className={`resize-none overflow-hidden ${className}`} />;
}

function IconAction({ icon: Icon, title, danger = false, active = false, onClick }: {
  icon: LucideIcon;
  title: string;
  danger?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`rounded-md p-1.5 transition-colors cursor-pointer ${
        danger
          ? 'text-stone-600 hover:text-rose-400 hover:bg-rose-500/10'
          : active
            ? 'text-amber-300 bg-amber-500/10 hover:bg-amber-500/20'
            : 'text-stone-600 hover:text-amber-300 hover:bg-stone-800'
      }`}
    >
      <Icon size={14} />
    </button>
  );
}

const EMPTY_BOOKS: Book[] = [];

export const FichamentoModal: React.FC<FichamentoModalProps> = ({
  book,
  books = EMPTY_BOOKS,
  isOpen,
  onClose,
  onSave,
  notice,
}) => {
  const modalId = useId();
  const [reference, setReference] = useState('');
  const [publishedReference, setPublishedReference] = useState('');
  const [translator, setTranslator] = useState('');
  const [publishedTranslator, setPublishedTranslator] = useState('');
  const [notes, setNotes] = useState('');
  const [publishedNotes, setPublishedNotes] = useState('');
  const [items, setItems] = useState<FichamentoItem[]>([]);
  // Table of contents of collections (stories, essays); quotes are grouped by text through their page.
  const [sections, setSections] = useState<FichamentoSection[]>([]);
  const [publishedSections, setPublishedSections] = useState('[]');
  const [summaryOpen, setSummaryOpen] = useState(false);
  // Snapshot of what is saved; anything that differs from it is waiting to be published.
  const [published, setPublished] = useState<Map<string, FichamentoItem>>(() => new Map());
  const [editing, setEditing] = useState<Set<string>>(() => new Set());
  const [translationOpen, setTranslationOpen] = useState<Set<string>>(() => new Set());
  const [pinnedLayout, setPinnedLayout] = useState<{
    id: string;
    page: string;
    sectionId?: string;
  } | null>(null);
  // Saved quotes deleted in this session: hidden right away, dropped for good on publish.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const focusSeqRef = useRef(0);
  const [focusRequest, setFocusRequest] = useState<{ id: string; field: 'page' | 'text' | 'translation'; key: number } | null>(null);
  const requestFocus = (id: string, field: 'page' | 'text' | 'translation') => {
    focusSeqRef.current += 1;
    setFocusRequest({ id, field, key: focusSeqRef.current });
  };
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [justPublished, setJustPublished] = useState(false);
  const publishedTimer = useRef<number | undefined>(undefined);
  const shortcuts = useRef({ close: () => {}, publish: () => {} });

  useEffect(() => {
    if (!book || !isOpen) return;
    const saved = loadPublishedItems(book.fichamento?.items);
    const savedReference = book.fichamento?.reference || getDefaultReference(book);
    const savedTranslator = book.translator || '';
    const savedNotes = book.notes || '';
    const first = saved.length ? null : createEmptyItem();
    const savedSections = cleanSections(book.fichamento?.sections || []);
    setSections(savedSections);
    setPublishedSections(JSON.stringify(savedSections));
    setSummaryOpen(false);
    setReference(savedReference);
    setPublishedReference(savedReference);
    setTranslator(savedTranslator);
    setPublishedTranslator(savedTranslator);
    setNotes(savedNotes);
    setPublishedNotes(savedNotes);
    setPublished(new Map(saved.map((item) => [item.id, item])));
    setItems(first ? [first] : saved);
    setEditing(new Set());
    setTranslationOpen(new Set());
    setPinnedLayout(null);
    setRemoved(new Set());
    if (first) {
      focusSeqRef.current += 1;
      setFocusRequest({ id: first.id, field: 'page', key: focusSeqRef.current });
    } else {
      setFocusRequest(null);
    }
    setExportOpen(false);
    setSaveError('');
    setJustPublished(false);
  }, [book, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        shortcuts.current.close();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        shortcuts.current.publish();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  useEffect(() => () => window.clearTimeout(publishedTimer.current), []);

  const referenceChanged = reference.trim() !== publishedReference.trim();
  const translatorChanged = translator.trim() !== publishedTranslator.trim();
  const notesChanged = notes.trim() !== publishedNotes.trim();
  const sectionsChanged = JSON.stringify(cleanSections(sections)) !== publishedSections;
  const pending = useMemo(
    () =>
      summarize(items, published, removed, referenceChanged).pending +
      (sectionsChanged ? 1 : 0) +
      (translatorChanged ? 1 : 0) +
      (notesChanged ? 1 : 0),
    [items, published, removed, referenceChanged, sectionsChanged, translatorChanged, notesChanged]
  );

  if (!isOpen || !book) return null;

  const visibleItems = items.filter((item) => !removed.has(item.id));
  const visibleCount = visibleItems.filter(hasContent).length;
  const sortedSections = sortSections(sections);
  const layoutOverrides = pinnedLayout
    ? new Map([[pinnedLayout.id, { page: pinnedLayout.page, sectionId: pinnedLayout.sectionId }]])
    : undefined;
  const groups = groupBySection(visibleItems, sortedSections, layoutOverrides);
  // Numbers follow the order on screen, group after group.
  const numbers = new Map(groups.flatMap((group) => group.items).map((item, index) => [item.id, index] as const));
  const autoSectionLabel = (page: string) => {
    const found = sectionOf({ page }, sortedSections);
    return found ? `Pela página: ${found.title || 'sem título'}` : 'Pela página';
  };

  const updateItem = (id: string, field: 'page' | 'text' | 'translation', value: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'translation' && !value) {
          const { translation: _empty, ...rest } = item;
          return rest;
        }
        return { ...item, [field]: value };
      })
    );
  };

  const setItemSection = (id: string, sectionId: string) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      const { sectionId: _previous, ...rest } = item;
      return sectionId ? { ...rest, sectionId } : rest;
    }));
  };

  const updateSection = (id: string, patch: Partial<FichamentoSection>) => {
    setSections((prev) => prev.map((section) => (section.id === id ? { ...section, ...patch } : section)));
  };

  const addSection = () => {
    const sorted = sortSections(sections);
    const last = sorted[sorted.length - 1];
    setSections((prev) => [...prev, { id: createEmptyItem().id, title: '', startPage: last ? nextSectionStartPage(last.startPage) : 1 }]);
    setSummaryOpen(true);
  };

  const addItem = () => {
    const item = createEmptyItem();
    setItems((prev) => [...prev, item]);
    setPinnedLayout({ id: item.id, page: '', sectionId: undefined });
    requestFocus(item.id, 'page');
  };

  const pinItem = (id: string) => {
    const found = items.find((item) => item.id === id);
    if (found) setPinnedLayout({ id, page: found.page, sectionId: found.sectionId });
  };

  const startEditing = (id: string) => {
    pinItem(id);
    setEditing((prev) => new Set(prev).add(id));
    requestFocus(id, 'text');
  };

  const closeTranslationPanel = (id: string) => {
    setTranslationOpen((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const openTranslation = (id: string) => {
    pinItem(id);
    setEditing((prev) => new Set(prev).add(id));
    setTranslationOpen((prev) => new Set(prev).add(id));
    requestFocus(id, 'translation');
  };

  const toggleTranslation = (id: string, item: FichamentoItem) => {
    const hasTranslation = Boolean((item.translation || '').trim());
    const isOpen = hasTranslation || translationOpen.has(id);
    if (!isOpen) {
      setTranslationOpen((prev) => new Set(prev).add(id));
      requestFocus(id, 'translation');
    } else if (!hasTranslation) {
      closeTranslationPanel(id);
      updateItem(id, 'translation', '');
    } else {
      requestFocus(id, 'translation');
    }
  };

  const clearTranslation = (id: string) => {
    updateItem(id, 'translation', '');
    closeTranslationPanel(id);
    requestFocus(id, 'text');
  };

  const finishEditing = (id: string) => {
    setEditing((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    closeTranslationPanel(id);
    setPinnedLayout((current) => (current?.id === id ? null : current));
  };

  const revertItem = (id: string) => {
    const original = published.get(id);
    if (!original) return;
    setItems((prev) => prev.map((item) => (item.id === id ? original : item)));
    finishEditing(id);
  };

  const removeItem = (id: string) => {
    if (published.has(id)) {
      setRemoved((prev) => new Set(prev).add(id));
      finishEditing(id);
    } else {
      closeTranslationPanel(id);
      setPinnedLayout((current) => (current?.id === id ? null : current));
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handlePublish = async () => {
    if (isSaving || !pending) return;
    const finalSections = cleanSections(sections);
    const finalItems = itemsToPublish(items, removed, finalSections);
    const finalReference = reference.trim();
    const metaPatch: FichamentoMetaPatch = {};
    if (translatorChanged) metaPatch.translator = translator.trim() || undefined;
    if (notesChanged) metaPatch.notes = notes.trim() || undefined;
    const hasMetaChange = 'translator' in metaPatch || 'notes' in metaPatch;
    const hasFichamentoEdit =
      Boolean(book.fichamento) ||
      finalItems.length > 0 ||
      finalSections.length > 0 ||
      referenceChanged;
    const nextFichamento: FichamentoData | undefined = hasFichamentoEdit
      ? {
          reference: finalReference,
          items: finalItems,
          ...(finalSections.length ? { sections: finalSections } : {}),
        }
      : undefined;

    setIsSaving(true);
    setSaveError('');
    try {
      const { error, saved, savedMeta } = await onSave(
        book.id,
        nextFichamento,
        hasMetaChange ? metaPatch : undefined
      );
      if (error) {
        setSaveError(error);
        return;
      }
      if (nextFichamento !== undefined) {
        const storedItems = saved ? loadPublishedItems(saved.items) : finalItems;
        const storedSections = saved ? cleanSections(saved.sections || []) : finalSections;
        const storedReference = saved?.reference ?? finalReference;
        setPublished(new Map(storedItems.map((item) => [item.id, item])));
        setPublishedReference(storedReference);
        setSections(storedSections);
        setPublishedSections(JSON.stringify(storedSections));
        setReference(storedReference);
        setItems(storedItems.length ? storedItems : [createEmptyItem()]);
        setEditing(new Set());
        setTranslationOpen(new Set());
        setPinnedLayout(null);
        setRemoved(new Set());
        setFocusRequest(null);
      }
      const storedTranslator =
        savedMeta && 'translator' in savedMeta ? (savedMeta.translator || '') : translator.trim();
      const storedNotes =
        savedMeta && 'notes' in savedMeta ? (savedMeta.notes || '') : notes.trim();
      setTranslator(storedTranslator);
      setPublishedTranslator(storedTranslator);
      setNotes(storedNotes);
      setPublishedNotes(storedNotes);
      setJustPublished(true);
      window.clearTimeout(publishedTimer.current);
      publishedTimer.current = window.setTimeout(() => setJustPublished(false), 2500);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Não foi possível publicar o fichamento.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClose = () => {
    if (isSaving) return;
    if (pending && !window.confirm('Há alterações não publicadas. Fechar e descartar?')) return;
    onClose();
  };

  shortcuts.current = {
    close: () => {
      if (exportOpen) {
        setExportOpen(false);
        return;
      }
      handleClose();
    },
    publish: () => void handlePublish(),
  };

  const handleCopyFormatted = async () => {
    setExportOpen(false);
    try {
      const plain = formatFichamentoText(book, reference, visibleItems, sections);
      const html = formatFichamentoClipboardHtml(book, reference, visibleItems, sections);
      // With the HTML version, italic and bold survive a paste into Word or Docs; nothing else does.
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({
            'text/plain': new Blob([plain], { type: 'text/plain' }),
            'text/html': new Blob([html], { type: 'text/html' }),
          })]);
        } catch {
          await navigator.clipboard.writeText(plain);
        }
      } else {
        await navigator.clipboard.writeText(plain);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSaveError('Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.');
    }
  };

  const downloadFile = (content: string, extension: 'md' | 'txt', type: string) => {
    setExportOpen(false);
    const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fichamentoFileName(book.title)}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // A print-ready page; the browser's print dialog offers "Salvar como PDF".
  const printAsPdf = () => {
    setExportOpen(false);
    const page = window.open('', '_blank');
    if (!page) {
      setSaveError('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente de novo.');
      return;
    }
    page.document.write(formatFichamentoHtml(book, reference, visibleItems, sections));
    page.document.close();
    page.focus();
    page.print();
  };

  const renderItem = (item: FichamentoItem, index: number) => {
    const status = itemStatus(item, published, removed);
    const edited = status === 'edited';
    const hasTranslation = Boolean((item.translation || '').trim());
    const renderedMain = quoteToPlainText(item.text).trim();
    const renderedTranslation = quoteToPlainText(item.translation || '').trim();

    if (status !== 'new' && !editing.has(item.id)) {
      return (
        <li
          key={item.id}
          title={edited ? 'Alterada; publique para salvar' : undefined}
          className={`group rounded-xl border bg-stone-950/40 px-4 pb-4 pt-2.5 transition-colors ${
            edited ? 'border-sky-500/40 light:border-sky-400/60' : 'border-stone-800/80 hover:border-stone-700'
          }`}
        >
          <div className="mb-1.5 flex items-center gap-2">
            <span className="font-mono text-[11px] text-stone-500">#{index + 1}</span>
            {/* Invisible in the flex row; keeps "#1 p. 11" apart in copied text. */}
            {' '}
            {item.page.trim() && (
              <span className="rounded border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-amber-300">
                {pageLabel(item.page)}
              </span>
            )}
            <div className="ml-auto flex items-center">
              {edited && <IconAction icon={Undo2} title="Desfazer alteração" onClick={() => revertItem(item.id)} />}
              <IconAction
                icon={Languages}
                title={hasTranslation ? 'Editar tradução' : 'Adicionar tradução'}
                active={hasTranslation}
                onClick={() => openTranslation(item.id)}
              />
              <IconAction icon={Pencil} title="Editar" onClick={() => startEditing(item.id)} />
              <IconAction icon={Trash2} title="Apagar" danger onClick={() => removeItem(item.id)} />
            </div>
          </div>
          {renderedMain && (
            <blockquote
              onDoubleClick={() => startEditing(item.id)}
              className="border-l-2 border-amber-500/40 pl-4 font-serif text-[15px] leading-relaxed text-stone-200 whitespace-pre-wrap break-words"
            >
              <QuoteText text={item.text} />
            </blockquote>
          )}
          {renderedTranslation && (
            <div
              onDoubleClick={() => openTranslation(item.id)}
              className={renderedMain ? 'mt-3 border-t border-stone-800/70 pt-2.5' : undefined}
            >
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-stone-500 select-none">
                <Languages size={11} />
                <span>Tradução</span>
              </div>
              <blockquote className="border-l-2 border-stone-600/60 pl-4 font-serif text-[14.5px] leading-relaxed text-stone-300 whitespace-pre-wrap break-words">
                <QuoteText text={item.translation!} />
              </blockquote>
            </div>
          )}
        </li>
      );
    }

    const focusField = focusRequest?.id === item.id ? focusRequest.field : null;
    const showTranslationField = hasTranslation || translationOpen.has(item.id);
    const selectedSection = item.sectionId
      ? sortedSections.find((section) => section.id === item.sectionId)
      : undefined;
    const sectionSelectTitle = selectedSection
      ? selectedSection.title || 'Sem título'
      : autoSectionLabel(item.page);
    return (
      <li
        key={item.id}
        onFocus={() => {
          setPinnedLayout((current) =>
            current?.id === item.id
              ? current
              : { id: item.id, page: item.page, sectionId: item.sectionId },
          );
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setPinnedLayout((current) => (current?.id === item.id ? null : current));
          }
        }}
        className={`rounded-xl border p-3 ${
          status === 'new'
            ? 'border-dashed border-amber-500/50 light:border-amber-400/60 bg-amber-500/[0.04]'
            : edited
              ? 'border-sky-500/40 light:border-sky-400/60 bg-sky-500/[0.04]'
              : 'border-stone-700 bg-stone-950/40'
        }`}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start">
              <input
                type="text"
                value={item.page}
                autoFocus={focusField === 'page'}
                onChange={(e) => updateItem(item.id, 'page', e.target.value)}
                placeholder="Página"
                aria-label="Página ou local"
                className="w-full rounded-md border border-stone-800 bg-stone-900 px-2.5 py-2 font-mono text-xs text-amber-300 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none sm:w-24"
              />
              <AutoGrowTextarea
                value={item.text}
                focusKey={focusField === 'text' ? focusRequest?.key : undefined}
                onChange={(e) => updateItem(item.id, 'text', e.target.value)}
                onPaste={pasteIntoQuote}
                onCopy={(e) => copyFromQuoteField(e, false)}
                onCut={(e) => copyFromQuoteField(e, true)}
                onKeyDown={quoteFieldShortcut}
                placeholder="Citação ou anotação"
                aria-label="Texto da citação ou anotação"
                className="w-full min-w-0 flex-1 rounded-md border border-stone-800 bg-stone-900 px-3 py-2 text-sm leading-relaxed text-stone-200 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none"
              />
              {sortedSections.length > 0 && (
                <select
                  value={selectedSection ? selectedSection.id : ''}
                  onChange={(e) => setItemSection(item.id, e.target.value)}
                  title={sectionSelectTitle}
                  aria-label="Texto do sumário"
                  className="w-full rounded-md border border-stone-800 bg-stone-900 px-2 py-2 text-xs text-stone-300 focus:border-amber-500/60 focus:outline-none sm:w-28"
                >
                  <option value="">{autoSectionLabel(item.page)}</option>
                  {sortedSections.map((section) => (
                    <option key={section.id} value={section.id}>{section.title || 'Sem título'}</option>
                  ))}
                </select>
              )}
            </div>
            {showTranslationField && (
              <div className="space-y-1.5 border-t border-stone-800/70 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-stone-400">
                    <Languages size={12} className="text-amber-400/80" />
                    Tradução
                  </span>
                  <button
                    type="button"
                    onClick={() => clearTranslation(item.id)}
                    title={hasTranslation ? 'Remover tradução' : 'Ocultar tradução'}
                    className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <X size={12} />
                    <span>Remover</span>
                  </button>
                </div>
                <AutoGrowTextarea
                  rows={2}
                  value={item.translation || ''}
                  focusKey={focusField === 'translation' ? focusRequest?.key : undefined}
                  onChange={(e) => updateItem(item.id, 'translation', e.target.value)}
                  onPaste={pasteIntoQuote}
                  onCopy={(e) => copyFromQuoteField(e, false)}
                  onCut={(e) => copyFromQuoteField(e, true)}
                  onKeyDown={quoteFieldShortcut}
                  placeholder="Tradução da citação"
                  aria-label="Tradução da citação"
                  className="w-full min-w-0 rounded-md border border-stone-800 bg-stone-900/80 px-3 py-2 text-sm leading-relaxed text-stone-200 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none"
                />
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-center">
            {status !== 'new' && <IconAction icon={Check} title="Concluir" onClick={() => finishEditing(item.id)} />}
            <IconAction
              icon={Languages}
              title={
                showTranslationField
                  ? hasTranslation
                    ? 'Ir para tradução'
                    : 'Ocultar tradução'
                  : 'Adicionar tradução'
              }
              active={showTranslationField}
              onClick={() => toggleTranslation(item.id, item)}
            />
            {edited && <IconAction icon={Undo2} title="Desfazer alteração" onClick={() => revertItem(item.id)} />}
            <IconAction
              icon={Trash2}
              title={status === 'new' ? 'Descartar' : 'Apagar'}
              danger
              onClick={() => removeItem(item.id)}
            />
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/75 backdrop-blur-sm animate-fadeIn">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fichamento-title"
        className="relative w-full max-w-3xl max-h-[90vh] bg-stone-900 border border-stone-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-stone-100"
      >

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-stone-950/80 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <FileText size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="fichamento-title" className="font-bold text-lg text-amber-300">Fichamento de Leitura</h2>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-stone-800 text-stone-400">
                  #{book.yearBookId || book.id}
                </span>
              </div>
              <p className="text-xs text-stone-400">
                <span className="font-semibold text-stone-200">{book.title}</span> — {book.author}
              </p>
            </div>
          </div>

          <button
            onClick={handleClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
            title="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div data-fichamento-scroll className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          {saveError && (
            <div role="alert" className="mb-6 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {saveError}
            </div>
          )}
          {notice && !saveError && (
            <div role="status" className="mb-6 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-300 light:text-sky-800">
              {notice}
            </div>
          )}

          <fieldset disabled={isSaving} className="min-w-0 space-y-6">
            {/* Cabeçalho Simples - Referência Bibliográfica */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="fichamento-reference" className="text-xs font-semibold uppercase tracking-wider text-amber-400/90 flex items-center gap-1.5">
                  <BookOpen size={13} />
                  Cabeçalho de Referência
                </label>
                <button
                  type="button"
                  onClick={() => setReference(getDefaultReference({ ...book, translator }))}
                  className="text-[11px] text-stone-400 hover:text-amber-300 underline cursor-pointer"
                >
                  Restaurar padrão
                </button>
              </div>
              <input
                id="fichamento-reference"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Ex: SOBRENOME, Nome. Título do Livro. Cidade: Editora, Ano."
                className="w-full px-3.5 py-2 bg-stone-950 border border-stone-800 rounded-lg text-sm text-stone-200 placeholder-stone-600 focus:outline-none focus:border-amber-500/60 font-mono transition-colors"
              />
            </div>

            <OptionalBookDetails
              baseId={`${modalId}-optional`}
              translator={translator}
              onTranslatorChange={setTranslator}
              notes={notes}
              onNotesChange={setNotes}
              books={books}
              showTranslator={Boolean(publishedTranslator.trim() || translator.trim())}
              resetKey={`${isOpen}-${book.id}`}
              inputClassName="!bg-stone-950 !border-stone-800 !text-xs sm:!text-sm !text-stone-100 !placeholder-stone-600"
              labelClassName="text-stone-300"
            />

            {/* Sumário: texts of a collection, each starting at a page */}
            <div className="space-y-2">
              {sections.length === 0 ? (
                <button
                  type="button"
                  onClick={addSection}
                  className="flex items-center gap-1.5 text-[11px] text-stone-400 hover:text-amber-300 cursor-pointer"
                >
                  <ListTree size={13} />
                  Adicionar sumário (livro de contos, ensaios ou coletânea)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setSummaryOpen((open) => !open)}
                    aria-expanded={summaryOpen}
                    className="flex w-full items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400/90 cursor-pointer"
                  >
                    <ListTree size={13} />
                    Sumário ({sections.length} {sections.length === 1 ? 'texto' : 'textos'})
                    <ChevronDown size={14} className={`ml-auto transition-transform ${summaryOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {summaryOpen && (
                    <div className="space-y-2 rounded-xl border border-stone-800 bg-stone-950/40 p-3">
                      {sections.map((section) => (
                        <div key={section.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                          <input
                            type="text"
                            value={section.startPage === 0 ? '' : String(section.startPage)}
                            onChange={(e) => updateSection(section.id, { startPage: e.target.value })}
                            placeholder="Pág."
                            aria-label="Página em que o texto começa (ex: vii ou 15)"
                            className="w-20 rounded-md border border-stone-800 bg-stone-900 px-2 py-1.5 font-mono text-xs text-amber-300 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={section.title}
                            onChange={(e) => updateSection(section.id, { title: e.target.value })}
                            placeholder="Título do texto"
                            aria-label="Título do texto"
                            className="min-w-0 flex-1 rounded-md border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-200 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={section.author || ''}
                            onChange={(e) => updateSection(section.id, { author: e.target.value })}
                            placeholder="Autor (se outro)"
                            aria-label="Autor do texto, se for outro"
                            className="w-full rounded-md border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-200 placeholder-stone-600 focus:border-amber-500/60 focus:outline-none sm:w-44"
                          />
                          <IconAction icon={Trash2} title="Tirar do sumário" danger onClick={() => setSections((prev) => prev.filter((other) => other.id !== section.id))} />
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={addSection}
                        className="flex items-center gap-1.5 pt-1 text-[11px] text-amber-400/90 hover:text-amber-300 cursor-pointer"
                      >
                        <Plus size={12} />
                        Adicionar texto
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Lista de Trechos e Citações (Página / Texto) */}
            <section className="space-y-3" onCopy={copyShownQuotes}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400/90">
                Anotações e Citações ({visibleCount})
              </h3>

              {groups.map((group, groupIndex) => (
                <div key={group.section?.id ?? `loose-${groupIndex}`} className="space-y-3">
                  {group.section && (
                    <div className="flex items-baseline gap-2 border-b border-amber-500/20 pb-1 pt-2">
                      <h4 className="font-serif text-base font-bold text-stone-100">{group.section.title}</h4>
                      {group.section.author && <span className="text-xs italic text-stone-400">{group.section.author}</span>}
                      <span className="ml-auto font-mono text-[11px] text-stone-500">{sectionPageLabel(group.section.startPage)}</span>
                    </div>
                  )}
                  <ol className="space-y-3">{group.items.map((item) => renderItem(item, numbers.get(item.id) ?? 0))}</ol>
                </div>
              ))}

            </section>
          </fieldset>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 bg-stone-950/90 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {/* Always in view: no scrolling to the end of a long fichamento to add a quote. */}
            <button
              type="button"
              onClick={addItem}
              disabled={isSaving}
              className="px-3 py-1.5 border border-dashed border-amber-500/60 hover:bg-amber-500/10 text-amber-400 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} />
              <span>Nova citação</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setExportOpen((open) => !open)}
                aria-expanded={exportOpen}
                className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Download size={14} />}
                <span>{copied ? 'Copiado!' : 'Exportar'}</span>
              </button>
              {exportOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
                  <div role="menu" className="absolute bottom-full left-0 z-20 mb-2 w-52 overflow-hidden rounded-xl border border-stone-700 bg-stone-900 py-1 shadow-2xl">
                    {[
                      { label: 'Copiar texto', icon: Copy, action: () => void handleCopyFormatted() },
                      { label: 'PDF (imprimir)', icon: FileText, action: printAsPdf },
                      { label: 'Markdown (.md)', icon: Download, action: () => downloadFile(formatFichamentoMarkdown(book, reference, visibleItems, sections), 'md', 'text/markdown') },
                      { label: 'Texto (.txt)', icon: Download, action: () => downloadFile(formatFichamentoText(book, reference, visibleItems, sections), 'txt', 'text/plain') },
                    ].map(({ label, icon: Icon, action }) => (
                      <button
                        key={label}
                        type="button"
                        role="menuitem"
                        onClick={action}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-stone-300 hover:bg-stone-800 hover:text-amber-300 cursor-pointer"
                      >
                        <Icon size={14} />
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={isSaving || !pending}
              title="Publicar (Ctrl+Enter)"
              className={`px-5 py-1.5 bg-amber-500 hover:bg-amber-400 text-on-accent font-semibold rounded-lg text-xs shadow-md transition-all cursor-pointer disabled:cursor-default flex items-center gap-1.5 ${
                justPublished ? '' : 'disabled:opacity-50'
              }`}
            >
              {justPublished && <Check size={14} />}
              {isSaving ? 'Publicando...' : justPublished ? 'Publicado' : pending ? `Publicar (${pending})` : 'Publicar'}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
