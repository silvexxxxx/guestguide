import React, { useEffect, useState, useCallback } from 'react';
import {
  Crown,
  Sparkles,
  Clock,
  CheckCircle2,
  Search,
  RefreshCw,
  FileText,
  Ban,
  PlayCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  query,
  orderBy,
  Timestamp,
} from 'firebase/firestore';
import { firestore } from '@/lib/firebase';
import { TRIAL_DURATION_DAYS } from '@/lib/plans';
import type { HostSubscription, AccessType, LemonSqueezyStatus, PlanTier } from '@/types';

export const SuperAdminPanel: React.FC = () => {
  const [subscriptions, setSubscriptions] = useState<HostSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [migratingTs, setMigratingTs] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccessType>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [tempNote, setTempNote] = useState('');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const fetchAllSubscriptions = useCallback(async () => {
    setLoading(true);
    try {
      const q = query(collection(firestore, 'host_subscriptions'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      setSubscriptions(
        snap.docs.map((d) => {
          const item = d.data();
          return {
            id: d.id,
            userId: (item.userId as string) || d.id,
            email: (item.email as string) || '',
            role: (item.role as 'host' | 'superadmin') || 'host',
            accessType: (item.accessType as AccessType) || 'free_trial',
            planTier: item.planTier as PlanTier | undefined,
            validUntil: (item.validUntil as string | null) ?? null,
            hasValidUntilTs: 'validUntilTs' in item,
            maxProperties: Number(item.maxProperties ?? 1),
            isActive: item.isActive !== false,
            adminNotes: (item.adminNotes as string) || '',
            lsCustomerId: (item.lsCustomerId as string | undefined) || undefined,
            lsSubscriptionId: (item.lsSubscriptionId as string | undefined) || undefined,
            lsVariantId: (item.lsVariantId as string | undefined) || undefined,
            lsStatus: (item.lsStatus as LemonSqueezyStatus | undefined) || undefined,
            createdAt: item.createdAt as string | undefined,
          };
        })
      );
    } catch (err) {
      console.error('Errore recupero hosts da Firestore:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllSubscriptions();
  }, [fetchAllSubscriptions]);

  const showNotification = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 4000);
  };

  const handleGrant5Years = async (sub: HostSubscription) => {
    const fiveYearsFromNow = new Date();
    fiveYearsFromNow.setFullYear(fiveYearsFromNow.getFullYear() + 5);

    try {
      await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
        accessType: 'manual_grant',
        planTier: 'vip',
        validUntil: fiveYearsFromNow.toISOString(),
        validUntilTs: Timestamp.fromDate(fiveYearsFromNow),
        isActive: true,
        adminNotes: sub.adminNotes
          ? `${sub.adminNotes} (Concesso 5 anni il ${new Date().toLocaleDateString('it-IT')})`
          : `Concesso 5 anni il ${new Date().toLocaleDateString('it-IT')}`,
        updatedAt: new Date().toISOString(),
      });
      showNotification(`✨ Accesso di 5 Anni assegnato a ${sub.email}!`);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const handleGrantLifetime = async (sub: HostSubscription) => {
    try {
      await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
        accessType: 'lifetime',
        planTier: 'lifetime',
        validUntil: null,
        validUntilTs: null,
        isActive: true,
        adminNotes: sub.adminNotes
          ? `${sub.adminNotes} (Licenza Lifetime concessa il ${new Date().toLocaleDateString('it-IT')})`
          : `Licenza Lifetime concessa il ${new Date().toLocaleDateString('it-IT')}`,
        updatedAt: new Date().toISOString(),
      });
      showNotification(`👑 Licenza a Vita (Lifetime) assegnata a ${sub.email}!`);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const handleExtendTrial15Days = async (sub: HostSubscription) => {
    const trialEnd = new Date(Date.now() + TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000);

    try {
      await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
        accessType: 'free_trial',
        planTier: 'trial',
        validUntil: trialEnd.toISOString(),
        validUntilTs: Timestamp.fromDate(trialEnd),
        isActive: true,
        updatedAt: new Date().toISOString(),
      });
      showNotification(`⏱️ Prova di ${TRIAL_DURATION_DAYS} giorni impostata per ${sub.email}`);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const handleToggleActive = async (sub: HostSubscription) => {
    if (sub.role === 'superadmin') return;
    const nextActive = !sub.isActive;
    try {
      await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
      });
      showNotification(
        nextActive
          ? `✅ Account riattivato per ${sub.email}`
          : `⛔ Account sospeso per ${sub.email} (la guida ospiti resta visibile)`
      );
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const handleSetMaxProperties = async (sub: HostSubscription, count: number) => {
    try {
      await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
        maxProperties: count,
        updatedAt: new Date().toISOString(),
      });
      showNotification(`🏠 Limite impostato a ${count} strutture per ${sub.email}`);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const handleMigrateLegacyTimestamps = async () => {
    const missing = subscriptions.filter((s) => !s.hasValidUntilTs);
    if (missing.length === 0) return;

    setMigratingTs(true);
    try {
      for (const sub of missing) {
        const parsed = sub.validUntil ? new Date(sub.validUntil) : null;
        const validUntilTs =
          sub.accessType === 'lifetime' || !parsed || Number.isNaN(parsed.getTime())
            ? null
            : Timestamp.fromDate(parsed);
        await updateDoc(doc(firestore, 'host_subscriptions', sub.id), {
          validUntilTs,
          updatedAt: new Date().toISOString(),
        });
      }
      showNotification(`✅ Sincronizzati i timestamp di scadenza per ${missing.length} account.`);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore migrazione: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    } finally {
      setMigratingTs(false);
    }
  };

  const handleSaveNote = async (id: string) => {
    try {
      await updateDoc(doc(firestore, 'host_subscriptions', id), {
        adminNotes: tempNote,
        updatedAt: new Date().toISOString(),
      });
      setEditingNoteId(null);
      fetchAllSubscriptions();
    } catch (err: unknown) {
      alert(`Errore: ${err instanceof Error ? err.message : 'Operazione non riuscita'}`);
    }
  };

  const filtered = subscriptions.filter((sub) => {
    const matchesSearch =
      sub.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (sub.adminNotes && sub.adminNotes.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesFilter = statusFilter === 'all' || sub.accessType === statusFilter;
    return matchesSearch && matchesFilter;
  });

  const countTrial = subscriptions.filter((s) => s.accessType === 'free_trial').length;
  const countVIP = subscriptions.filter(
    (s) => s.accessType === 'manual_grant' || s.accessType === 'lifetime'
  ).length;
  const countLS = subscriptions.filter((s) => s.accessType === 'lemonsqueezy').length;
  const legacyCount = subscriptions.filter((s) => !s.hasValidUntilTs).length;

  return (
    <div className="space-y-6">
      {/* Header Banner SuperAdmin */}
      <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-amber-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-semibold mb-2 backdrop-blur-sm border border-amber-400/30">
              <Crown className="w-3.5 h-3.5 text-amber-300" />
              <span>Modalità SuperAdmin Sviluppatore</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">Gestione Globale Host & Licenze</h2>
            <p className="text-purple-200 text-xs sm:text-sm mt-1 max-w-xl">
              Gestisci i trial di {TRIAL_DURATION_DAYS} giorni, sospendi o riattiva account, oppure
              scavalca i pagamenti Lemon Squeezy regalando accessi VIP o Lifetime.
            </p>
          </div>

          <button
            onClick={fetchAllSubscriptions}
            className="self-start sm:self-auto flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white text-xs font-medium px-4 py-2.5 rounded-xl backdrop-blur-sm border border-white/10 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Aggiorna Dati</span>
          </button>
        </div>

        {actionSuccess && (
          <div className="mt-4 p-3 bg-emerald-500/30 border border-emerald-400/40 rounded-xl flex items-center gap-2 text-emerald-200 text-xs animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span className="font-medium">{actionSuccess}</span>
          </div>
        )}
      </div>

      {/* Avviso migrazione timestamp per account creati prima dell'aggiornamento Rules */}
      {legacyCount > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {legacyCount} {legacyCount === 1 ? 'account precedente' : 'account precedenti'} senza
                timestamp server (`validUntilTs`)
              </p>
              <p className="mt-0.5 text-amber-800/90">
                Clicca per allineare le loro scadenze alle nuove Firestore Security Rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleMigrateLegacyTimestamps}
            disabled={migratingTs}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {migratingTs ? 'Sincronizzazione...' : 'Sincronizza Scadenze'}
          </button>
        </div>
      )}

      {/* Schede Statistiche */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <span className="text-xs font-semibold text-gray-500 block mb-1">Totale Host</span>
          <span className="text-2xl font-bold text-gray-900">{subscriptions.length}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <span className="text-xs font-semibold text-amber-600 block mb-1">In Prova Gratuita</span>
          <span className="text-2xl font-bold text-amber-600">{countTrial}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <span className="text-xs font-semibold text-purple-600 block mb-1">VIP & Lifetime</span>
          <span className="text-2xl font-bold text-purple-600">{countVIP}</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
          <span className="text-xs font-semibold text-emerald-600 block mb-1">Lemon Squeezy Pro</span>
          <span className="text-2xl font-bold text-emerald-600">{countLS}</span>
        </div>
      </div>

      {/* Barra di Ricerca e Filtri */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cerca per email o note..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {(['all', 'free_trial', 'manual_grant', 'lifetime', 'lemonsqueezy'] as const).map(
            (filter) => (
              <button
                key={filter}
                onClick={() => setStatusFilter(filter)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                  statusFilter === filter
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {filter === 'all' && 'Tutti'}
                {filter === 'free_trial' && 'Prova'}
                {filter === 'manual_grant' && 'VIP (5 Anni)'}
                {filter === 'lifetime' && 'A Vita'}
                {filter === 'lemonsqueezy' && 'Lemon Squeezy'}
              </button>
            )
          )}
        </div>
      </div>

      {/* Lista Host */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-500" />
            Caricamento lista Host...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            Nessun host trovato con i filtri correnti.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map((sub) => {
              const isExpired = sub.validUntil && new Date(sub.validUntil) < new Date();
              const isLifetime = sub.accessType === 'lifetime';

              return (
                <div key={sub.id} className="p-5 hover:bg-gray-50/80 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-gray-900 text-sm">{sub.email}</span>
                        {sub.role === 'superadmin' && (
                          <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-700 text-[10px] font-extrabold uppercase">
                            Admin
                          </span>
                        )}

                        {!sub.isActive && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-bold">
                            <Ban className="w-3 h-3" /> Sospeso
                          </span>
                        )}

                        {sub.accessType === 'lifetime' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[11px] font-bold shadow-xs">
                            <Crown className="w-3 h-3" /> A Vita (Lifetime)
                          </span>
                        )}
                        {sub.accessType === 'manual_grant' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[11px] font-semibold">
                            <Sparkles className="w-3 h-3 text-purple-600" /> Concesso Manualmente (VIP)
                          </span>
                        )}
                        {sub.accessType === 'free_trial' && (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              isExpired ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            <Clock className="w-3 h-3" />{' '}
                            {isExpired ? 'Prova Scaduta' : `Prova ${TRIAL_DURATION_DAYS}gg`}
                          </span>
                        )}
                        {sub.accessType === 'lemonsqueezy' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />{' '}
                            {sub.planTier ? `${sub.planTier.toUpperCase()} (LS)` : 'Lemon Squeezy'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-xs text-gray-500 flex-wrap">
                        <span>
                          📅 Scadenza:{' '}
                          <strong className="text-gray-700">
                            {isLifetime
                              ? 'Illimitata'
                              : sub.validUntil
                                ? new Date(sub.validUntil).toLocaleDateString('it-IT')
                                : 'Non definita'}
                          </strong>
                        </span>
                        <span>•</span>
                        <span>
                          🏠 Max Strutture:{' '}
                          <strong className="text-gray-700">{sub.maxProperties}</strong>
                        </span>
                        {sub.lsStatus && (
                          <>
                            <span>•</span>
                            <span className="text-[11px] text-gray-400">LS: {sub.lsStatus}</span>
                          </>
                        )}
                      </div>

                      <div className="pt-1">
                        {editingNoteId === sub.id ? (
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="text"
                              value={tempNote}
                              onChange={(e) => setTempNote(e.target.value)}
                              placeholder="Inserisci nota interna per questo host..."
                              className="text-xs px-2.5 py-1 border border-gray-300 rounded-lg outline-none w-72"
                            />
                            <button
                              onClick={() => handleSaveNote(sub.id)}
                              className="text-xs bg-gray-900 text-white px-2.5 py-1 rounded-lg"
                            >
                              Salva
                            </button>
                            <button
                              onClick={() => setEditingNoteId(null)}
                              className="text-xs text-gray-500 hover:text-gray-700"
                            >
                              Annulla
                            </button>
                          </div>
                        ) : (
                          <p
                            onClick={() => {
                              setEditingNoteId(sub.id);
                              setTempNote(sub.adminNotes || '');
                            }}
                            className="text-xs text-gray-400 hover:text-gray-600 cursor-pointer flex items-center gap-1"
                          >
                            <FileText className="w-3 h-3" />
                            {sub.adminNotes ? (
                              <span className="italic text-gray-600 font-medium">
                                "{sub.adminNotes}"
                              </span>
                            ) : (
                              <span className="italic">Nessuna nota (clicca per aggiungere)</span>
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        onClick={() => handleGrant5Years(sub)}
                        title="Regala 5 anni gratuiti scavalcando i pagamenti"
                        className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                        <span>Regala 5 Anni</span>
                      </button>

                      <button
                        onClick={() => handleGrantLifetime(sub)}
                        title="Concedi accesso illimitato per sempre"
                        className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5 text-amber-600" />
                        <span>Regala a Vita</span>
                      </button>

                      {sub.role !== 'superadmin' && (
                        <button
                          onClick={() => handleExtendTrial15Days(sub)}
                          title={`Imposta o proroga la prova di ${TRIAL_DURATION_DAYS} giorni da oggi`}
                          className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>+{TRIAL_DURATION_DAYS}gg</span>
                        </button>
                      )}

                      <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden bg-white text-xs">
                        <span className="px-2 py-1 text-gray-400 text-[11px] font-semibold">
                          Case:
                        </span>
                        {[1, 5, 20].map((num) => (
                          <button
                            key={num}
                            onClick={() => handleSetMaxProperties(sub, num)}
                            className={`px-2 py-1 hover:bg-gray-100 transition-colors cursor-pointer ${
                              sub.maxProperties === num
                                ? 'font-bold text-amber-600 bg-amber-50'
                                : 'text-gray-600'
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                      </div>

                      {sub.role !== 'superadmin' && (
                        <button
                          onClick={() => handleToggleActive(sub)}
                          title={sub.isActive ? 'Sospendi accesso Pannello Host' : 'Riattiva accesso'}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 transition-colors cursor-pointer ${
                            sub.isActive
                              ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {sub.isActive ? (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Sospendi</span>
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Riattiva</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
