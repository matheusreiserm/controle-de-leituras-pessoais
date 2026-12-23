import React, { useEffect, useId, useRef, useState } from 'react';
import {
  attachCoverSlot,
  CoverSlots,
  fetchCoverBlob,
  formatDriveCoverError,
  imageToCover,
  imageToCoverBlob,
  removeCoverSlot,
  replaceCoverSlot,
  resolveCoverUrl,
  swapCoverSlots,
} from '../utils/covers';
import { uploadCoverToDrive } from '../lib/driveCovers';

interface Props {
  id?: string;
  label?: string;
  value: string;
  fallbackValue?: string;
  onChange: (cover: string) => void;
  /** Small embedded copy kept next to a Drive cover, shown if the Drive link ever stops loading. */
  onFallbackChange?: (fallback: string | undefined) => void;
  /** Optional second cover managed seamlessly in the same uploader. */
  secondValue?: string;
  secondFallbackValue?: string;
  onSecondChange?: (cover: string) => void;
  onSecondFallbackChange?: (fallback: string | undefined) => void;
  onPendingChange: (pending: boolean) => void;
}

function getCoverStatusMessage(url: string): string {
  if (url.startsWith('data:')) {
    return 'Imagem reduzida, incorporada ao livro e incluída no backup.';
  }
  if (/^https:\/\/lh3\.googleusercontent\.com\/d\//.test(url)) {
    return 'Capa em alta resolução, guardada no seu Google Drive.';
  }
  if (/^\/?covers\//.test(url)) {
    return 'Capa do catálogo, incluída no site.';
  }
  return 'Capa antiga por link. Cole a URL acima para incorporar a imagem.';
}

export function CoverInput({
  id,
  label = 'Capa do livro',
  value,
  fallbackValue,
  onChange,
  onFallbackChange,
  secondValue = '',
  secondFallbackValue,
  onSecondChange,
  onSecondFallbackChange,
  onPendingChange,
}: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [brokenFirstPreview, setBrokenFirstPreview] = useState(false);
  const [brokenSecondPreview, setBrokenSecondPreview] = useState(false);
  const [pendingRetry, setPendingRetry] = useState<{
    slot: 1 | 2;
    highResBlob: Blob;
    reduced: string;
  } | null>(null);
  const request = useRef(0);

  const latestRef = useRef({
    value,
    fallbackValue,
    secondValue,
    secondFallbackValue,
    onChange,
    onFallbackChange,
    onSecondChange,
    onSecondFallbackChange,
    onPendingChange,
  });
  latestRef.current = {
    value,
    fallbackValue,
    secondValue,
    secondFallbackValue,
    onChange,
    onFallbackChange,
    onSecondChange,
    onSecondFallbackChange,
    onPendingChange,
  };

  const hasFirst = Boolean(value.trim());
  const hasSecond = Boolean(secondValue.trim());
  const supportsSecond = Boolean(onSecondChange);
  const bothFilled = supportsSecond && hasFirst && hasSecond;

  useEffect(() => () => {
    request.current++;
    latestRef.current.onPendingChange(false);
  }, []);
  useEffect(() => {
    latestRef.current.onPendingChange(busy || (!bothFilled && !!address.trim()));
  }, [busy, address, bothFilled]);
  useEffect(() => { setBrokenFirstPreview(false); }, [value]);
  useEffect(() => { setBrokenSecondPreview(false); }, [secondValue]);
  useEffect(() => {
    setPendingRetry((current) => {
      if (!current) return null;
      const slotUrl = current.slot === 2 ? secondValue : value;
      return slotUrl === current.reduced ? current : null;
    });
  }, [value, secondValue]);

  const applySlots = (next: CoverSlots) => {
    const latest = latestRef.current;
    latest.onChange(next.coverUrl);
    latest.onFallbackChange?.(next.coverFallback);
    latest.onSecondChange?.(next.secondCoverUrl);
    latest.onSecondFallbackChange?.(next.secondCoverFallback);
  };

  const getCurrentSlots = (): CoverSlots => ({
    coverUrl: latestRef.current.value,
    coverFallback: latestRef.current.fallbackValue,
    secondCoverUrl: latestRef.current.secondValue,
    secondCoverFallback: latestRef.current.secondFallbackValue,
  });

  const prepare = async (source: Blob | string) => {
    const attempt = ++request.current;
    setBusy(true);
    setError('');
    setPendingRetry(null);
    try {
      const blob = typeof source === 'string' ? await fetchCoverBlob(source) : source;
      const reduced = await imageToCover(blob);
      let cover = reduced;
      let fallback: string | undefined;
      let notice = '';
      let failedHighResBlob: Blob | null = null;
      try {
        const highResBlob = await imageToCoverBlob(blob);
        failedHighResBlob = highResBlob;
        cover = await uploadCoverToDrive(highResBlob);
        fallback = reduced;
        failedHighResBlob = null;
      } catch (uploadError) {
        // Drive not authorized or offline: keep the reduced copy so the cover is not lost.
        console.warn('Cover upload to Drive failed, embedding instead:', uploadError);
        notice = formatDriveCoverError(uploadError);
      }
      if (request.current !== attempt) return;
      const latest = latestRef.current;
      const currentSlots = getCurrentSlots();
      const targetSlot: 1 | 2 =
        latest.onSecondChange && currentSlots.coverUrl.trim() && !currentSlots.secondCoverUrl.trim()
          ? 2
          : 1;
      if (latest.onSecondChange) {
        applySlots(attachCoverSlot(currentSlots, { coverUrl: cover, coverFallback: fallback }));
      } else {
        latest.onChange(cover);
        latest.onFallbackChange?.(fallback);
      }
      setAddress('');
      setError(notice);
      setPendingRetry(
        failedHighResBlob ? { slot: targetSlot, highResBlob: failedHighResBlob, reduced } : null,
      );
    } catch (err) {
      if (request.current === attempt) setError(err instanceof Error ? err.message : 'Não foi possível preparar a capa.');
    } finally { if (request.current === attempt) setBusy(false); }
  };

  const retryDriveUpload = async () => {
    if (!pendingRetry || busy) return;
    const { slot, highResBlob, reduced } = pendingRetry;
    const attempt = ++request.current;
    setBusy(true);
    setError('');
    try {
      // Keep this as the first async call in the click handler so the Drive OAuth popup stays inside the user gesture.
      const driveUrl = await uploadCoverToDrive(highResBlob);
      if (request.current !== attempt) return;
      const current = getCurrentSlots();
      const slotUrl = slot === 2 ? current.secondCoverUrl : current.coverUrl;
      if (slotUrl === reduced) {
        const latest = latestRef.current;
        if (latest.onSecondChange) {
          applySlots(replaceCoverSlot(current, slot, { coverUrl: driveUrl, coverFallback: reduced }));
        } else {
          latest.onChange(driveUrl);
          latest.onFallbackChange?.(reduced);
        }
      }
      setPendingRetry(null);
    } catch (uploadError) {
      if (request.current !== attempt) return;
      console.warn('Retry cover upload to Drive failed:', uploadError);
      setError(formatDriveCoverError(uploadError));
    } finally {
      if (request.current === attempt) setBusy(false);
    }
  };

  const handleRemove = (slot: 1 | 2) => {
    request.current++;
    setBusy(false);
    applySlots(removeCoverSlot(getCurrentSlots(), slot));
    setAddress('');
    if (pendingRetry?.slot === slot) {
      setPendingRetry(null);
      setError('');
    } else if (slot === 1 && pendingRetry?.slot === 2) {
      setPendingRetry({ ...pendingRetry, slot: 1 });
    } else if (!pendingRetry) {
      setError('');
    }
    if (slot === 1) {
      setBrokenFirstPreview(false);
      setBrokenSecondPreview(false);
    } else {
      setBrokenSecondPreview(false);
    }
  };

  const handlePromoteSecond = () => {
    request.current++;
    setBusy(false);
    const current = getCurrentSlots();
    const next = current.coverUrl.trim() ? swapCoverSlots(current) : removeCoverSlot(current, 1);
    applySlots(next);
    if (pendingRetry) {
      setPendingRetry({ ...pendingRetry, slot: pendingRetry.slot === 1 ? 2 : 1 });
    } else {
      setError('');
    }
  };

  return (
    <div className="space-y-3 pt-3 border-t border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200">
      <label htmlFor={inputId} className="block text-xs font-semibold">
        {label}
      </label>

      {bothFilled ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          2 capas anexadas. Remova uma abaixo para anexar outra.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              id={inputId}
              type="url"
              value={address}
              disabled={busy}
              onChange={e => { setAddress(e.target.value); setError(''); }}
              placeholder="Cole a URL da imagem"
              className="min-w-0 flex-1 rounded-lg p-2 text-sm bg-stone-100 dark:bg-stone-800 border border-stone-300 dark:border-stone-700"
            />
            <button
              type="button"
              disabled={busy || !address.trim()}
              onClick={() => void prepare(address)}
              className="px-3 py-2 rounded-lg bg-amber-600 text-white text-xs disabled:opacity-50"
            >
              Usar imagem da URL
            </button>
          </div>
          <label className="block text-xs space-y-2">
            <span>Ou envie uma imagem do dispositivo (até 10 MB)</span>
            <input
              aria-label="Enviar capa do dispositivo"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={busy}
              className="block w-full text-xs"
              onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void prepare(file); }}
            />
          </label>
        </>
      )}

      {busy && <p role="status" className="text-xs text-amber-600">Enviando a capa…</p>}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-rose-500">
          <span>{error}</span>
          {pendingRetry && !busy && (
            <button
              type="button"
              onClick={() => void retryDriveUpload()}
              className="inline-flex items-center rounded-lg border border-amber-500/45 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 hover:border-amber-400 transition-colors cursor-pointer"
            >
              Reconectar Drive e enviar em alta resolução
            </button>
          )}
        </div>
      )}
      {!bothFilled && !!address.trim() && !busy && (
        <p className="text-xs text-amber-600">Use a imagem da URL ou apague o endereço antes de salvar o livro.</p>
      )}

      {hasFirst && !hasSecond && (
        <div className="flex items-center gap-3">
          {brokenFirstPreview ? (
            <div
              role="status"
              className="w-16 h-24 shrink-0 rounded border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 flex items-center justify-center p-1.5 text-center text-[10px] leading-tight text-stone-500 dark:text-stone-400"
            >
              Prévia indisponível
            </div>
          ) : (
            <img
              key={value}
              src={resolveCoverUrl(value)}
              alt="Prévia da capa"
              onError={() => setBrokenFirstPreview(true)}
              className="w-16 h-24 object-contain rounded"
            />
          )}
          <div className="space-y-2 text-xs">
            {brokenFirstPreview && (
              <p role="alert" className="text-amber-600 dark:text-amber-400">
                Não foi possível carregar a prévia desta URL. Cole outra URL acima ou remova a capa.
              </p>
            )}
            <p>{getCoverStatusMessage(value)}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRemove(1)}
              className="text-rose-500 underline cursor-pointer"
            >
              Remover capa
            </button>
          </div>
        </div>
      )}

      {hasSecond && (
        <div className="space-y-2.5">
          {hasFirst && (
            <div className="flex items-center gap-3">
              {brokenFirstPreview ? (
                <div
                  role="status"
                  className="w-16 h-24 shrink-0 rounded border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 flex items-center justify-center p-1.5 text-center text-[10px] leading-tight text-stone-500 dark:text-stone-400"
                >
                  Prévia indisponível
                </div>
              ) : (
                <img
                  key={value}
                  src={resolveCoverUrl(value)}
                  alt="Prévia da capa 1"
                  onError={() => setBrokenFirstPreview(true)}
                  className="w-16 h-24 object-contain rounded"
                />
              )}
              <div className="space-y-1.5 text-xs">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  Capa 1
                </span>
                {brokenFirstPreview && (
                  <p role="alert" className="text-amber-600 dark:text-amber-400">
                    Não foi possível carregar a prévia desta URL. Remova ou troque a capa.
                  </p>
                )}
                <p>{getCoverStatusMessage(value)}</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemove(1)}
                  className="text-rose-500 underline cursor-pointer"
                >
                  Remover
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            {brokenSecondPreview ? (
              <div
                role="status"
                className="w-16 h-24 shrink-0 rounded border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 flex items-center justify-center p-1.5 text-center text-[10px] leading-tight text-stone-500 dark:text-stone-400"
              >
                Prévia indisponível
              </div>
            ) : (
              <img
                key={secondValue}
                src={resolveCoverUrl(secondValue)}
                alt="Prévia da capa 2"
                onError={() => setBrokenSecondPreview(true)}
                className="w-16 h-24 object-contain rounded"
              />
            )}
            <div className="space-y-1.5 text-xs">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-amber-400">
                Capa 2
              </span>
              {brokenSecondPreview && (
                <p role="alert" className="text-amber-600 dark:text-amber-400">
                  Não foi possível carregar a prévia desta URL. Remova ou troque a capa.
                </p>
              )}
              <p>{getCoverStatusMessage(secondValue)}</p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePromoteSecond}
                  className="text-amber-400 hover:text-amber-300 underline cursor-pointer"
                >
                  Definir como principal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemove(2)}
                  className="text-rose-500 underline cursor-pointer"
                >
                  Remover
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
