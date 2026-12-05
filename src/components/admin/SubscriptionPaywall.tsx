import { useState, useEffect } from 'react';
import {
  Check,
  Crown,
  Sparkles,
  Lock,
  Eye,
  LogOut,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  X,
  ShieldCheck,
  Building2,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  SUBSCRIPTION_PLANS,
  TRIAL_DURATION_DAYS,
  formatPlanPrice,
  getYearlySavingsPercent,
  type PaidPlanId,
} from '@/lib/plans';
import type { BillingInterval } from '@/types';

interface Props {
  mode: 'gate' | 'modal';
  reasonMessage?: string;
  propertyName?: string;
  propertiesCount?: number;
  onClose?: () => void;
  onGuestView?: () => void;
  billingReturned?: boolean;
}

export function SubscriptionPaywall({
  mode,
  reasonMessage,
  propertyName,
  propertiesCount = 1,
  onClose,
  onGuestView,
  billingReturned = false,
}: Props) {
  const { user, subscription, subscriptionStatus, refreshSubscription, getIdToken, signOut } =
    useAuth();
  const [interval, setIntervalMode] = useState<BillingInterval>('yearly');
  const [loadingPlan, setLoadingPlan] = useState<PaidPlanId | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(
    billingReturned
      ? 'Pagamento completato! Stiamo verificando l\'attivazione del tuo abbonamento...'
      : null
  );

  // Se l'host torna da Lemon Squeezy (?billing=success), controlla automaticamente l'attivazione
  useEffect(() => {
    if (!billingReturned) return;
    let cancelled = false;
    let attempts = 0;

    const poll = async () => {
      attempts += 1;
      setCheckingStatus(true);
      const latest = await refreshSubscription();
      if (cancelled) return;
      if (latest && latest.isActive && latest.accessType === 'lemonsqueezy') {
        setInfoMsg('Abbonamento attivato con successo! Sblocco del pannello in corso...');
        setCheckingStatus(false);
        return;
      }
      if (attempts < 6) {
        setTimeout(poll, 2000);
      } else {
        setCheckingStatus(false);
        setInfoMsg(
          'Il pagamento potrebbe impiegare qualche secondo ad allinearsi. Clicca su "Verifica Stato" tra un istante.'
        );
      }
    };

    poll();
    return () => {
      cancelled = true;
    };
  }, [billingReturned, refreshSubscription]);

  const handleSelectPlan = async (planId: PaidPlanId) => {
    setError(null);
    setInfoMsg(null);
    setLoadingPlan(planId);

    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Sessione scaduta. Esci e accedi di nuovo per completare l\'acquisto.');
      }

      const res = await fetch('/api/ls-checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ planTier: planId, interval }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.checkoutUrl) {
        throw new Error(
          data.error || 'Impossibile avviare il checkout Lemon Squeezy. Riprova tra poco.'
        );
      }

      window.location.href = data.checkoutUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore imprevisto durante il checkout.');
      setLoadingPlan(null);
    }
  };

  const handleOpenCustomerPortal = async () => {
    setError(null);
    setPortalLoading(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sessione scaduta. Effettua di nuovo il login.');

      const res = await fetch('/api/ls-portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.portalUrl) {
        throw new Error(data.error || 'Impossibile aprire il portale fatturazione.');
      }

      window.open(data.portalUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore apertura portale fatturazione.');
    } finally {
      setPortalLoading(false);
    }
  };

  const handleCheckStatus = async () => {
    setError(null);
    setCheckingStatus(true);
    try {
      const updated = await refreshSubscription();
      if (updated && updated.isActive && updated.accessType === 'lemonsqueezy') {
        setInfoMsg('Abbonamento attivo confermato!');
        if (mode === 'modal' && onClose) onClose();
      } else {
        setInfoMsg('Nessun nuovo pagamento confermato al momento. Riprova tra qualche secondo.');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    onGuestView?.();
  };

  const isSuspended = subscriptionStatus.isSuspended;
  const maxSavings = Math.max(...SUBSCRIPTION_PLANS.map(getYearlySavingsPercent));

  const content = (
    <div className="w-full max-w-5xl mx-auto">
      {/* Header card */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />

        {mode === 'modal' && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer z-10"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/30 text-amber-200 text-xs font-semibold">
              {mode === 'gate' ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isSuspended ? 'Account Sospeso' : `Prova di ${TRIAL_DURATION_DAYS} giorni terminata`}</span>
                </>
              ) : (
                <>
                  <Crown className="w-3.5 h-3.5" />
                  <span>Piani & Abbonamento GuestGuide</span>
                </>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              {mode === 'gate'
                ? isSuspended
                  ? 'Il tuo accesso Host è temporaneamente sospeso'
                  : 'Attiva il tuo piano per continuare a gestire le guide'
                : 'Scegli il piano perfetto per le tue strutture'}
            </h2>

            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              {reasonMessage ||
                (mode === 'gate'
                  ? `La guida pubblica${propertyName ? ` di "${propertyName}"` : ''} rimane comunque ONLINE e visibile ai tuoi ospiti. Per modificare testi, foto, logo, regole o finanze scegli uno dei piani qui sotto.`
                  : `Stai gestendo ${propertiesCount} ${
                      propertiesCount === 1 ? 'struttura' : 'strutture'
                    } (limite attuale: ${subscription?.maxProperties ?? 1}). Pagamenti sicuri con fattura automatica tramite Lemon Squeezy.`)}
            </p>
          </div>

          {mode === 'gate' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onGuestView && (
                <button
                  type="button"
                  onClick={onGuestView}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Vista Ospite
                </button>
              )}
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={checkingStatus}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-semibold border border-amber-400/30 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                Verifica Stato
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-red-500/20 text-slate-300 hover:text-red-200 text-xs font-semibold border border-white/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Esci
              </button>
            </div>
          )}
        </div>

        {/* Toggle Mensile / Annuale */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center bg-white/10 p-1 rounded-2xl border border-white/15">
            <button
              type="button"
              onClick={() => setIntervalMode('monthly')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                interval === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              Mensile
            </button>
            <button
              type="button"
              onClick={() => setIntervalMode('yearly')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                interval === 'yearly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              <span>Annuale</span>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-bold">
                -{maxSavings}%
              </span>
            </button>
          </div>

          {subscription?.lsSubscriptionId && (
            <button
              type="button"
              onClick={handleOpenCustomerPortal}
              disabled={portalLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              {portalLoading ? 'Apertura portale...' : 'Gestisci Abbonamento & Fatture'}
              <ExternalLink className="w-3 h-3 opacity-80" />
            </button>
          )}
        </div>
      </div>

      {/* Avvisi / Errori */}
      {infoMsg && (
        <div className="mt-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{infoMsg}</span>
        </div>
      )}

      {error && (
        <div className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Griglia dei 3 Piani */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-5">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isCurrentPlan =
            subscription?.accessType === 'lemonsqueezy' &&
            subscriptionStatus.hasAdminAccess &&
            subscriptionStatus.effectivePlanTier === plan.id;
          const savings = getYearlySavingsPercent(plan);
          const isBusy = loadingPlan === plan.id;

          return (
            <div
              key={plan.id}
              className={`rounded-3xl p-6 flex flex-col justify-between bg-white transition-all ${
                plan.popular
                  ? 'border-2 border-amber-500 shadow-lg shadow-amber-500/10 ring-1 ring-amber-200 relative'
                  : 'border border-gray-200 shadow-sm'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                        plan.popular
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-lg leading-tight">{plan.name}</h3>
                      <p className="text-[11px] font-semibold text-amber-700">
                        {plan.maxProperties === 1
                          ? '1 struttura'
                          : `Fino a ${plan.maxProperties} strutture`}
                      </p>
                    </div>
                  </div>

                  {plan.popular && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[10px] font-bold uppercase tracking-wide">
                      Più scelto
                    </span>
                  )}
                </div>

                <p className="text-xs text-gray-500 leading-relaxed min-h-[2.25rem]">
                  {plan.tagline}
                </p>

                <div className="mt-4 pb-4 border-b border-gray-100">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold text-gray-900">
                      {formatPlanPrice(plan, interval)}
                    </span>
                    <span className="text-xs text-gray-500 font-medium">
                      {interval === 'yearly' ? '/ anno' : '/ mese'}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-1">
                    {interval === 'yearly'
                      ? `Equivale a €${(plan.yearlyPriceEur / 12).toFixed(2).replace('.', ',')}/mese • Risparmi il ${savings}%`
                      : `Oppure €${plan.yearlyPriceEur}/anno (-${savings}%)`}
                  </p>
                </div>

                <ul className="mt-4 space-y-2.5">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-gray-700">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={Boolean(loadingPlan) || isCurrentPlan}
                onClick={() => handleSelectPlan(plan.id)}
                className={`mt-6 w-full py-3 px-4 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 ${
                  isCurrentPlan
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                    : plan.popular
                      ? 'bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white shadow-md shadow-amber-600/20'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {isBusy ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Apertura checkout...</span>
                  </>
                ) : isCurrentPlan ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Piano Attuale</span>
                  </>
                ) : (
                  <>
                    <span>Attiva {plan.name}</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer garanzie */}
      <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-gray-500 px-2">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Pagamenti sicuri, IVA e fattura gestiti da Lemon Squeezy. Disdici in qualsiasi momento.
          </span>
        </div>
        {user?.email && <span className="text-gray-400">Account: {user.email}</span>}
      </div>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm overflow-y-auto p-4 sm:p-6 flex items-start sm:items-center justify-center">
        <div className="w-full max-w-5xl bg-gray-50 rounded-3xl p-4 sm:p-6 shadow-2xl border border-gray-200 my-auto">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 sm:px-6 flex items-center justify-center">
      {content}
    </div>
  );
}
