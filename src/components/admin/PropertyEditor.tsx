import { useState, useEffect, useRef } from 'react';
import {
  Save,
  Check,
  Loader,
  Lock,
  Upload,
  Trash2,
  User,
  Image as ImageIcon,
  AlertCircle,
  Link as LinkIcon,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { Property } from '@/types';
import type { Lang } from '@/lib/i18n';
import { LANGUAGES } from '@/lib/i18n';
import {
  compressHostPhoto,
  compressCoverPhoto,
  estimateDataUrlKB,
  isValidHttpUrl,
  MAX_COVER_PHOTOS,
} from '@/lib/imageUtils';
import { LogoUploader } from './LogoUploader';

interface Props {
  property: Property;
  onSave: (updates: Partial<Property>) => Promise<void>;
}

function MLTextarea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Partial<Record<Lang, string>>;
  onChange: (v: Partial<Record<Lang, string>>) => void;
}) {
  const [activeLang, setActiveLang] = useState<Lang>('it');
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      <div className="flex gap-1 mb-1">
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setActiveLang(l.code)}
            className={`text-xs px-2 py-0.5 rounded ${
              activeLang === l.code
                ? 'bg-amber-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {l.flag} {l.code.toUpperCase()}
          </button>
        ))}
      </div>
      <textarea
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none resize-none transition"
        rows={3}
        value={value[activeLang] ?? ''}
        onChange={(e) => onChange({ ...value, [activeLang]: e.target.value })}
      />
    </div>
  );
}

export function PropertyEditor({ property, onSave }: Props) {
  const [form, setForm] = useState<Property>(property);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [uploadingHostPhoto, setUploadingHostPhoto] = useState(false);
  const [uploadingCoverPhoto, setUploadingCoverPhoto] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [hostImgFailed, setHostImgFailed] = useState(false);
  const [showManualUrl, setShowManualUrl] = useState(false);
  const [manualUrlInput, setManualUrlInput] = useState(
    property.hostPhotoUrl && !property.hostPhotoUrl.startsWith('data:') ? property.hostPhotoUrl : ''
  );

  const hostFileInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);
  const skipNextPropSyncRef = useRef(false);

  // Sincronizza il form se i dati della proprietà vengono aggiornati dal cloud
  useEffect(() => {
    if (skipNextPropSyncRef.current) {
      skipNextPropSyncRef.current = false;
      setForm((prev) => ({ ...prev, logoUrl: property.logoUrl ?? '' }));
      return;
    }
    setForm(property);
    setHostImgFailed(false);
    setManualUrlInput(
      property.hostPhotoUrl && !property.hostPhotoUrl.startsWith('data:') ? property.hostPhotoUrl : ''
    );
  }, [property]);

  const set = <K extends keyof Property>(key: K, value: Property[K]) => {
    setSaveError(null);
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const handleHostPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setSaveError(null);
    setUploadingHostPhoto(true);
    try {
      const compressed = await compressHostPhoto(file);
      setHostImgFailed(false);
      setManualUrlInput('');
      set('hostPhotoUrl', compressed);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Errore durante il caricamento della foto.');
    } finally {
      setUploadingHostPhoto(false);
    }
  };

  const handleManualUrlChange = (val: string) => {
    setManualUrlInput(val);
    setPhotoError(null);
    setHostImgFailed(false);
    set('hostPhotoUrl', val.trim());
  };

  const handleRemoveHostPhoto = () => {
    setManualUrlInput('');
    setPhotoError(null);
    setHostImgFailed(false);
    set('hostPhotoUrl', '');
  };

  const handleCoverFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const existing = form.coverPhotos ?? [];
    const remainingSlots = MAX_COVER_PHOTOS - existing.length;
    if (remainingSlots <= 0) {
      setPhotoError(`Puoi caricare al massimo ${MAX_COVER_PHOTOS} foto della struttura.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    setPhotoError(null);
    setSaveError(null);
    setUploadingCoverPhoto(true);

    try {
      const compressedList: string[] = [];
      for (const file of toProcess) {
        const compressed = await compressCoverPhoto(file);
        compressedList.push(compressed);
      }
      set('coverPhotos', [...existing, ...compressedList]);
      if (files.length > remainingSlots) {
        setPhotoError(`Sono state aggiunte le prime ${remainingSlots} foto (limite massimo: ${MAX_COVER_PHOTOS}).`);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Errore durante la compressione delle foto.');
    } finally {
      setUploadingCoverPhoto(false);
    }
  };

  const handleRemoveCoverPhoto = (index: number) => {
    const next = (form.coverPhotos ?? []).filter((_, i) => i !== index);
    set('coverPhotos', next);
  };

  const handleQuickSaveLogo = async (logoUrlToSave: string) => {
    const trimmed = logoUrlToSave.trim();
    if (trimmed && !trimmed.startsWith('data:image/') && !isValidHttpUrl(trimmed)) {
      throw new Error(
        'Il link del Logo non è valido. Usa il pulsante "Carica Logo" oppure incolla un link che inizi con https:// (o ripristina il predefinito).'
      );
    }
    skipNextPropSyncRef.current = true;
    try {
      await onSave({ logoUrl: trimmed });
    } catch (err) {
      skipNextPropSyncRef.current = false;
      throw err;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setPhotoError(null);

    if (!form.name.trim()) {
      setSaveError('Inserisci il Nome Proprietà prima di salvare.');
      return;
    }

    const photoVal = (form.hostPhotoUrl || '').trim();
    if (photoVal && !photoVal.startsWith('data:image/') && !isValidHttpUrl(photoVal)) {
      setSaveError(
        'Il link della Foto Host non è valido. Usa il pulsante "Scegli foto dal telefono" oppure incolla un link che inizi con https:// (o lascia vuoto).'
      );
      return;
    }

    const logoVal = (form.logoUrl || '').trim();
    if (logoVal && !logoVal.startsWith('data:image/') && !isValidHttpUrl(logoVal)) {
      setSaveError(
        'Il link del Logo non è valido. Usa il pulsante "Carica Logo" oppure incolla un link che inizi con https:// (o ripristina il predefinito).'
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: form.name.trim(),
        description: form.description,
        hostName: form.hostName,
        hostPhone: form.hostPhone,
        hostPhotoUrl: photoVal,
        logoUrl: logoVal,
        coverPhotos: form.coverPhotos ?? [],
        wifiName: form.wifiName,
        wifiPassword: form.wifiPassword,
        checkinTime: form.checkinTime,
        checkoutTime: form.checkoutTime,
        checkinInstructions: form.checkinInstructions,
        checkoutInstructions: form.checkoutInstructions,
        welcomeText: form.welcomeText,
        address: form.address,
        city: form.city,
        adminPin: form.adminPin,
        isPublic: form.isPublic ?? true,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaved(false);
      setSaveError(err instanceof Error ? err.message : 'Errore durante il salvataggio delle impostazioni.');
    } finally {
      setSaving(false);
    }
  };

  const coverPhotos = form.coverPhotos ?? [];
  const isHostDataUrl = form.hostPhotoUrl?.startsWith('data:image/');

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {saveError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-2.5 text-red-700 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
          <div>
            <p className="font-semibold">Salvataggio non riuscito</p>
            <p className="mt-0.5">{saveError}</p>
          </div>
        </div>
      )}

      {photoError && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-amber-800 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
          <span>{photoError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-gray-600 mb-1">Nome Proprietà *</label>
          <input
            required
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="es. Villa Tramonto"
          />
        </div>

        {/* Logo Personalizzato App & Guida Ospiti */}
        <LogoUploader
          logoUrl={form.logoUrl ?? ''}
          savedLogoUrl={property.logoUrl ?? ''}
          propertyName={form.name}
          propertyCity={form.city}
          onChange={(nextUrl) => set('logoUrl', nextUrl)}
          onQuickSave={handleQuickSaveLogo}
          onBusyChange={setLogoBusy}
        />
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Nome Host</label>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
            value={form.hostName}
            onChange={(e) => set('hostName', e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Telefono / WhatsApp</label>
          <input
            type="tel"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
            value={form.hostPhone}
            onChange={(e) => set('hostPhone', e.target.value)}
            placeholder="+39 333 1234567"
          />
        </div>

        {/* Foto Host: upload diretto dal telefono/PC */}
        <div className="sm:col-span-2 bg-gray-50/80 border border-gray-200/80 rounded-2xl p-4">
          <label className="block text-xs font-semibold text-gray-700 mb-2.5">Foto Profilo Host</label>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="w-20 h-20 rounded-full overflow-hidden border-4 border-white shadow-sm bg-sky-50 flex items-center justify-center shrink-0">
              {form.hostPhotoUrl && !hostImgFailed ? (
                <img
                  src={form.hostPhotoUrl}
                  alt="Anteprima Host"
                  onError={() => setHostImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-9 h-9 text-sky-400" />
              )}
            </div>

            <div className="flex-1 w-full space-y-2 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <input
                  ref={hostFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleHostPhotoFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingHostPhoto}
                  onClick={() => hostFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {uploadingHostPhoto ? (
                    <Loader className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingHostPhoto ? 'Ottimizzazione...' : 'Scegli foto dal telefono'}
                </button>

                {form.hostPhotoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveHostPhoto}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:bg-red-50 border border-red-200 px-3 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Rimuovi
                  </button>
                )}
              </div>

              <p className="text-[11px] text-gray-500">
                {isHostDataUrl
                  ? `Foto caricata e compressa automaticamente (${estimateDataUrlKB(form.hostPhotoUrl)} KB). Ricorda di cliccare "Salva Impostazioni" in fondo.`
                  : 'Scegli direttamente una foto dalla galleria: viene ritagliata e ottimizzata automaticamente.'}
              </p>

              <button
                type="button"
                onClick={() => setShowManualUrl((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-700 font-medium cursor-pointer"
              >
                <LinkIcon className="w-3 h-3" />
                <span>Oppure usa un link web (opzionale)</span>
                {showManualUrl ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              {showManualUrl && (
                <input
                  type="text"
                  inputMode="url"
                  className="w-full border border-gray-200 bg-white rounded-xl px-3 py-1.5 text-xs focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
                  value={manualUrlInput}
                  onChange={(e) => handleManualUrlChange(e.target.value)}
                  placeholder="https://esempio.com/mia-foto.jpg"
                />
              )}
            </div>
          </div>
        </div>

        {/* Foto Struttura (Carosello Copertina) */}
        <div className="sm:col-span-2 bg-gray-50/80 border border-gray-200/80 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label className="block text-xs font-semibold text-gray-700">
                Foto della Struttura ({coverPhotos.length}/{MAX_COVER_PHOTOS})
              </label>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Appaiono nel banner in alto nella guida ospiti. Se vuoto, vengono mostrate le foto dimostrative.
              </p>
            </div>

            <input
              ref={coverFileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleCoverFilesChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingCoverPhoto || coverPhotos.length >= MAX_COVER_PHOTOS}
              onClick={() => coverFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-50"
            >
              {uploadingCoverPhoto ? (
                <Loader className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              {uploadingCoverPhoto ? 'Compressione...' : 'Aggiungi foto casa'}
            </button>
          </div>

          {coverPhotos.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {coverPhotos.map((photo, idx) => (
                <div
                  key={`${idx}-${photo.slice(0, 24)}`}
                  className="relative aspect-[4/3] rounded-xl overflow-hidden border border-gray-200 bg-white group"
                >
                  <img
                    src={photo}
                    alt={`Foto struttura ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold">
                    #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCoverPhoto(idx)}
                    title="Rimuovi foto"
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-xs transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Indirizzo</label>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
            value={form.address}
            onChange={(e) => set('address', e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Città</label>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
            value={form.city}
            onChange={(e) => set('city', e.target.value)}
          />
        </div>
      </div>

      <div className="border-t border-gray-100 pt-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Wi-Fi</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Nome Rete (SSID)</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition font-mono"
              value={form.wifiName}
              onChange={(e) => set('wifiName', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Password Wi-Fi</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition font-mono"
              value={form.wifiPassword}
              onChange={(e) => set('wifiPassword', e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Orari</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Check-in (dalle)</label>
            <input
              type="time"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
              value={form.checkinTime}
              onChange={(e) => set('checkinTime', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Check-out (entro le)</label>
            <input
              type="time"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition"
              value={form.checkoutTime}
              onChange={(e) => set('checkoutTime', e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100 pt-4 space-y-4">
        <h3 className="text-sm font-semibold text-gray-700">Testi (multilingua)</h3>
        <MLTextarea
          label="Messaggio di Benvenuto"
          value={form.welcomeText as Record<Lang, string>}
          onChange={(v) => set('welcomeText', v)}
        />
        <MLTextarea
          label="Istruzioni Check-in"
          value={form.checkinInstructions as Record<Lang, string>}
          onChange={(v) => set('checkinInstructions', v)}
        />
        <MLTextarea
          label="Istruzioni Check-out"
          value={form.checkoutInstructions as Record<Lang, string>}
          onChange={(v) => set('checkoutInstructions', v)}
        />
      </div>

      <div className="border-t border-gray-100 pt-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-1 flex items-center gap-2">
          <Lock className="w-4 h-4 text-amber-600" />
          Sicurezza & PIN Host
        </h3>
        <p className="text-xs text-gray-500 mb-3">
          Codice PIN secondario della struttura (l'accesso principale al pannello avviene con Email e Password).
        </p>
        <div className="max-w-xs">
          <label className="block text-xs font-medium text-gray-600 mb-1">PIN di Accesso (4-8 cifre)</label>
          <input
            type="text"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-base focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none transition font-mono tracking-widest"
            value={form.adminPin ?? '1234'}
            onChange={(e) => set('adminPin', e.target.value)}
            placeholder="1234"
            maxLength={8}
          />
        </div>
      </div>

      {saveError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-700 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
          <span>{saveError}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={saving || uploadingHostPhoto || uploadingCoverPhoto || logoBusy}
        className={`w-full flex items-center justify-center gap-2 font-semibold py-3 rounded-xl transition-all duration-200 cursor-pointer ${
          saved ? 'bg-green-500 text-white' : 'bg-amber-600 hover:bg-amber-700 text-white'
        } disabled:opacity-60`}
      >
        {saving ? (
          <Loader className="w-4 h-4 animate-spin" />
        ) : saved ? (
          <Check className="w-4 h-4" />
        ) : (
          <Save className="w-4 h-4" />
        )}
        {saved ? 'Salvato nel Cloud!' : saving ? 'Salvataggio in corso...' : 'Salva Impostazioni'}
      </button>
    </form>
  );
}
