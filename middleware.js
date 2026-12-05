import { next } from '@vercel/functions/middleware';

const DEFAULT_PROJECT_ID = 'guestguide-home-app';
const PROPERTY_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

export const config = {
  matcher: '/',
};

function getFirebaseProjectId() {
  return (
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    DEFAULT_PROJECT_ID
  );
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLogoVersionHash(logoUrl) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < logoUrl.length; i++) {
    hash ^= logoUrl.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function truncateText(text, maxLen = 190) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

async function fetchPropertyMetadata(propertyId) {
  const projectId = getFirebaseProjectId();
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/properties/${encodeURIComponent(propertyId)}`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(2500),
  });

  if (!res.ok) return null;
  const data = await res.json();
  const fields = data?.fields;
  if (!fields) return null;

  if (fields.isPublic && fields.isPublic.booleanValue === false) {
    return null;
  }

  return {
    name: typeof fields.name?.stringValue === 'string' ? fields.name.stringValue.trim() : '',
    city: typeof fields.city?.stringValue === 'string' ? fields.city.stringValue.trim() : '',
    description:
      typeof fields.description?.stringValue === 'string'
        ? fields.description.stringValue.trim()
        : '',
    logoUrl:
      typeof fields.logoUrl?.stringValue === 'string' ? fields.logoUrl.stringValue.trim() : '',
  };
}

export function injectPropertyMetaIntoHtml(html, { propertyId, requestUrl, origin, property }) {
  const name = property.name || 'GuestGuide';
  const title = `${name} — Guida Ospiti`;
  const description = property.description
    ? truncateText(property.description, 190)
    : property.city
      ? `${property.city} • Tutte le info per il tuo soggiorno: Wi-Fi, check-in, regole della casa e consigli locali.`
      : 'Tutte le info per il tuo soggiorno: Wi-Fi, check-in, regole della casa e consigli locali.';

  const hasCustomLogo = Boolean(property.logoUrl);
  const logoVersion = hasCustomLogo ? getLogoVersionHash(property.logoUrl) : '';
  const ogImage = hasCustomLogo
    ? `${origin}/api/og-logo?p=${encodeURIComponent(propertyId)}&v=${logoVersion}`
    : `${origin}/icon-512.png`;
  const iconHref = hasCustomLogo ? ogImage : '/favicon.png';
  const appleTouchIconHref = hasCustomLogo ? ogImage : '/apple-touch-icon.png';

  const escTitle = escapeHtml(title);
  const escName = escapeHtml(name);
  const escShortName = escapeHtml(name.slice(0, 24));
  const escDesc = escapeHtml(description);
  const escOgImage = escapeHtml(ogImage);
  const escIconHref = escapeHtml(iconHref);
  const escAppleIconHref = escapeHtml(appleTouchIconHref);
  const escUrl = escapeHtml(requestUrl);

  const extraOgTags = [
    `<meta property="og:image" content="${escOgImage}" />`,
    `    <meta property="og:image:secure_url" content="${escOgImage}" />`,
    `    <meta property="og:image:type" content="image/png" />`,
    `    <meta property="og:image:width" content="512" />`,
    `    <meta property="og:image:height" content="512" />`,
    `    <meta property="og:image:alt" content="${escName}" />`,
    `    <meta property="og:url" content="${escUrl}" />`,
    `    <meta property="og:site_name" content="${escName}" />`,
    `    <meta name="twitter:title" content="${escTitle}" />`,
    `    <meta name="twitter:description" content="${escDesc}" />`,
  ].join('\n');

  let updated = html;
  updated = updated.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => `<title>${escTitle}</title>`);
  updated = updated.replace(
    /<link\s+rel="icon"[^>]*>/i,
    () => `<link rel="icon" type="image/png" href="${escIconHref}" />`
  );
  updated = updated.replace(
    /<link\s+rel="apple-touch-icon"[^>]*>/i,
    () => `<link rel="apple-touch-icon" href="${escAppleIconHref}" />`
  );
  updated = updated.replace(
    /<meta\s+name="description"[^>]*>/i,
    () => `<meta name="description" content="${escDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+name="apple-mobile-web-app-title"[^>]*>/i,
    () => `<meta name="apple-mobile-web-app-title" content="${escShortName}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"[^>]*>/i,
    () => `<meta property="og:title" content="${escTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"[^>]*>/i,
    () => `<meta property="og:description" content="${escDesc}" />`
  );
  updated = updated.replace(/<meta\s+property="og:image"[^>]*>/i, () => extraOgTags);
  updated = updated.replace(
    /<meta\s+name="twitter:image"[^>]*>/i,
    () => `<meta name="twitter:image" content="${escOgImage}" />`
  );

  return updated;
}

export default async function middleware(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return next();
  }

  const url = new URL(request.url);
  if (url.pathname !== '/' || request.headers.get('x-gg-mw-skip') === '1') {
    return next();
  }

  const propertyId = url.searchParams.get('p')?.trim() || '';
  if (!propertyId || !PROPERTY_ID_REGEX.test(propertyId)) {
    return next();
  }

  try {
    const [indexRes, property] = await Promise.all([
      fetch(new URL('/index.html', url.origin), {
        headers: { 'x-gg-mw-skip': '1' },
      }),
      fetchPropertyMetadata(propertyId),
    ]);

    if (!indexRes.ok || !property) {
      return next();
    }

    const baseHtml = await indexRes.text();
    const html = injectPropertyMetaIntoHtml(baseHtml, {
      propertyId,
      requestUrl: url.toString(),
      origin: url.origin,
      property,
    });

    return new Response(request.method === 'HEAD' ? null : html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=120',
      },
    });
  } catch {
    return next();
  }
}
