import {
  getAdminDb,
  isFirebaseAdminConfigured,
  verifyFirebaseBearerToken,
} from './_lib/firebaseAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Metodo non consentito.' });
  }

  const apiKey = process.env.LEMONSQUEEZY_API_KEY?.trim();
  if (!apiKey || !isFirebaseAdminConfigured()) {
    return res.status(503).json({
      error: 'Portale fatturazione Lemon Squeezy non ancora configurato sul server.',
    });
  }

  let caller;
  try {
    caller = await verifyFirebaseBearerToken(req);
  } catch {
    return res.status(401).json({ error: 'Sessione non valida. Effettua nuovamente il login.' });
  }

  if (!caller) {
    return res.status(401).json({ error: 'Autenticazione richiesta.' });
  }

  try {
    const db = getAdminDb();
    const snap = await db.collection('host_subscriptions').doc(caller.uid).get();
    const subData = snap.exists ? snap.data() : null;
    const lsSubscriptionId = subData?.lsSubscriptionId;

    if (!lsSubscriptionId) {
      return res.status(404).json({
        error: 'Nessun abbonamento Lemon Squeezy attivo associato a questo account.',
      });
    }

    const lsRes = await fetch(
      `https://api.lemonsqueezy.com/v1/subscriptions/${encodeURIComponent(lsSubscriptionId)}`,
      {
        headers: {
          Accept: 'application/vnd.api+json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    const lsJson = await lsRes.json().catch(() => ({}));
    if (!lsRes.ok) {
      return res.status(502).json({
        error: 'Impossibile recuperare il portale fatturazione da Lemon Squeezy.',
      });
    }

    const urls = lsJson?.data?.attributes?.urls || {};
    const portalUrl = urls.customer_portal || urls.update_payment_method || '';
    if (!portalUrl) {
      return res.status(502).json({ error: 'URL portale clienti non disponibile.' });
    }

    return res.status(200).json({
      portalUrl,
      updatePaymentUrl: urls.update_payment_method || null,
    });
  } catch (err) {
    console.error('[api/ls-portal] unexpected error:', err);
    return res.status(500).json({ error: 'Errore interno apertura portale clienti.' });
  }
}
