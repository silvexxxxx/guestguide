import { useState, useRef, useEffect } from 'react';
import {
  Upload,
  RotateCcw,
  Loader,
  AlertCircle,
  Link as LinkIcon,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Maximize2,
  Crop,
  Check,
  Save,
} from 'lucide-react';
import {
  compressLogoImage,
  estimateDataUrlKB,
  DEFAULT_APP_LOGO,
  LOGO_TARGET_SIZE,
  type LogoFitMode,
} from '@/lib/imageUtils';

interface Props {
  logoUrl: string;
  savedLogoUrl: string;
  propertyName: string;
  propertyCity?: string;
  onChange: (nextLogoUrl: string) => void;
  onQuickSave?: (logoUrlToSave: string) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
}

export function LogoUploader({
  logoUrl,
  savedLogoUrl,
  propertyName,
  propertyCity,
  onChange,
  onQuickSave,
  onBusyChange,
}: Props) {
  const [fitMode, setFitMode] = useState<LogoFitMode>('contain');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickSaved, setQuickSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showManualUrl, setShowManualUrl] = useState(false);
  const [manualUrlInput, setManualUrlInput] = useState(
    logoUrl && !logoUrl.startsWith('data:') ? logoUrl : ''
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setImgFailed(false);
    setManualUrlInput(logoUrl && !logoUrl.startsWith('data:') ? logoUrl : '');
  }, [logoUrl]);

  useEffect(() => {
    onBusyChange?.(processing || quickSaving);
  }, [processing, quickSaving, onBusyChange]);

  const processLogoFile = async (file: File, nextFit: LogoFitMode) => {
    setError(null);
    setQuickSaved(false);
    setProcessing(true);
    try {
      const adapted = await compressLogoImage(file, { fit: nextFit });
      setImgFailed(false);
      setManualUrlInput('');
      onChange(adapted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante l\'adattamento del logo.');
    } finally {
      setProcessing(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSourceFile(file);
    await processLogoFile(file, fitMode);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    setSourceFile(file);
    await processLogoFile(file, fitMode);
  };

  const handleFitChange = async (nextFit: LogoFitMode) => {
    setFitMode(nextFit);
    if (sourceFile) {
      await processLogoFile(sourceFile, nextFit);
    }
  };

  const handleManualUrlChange = (val: string) => {
    setManualUrlInput(val);
    setSourceFile(null);
    setError(null);
    setQuickSaved(false);
    setImgFailed(false);
    onChange(val.trim());
  };

  const handleResetDefault = () => {
    setSourceFile(null);
    setManualUrlInput('');
    setError(null);
    setQuickSaved(false);
    setImgFailed(false);
    onChange('');
  };

  const handleQuickSaveClick = async () => {
    if (!onQuickSave) return;
    setError(null);
    setQuickSaving(true);
    try {
      await onQuickSave(logoUrl.trim());
      setQuickSaved(true);
      setTimeout(() => setQuickSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossibile salvare il logo.');
    } finally {
      setQuickSaving(false);
    }
  };

  const trimmedLogo = logoUrl.trim();
  const hasCustomLogo = Boolean(trimmedLogo);
  const isDataUrl = trimmedLogo.startsWith('data:image/');
  const previewSrc = hasCustomLogo && !imgFailed ? trimmedLogo : DEFAULT_APP_LOGO;
  const hasUnsavedLogoChange = trimmedLogo !== (savedLogoUrl || '').trim();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`sm:col-span-2 rounded-2xl border p-4 transition-colors ${
        isDragging
          ? 'bg-sky-50 border-sky-400 border-dashed'
          : 'bg-gradient-to-br from-sky-50/60 via-white to-amber-50/40 border-sky-200/80'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <label className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
            Logo App &amp; Guida Ospiti
          </label>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Mostrato nell&apos;intestazione della guida inviata agli ospiti, nel Poster QR e sull&apos;icona dell&apos;app.
            L&apos;immagine viene adattata automaticamente al formato logo ({LOGO_TARGET_SIZE}×{LOGO_TARGET_SIZE} px).
          </p>
        </div>

        <span
          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
            hasCustomLogo
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-gray-100 text-gray-500 border-gray-200'
          }`}
        >
          {hasCustomLogo ? 'Logo personalizzato' : 'Logo predefinito'}
        </span>
      </div>

      {error && (
        <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2 text-red-700 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
        {/* Anteprima icona app 1:1 */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-white shadow-md ring-1 ring-sky-200/80 bg-white flex items-center justify-center relative">
            <img
              src={previewSrc}
              alt="Anteprima logo app"
              onError={() => {
                if (hasCustomLogo) setImgFailed(true);
              }}
              className="w-full h-full object-contain"
            />
            {processing && (
              <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                <Loader className="w-5 h-5 animate-spin text-sky-600" />
              </div>
            )}
          </div>
          <span className="text-[10px] text-gray-400 font-medium">Icona App 1:1</span>
        </div>

        {/* Controlli caricamento & adattamento */}
        <div className="flex-1 w-full space-y-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/*"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <button
              type="button"
              disabled={processing || quickSaving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-60"
            >
              {processing ? (
                <Loader className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {processing ? 'Adattamento logo...' : hasCustomLogo ? 'Cambia Logo' : 'Carica Logo'}
            </button>

            {onQuickSave && hasUnsavedLogoChange && (
              <button
                type="button"
                disabled={processing || quickSaving}
                onClick={handleQuickSaveClick}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-60"
              >
                {quickSaving ? (
                  <Loader className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {quickSaving ? 'Salvataggio...' : 'Salva Logo'}
              </button>
            )}

            {quickSaved && !hasUnsavedLogoChange && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xl">
                <Check className="w-3.5 h-3.5" /> Logo salvato!
              </span>
            )}

            {hasCustomLogo && (
              <button
                type="button"
                disabled={processing || quickSaving}
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-red-600 hover:bg-red-50 border border-gray-200 hover:border-red-200 px-3 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ripristina predefinito
              </button>
            )}
          </div>

          {/* Modalità di adattamento alle dimensioni del logo */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
            <span className="text-[11px] font-medium text-gray-500 mr-1">Adattamento:</span>
            <button
              type="button"
              disabled={processing}
              onClick={() => handleFitChange('contain')}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                fitMode === 'contain'
                  ? 'bg-sky-100 text-sky-800 border-sky-300'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Maximize2 className="w-3 h-3" />
              Adatta intero
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => handleFitChange('cover')}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                fitMode === 'cover'
                  ? 'bg-sky-100 text-sky-800 border-sky-300'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Crop className="w-3 h-3" />
              Riempi quadrato
            </button>
          </div>

          <p className="text-[11px] text-gray-500">
            {isDataUrl
              ? `Logo adattato automaticamente (${LOGO_TARGET_SIZE}×${LOGO_TARGET_SIZE} px • ${estimateDataUrlKB(trimmedLogo)} KB).${
                  hasUnsavedLogoChange ? ' Clicca "Salva Logo" o "Salva Impostazioni" per pubblicarlo agli ospiti.' : ''
                }`
              : 'Puoi anche trascinare qui un file PNG (anche trasparente), JPG, WebP o SVG.'}
          </p>

          {/* Mini anteprima intestazione vista ospite */}
          <div className="bg-white border border-sky-100 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-sm text-left">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg overflow-hidden border border-sky-100 bg-white shrink-0 flex items-center justify-center">
                <img
                  src={previewSrc}
                  alt="Anteprima header ospite"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-gray-800 truncate">
                  {propertyName.trim() || 'La Tua Casa Vacanze'}
                </p>
                <p className="text-[10px] text-gray-400 truncate">
                  {propertyCity?.trim() || 'Intestazione vista ospite'}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-medium text-sky-600 bg-sky-50 px-2 py-0.5 rounded-md shrink-0">
              Anteprima ospite
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowManualUrl((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700 font-medium cursor-pointer"
          >
            <LinkIcon className="w-3 h-3" />
            <span>Oppure usa un link web del logo (opzionale)</span>
            {showManualUrl ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {showManualUrl && (
            <input
              type="text"
              inputMode="url"
              className="w-full border border-gray-200 bg-white rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-sky-400 focus:border-transparent outline-none transition"
              value={manualUrlInput}
              onChange={(e) => handleManualUrlChange(e.target.value)}
              placeholder="https://esempio.com/logo-struttura.png"
            />
          )}
        </div>
      </div>
    </div>
  );
}
