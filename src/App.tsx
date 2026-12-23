import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Book, TabType, FichamentoData, MonthName } from './types';
import { INITIAL_BOOKS } from './data/initialBooks';
import { mergeBooksWithCanonical } from './data/canonicalBooks';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { NationalityMatrixView } from './components/NationalityMatrixView';
import { MonthlyJournalView } from './components/MonthlyJournalView';
import { MasterTableView } from './components/MasterTableView';
import { WrappedView } from './components/WrappedView';
import { WishlistView } from './components/WishlistView';
import { ReadingView } from './components/ReadingView';
import { FichamentosView } from './components/FichamentosView';
import { BookModal } from './components/BookModal';
import { CoverHighlightModal } from './components/CoverHighlightModal';
import { FichamentoModal } from './components/FichamentoModal';
import { BackupModal } from './components/BackupModal';
import { MigrationModal } from './components/MigrationModal';
import { LoginView } from './components/LoginView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, logout, ALLOWED_EMAIL } from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { MONTHS_LIST } from './utils/helpers';
import { hasFichamentoContent } from './utils/fichamento';
import { currentYear, isRead, nextMonthPosition, planNewReading, renumberYears } from './utils/readingOrder';
import {
  createUserBook,
  deleteReading,
  fetchUserBooks,
  FichamentoMetaPatch,
  formatFirestoreErrorMessage,
  replaceUserBooks,
  saveBookActiveCover,
  saveFichamento,
  saveReading,
  subscribeUserBooks,
  updateBookFields,
} from './lib/firestoreBooks';
import { exportToGoogleDrive, getLastDriveBackupAt } from './lib/driveSync';
import { hasActiveDriveToken } from './lib/driveToken';

const LOCAL_STORAGE_CACHE_KEY = 'controle_leituras_cache_v5';
// Set when the browser had no room for the fichamentos and the cache holds the books without them.
const LOCAL_STORAGE_CACHE_SLIM_KEY = 'controle_leituras_cache_v5_sem_fichamentos';
// Older versions kept a second local copy here; it is never newer than the cloud.
const LEGACY_MIGRATION_SOURCE_KEY = 'controle_leituras_cache_v5_migration_source';

/** Last books seen from the cloud on this device: shown at once while the cloud answers. */
function readCachedBooks(): Book[] | null {
  try {
    localStorage.removeItem(LEGACY_MIGRATION_SOURCE_KEY);
    const parsed = JSON.parse(localStorage.getItem(LOCAL_STORAGE_CACHE_KEY) || 'null');
    if (Array.isArray(parsed) && parsed.length > 0) return mergeBooksWithCanonical(parsed);
  } catch (e) {
    console.warn('Erro ao carregar cache local:', e);
  }
  return null;
}

function writeCachedBooks(books: Book[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(books));
    localStorage.removeItem(LOCAL_STORAGE_CACHE_SLIM_KEY);
    return;
  } catch {
    // Browser storage is small (about 5 MB): keep at least the books, without fichamentos and cover copies.
  }
  try {
    const slim = books.map(({ fichamento: _fichamento, coverFallback: _coverFallback, secondCoverFallback: _secondCoverFallback, ...rest }) => rest);
    localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(slim));
    localStorage.setItem(LOCAL_STORAGE_CACHE_SLIM_KEY, '1');
  } catch (e) {
    console.warn('Erro ao gravar cache local:', e);
  }
}

function cacheHasNoFichamentos(): boolean {
  try {
    return localStorage.getItem(LOCAL_STORAGE_CACHE_SLIM_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Modals state
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [selectedCoverBook, setSelectedCoverBook] = useState<Book | null>(null);
  const [selectedFichamentoBook, setSelectedFichamentoBook] = useState<Book | null>(null);

  // Active navigation tab
  const [activeTab, setActiveTab] = useState<TabType>('journal');

  // Books state with local cache as instant fallback
  const [books, setBooks] = useState<Book[]>(() => readCachedBooks() ?? INITIAL_BOOKS);
  // Offered for migration only if the server confirms that the cloud is empty.
  const migrationSourceBooks = useRef(books);
  const serverConfirmed = useRef(false);
  const cachedWithoutFichamentos = useRef(cacheHasNoFichamentos());
  // The fichamento as the editor opened it (or last published it), to merge edits made elsewhere.
  const fichamentoBase = useRef<{ bookId: number; fichamento?: FichamentoData } | null>(null);
  const [fichamentoNotice, setFichamentoNotice] = useState('');
  const [syncPhase, setSyncPhase] = useState<'connecting' | 'ready' | 'migration-required' | 'offline'>('connecting');
  const [syncAttempt, setSyncAttempt] = useState(0);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState('');
  const [retryWrite, setRetryWrite] = useState<(() => void) | null>(null);
  const [lastDriveBackupAt, setLastDriveBackupAt] = useState<string | null>(() => getLastDriveBackupAt());
  const [driveAutoBackupNotice, setDriveAutoBackupNotice] = useState(false);
  const automaticBackupInProgress = useRef(false);
  // Identifies the latest write, so only its own "still saving" notice is shown.
  const writeToken = useRef(0);

  // Auth State Listener
  useEffect(() => {
    try {
      const unsubscribe = onAuthStateChanged(
        auth,
        (user) => {
          setCurrentUser(user);
          setAuthLoading(false);
        },
        (error) => {
          console.warn('Auth state subscription notice:', error);
          setAuthLoading(false);
        }
      );
      return () => unsubscribe();
    } catch (e) {
      console.warn('Failed to subscribe to auth state:', e);
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!currentUser || currentUser.email?.toLowerCase() !== ALLOWED_EMAIL.toLowerCase()) return;

    serverConfirmed.current = false;
    setSyncPhase('connecting');
    const unsubscribe = subscribeUserBooks(
      currentUser.uid,
      (cloudBooks, { fromCache, changed }) => {
        if (!serverConfirmed.current) {
          // Until the server answers, a cached list (empty when offline) says nothing about the cloud:
          // the local copy stays on screen and no change is accepted.
          if (fromCache) {
            setSyncPhase('offline');
            return;
          }
          serverConfirmed.current = true;
          if (cloudBooks.length === 0) {
            setSyncPhase('migration-required');
            setIsMigrationModalOpen(true);
            return;
          }
          // The cloud is the record: whatever this device had cached is replaced by it.
          setBooks(cloudBooks);
          setSyncPhase('ready');
          return;
        }
        if (changed) setBooks(cloudBooks);
        setSyncPhase((phase) => (phase === 'migration-required' ? phase : 'ready'));
      },
      (error) => {
        serverConfirmed.current = false;
        setSyncPhase('offline');
        setSaveState('error');
        setSaveMessage(formatFirestoreErrorMessage(error));
      }
    );

    return () => unsubscribe();
  }, [currentUser?.uid, currentUser?.email, syncAttempt]);

  // Keep local cache in sync whenever books state changes
  useEffect(() => {
    writeCachedBooks(books);
  }, [books]);

  useEffect(() => {
    if (syncPhase !== 'ready' || isMigrationModalOpen || books.length === 0) return;

    const runAutomaticBackup = () => {
      if (automaticBackupInProgress.current) return;
      automaticBackupInProgress.current = true;
      void exportToGoogleDrive(books, false, true).then((result) => {
        if (result.success) {
          setLastDriveBackupAt(getLastDriveBackupAt());
          setDriveAutoBackupNotice(false);
        } else if (
          result.message.includes('aguardando autorização') ||
          result.message.includes('expirada')
        ) {
          setDriveAutoBackupNotice(true);
        } else {
          console.warn('Backup automático do Drive não concluído:', result.message);
        }
      }).finally(() => {
        automaticBackupInProgress.current = false;
      });
    };

    const timeoutId = window.setTimeout(runAutomaticBackup, 3000);
    const intervalId = window.setInterval(runAutomaticBackup, 24 * 60 * 60 * 1000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [syncPhase, isMigrationModalOpen, books]);

  // Taken from the calendar: on January 1st the new year is listed and selected, its numbering starting at #1.
  const CURRENT_YEAR = currentYear();

  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>([CURRENT_YEAR]);
    books.forEach((b) => {
      if (isRead(b) && b.readingYear) yearsSet.add(b.readingYear);
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [books, CURRENT_YEAR]);

  const [selectedYears, setSelectedYears] = useState<number[]>(() => [CURRENT_YEAR]);

  const handleToggleYear = (year: number, isMultiSelect: boolean = false) => {
    setSelectedYears((prev) => {
      if (!isMultiSelect) {
        return [year];
      }
      if (prev.includes(year)) {
        if (prev.length === 1) {
          return [year];
        }
        return prev.filter((y) => y !== year);
      } else {
        return [...prev, year];
      }
    });
  };

  const handleSelectAllYears = () => {
    setSelectedYears(availableYears);
  };

  // Filtered books list based on selected years
  const filteredBooks = useMemo(() => {
    return books.filter((b) => selectedYears.includes(b.readingYear));
  }, [books, selectedYears]);

  // Read books only
  const readBooks = useMemo(() => {
    return filteredBooks.filter(isRead);
  }, [filteredBooks]);

  const readBooksAllCount = useMemo(() => books.filter(isRead).length, [books]);
  const fichamentosCount = useMemo(() => books.filter(hasFichamentoContent).length, [books]);

  // Reading in-progress
  const readingBooks = useMemo(() => {
    return books.filter((b) => b.status === 'reading');
  }, [books]);

  const runWrite = async <T,>(
    label: string,
    operation: () => Promise<T>,
    onSuccess: (result: T) => void,
    retry?: () => Promise<string | null>
  ): Promise<string | null> => {
    if (syncPhase !== 'ready' || !currentUser) {
      const message = syncPhase === 'migration-required'
        ? 'Migre o acervo para o Firestore antes de alterá-lo.'
        : 'O Firestore ainda não está conectado. Tente novamente quando a conexão voltar.';
      setSaveState('error');
      setSaveMessage(message);
      return message;
    }

    setSaveState('saving');
    setSaveMessage(`${label}: salvando na nuvem...`);
    setRetryWrite(null);
    const token = ++writeToken.current;
    // Without a network a write can wait for a long time; say so instead of "salvando..." forever.
    const slowNotice = window.setTimeout(() => {
      if (writeToken.current === token) {
        setSaveMessage(`${label}: a nuvem está demorando a responder. Verifique a conexão e mantenha o app aberto enquanto isso.`);
      }
    }, 15000);
    try {
      const result = await operation();
      onSuccess(result);
      setSaveState('idle');
      setSaveMessage('Alterações salvas na nuvem.');
      return null;
    } catch (error) {
      const message = formatFirestoreErrorMessage(error);
      setSaveState('error');
      setSaveMessage(`${label}: ${message}`);
      if (retry) setRetryWrite(() => () => { void retry(); });
      return message;
    } finally {
      window.clearTimeout(slowNotice);
    }
  };

  // Readings shifted by an insertion, move or removal only change their two number fields.
  const applyReadingNumbers = (prev: Book[], changes: Book[]): Book[] => {
    const byId = new Map(changes.map((book) => [book.id, book]));
    return prev.map((book) => {
      const change = byId.get(book.id);
      return change ? { ...book, yearBookId: change.yearBookId, monthId: change.monthId } : book;
    });
  };

  /** Saves a book and keeps the readings of the given years numbered in chronological order. */
  const persistReading = (book: Book, label: string, years: number[]): Promise<string | null> => {
    const nextBooks = books.some((item) => item.id === book.id)
      ? books.map((item) => (item.id === book.id ? book : item))
      : [...books, book];
    const renumbered = renumberYears(nextBooks, years);
    const saved = renumbered.find((item) => item.id === book.id) ?? book;
    const shifted = renumbered.filter((item) => item.id !== book.id);
    return runWrite(
      label,
      // One transaction: the book and the numbers it shifted are saved together or not at all.
      () => saveReading(currentUser!.uid, saved, shifted),
      (stored) => setBooks((prev) => applyReadingNumbers(
        prev.some((item) => item.id === stored.id) ? prev.map((item) => (item.id === stored.id ? stored : item)) : [...prev, stored],
        shifted
      )),
      () => persistReading(book, label, years)
    );
  };

  /**
   * Creates a book. A reading goes to the end of its month with the matching number in the year;
   * readings of later months move one number up.
   */
  const persistNewReading = (
    draft: Omit<Book, 'id' | 'monthId'>,
    label: string,
    requestId: string = crypto.randomUUID()
  ): Promise<string | null> => {
    const { monthId, yearBookId, shifted } = planNewReading(books, draft);
    const buildBook = (id: number): Book => ({
      ...draft,
      id,
      monthId,
      ...(yearBookId !== undefined && { yearBookId }),
    });
    return runWrite(
      label,
      () => createUserBook(currentUser!.uid, buildBook, requestId, shifted),
      (created) => setBooks((prev) => applyReadingNumbers([...prev.filter((item) => item.id !== created.id), created], shifted)),
      () => persistNewReading(draft, label, requestId)
    );
  };

  const handleSaveBook = async (bookData: Omit<Book, 'id' | 'monthId'> & { id?: number }): Promise<string | null> => {
    if (bookData.id) {
      const original = books.find((b) => b.id === bookData.id);
      if (!original) return 'O livro não foi encontrado no acervo atual.';
      let updated = { ...original, ...bookData } as Book;
      const moved =
        original.readingYear !== updated.readingYear ||
        original.month !== updated.month ||
        isRead(original) !== isRead(updated);
      // A reading moved to another month or year (or a wish marked as read) goes to the end of that month.
      if (moved && isRead(updated)) {
        updated = { ...updated, monthId: nextMonthPosition(books, updated.readingYear, updated.month, updated.id) };
      } else if (!isRead(updated)) {
        updated = { ...updated, yearBookId: undefined };
      }
      return persistReading(updated, 'Edição do livro', [original.readingYear, updated.readingYear]);
    }
    return persistNewReading(
      { ...bookData, readingYear: bookData.readingYear || CURRENT_YEAR, status: bookData.status || 'read' },
      'Novo livro'
    );
  };

  const persistDeleteBook = (id: number): Promise<string | null> => {
    const target = books.find((book) => book.id === id);
    const shifted = target && isRead(target)
      ? renumberYears(books.filter((book) => book.id !== id), [target.readingYear])
      : [];
    return runWrite(
      'Exclusão do livro',
      () => deleteReading(currentUser!.uid, id, shifted),
      () => setBooks((prev) => applyReadingNumbers(prev.filter((book) => book.id !== id), shifted)),
      () => persistDeleteBook(id)
    );
  };

  const booksRef = useRef(books);
  booksRef.current = books;
  const persistDeleteBookRef = useRef(persistDeleteBook);
  persistDeleteBookRef.current = persistDeleteBook;

  const handleDeleteBook = useCallback((id: number) => {
    const book = booksRef.current.find((item) => item.id === id);
    if (window.confirm(`Tem certeza que deseja excluir ${book ? `"${book.title}"` : `a leitura #${id}`}?`)) {
      void persistDeleteBookRef.current(id);
    }
  }, []);

  const openFichamento = useCallback((book: Book) => {
    // Offline with a cache that had no room for fichamentos, the editor would open empty.
    if (syncPhase !== 'ready' && cachedWithoutFichamentos.current) {
      setSaveState('error');
      setSaveMessage('O fichamento abre quando a conexão com a nuvem voltar.');
      return;
    }
    fichamentoBase.current = { bookId: book.id, fichamento: book.fichamento };
    setFichamentoNotice('');
    setSelectedFichamentoBook(book);
  }, [syncPhase]);

  /** Saves a fichamento (and/or optional translator/notes) edited from `base`; a retry keeps the same base, whatever is open by then. */
  const publishFichamento = (
    bookId: number,
    fichamento: FichamentoData | undefined,
    base: FichamentoData | undefined,
    meta?: FichamentoMetaPatch,
    onSaved?: (saved: FichamentoData | undefined, savedMeta: FichamentoMetaPatch) => void
  ): Promise<string | null> =>
    runWrite(
      'Fichamento',
      () => saveFichamento(currentUser!.uid, bookId, base, fichamento, meta),
      (result) => {
        if (result.fichamento !== undefined && fichamentoBase.current?.bookId === bookId) {
          fichamentoBase.current = { bookId, fichamento: result.fichamento };
        }
        setBooks((prev) =>
          prev.map((item) =>
            item.id === bookId
              ? {
                  ...item,
                  ...(result.fichamento !== undefined ? { fichamento: result.fichamento } : {}),
                  translator: result.translator,
                  notes: result.notes,
                }
              : item
          )
        );
        if (result.merged) setFichamentoNotice('Este fichamento também foi alterado em outro aparelho; as duas versões foram reunidas.');
        onSaved?.(result.fichamento, { translator: result.translator, notes: result.notes });
      },
      () => publishFichamento(bookId, fichamento, base, meta)
    );

  const handleSaveFichamento = async (
    bookId: number,
    fichamento: FichamentoData | undefined,
    meta?: FichamentoMetaPatch
  ): Promise<{ error?: string; saved?: FichamentoData; savedMeta?: FichamentoMetaPatch }> => {
    if (!books.some((item) => item.id === bookId)) return { error: 'O livro não foi encontrado no acervo atual.' };
    const base = fichamentoBase.current?.bookId === bookId ? fichamentoBase.current.fichamento : undefined;
    let saved: FichamentoData | undefined;
    let savedMeta: FichamentoMetaPatch | undefined;
    const error = await publishFichamento(bookId, fichamento, base, meta, (value, nextMeta) => {
      saved = value;
      savedMeta = nextMeta;
    });
    // The editor shows what was stored, which includes quotes kept from another device.
    return error ? { error } : { saved, savedMeta };
  };

  // Standalone Fichamentos Handlers
  const handleCreateStandaloneFichamento = async (
    draft: Omit<Book, 'id' | 'monthId'>
  ): Promise<{ error: string | null; book?: Book }> => {
    const requestId = crypto.randomUUID();
    const buildBook = (id: number): Book => ({
      ...draft,
      id,
      monthId: 1,
      status: 'fichamento',
      yearBookId: undefined,
    });
    let createdBook: Book | undefined;
    const error = await runWrite(
      'Novo fichamento avulso',
      () => createUserBook(currentUser!.uid, buildBook, requestId, []),
      (created) => {
        createdBook = created;
        setBooks((prev) => [...prev.filter((item) => item.id !== created.id), created]);
      }
    );
    return { error, book: createdBook };
  };

  const handleUpdateStandaloneBook = (book: Book): Promise<string | null> =>
    persistReading(
      { ...book, yearBookId: isRead(book) ? book.yearBookId : undefined },
      'Edição de fichamento',
      []
    );

  const handlePromoteToReading = (book: Book): Promise<string | null> =>
    persistReading({ ...book, status: 'reading', yearBookId: undefined }, 'Mover para Lendo', []);

  // In-Progress Reading Handlers
  const handleAddReadingBook = (newBookData: Omit<Book, 'id' | 'monthId'>) =>
    persistNewReading({ ...newBookData, status: 'reading' }, 'Nova leitura em andamento');

  const handleCompleteReading = (
    bookId: number,
    rating: number,
    month: MonthName,
    readingYear: number
  ) => {
    const target = books.find((book) => book.id === bookId);
    if (!target) return;

    // Same rule as a reading added directly: end of the chosen month, numbered within that year.
    const completedBook: Book = {
      ...target,
      status: 'read',
      rating,
      month,
      readingYear,
      monthId: nextMonthPosition(books, readingYear, month, target.id),
    };

    void persistReading(completedBook, 'Conclusão da leitura', [readingYear]);
  };

  // Wishlist Handlers
  const handleAddWish = (title: string, author: string) => {
    const now = new Date();
    void persistNewReading({
      title,
      author,
      readingYear: CURRENT_YEAR,
      month: MONTHS_LIST[now.getMonth()],
      year: 0, // Unknown until the book is marked as read.
      pages: 0,
      nationality: 'Brasil',
      continent: 'América do Sul',
      format: 'Físico',
      language: 'Português',
      rating: 5,
      status: 'wishlist',
    }, 'Novo item na lista de desejos');
  };

  const handleMarkAsRead = useCallback((wishBook: Book) => {
    // Read now: the form starts in the current month and year, not the day the wish was noted.
    setEditingBook({ ...wishBook, status: 'read', readingYear: currentYear(), month: MONTHS_LIST[new Date().getMonth()] });
    setIsModalOpen(true);
  }, []);

  const handleRestoreBooks = async (importedBooks: Book[]): Promise<void> => {
    const restoredBooks = mergeBooksWithCanonical(importedBooks);
    const error = await runWrite(
      'Restauração do backup',
      () => replaceUserBooks(currentUser!.uid, restoredBooks),
      () => setBooks(restoredBooks)
    );
    if (error) throw new Error(error);
  };

  const handlePatchBooks = async (
    patches: Array<{ id: number; fields: Partial<Book> }>,
    label: string
  ): Promise<void> => {
    if (patches.length === 0) return;
    const byId = new Map(patches.map((patch) => [patch.id, patch.fields]));
    const error = await runWrite(
      label,
      () => updateBookFields(currentUser!.uid, patches),
      () =>
        setBooks((prev) =>
          prev.map((book) => {
            const fields = byId.get(book.id);
            return fields ? { ...book, ...fields } : book;
          })
        )
    );
    if (error) throw new Error(error);
  };

  const handleBackupSuccess = useCallback(() => {
    setLastDriveBackupAt(getLastDriveBackupAt());
    setDriveAutoBackupNotice(false);
  }, []);

  const handleOpenAddModal = useCallback(() => {
    setEditingBook(null);
    setIsModalOpen(true);
  }, []);

  const handleOpenEditModal = useCallback((book: Book) => {
    setEditingBook(book);
    setIsModalOpen(true);
  }, []);

  const handleOpenCover = useCallback((book: Book) => {
    setSelectedCoverBook(book);
  }, []);

  const handleSelectActiveCover = useCallback(
    (bookId: number, activeCover: 1 | 2) => {
      const nextValue = activeCover === 2 ? 2 : undefined;
      setBooks((prev) =>
        prev.map((item) => (item.id === bookId ? { ...item, activeCover: nextValue } : item))
      );
      setSelectedCoverBook((prev) =>
        prev && prev.id === bookId ? { ...prev, activeCover: nextValue } : prev
      );
      if (syncPhase === 'ready' && currentUser) {
        void saveBookActiveCover(currentUser.uid, bookId, activeCover).catch((error) => {
          console.warn('Não foi possível salvar a capa ativa na nuvem:', error);
        });
      }
    },
    [syncPhase, currentUser]
  );

  // Auth Gate: Only allow matheusreiserm@gmail.com
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-amber-500"></div>
      </div>
    );
  }

  const isAuthorized =
    currentUser && currentUser.email?.toLowerCase() === ALLOWED_EMAIL.toLowerCase();

  if (!currentUser || !isAuthorized) {
    return <LoginView currentUser={currentUser} />;
  }

  const driveAuthActive = hasActiveDriveToken();

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-sans selection:bg-amber-500 selection:text-on-accent">
      {/* Header */}
      <Header
        books={readBooks}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        availableYears={availableYears}
        selectedYears={selectedYears}
        onToggleYear={handleToggleYear}
        onSelectAllYears={handleSelectAllYears}
        onAddBook={handleOpenAddModal}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
        userEmail={currentUser.email}
        onLogout={logout}
        readingBooksCount={readingBooks.length}
        fichamentosCount={fichamentosCount}
        backupNeedsAttention={syncPhase === 'ready' && (driveAutoBackupNotice || !driveAuthActive)}
      />

      {(syncPhase === 'connecting' || syncPhase === 'offline' || syncPhase === 'migration-required' || saveState !== 'idle') && (
        <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            saveState === 'error' || syncPhase === 'offline' || syncPhase === 'migration-required'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              : 'border-stone-300 bg-white text-stone-600 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
          }`}>
            <span>
              {syncPhase === 'connecting' && 'Conectando ao Firestore...'}
              {syncPhase === 'offline' && `Sem conexão com o Firestore. O cache local foi mantido. ${saveMessage}`}
              {syncPhase === 'migration-required' && 'A nuvem ainda não tem o acervo. Migre os dados locais antes de fazer novas alterações.'}
              {syncPhase === 'ready' && saveState !== 'idle' && saveMessage}
            </span>
            <div className="flex items-center gap-2">
              {(syncPhase === 'offline' || syncPhase === 'connecting') && (
                <button
                  onClick={() => setSyncAttempt((attempt) => attempt + 1)}
                  className="font-semibold underline underline-offset-2"
                >
                  Reconectar
                </button>
              )}
              {syncPhase === 'migration-required' && (
                <button
                  onClick={() => setIsMigrationModalOpen(true)}
                  className="font-semibold underline underline-offset-2"
                >
                  Migrar acervo
                </button>
              )}
              {saveState === 'error' && retryWrite && (
                <button
                  onClick={() => retryWrite()}
                  className="font-semibold underline underline-offset-2"
                >
                  Tentar novamente
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main View Container */}
      <main className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <ErrorBoundary resetKey={activeTab}>
        {activeTab === 'journal' && (
          <MonthlyJournalView
            books={readBooks}
            allBooks={books}
            selectedYears={selectedYears}
            availableYears={availableYears}
            onEditBook={handleOpenEditModal}
            onDeleteBook={handleDeleteBook}
            onOpenCover={handleOpenCover}
            onOpenFichamento={openFichamento}
            onSelectActiveCover={handleSelectActiveCover}
          />
        )}

        {activeTab === 'reading' && (
          <ReadingView
            books={books}
            onAddReading={handleAddReadingBook}
            onEditReading={handleOpenEditModal}
            onDeleteReading={handleDeleteBook}
            onCompleteReading={handleCompleteReading}
            onOpenCover={handleOpenCover}
            onOpenFichamento={openFichamento}
            onSelectActiveCover={handleSelectActiveCover}
          />
        )}

        {activeTab === 'fichamentos' && (
          <FichamentosView
            books={books}
            onOpenFichamento={openFichamento}
            onCreateStandaloneFichamento={handleCreateStandaloneFichamento}
            onUpdateStandaloneBook={handleUpdateStandaloneBook}
            onDeleteBook={handleDeleteBook}
            onPromoteToReading={handlePromoteToReading}
            onMarkAsRead={handleMarkAsRead}
            onOpenCover={handleOpenCover}
            onSelectActiveCover={handleSelectActiveCover}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            books={readBooks}
            onNavigateToMatrix={() => setActiveTab('matrix')}
          />
        )}

        {activeTab === 'matrix' && (
          <NationalityMatrixView
            books={readBooks}
            onEditBook={handleOpenEditModal}
            onDeleteBook={handleDeleteBook}
            onOpenCover={handleOpenCover}
            onOpenFichamento={openFichamento}
            onSelectActiveCover={handleSelectActiveCover}
          />
        )}

        {activeTab === 'table' && (
          <MasterTableView
            books={readBooks}
            onEditBook={handleOpenEditModal}
            onDeleteBook={handleDeleteBook}
            onAddBook={handleOpenAddModal}
            onOpenCover={handleOpenCover}
            onOpenFichamento={openFichamento}
          />
        )}

        {activeTab === 'wrapped' && (
          <WrappedView books={books} availableYears={availableYears} />
        )}

        {activeTab === 'wishlist' && (
          <WishlistView
            books={books}
            onAddWish={handleAddWish}
            onMarkAsRead={handleMarkAsRead}
            onDeleteWish={handleDeleteBook}
            onOpenCover={handleOpenCover}
          />
        )}
        </ErrorBoundary>
      </main>

      {/* Add / Edit Modal */}
      <BookModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveBook}
        initialData={editingBook}
        totalBooksCount={readBooksAllCount}
        allBooks={books}
      />

      {/* Cover Highlight Modal */}
      <CoverHighlightModal
        book={selectedCoverBook}
        isOpen={!!selectedCoverBook}
        onClose={() => setSelectedCoverBook(null)}
        onOpenFichamento={(b) => {
          setSelectedCoverBook(null);
          openFichamento(b);
        }}
        onEditBook={handleOpenEditModal}
        onSelectActiveCover={handleSelectActiveCover}
      />

      {/* Fichamento Modal */}
      <FichamentoModal
        book={selectedFichamentoBook}
        books={books}
        isOpen={!!selectedFichamentoBook}
        onClose={() => setSelectedFichamentoBook(null)}
        onSave={handleSaveFichamento}
        notice={fichamentoNotice}
      />

      {/* Backup & Restauração Manual Modal */}
      <BackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        books={books}
        onRestoreBooks={handleRestoreBooks}
        syncPhase={syncPhase}
        lastBackupAt={lastDriveBackupAt}
        driveAuthActive={driveAuthActive}
        onFetchServerBooks={() => fetchUserBooks(currentUser.uid)}
        onPatchBooks={handlePatchBooks}
        onBackupSuccess={handleBackupSuccess}
      />

      <MigrationModal
        isOpen={isMigrationModalOpen}
        onClose={() => {
          setIsMigrationModalOpen(false);
          if (syncPhase === 'ready') migrationSourceBooks.current = books;
        }}
        userId={currentUser.uid}
        userEmail={currentUser.email || ''}
        books={migrationSourceBooks.current}
        onMigrationSuccess={async () => {
          setIsMigrationModalOpen(false);
          try {
            const syncedBooks = await fetchUserBooks(currentUser.uid);
            setBooks(syncedBooks);
            migrationSourceBooks.current = syncedBooks;
            setSyncPhase('ready');
          } catch (error) {
            setSyncPhase('offline');
            setSaveState('error');
            setSaveMessage(formatFirestoreErrorMessage(error));
          }
        }}
      />

    </div>
  );
}
