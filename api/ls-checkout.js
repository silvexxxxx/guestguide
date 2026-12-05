import { isFirebaseAdminConfigured, verifyFirebaseBearerToken } from './_lib/firebaseAdmin.js';
import { getVariantIdForPlan, PLAN_LIMITS } from './_lib/lemonSqueezy.js';

function getRequestOrigin(req) {
  const proto = req.headers?.['x-forwarded-proto'] || 'https';
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || 'guestguide-home.vercel.app';
  return `${proto}://${host}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Metodo non consentito.' });
  }

  if (!isFirebaseAdminConfigured()) {
    return res.status(503).json({
      error:
        'Configurazione server incompleta (mancano le credenziali Firebase Admin su Vercel). Contatta il supporto o completa la configurazione delle variabili ambiente.',
    });
  }

  let caller;
  try {
    caller = await verifyFirebaseBearerToken(req);
  } catch (err) {
    console.error('[api/ls-checkout] token verification failed:', err);
    return res.status(401).json({ error: 'Sessione non valida o scaduta. Effettua nuovamente il login.' });
  }

  if (!caller) {
    return res.status(401).json({ error: 'Autenticazione richiesta.' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const planTier = typeof body.planTier === 'string' ? body.planTier.trim().toLowerCase() : '';
  const interval = body.interval === 'yearly' ? 'yearly' : 'monthly';

  if (!PLAN_LIMITS[planTier]) {
    return res.status(400).json({ error: 'Piano non valido. Scegli Starter, Pro o Agency.' });
  }

  const apiKey = process.env.LEMONSQUEEZY_API_KEY?.trim();
  const storeId = process.env.LEMONSQUEEZY_STORE_ID?.trim();
  const variantId = getVariantIdForPlan(planTier, interval);

  if (!apiKey || !storeId || !variantId) {
    return res.status(503).json({
      error:
        'Checkout Lemon Squeezy non ancora configurato per questo piano. Verifica LEMONSQUEEZY_API_KEY, LEMONSQUEEZY_STORE_ID e gli ID delle varianti su Vercel.',
    });
  }

  const origin = getRequestOrigin(req);
  const redirectUrl = `${origin}/?billing=success`;

  try {
    const lsResponse = await fetch('https://api.lemonsqueezy.com/v1/checkouts', {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.api+json',
        'Content-Type': 'application/vnd.api+json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        data: {
          type: 'checkouts',
          attributes: {
            checkout_options: {
              embed: false,
              media: true,
              logo: true,
            },
            checkout_data: {
              email: caller.email || undefined,
              custom: {
                user_id: caller.uid,
                plan_tier: planTier,
                billing_interval: interval,
              },
            },
            product_options: {
              redirect_url: redirectUrl,
              receipt_button_text: 'Torna al Pannello Host',
              receipt_link_url: redirectUrl,
              receipt_thank_you_note:
                'Grazie per aver scelto GuestGuide! Il tuo abbonamento è stato attivato.',
            },
          },
          relationships: {
            store: {
              data: {
                type: 'stores',
                id: String(storeId),
              },
            },
            variant: {
              data: {
                type: 'variants',
                id: String(variantId),
              },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    const lsJson = await lsResponse.json().catch(() => ({}));
    if (!lsResponse.ok) {
      const detail = lsJson?.errors?.[0]?.detail || `HTTP ${lsResponse.status}`;
      console.error('[api/ls-checkout] Lemon Squeezy error:', detail, lsJson);
      return res.status(502).json({
        error: `Impossibile creare la sessione di pagamento Lemon Squeezy (${detail}).`,
      });
    }

    const checkoutUrl = lsJson?.data?.attributes?.url;
    if (!checkoutUrl) {
      return res.status(502).json({ error: 'Risposta Lemon Squeezy priva di URL checkout.' });
    }

    return res.status(200).json({ checkoutUrl });
  } catch (err) {
    console.error('[api/ls-checkout] unexpected error:', err);
    return res.status(500).json({ error: 'Errore interno nella creazione del checkout.' });
  }
}
