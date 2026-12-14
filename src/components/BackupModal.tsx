import React, { useEffect, useRef, useState } from 'react';
import { Book } from '../types';
import {
  DriveFile,
  exportToGoogleDrive,
  importFromGoogleDrive,
  listDriveBackups,
} from '../lib/driveSync';
import { restoreCatalogCovers } from '../utils/covers';
import { validateBackupPayload, createBackupPayload } from '../utils/backupValidation';
import { describeRestore, summarizeRestore } from '../utils/restoreSummary';
import { canonicalCountry, getCountryContinent } from '../utils/helpers';
import { Modal } from './Modal';
import {
  Cloud,
  Upload,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  X,
  ShieldCheck,
  HardDriveDownload,
  HardDriveUpload,
  History,
  Globe,
  Clock,
} from 'lucide-react';

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  books: Book[];
  onRestoreBooks: (importedBooks: Book[]) => Promise<void>;
  syncPhase: 'connecting' | 'ready' | 'migration-required' | 'offline';
  lastBackupAt?: string | null;
  driveAuthActive?: boolean;
  onFetchServerBooks?: () => Promise<Book[]>;
  onPatchBooks?: (patches: Array<{ id: number; fields: Partial<Book> }>, label: string) => Promise<void>;
  onBackupSuccess?: () => void;
}

type LoadingAction =
  | 'export'
  | 'import'
  | 'drive-list'
  | 'json-export'
  | 'file-import'
  | 'covers'
  | 'countries'
  | null;

function formatBackupTimestamp(iso?: string | null): string {
  if (!iso) return 'Ainda não registrado neste navegador';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Ainda não registrado neste navegador';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDriveFileLabel(file: DriveFile): string {
  const dateStr = file.modifiedTime ? formatBackupTimestamp(file.modifiedTime) : file.name;
  const sizeKb = file.size ? `${Math.max(1, Math.round(Number(file.size) / 1024))} KB` : '';
  return sizeKb ? `${dateStr} · ${file.name} (${sizeKb})` : `${dateStr} · ${file.name}`;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  isOpen,
  onClose,
  books,
  onRestoreBooks,
  syncPhase,
  lastBackupAt,
  driveAuthActive = false,
  onFetchServerBooks,
  onPatchBooks,
  onBackupSuccess,
}) => {
  const [loadingAction, setLoadingAction] = useState<LoadingAction>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string; details?: string } | null>(null);
  const [driveVersions, setDriveVersions] = useState<DriveFile[]>([]);
  const [selectedDriveFileId, setSelectedDriveFileId] = useState<string>('');
  const [versionsLoaded, setVersionsLoaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setFeedback(null);
      setDriveVersions([]);
      setSelectedDriveFileId('');
      setVersionsLoaded(false);
    }
  }, [isOpen]);

  const isSyncReady = syncPhase === 'ready';
  const actionsDisabled = loadingAction !== null || !isSyncReady;

  const syncBlockedMessage =
    syncPhase === 'connecting'
      ? 'Aguardando confirmação do Firestore. Exportações e restaurações serão liberadas assim que a sincronização terminar.'
      : syncPhase === 'migration-required'
      ? 'O acervo ainda precisa ser migrado para o Firestore antes de exportar ou restaurar backups.'
      : 'Sem conexão com o Firestore. Para evitar exportar cache incompleto ou sobrescrever dados fora de sincronia, aguarde a reconexão.';

  const downloadJson = (data: Book[], fileName: string) => {
    const payload = createBackupPayload(data);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /**
   * Shows what the restore changes and, once confirmed, keeps a copy of the current library first:
   * a new verified version in Drive (nothing is uploaded if the latest one is identical), or a JSON
   * downloaded to this device when Drive is not available. Returns how the copy was kept, or null if
   * the restore was cancelled.
   */
  const confirmAndKeepCopy = async (incoming: Book[]): Promise<string | null> => {
    const currentBooks = onFetchServerBooks ? await onFetchServerBooks() : books;
    const summary = summarizeRestore(currentBooks, incoming);
    const question =
      `${describeRestore(summary, currentBooks.length, incoming.length)}\n\n` +
      'Antes de restaurar, uma cópia do acervo atual será guardada. Restaurar este backup?';
    if (!window.confirm(question)) return null;
    const drive = await exportToGoogleDrive(currentBooks, false);
    if (drive.success) {
      onBackupSuccess?.();
      return 'Cópia do acervo anterior guardada no Drive.';
    }
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    downloadJson(currentBooks, `acervo_antes_da_restauracao_${stamp}.json`);
    return 'Cópia do acervo anterior baixada neste aparelho.';
  };

  const handleExportDrive = async () => {
    if (!isSyncReady) return;
    const confirmed = window.confirm(
      `Deseja salvar uma versão do backup de ${books.length} leituras no Google Drive? Ficam guardadas as quatro versões mais recentes e a última de cada mês.`
    );
    if (!confirmed) return;

    setLoadingAction('export');
    setFeedback(null);
    try {
      const freshBooks = onFetchServerBooks ? await onFetchServerBooks() : books;
      const payload = createBackupPayload(freshBooks);
      const result = await exportToGoogleDrive(payload.books, true);
      if (result.success) {
        onBackupSuccess?.();
        setFeedback({
          type: 'success',
          text: result.message,
          details: result.message.includes('não mudou')
            ? 'Nenhuma cópia adicional foi criada.'
            : `Formato v${payload.formatVersion}; ${freshBooks.length} registros no acervo.`,
        });
      } else {
        setFeedback({ type: 'error', text: result.message });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao exportar backup para o Google Drive.',
      });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleLoadDriveVersions = async () => {
    if (!isSyncReady) return;
    setLoadingAction('drive-list');
    setFeedback(null);
    try {
      const result = await listDriveBackups(true);
      if (result.success && result.files) {
        setDriveVersions(result.files);
        setSelectedDriveFileId(result.files[0]?.id ?? '');
        setVersionsLoaded(true);
        if (result.files.length === 0) {
          setFeedback({
            type: 'error',
            text: 'Nenhuma versão de backup encontrada na pasta Backups do Drive.',
          });
        }
      } else {
        setFeedback({ type: 'error', text: result.message });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao listar versões no Google Drive.',
      });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleImportDrive = async (fileId?: string) => {
    if (!isSyncReady) return;
    setLoadingAction('import');
    setFeedback(null);
    try {
      const result = await importFromGoogleDrive(true, fileId);
      if (result.success && result.books) {
        // Strict validation of downloaded data
        const validation = validateBackupPayload(result.books);
        if (!validation.isValid || !validation.books) {
          setFeedback({
            type: 'error',
            text: 'O arquivo baixado do Google Drive não passou na validação rigorosa de integridade.',
            details: validation.error,
          });
          return;
        }

        const copy = await confirmAndKeepCopy(validation.books);
        if (!copy) return;
        await onRestoreBooks(validation.books);
        setFeedback({
          type: 'success',
          text: `Backup restaurado com sucesso do Google Drive! (${validation.totalRecords} leituras validadas)`,
          details: `${result.message} ${copy}`,
        });
      } else {
        setFeedback({ type: 'error', text: result.message });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao importar backup do Google Drive.',
      });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleRestoreCatalogCovers = async () => {
    if (!isSyncReady) return;
    const { books: restoredBooks, restored } = restoreCatalogCovers(books);
    if (!restored) {
      setFeedback({ type: 'success', text: 'Todas as capas do catálogo já usam os arquivos em alta resolução.' });
      return;
    }
    if (!window.confirm(`${restored} livros do catálogo estão com uma cópia reduzida da capa. Trocar pelas imagens em alta resolução do site?`)) return;
    if (!onPatchBooks) {
      setFeedback({ type: 'error', text: 'Atualização parcial indisponível no momento.' });
      return;
    }

    const byId = new Map<number, Book>(books.map((book) => [book.id, book]));
    const patches = restoredBooks
      .filter((book) => byId.get(book.id)?.coverUrl !== book.coverUrl)
      .map((book) => ({ id: book.id, fields: { coverUrl: book.coverUrl } }));

    setLoadingAction('covers');
    setFeedback(null);
    try {
      await onPatchBooks(patches, 'Restauração de capas do catálogo');
      setFeedback({ type: 'success', text: `${patches.length} capas do catálogo restauradas em alta resolução.` });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Falha ao restaurar as capas do catálogo.' });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleStandardizeCountries = async () => {
    if (!isSyncReady) return;
    const patches: Array<{ id: number; fields: Partial<Book> }> = [];
    const examples: string[] = [];

    for (const book of books) {
      if (!book.nationality) continue;
      const canonical = canonicalCountry(book.nationality);
      if (book.nationality !== canonical) {
        patches.push({
          id: book.id,
          fields: {
            nationality: canonical,
            continent: getCountryContinent(canonical),
          },
        });
        if (examples.length < 5) {
          examples.push(`"${book.nationality}" → "${canonical}"`);
        }
      }
    }

    if (patches.length === 0) {
      setFeedback({
        type: 'success',
        text: 'Todos os nomes de países já estão padronizados.',
      });
      return;
    }

    const preview = examples.join(', ');
    if (
      !window.confirm(
        `${patches.length} livro(s) têm nomes de país fora do padrão (${preview}${
          patches.length > examples.length ? ', ...' : ''
        }). Padronizar país e continente desses registros?`
      )
    ) {
      return;
    }

    if (!onPatchBooks) {
      setFeedback({ type: 'error', text: 'Atualização parcial indisponível no momento.' });
      return;
    }

    setLoadingAction('countries');
    setFeedback(null);
    try {
      await onPatchBooks(patches, 'Padronização de países');
      setFeedback({
        type: 'success',
        text: `${patches.length} registro(s) tiveram país e continente padronizados.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Falha ao padronizar nomes de países.',
      });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleExportLocalJson = async () => {
    if (!isSyncReady) return;
    setLoadingAction('json-export');
    setFeedback(null);
    try {
      const freshBooks = onFetchServerBooks ? await onFetchServerBooks() : books;
      downloadJson(freshBooks, `backup_leituras_${new Date().toISOString().slice(0, 10)}.json`);

      setFeedback({
        type: 'success',
        text: `Arquivo de backup JSON baixado com sucesso (${freshBooks.length} leituras)!`,
        details: 'Versão do formato 1.0.0 gerada com dados atualizados do servidor.',
      });
    } catch (e: any) {
      setFeedback({
        type: 'error',
        text: `Erro ao baixar arquivo JSON: ${e?.message || String(e)}`,
      });
    } finally {
      setLoadingAction(null);
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !isSyncReady) return;

    setLoadingAction('file-import');
    setFeedback(null);

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);

        // Strict validation
        const validation = validateBackupPayload(parsed);
        if (!validation.isValid || !validation.books) {
          setFeedback({
            type: 'error',
            text: 'Falha na validação do arquivo de backup.',
            details: validation.error,
          });
          return;
        }

        const copy = await confirmAndKeepCopy(validation.books);
        if (!copy) return;
        await onRestoreBooks(validation.books);
        setFeedback({
          type: 'success',
          text: `Backup "${file.name}" restaurado! (${validation.totalRecords} leituras validadas)`,
          details: `Versão do formato: ${validation.version}. ${copy}`,
        });
      } catch (err: any) {
        setFeedback({
          type: 'error',
          text: 'Erro ao processar o arquivo JSON.',
          details: err?.message || String(err),
        });
      } finally {
        setLoadingAction(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };

    reader.onerror = () => {
      setFeedback({
        type: 'error',
        text: 'Erro ao ler o arquivo selecionado.',
      });
      setLoadingAction(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };

    reader.readAsText(file);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      labelledBy="backup-modal-title"
      maxWidthClass="max-w-lg"
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/80 backdrop-blur-sm animate-in fade-in duration-200"
      panelClassName="bg-stone-900 border border-stone-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh] focus:outline-none"
    >
      {/* Header */}
      <div className="p-5 border-b border-stone-800/80 flex items-center justify-between bg-stone-950/70">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-amber-500/15 text-amber-400 rounded-xl border border-amber-500/30">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="backup-modal-title"
              className="text-sm font-bold text-stone-100 tracking-wide font-mono uppercase"
            >
              DADOS NO GOOGLE DRIVE
            </h2>
            <p className="text-[11px] text-stone-400">
              Cópias no Drive · 4 mais recentes + 1 por mês
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1 text-stone-400 hover:text-stone-200 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
          title="Fechar"
          aria-label="Fechar"
        >
          <X size={18} />
        </button>
      </div>

      {/* Action Body */}
      <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
        {/* Sync Gate Notice */}
        {!isSyncReady && (
          <div className="p-3.5 bg-amber-500/10 border border-amber-500/40 rounded-xl flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle size={16} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold block text-amber-100">
                Ações temporariamente bloqueadas
              </span>
              <span>{syncBlockedMessage}</span>
            </div>
          </div>
        )}

        {/* Notice: Control & Drive Status */}
        <div className="p-3 bg-stone-950/60 border border-stone-800 rounded-xl space-y-2.5 text-xs text-stone-300">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={16} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold block text-stone-200">Seu acervo fica sob seu controle:</span>
              <span>
                O Firestore é a fonte principal; o Drive mantém cópias de segurança versionadas e a restauração valida os dados antes de aplicá-los.
              </span>
              <span className="block mt-1 text-[11px] text-stone-400">
                O backup automático (diário, só quando algo mudou) depende do app aberto e da autorização ativa do Drive. Antes de qualquer restauração, o app mostra o que vai mudar e guarda uma cópia do acervo atual.
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-stone-800/80 flex items-center gap-2 text-[11px] text-stone-300">
            <Clock size={13} className="text-amber-400 shrink-0" />
            <span>
              <strong className="text-stone-200">Último backup verificado no Drive:</strong>{' '}
              {formatBackupTimestamp(lastBackupAt)}
            </span>
          </div>

          {!driveAuthActive && (
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-start gap-2 text-[11px] text-amber-200">
              <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
              <span>
                A autorização do Drive expira após 50 min; use Exportar para o Drive para renovar o backup automático.
              </span>
            </div>
          )}
        </div>

        {/* Section 1: Google Drive */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-mono font-bold text-stone-400 uppercase tracking-wider">
            Google Drive (Nuvem Pessoal)
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleExportDrive}
              disabled={actionsDisabled}
              className="flex flex-col items-center justify-center gap-2 p-4 bg-stone-950/80 hover:bg-amber-500/10 border border-stone-800 hover:border-amber-500/50 rounded-xl transition-all group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left"
            >
              <div className="p-2.5 bg-amber-500/10 text-amber-400 group-hover:bg-amber-500 group-hover:text-on-accent rounded-full transition-all">
                {loadingAction === 'export' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <span className="font-semibold text-stone-200 group-hover:text-amber-300 text-xs">
                Exportar para o Drive
              </span>
              <span className="text-[10px] text-stone-400 text-center">
                Salva na pasta Backups do aplicativo
              </span>
            </button>

            <button
              onClick={() => void handleImportDrive()}
              disabled={actionsDisabled}
              className="flex flex-col items-center justify-center gap-2 p-4 bg-stone-950/80 hover:bg-sky-500/10 border border-stone-800 hover:border-sky-500/50 rounded-xl transition-all group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left"
            >
              <div className="p-2.5 bg-sky-500/10 text-sky-400 group-hover:bg-sky-500 group-hover:text-on-accent rounded-full transition-all">
                {loadingAction === 'import' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Download className="w-5 h-5" />
                )}
              </div>
              <span className="font-semibold text-stone-200 group-hover:text-sky-300 text-xs">
                Importar mais recente
              </span>
              <span className="text-[10px] text-stone-400 text-center">
                Restaura a última versão validada
              </span>
            </button>
          </div>

          {/* Drive Version Picker */}
          <div className="p-3 bg-stone-950/60 border border-stone-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-200">
                <History size={15} className="text-sky-400 shrink-0" />
                <span>Escolher versão no Drive</span>
              </div>
              <button
                onClick={handleLoadDriveVersions}
                disabled={actionsDisabled}
                className="px-2.5 py-1 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {loadingAction === 'drive-list' ? (
                  <>
                    <Loader2 size={12} className="animate-spin" />
                    <span>Carregando...</span>
                  </>
                ) : (
                  <span>{versionsLoaded ? 'Atualizar lista' : 'Listar versões'}</span>
                )}
              </button>
            </div>

            {versionsLoaded && driveVersions.length > 0 && (
              <div className="space-y-2">
                <label htmlFor="drive-backup-version" className="sr-only">
                  Versão do backup no Google Drive
                </label>
                <select
                  id="drive-backup-version"
                  value={selectedDriveFileId}
                  onChange={(e) => setSelectedDriveFileId(e.target.value)}
                  disabled={actionsDisabled}
                  className="w-full bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                >
                  {driveVersions.map((file, idx) => (
                    <option key={file.id} value={file.id}>
                      {idx === 0 ? '[Mais recente] ' : ''}
                      {formatDriveFileLabel(file)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => void handleImportDrive(selectedDriveFileId || undefined)}
                  disabled={actionsDisabled || !selectedDriveFileId}
                  className="w-full py-2 px-3 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                >
                  {loadingAction === 'import' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  <span>Restaurar versão selecionada</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Section 2: Local JSON File & Maintenance */}
        <div className="space-y-2 pt-2 border-t border-stone-800/80">
          <h3 className="text-xs font-mono font-bold text-stone-400 uppercase tracking-wider">
            Arquivo JSON Local &amp; Manutenção
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleExportLocalJson}
              disabled={actionsDisabled}
              className="flex items-center gap-2.5 p-3 bg-stone-950/60 hover:bg-stone-800 border border-stone-800 rounded-xl transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingAction === 'json-export' ? (
                <Loader2 size={16} className="animate-spin text-amber-400 shrink-0" />
              ) : (
                <HardDriveDownload size={16} className="text-amber-400 shrink-0" />
              )}
              <div>
                <span className="block text-xs font-medium text-stone-200">Baixar Arquivo JSON</span>
                <span className="text-[10px] text-stone-400">Backup seguro no seu dispositivo</span>
              </div>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={actionsDisabled}
              className="flex items-center gap-2.5 p-3 bg-stone-950/60 hover:bg-stone-800 border border-stone-800 rounded-xl transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingAction === 'file-import' ? (
                <Loader2 size={16} className="animate-spin text-sky-400 shrink-0" />
              ) : (
                <HardDriveUpload size={16} className="text-sky-400 shrink-0" />
              )}
              <div>
                <span className="block text-xs font-medium text-stone-200">Restaurar de JSON</span>
                <span className="text-[10px] text-stone-400">Carregar arquivo validado</span>
              </div>
            </button>

            <button
              onClick={handleRestoreCatalogCovers}
              disabled={actionsDisabled}
              className="flex items-center gap-2.5 p-3 bg-stone-950/60 hover:bg-stone-800 border border-stone-800 rounded-xl transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed sm:col-span-2"
            >
              {loadingAction === 'covers' ? (
                <Loader2 size={16} className="animate-spin text-emerald-400 shrink-0" />
              ) : (
                <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              )}
              <div>
                <span className="block text-xs font-medium text-stone-200">Restaurar capas do catálogo</span>
                <span className="text-[10px] text-stone-400">Atualiza apenas as capas degradadas para alta resolução</span>
              </div>
            </button>

            <button
              onClick={handleStandardizeCountries}
              disabled={actionsDisabled}
              className="flex items-center gap-2.5 p-3 bg-stone-950/60 hover:bg-stone-800 border border-stone-800 rounded-xl transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed sm:col-span-2"
            >
              {loadingAction === 'countries' ? (
                <Loader2 size={16} className="animate-spin text-sky-400 shrink-0" />
              ) : (
                <Globe size={16} className="text-sky-400 shrink-0" />
              )}
              <div>
                <span className="block text-xs font-medium text-stone-200">Padronizar nomes de países</span>
                <span className="text-[10px] text-stone-400">
                  Uniformiza variantes (ex.: EUA → Estados Unidos, Russia → Rússia) e continentes
                </span>
              </div>
            </button>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept=".json,application/json"
              className="hidden"
            />
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-4 rounded-xl border flex items-start gap-3 text-xs animate-in fade-in slide-in-from-top-1 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={18} className="text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">{feedback.text}</p>
              {feedback.details && <p className="text-[11px] opacity-80">{feedback.details}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-stone-800/80 bg-stone-950/70 flex justify-between items-center">
        <span className="text-xs text-stone-400 font-mono">
          {books.length} leituras no acervo atual
        </span>
        <button
          onClick={onClose}
          className="px-5 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
        >
          Fechar
        </button>
      </div>
    </Modal>
  );
};
