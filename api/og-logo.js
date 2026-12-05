import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DEFAULT_PROJECT_ID = 'guestguide-home-app';
const PROPERTY_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const DATA_IMAGE_REGEX = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_REMOTE_IMAGE_BYTES = 4 * 1024 * 1024;
const OG_IMAGE_SIZE = 512;
const MAX_OG_PNG_BYTES = 450 * 1024;

function getFirebaseProjectId() {
  return (
    process.env.VITE_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    DEFAULT_PROJECT_ID
  );
}

function isBlockedHost(hostname) {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return true;
  }
  return false;
}

async function fetchPropertyLogoUrl(propertyId) {
  const projectId = getFirebaseProjectId();
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/properties/${encodeURIComponent(propertyId)}`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(3000),
  });

  if (!res.ok) return '';
  const data = await res.json();
  const fields = data?.fields;
  if (!fields) return '';

  // Rispetta il flag di visibilità pubblica
  if (fields.isPublic && fields.isPublic.booleanValue === false) {
    return '';
  }

  return typeof fields.logoUrl?.stringValue === 'string'
    ? fields.logoUrl.stringValue.trim()
    : '';
}

async function loadRawImageBuffer(logoUrl) {
  const dataMatch = logoUrl.match(DATA_IMAGE_REGEX);
  if (dataMatch) {
    const rawMime = dataMatch[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const buffer = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
    return { buffer, mime };
  }

  if (/^https?:\/\//i.test(logoUrl)) {
    const parsed = new URL(logoUrl);
    if (isBlockedHost(parsed.hostname)) {
      return null;
    }

    const imgRes = await fetch(parsed.toString(), {
      headers: { Accept: 'image/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(3500),
    });

    if (!imgRes.ok) return null;
    const contentType = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const arrayBuf = await imgRes.arrayBuffer();
    if (!arrayBuf.byteLength || arrayBuf.byteLength > MAX_REMOTE_IMAGE_BYTES) {
      return null;
    }

    return { buffer: Buffer.from(arrayBuf), mime: contentType };
  }

  return null;
}

async function renderWhatsAppLogoPng(rawBuffer) {
  const pipeline = sharp(rawBuffer, { failOn: 'none' })
    .rotate()
    .resize(OG_IMAGE_SIZE, OG_IMAGE_SIZE, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
      kernel: sharp.kernel.lanczos3,
    })
    .flatten({ background: { r: 255, g: 255, b: 255 } });

  let pngBuffer = await pipeline.png({ compressionLevel: 9 }).toBuffer();

  if (pngBuffer.length > MAX_OG_PNG_BYTES) {
    pngBuffer = await sharp(pngBuffer)
      .png({ compressionLevel: 9, palette: true, quality: 85 })
      .toBuffer();
  }

  return pngBuffer;
}

function readFallbackIconBuffer() {
  const candidates = [
    path.join(process.cwd(), 'public', 'icon-512.png'),
    path.join(process.cwd(), 'dist', 'icon-512.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate);
      }
    } catch {
      // continua sul prossimo fallback
    }
  }
  return null;
}

function sendFallbackIcon(req, res) {
  const fallbackBuffer = readFallbackIconBuffer();
  if (fallbackBuffer) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', String(fallbackBuffer.length));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(fallbackBuffer);
  }

  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.redirect(302, '/icon-512.png');
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }

  const rawId = Array.isArray(req.query?.p) ? req.query.p[0] : req.query?.p;
  const propertyId = typeof rawId === 'string' ? rawId.trim() : '';
  const hasVersion = Boolean(req.query?.v);

  if (!propertyId || !PROPERTY_ID_REGEX.test(propertyId)) {
    return sendFallbackIcon(req, res);
  }

  try {
    const logoUrl = await fetchPropertyLogoUrl(propertyId);
    if (!logoUrl) {
      return sendFallbackIcon(req, res);
    }

    const rawImage = await loadRawImageBuffer(logoUrl);
    if (!rawImage || !rawImage.buffer.length) {
      return sendFallbackIcon(req, res);
    }

    let outputBuffer = rawImage.buffer;
    let outputMime = rawImage.mime;

    try {
      outputBuffer = await renderWhatsAppLogoPng(rawImage.buffer);
      outputMime = 'image/png';
    } catch {
      // Se sharp fallisce su un formato imprevisto, serviamo i byte originali decodificati
    }

    const cacheControl = hasVersion
      ? 'public, max-age=31536000, s-maxage=31536000, immutable'
      : 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';

    res.setHeader('Content-Type', outputMime);
    res.setHeader('Content-Length', String(outputBuffer.length));
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(outputBuffer);
  } catch (err) {
    console.error('[api/og-logo] fallback to default icon:', err);
    return sendFallbackIcon(req, res);
  }
}
