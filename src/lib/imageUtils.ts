export const HOST_PHOTO_MAX_LENGTH = 90_000;
export const LOGO_MAX_LENGTH = 90_000;
export const LOGO_TARGET_SIZE = 256;
export const DEFAULT_APP_LOGO = '/icon-192.png';
export const COVER_PHOTO_MAX_LENGTH = 165_000;
export const MAX_COVER_PHOTOS = 4;

export type LogoFitMode = 'contain' | 'cover';

const HTTP_URL_REGEX = /^https?:\/\/.+/i;
const DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isValidHttpUrl(value: string): boolean {
  return value.length <= 2048 && HTTP_URL_REGEX.test(value);
}

export function isValidDataImageUrl(value: string, maxLength: number): boolean {
  return value.length <= maxLength && DATA_IMAGE_REGEX.test(value);
}

export function isValidImageValue(
  value: string,
  maxDataUrlLength: number = HOST_PHOTO_MAX_LENGTH,
  allowEmpty: boolean = true
): boolean {
  const trimmed = value.trim();
  if (!trimmed) return allowEmpty;
  return isValidHttpUrl(trimmed) || isValidDataImageUrl(trimmed, maxDataUrlLength);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Impossibile leggere il file immagine. Usa una foto in formato JPG, PNG o WebP.'));
    };
    img.src = objectUrl;
  });
}

interface CompressOptions {
  maxWidth: number;
  maxHeight: number;
  maxLength: number;
  cropSquare?: boolean;
}

export async function compressImageToDataUrl(
  file: File,
  { maxWidth, maxHeight, maxLength, cropSquare = false }: CompressOptions
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Seleziona un file immagine valido (JPG, PNG o WebP).');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  if (!srcW || !srcH) {
    throw new Error('Immagine non valida o danneggiata.');
  }

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (cropSquare) {
    const side = Math.min(srcW, srcH);
    sx = Math.floor((srcW - side) / 2);
    sy = Math.floor((srcH - side) / 2);
    sw = side;
    sh = side;
  }

  const scale = Math.min(1, maxWidth / sw, maxHeight / sh);
  let targetW = Math.max(1, Math.round(sw * scale));
  let targetH = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Il browser non supporta la compressione immagini.');
  }

  const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];

  for (let pass = 0; pass < 3; pass++) {
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= maxLength && DATA_IMAGE_REGEX.test(dataUrl)) {
        return dataUrl;
      }
    }

    targetW = Math.max(120, Math.round(targetW * 0.78));
    targetH = Math.max(120, Math.round(targetH * 0.78));
  }

  throw new Error('La foto è troppo pesante anche dopo la compressione. Prova con un\'altra immagine.');
}

export function compressHostPhoto(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 320,
    maxHeight: 320,
    maxLength: HOST_PHOTO_MAX_LENGTH,
    cropSquare: true,
  });
}

export function compressCoverPhoto(file: File): Promise<string> {
  return compressImageToDataUrl(file, {
    maxWidth: 960,
    maxHeight: 720,
    maxLength: COVER_PHOTO_MAX_LENGTH,
    cropSquare: false,
  });
}

interface CompressLogoOptions {
  fit?: LogoFitMode;
  targetSize?: number;
  maxLength?: number;
}

export async function compressLogoImage(
  file: File,
  {
    fit = 'contain',
    targetSize = LOGO_TARGET_SIZE,
    maxLength = LOGO_MAX_LENGTH,
  }: CompressLogoOptions = {}
): Promise<string> {
  const hasImageExtension = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(file.name || '');
  const isImageMime = Boolean(file.type && file.type.startsWith('image/'));
  if (!isImageMime && !(file.type === '' && hasImageExtension)) {
    throw new Error('Seleziona un file immagine valido (PNG, JPG, WebP o SVG).');
  }

  const img = await loadImageFromFile(file);
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
  const srcW = img.naturalWidth || img.width || (isSvg ? targetSize : 0);
  const srcH = img.naturalHeight || img.height || (isSvg ? targetSize : 0);

  if (!srcW || !srcH) {
    throw new Error('Immagine logo non valida o danneggiata.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Il browser non supporta l\'adattamento automatico delle immagini.');
  }

  const drawLogo = (size: number, fillWhiteBg: boolean) => {
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);
    if (fillWhiteBg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (fit === 'cover') {
      const side = Math.min(srcW, srcH);
      const sx = Math.floor((srcW - side) / 2);
      const sy = Math.floor((srcH - side) / 2);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    } else {
      const padding = Math.round(size * 0.07);
      const inner = size - padding * 2;
      const scale = Math.min(inner / srcW, inner / srcH);
      const drawW = Math.max(1, Math.round(srcW * scale));
      const drawH = Math.max(1, Math.round(srcH * scale));
      const dx = Math.round((size - drawW) / 2);
      const dy = Math.round((size - drawH) / 2);
      ctx.drawImage(img, 0, 0, srcW, srcH, dx, dy, drawW, drawH);
    }
  };

  const sizes = [targetSize, 192, 144];
  const webpQualities = [0.9, 0.82, 0.72, 0.6];
  const jpegQualities = [0.88, 0.78, 0.68, 0.56, 0.45];

  for (const size of sizes) {
    drawLogo(size, false);

    // 1. PNG (mantiene trasparenza e nitidezza massima sui loghi vettoriali/grafici)
    const pngDataUrl = canvas.toDataURL('image/png');
    if (pngDataUrl.length <= maxLength && DATA_IMAGE_REGEX.test(pngDataUrl)) {
      return pngDataUrl;
    }

    // 2. WebP (mantiene trasparenza con peso molto ridotto)
    for (const q of webpQualities) {
      const webpDataUrl = canvas.toDataURL('image/webp', q);
      if (
        webpDataUrl.startsWith('data:image/webp;base64,') &&
        webpDataUrl.length <= maxLength &&
        DATA_IMAGE_REGEX.test(webpDataUrl)
      ) {
        return webpDataUrl;
      }
    }

    // 3. Fallback JPEG su sfondo bianco pulito
    drawLogo(size, true);
    for (const q of jpegQualities) {
      const jpegDataUrl = canvas.toDataURL('image/jpeg', q);
      if (jpegDataUrl.length <= maxLength && DATA_IMAGE_REGEX.test(jpegDataUrl)) {
        return jpegDataUrl;
      }
    }
  }

  throw new Error('Il logo è troppo pesante anche dopo l\'adattamento. Prova con un\'immagine più semplice o leggera.');
}

export function estimateDataUrlKB(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

export function getLogoVersionHash(logoUrl: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < logoUrl.length; i++) {
    hash ^= logoUrl.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildPublicGuestShareUrl(
  origin: string,
  propertyId: string,
  logoUrl?: string
): string {
  const trimmedLogo = logoUrl?.trim() || '';
  const base = `${origin}/?p=${encodeURIComponent(propertyId)}`;
  if (!trimmedLogo) return base;
  return `${base}&v=${getLogoVersionHash(trimmedLogo)}`;
}
