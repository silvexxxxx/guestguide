import crypto from 'node:crypto';

export const PLAN_LIMITS = {
  starter: 1,
  pro: 5,
  agency: 20,
};

export function getVariantIdForPlan(planTier, interval) {
  const envMap = {
    starter: {
      monthly: process.env.LEMONSQUEEZY_VARIANT_STARTER_MONTHLY?.trim() || '',
      yearly: process.env.LEMONSQUEEZY_VARIANT_STARTER_YEARLY?.trim() || '',
    },
    pro: {
      monthly: process.env.LEMONSQUEEZY_VARIANT_PRO_MONTHLY?.trim() || '',
      yearly: process.env.LEMONSQUEEZY_VARIANT_PRO_YEARLY?.trim() || '',
    },
    agency: {
      monthly: process.env.LEMONSQUEEZY_VARIANT_AGENCY_MONTHLY?.trim() || '',
      yearly: process.env.LEMONSQUEEZY_VARIANT_AGENCY_YEARLY?.trim() || '',
    },
  };

  return envMap[planTier]?.[interval] || '';
}

export function resolvePlanFromVariant(variantId, fallbackPlanTier) {
  const normalizedVariant = variantId != null ? String(variantId).trim() : '';

  const candidates = [
    { tier: 'starter', ids: [process.env.LEMONSQUEEZY_VARIANT_STARTER_MONTHLY, process.env.LEMONSQUEEZY_VARIANT_STARTER_YEARLY] },
    { tier: 'pro', ids: [process.env.LEMONSQUEEZY_VARIANT_PRO_MONTHLY, process.env.LEMONSQUEEZY_VARIANT_PRO_YEARLY] },
    { tier: 'agency', ids: [process.env.LEMONSQUEEZY_VARIANT_AGENCY_MONTHLY, process.env.LEMONSQUEEZY_VARIANT_AGENCY_YEARLY] },
  ];

  if (normalizedVariant) {
    for (const candidate of candidates) {
      if (candidate.ids.some((id) => id && String(id).trim() === normalizedVariant)) {
        return {
          planTier: candidate.tier,
          maxProperties: PLAN_LIMITS[candidate.tier],
        };
      }
    }
  }

  if (fallbackPlanTier && PLAN_LIMITS[fallbackPlanTier]) {
    return {
      planTier: fallbackPlanTier,
      maxProperties: PLAN_LIMITS[fallbackPlanTier],
    };
  }

  return {
    planTier: 'starter',
    maxProperties: PLAN_LIMITS.starter,
  };
}

export function verifyLemonSqueezySignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || !rawBody) {
    return false;
  }

  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expectedHex = crypto.createHmac('sha256', secret).update(bodyBuffer).digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedClean = String(signatureHeader).trim();
  if (!/^[0-9a-f]+$/i.test(providedClean)) {
    return false;
  }

  const providedBuf = Buffer.from(providedClean, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function computeSubscriptionUpdateFromLemonSqueezy(payload, nowMs = Date.now()) {
  const eventName = payload?.meta?.event_name || '';
  const customData = payload?.meta?.custom_data || {};
  const attrs = payload?.data?.attributes || {};
  const lsSubscriptionId = payload?.data?.id != null ? String(payload.data.id) : '';
  const lsCustomerId = attrs.customer_id != null ? String(attrs.customer_id) : '';
  const lsVariantId = attrs.variant_id != null ? String(attrs.variant_id) : '';
  const rawStatus = typeof attrs.status === 'string' ? attrs.status.toLowerCase() : 'active';

  const allowedStatuses = new Set([
    'on_trial',
    'active',
    'paused',
    'past_due',
    'unpaid',
    'cancelled',
    'expired',
  ]);
  const lsStatus = allowedStatuses.has(rawStatus) ? rawStatus : 'active';

  const { planTier, maxProperties } = resolvePlanFromVariant(
    lsVariantId,
    typeof customData.plan_tier === 'string' ? customData.plan_tier : undefined
  );

  // Calcola la data di validità effettiva (mantenendo accesso fino a ends_at in caso di disdetta)
  let validUntilIso = null;
  if (lsStatus === 'cancelled' || lsStatus === 'expired') {
    validUntilIso = attrs.ends_at || attrs.renews_at || new Date(nowMs).toISOString();
  } else {
    validUntilIso =
      attrs.renews_at ||
      attrs.ends_at ||
      attrs.trial_ends_at ||
      new Date(nowMs + 32 * 24 * 60 * 60 * 1000).toISOString();
  }

  const validUntilMs = new Date(validUntilIso).getTime();
  const hasFutureDate = !Number.isNaN(validUntilMs) && validUntilMs > nowMs;

  let isActive = false;
  if (eventName === 'subscription_expired' || lsStatus === 'expired' || lsStatus === 'unpaid' || lsStatus === 'paused') {
    isActive = false;
  } else if (lsStatus === 'cancelled') {
    // Disdetto ma ancora nel periodo pagato
    isActive = hasFutureDate;
  } else {
    // active, on_trial, past_due (breve grace durante retry pagamento)
    isActive = true;
  }

  return {
    eventName,
    customUserId: typeof customData.user_id === 'string' ? customData.user_id.trim() : '',
    userEmail: typeof attrs.user_email === 'string' ? attrs.user_email.trim().toLowerCase() : '',
    lsCustomerId,
    lsSubscriptionId,
    lsVariantId,
    lsStatus,
    planTier,
    maxProperties,
    validUntilIso,
    isActive,
  };
}
