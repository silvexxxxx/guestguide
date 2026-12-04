export const HOST_PHOTO_MAX_LENGTH = 90_000;
export const COVER_PHOTO_MAX_LENGTH = 165_000;
export const MAX_COVER_PHOTOS = 4;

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

export function estimateDataUrlKB(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}
