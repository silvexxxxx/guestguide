import { getAdminDb, isFirebaseAdminConfigured, Timestamp } from './_lib/firebaseAdmin.js';
import {
  computeSubscriptionUpdateFromLemonSqueezy,
  verifyLemonSqueezySignature,
} from './_lib/lemonSqueezy.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readRawRequestBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

const HANDLED_EVENTS = new Set([
  'subscription_created',
  'subscription_updated',
  'subscription_cancelled',
  'subscription_resumed',
  'subscription_expired',
  'subscription_paused',
  'subscription_unpaused',
  'subscription_payment_success',
  'subscription_payment_failed',
  'subscription_payment_recovered',
]);

async function resolveTargetSubscriptionDoc(db, { customUserId, lsSubscriptionId, userEmail }) {
  if (customUserId) {
    const directRef = db.collection('host_subscriptions').doc(customUserId);
    const directSnap = await directRef.get();
    if (directSnap.exists) return directSnap;
    return { ref: directRef, exists: false, data: () => ({}) };
  }

  if (lsSubscriptionId) {
    const bySubSnap = await db
      .collection('host_subscriptions')
      .where('lsSubscriptionId', '==', lsSubscriptionId)
      .limit(1)
      .get();
    if (!bySubSnap.empty) return bySubSnap.docs[0];
  }

  if (userEmail) {
    const byEmailSnap = await db
      .collection('host_subscriptions')
      .where('email', '==', userEmail)
      .limit(1)
      .get();
    if (!byEmailSnap.empty) return byEmailSnap.docs[0];
  }

  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const webhookSecret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || !isFirebaseAdminConfigured()) {
    return res.status(503).json({ error: 'Webhook non configurato sul server.' });
  }

  let rawBody;
  try {
    rawBody = await readRawRequestBody(req);
  } catch (err) {
    console.error('[api/ls-webhook] body read error:', err);
    return res.status(400).json({ error: 'Impossibile leggere il body della richiesta.' });
  }

  const signature = req.headers?.['x-signature'] || req.headers?.['X-Signature'] || '';
  if (!verifyLemonSqueezySignature(rawBody, signature, webhookSecret)) {
    return res.status(401).json({ error: 'Firma webhook non valida.' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'JSON payload non valido.' });
  }

  const computed = computeSubscriptionUpdateFromLemonSqueezy(payload);
  if (!HANDLED_EVENTS.has(computed.eventName)) {
    return res.status(200).json({ ok: true, ignored: computed.eventName });
  }

  try {
    const db = getAdminDb();
    const targetDoc = await resolveTargetSubscriptionDoc(db, computed);
    if (!targetDoc) {
      console.warn('[api/ls-webhook] host non trovato per evento:', {
        eventName: computed.eventName,
        lsSubscriptionId: computed.lsSubscriptionId,
        userEmail: computed.userEmail,
      });
      return res.status(200).json({ ok: true, matched: false });
    }

    const existing = targetDoc.exists ? targetDoc.data() || {} : {};

    // Non sovrascrivere mai privilegi SuperAdmin o Lifetime
    if (existing.role === 'superadmin' || existing.accessType === 'lifetime') {
      return res.status(200).json({ ok: true, skipped: 'protected_account' });
    }

    const nowIso = new Date().toISOString();
    const validUntilDate = new Date(computed.validUntilIso);
    const validUntilTs = Number.isNaN(validUntilDate.getTime())
      ? null
      : Timestamp.fromDate(validUntilDate);

    const updatePayload = {
      userId: targetDoc.ref.id,
      email: existing.email || computed.userEmail || '',
      role: existing.role || 'host',
      accessType: 'lemonsqueezy',
      planTier: computed.planTier,
      validUntil: computed.validUntilIso,
      validUntilTs,
      maxProperties: computed.maxProperties,
      isActive: computed.isActive,
      adminNotes: typeof existing.adminNotes === 'string' ? existing.adminNotes : '',
      lsCustomerId: computed.lsCustomerId || existing.lsCustomerId || null,
      lsSubscriptionId: computed.lsSubscriptionId || existing.lsSubscriptionId || null,
      lsVariantId: computed.lsVariantId || existing.lsVariantId || null,
      lsStatus: computed.lsStatus,
      createdAt: existing.createdAt || nowIso,
      updatedAt: nowIso,
    };

    await targetDoc.ref.set(updatePayload, { merge: true });

    return res.status(200).json({
      ok: true,
      uid: targetDoc.ref.id,
      event: computed.eventName,
      planTier: computed.planTier,
      isActive: computed.isActive,
    });
  } catch (err) {
    console.error('[api/ls-webhook] Firestore update failed:', err);
    return res.status(500).json({ error: 'Errore aggiornamento sottoscrizione.' });
  }
}
