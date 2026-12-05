import type { BillingInterval, HostSubscription, PlanTier } from '@/types';

export const TRIAL_DURATION_DAYS = 15;
export const TRIAL_WARNING_DAYS = 3;

export type PaidPlanId = 'starter' | 'pro' | 'agency';

export interface SubscriptionPlanDefinition {
  id: PaidPlanId;
  name: string;
  tagline: string;
  maxProperties: number;
  monthlyPriceEur: number;
  yearlyPriceEur: number;
  popular?: boolean;
  features: string[];
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanDefinition[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'Perfetto per gestire una casa vacanze o un B&B singolo.',
    maxProperties: 1,
    monthlyPriceEur: 7,
    yearlyPriceEur: 59,
    features: [
      '1 guida digitale completa (5 lingue)',
      'Logo personalizzato & anteprima WhatsApp',
      'Poster QR stampabile e Wi-Fi one-tap',
      'Gestione regole casa, luoghi e finanze',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Ideale per host con più appartamenti o piccole strutture.',
    maxProperties: 5,
    monthlyPriceEur: 19,
    yearlyPriceEur: 179,
    popular: true,
    features: [
      'Fino a 5 strutture indipendenti',
      'Logo e link pubblico dedicato per ogni struttura',
      'Selettore rapido multi-struttura nel pannello',
      'Dashboard finanze e aggiornamenti prioritari',
    ],
  },
  {
    id: 'agency',
    name: 'Agency',
    tagline: 'Pensato per property manager, agenzie e reti ricettive.',
    maxProperties: 20,
    monthlyPriceEur: 49,
    yearlyPriceEur: 449,
    features: [
      'Fino a 20 strutture gestite da un unico account',
      'Branding white-label completo per ogni guida',
      'Gestione centralizzata regole, luoghi e finanze',
      'Supporto dedicato per configurazione portfolio',
    ],
  },
];

export function getPlanById(id?: string | null): SubscriptionPlanDefinition | undefined {
  return SUBSCRIPTION_PLANS.find((plan) => plan.id === id);
}

export function getYearlySavingsPercent(plan: SubscriptionPlanDefinition): number {
  const fullYearly = plan.monthlyPriceEur * 12;
  if (fullYearly <= 0) return 0;
  return Math.round(((fullYearly - plan.yearlyPriceEur) / fullYearly) * 100);
}

export function formatPlanPrice(plan: SubscriptionPlanDefinition, interval: BillingInterval): string {
  return interval === 'yearly' ? `€${plan.yearlyPriceEur}` : `€${plan.monthlyPriceEur}`;
}

export interface SubscriptionAccessState {
  hasAdminAccess: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isTrial: boolean;
  isLifetime: boolean;
  daysRemaining: number;
  isExpiringSoon: boolean;
  effectivePlanTier: PlanTier;
  statusLabel: string;
}

export function evaluateSubscriptionAccess(
  subscription: HostSubscription | null,
  isSuperAdmin: boolean,
  nowMs: number = Date.now()
): SubscriptionAccessState {
  if (isSuperAdmin) {
    return {
      hasAdminAccess: true,
      isExpired: false,
      isSuspended: false,
      isTrial: false,
      isLifetime: true,
      daysRemaining: Infinity,
      isExpiringSoon: false,
      effectivePlanTier: 'lifetime',
      statusLabel: 'Lifetime',
    };
  }

  if (!subscription) {
    return {
      hasAdminAccess: false,
      isExpired: false,
      isSuspended: false,
      isTrial: false,
      isLifetime: false,
      daysRemaining: 0,
      isExpiringSoon: false,
      effectivePlanTier: 'trial',
      statusLabel: 'In verifica',
    };
  }

  if (subscription.accessType === 'lifetime' && subscription.isActive) {
    return {
      hasAdminAccess: true,
      isExpired: false,
      isSuspended: false,
      isTrial: false,
      isLifetime: true,
      daysRemaining: Infinity,
      isExpiringSoon: false,
      effectivePlanTier: 'lifetime',
      statusLabel: 'Lifetime',
    };
  }

  const isSuspended = subscription.isActive === false;
  const isTrial = subscription.accessType === 'free_trial';

  let daysRemaining = 0;
  let isExpired = false;

  if (subscription.validUntil) {
    const validUntilMs = new Date(subscription.validUntil).getTime();
    if (!Number.isNaN(validUntilMs)) {
      const diffMs = validUntilMs - nowMs;
      isExpired = diffMs <= 0;
      daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }
  } else if (subscription.accessType === 'lemonsqueezy') {
    // Se Lemon Squeezy non ha ancora popolato validUntil, fidiamoci di isActive e lsStatus
    isExpired = subscription.lsStatus === 'expired' || subscription.lsStatus === 'unpaid';
  }

  const hasAdminAccess = !isSuspended && !isExpired;
  const isExpiringSoon = hasAdminAccess && isTrial && daysRemaining <= TRIAL_WARNING_DAYS;

  let effectivePlanTier: PlanTier = subscription.planTier || 'trial';
  if (!subscription.planTier) {
    if (subscription.accessType === 'lifetime') effectivePlanTier = 'lifetime';
    else if (subscription.accessType === 'manual_grant') effectivePlanTier = 'vip';
    else if (subscription.accessType === 'lemonsqueezy') {
      if (subscription.maxProperties >= 20) effectivePlanTier = 'agency';
      else if (subscription.maxProperties >= 5) effectivePlanTier = 'pro';
      else effectivePlanTier = 'starter';
    } else {
      effectivePlanTier = 'trial';
    }
  }

  let statusLabel = 'Prova Gratuita';
  if (isSuspended) {
    statusLabel = 'Account Sospeso';
  } else if (isExpired) {
    statusLabel = isTrial ? 'Prova Scaduta' : 'Abbonamento Scaduto';
  } else if (subscription.accessType === 'manual_grant') {
    statusLabel = 'VIP';
  } else if (subscription.accessType === 'lemonsqueezy') {
    const plan = getPlanById(effectivePlanTier);
    statusLabel = plan ? `${plan.name} Pro` : 'Pro';
  } else if (isTrial) {
    statusLabel = `${daysRemaining} gg prova`;
  }

  return {
    hasAdminAccess,
    isExpired,
    isSuspended,
    isTrial,
    isLifetime: false,
    daysRemaining,
    isExpiringSoon,
    effectivePlanTier,
    statusLabel,
  };
}
