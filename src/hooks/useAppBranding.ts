import { useEffect } from 'react';
import type { Property } from '@/types';
import { DEFAULT_APP_LOGO, getLogoVersionHash } from '@/lib/imageUtils';

function inferImageMimeType(url: string): string {
  const match = url.match(/^data:(image\/[a-z0-9.+-]+);base64,/i);
  if (match) return match[1].toLowerCase();
  if (/\.webp(\?|$)/i.test(url)) return 'image/webp';
  if (/\.jpe?g(\?|$)/i.test(url)) return 'image/jpeg';
  if (/\.svg(\?|$)/i.test(url)) return 'image/svg+xml';
  return 'image/png';
}

function upsertHeadLink(rel: string, href: string, type?: string): void {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.href = href;
  if (type) {
    link.type = type;
  } else {
    link.removeAttribute('type');
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let meta = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attr, key);
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export function useAppBranding(property: Property | null): void {
  const propertyId = property?.id?.trim() || '';
  const propertyName = property?.name?.trim() || 'GuestGuide';
  const propertyDescription = property?.description?.trim() || '';
  const customLogo = property?.logoUrl?.trim() || '';

  useEffect(() => {
    const origin = window.location.origin;
    const absoluteDefault192 = `${origin}${DEFAULT_APP_LOGO}`;
    const absoluteDefault512 = `${origin}/icon-512.png`;

    const ogLogoUrl =
      customLogo && propertyId
        ? `${origin}/api/og-logo?p=${encodeURIComponent(propertyId)}&v=${getLogoVersionHash(customLogo)}`
        : absoluteDefault512;

    const iconHref = customLogo || '/favicon.png';
    const touchIconHref = customLogo && propertyId ? ogLogoUrl : customLogo || '/apple-touch-icon.png';
    const shareImageHref = ogLogoUrl;
    const iconMime = customLogo ? inferImageMimeType(customLogo) : 'image/png';

    document.title = property?.name?.trim()
      ? `${propertyName} — Guida Ospiti`
      : 'GuestGuide - Digital Guest Guidebook';

    upsertHeadLink('icon', iconHref, iconMime);
    upsertHeadLink('apple-touch-icon', touchIconHref);
    upsertMeta('name', 'apple-mobile-web-app-title', propertyName.slice(0, 24));
    upsertMeta('property', 'og:title', `${propertyName} — Guida Ospiti`);
    if (propertyDescription) {
      upsertMeta('property', 'og:description', propertyDescription.slice(0, 190));
    }
    upsertMeta('property', 'og:image', shareImageHref);
    upsertMeta('property', 'og:image:secure_url', shareImageHref);
    upsertMeta('name', 'twitter:image', shareImageHref);

    // Manifest PWA dinamico così "Installa App / Aggiungi a Home" usa logo e nome della struttura
    const shortName = propertyName.length > 14 ? `${propertyName.slice(0, 13).trim()}…` : propertyName;
    const manifestIcons = customLogo
      ? [
          {
            src: customLogo,
            sizes: '192x192',
            type: iconMime,
            purpose: 'any maskable',
          },
          {
            src: customLogo,
            sizes: '512x512',
            type: iconMime,
            purpose: 'any maskable',
          },
        ]
      : [
          {
            src: absoluteDefault192,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: absoluteDefault512,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ];

    const dynamicManifest = {
      name: `${propertyName} - Guida Ospiti`,
      short_name: shortName,
      description: 'La tua guida digitale per la casa vacanze: Wi-Fi, check-in, regole e luoghi consigliati.',
      start_url: window.location.href,
      id: window.location.pathname + window.location.search,
      display: 'standalone',
      background_color: '#0f172a',
      theme_color: '#0284c7',
      orientation: 'portrait',
      icons: manifestIcons,
      categories: ['travel', 'lifestyle', 'utilities'],
    };

    const blob = new Blob([JSON.stringify(dynamicManifest)], { type: 'application/manifest+json' });
    const manifestUrl = URL.createObjectURL(blob);
    upsertHeadLink('manifest', manifestUrl);

    return () => {
      URL.revokeObjectURL(manifestUrl);
    };
  }, [property?.name, propertyId, propertyName, propertyDescription, customLogo]);
}
