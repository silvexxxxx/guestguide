import {
  doc,
  setDoc,
  writeBatch,
  collection,
  type DocumentData,
  type UpdateData,
} from 'firebase/firestore';
import { firestore, isFirebaseConfigured } from './firebase';
import type { Property, HouseRule, LocalPlace } from '@/types';
import { getDefaultPropertyData, getDefaultRulesData, getDefaultPlacesData } from './demoData';
import { MAX_COVER_PHOTOS } from './imageUtils';

export function mapFirestoreToProperty(id: string, data: Record<string, unknown>): Property {
  const rawCoverPhotos = Array.isArray(data.coverPhotos)
    ? (data.coverPhotos as unknown[])
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, MAX_COVER_PHOTOS)
    : [];

  return {
    id,
    userId: (data.userId as string) || undefined,
    slug: (data.slug as string) || undefined,
    name: (data.name as string) || 'La Mia Casa Vacanze',
    description: (data.description as string) || '',
    hostName: (data.hostName as string) || '',
    hostPhone: (data.hostPhone as string) || '',
    hostPhotoUrl: (data.hostPhotoUrl as string) || '',
    logoUrl: (data.logoUrl as string) || '',
    coverPhotos: rawCoverPhotos,
    wifiName: (data.wifiName as string) || '',
    wifiPassword: (data.wifiPassword as string) || '',
    checkinTime: (data.checkinTime as string) || '15:00',
    checkoutTime: (data.checkoutTime as string) || '10:00',
    checkinInstructions: (data.checkinInstructions as Property['checkinInstructions']) || {},
    checkoutInstructions: (data.checkoutInstructions as Property['checkoutInstructions']) || {},
    welcomeText: (data.welcomeText as Property['welcomeText']) || {},
    address: (data.address as string) || '',
    city: (data.city as string) || '',
    adminPin: (data.adminPin as string) || '1234',
    isPublic: typeof data.isPublic === 'boolean' ? data.isPublic : true,
  };
}

export function buildPropertyUpdatePayload(prop: Partial<Property>): UpdateData<DocumentData> {
  const payload: UpdateData<DocumentData> = {};
  if (prop.name !== undefined) payload.name = prop.name.trim();
  if (prop.description !== undefined) payload.description = prop.description;
  if (prop.hostName !== undefined) payload.hostName = prop.hostName;
  if (prop.hostPhone !== undefined) payload.hostPhone = prop.hostPhone;
  if (prop.hostPhotoUrl !== undefined) payload.hostPhotoUrl = prop.hostPhotoUrl.trim();
  if (prop.logoUrl !== undefined) payload.logoUrl = prop.logoUrl.trim();
  if (prop.coverPhotos !== undefined) {
    payload.coverPhotos = prop.coverPhotos
      .map((u) => u.trim())
      .filter((u) => u.length > 0)
      .slice(0, MAX_COVER_PHOTOS);
  }
  if (prop.wifiName !== undefined) payload.wifiName = prop.wifiName;
  if (prop.wifiPassword !== undefined) payload.wifiPassword = prop.wifiPassword;
  if (prop.checkinTime !== undefined) payload.checkinTime = prop.checkinTime;
  if (prop.checkoutTime !== undefined) payload.checkoutTime = prop.checkoutTime;
  if (prop.checkinInstructions !== undefined) payload.checkinInstructions = prop.checkinInstructions;
  if (prop.checkoutInstructions !== undefined) payload.checkoutInstructions = prop.checkoutInstructions;
  if (prop.welcomeText !== undefined) payload.welcomeText = prop.welcomeText;
  if (prop.address !== undefined) payload.address = prop.address;
  if (prop.city !== undefined) payload.city = prop.city;
  if (prop.adminPin !== undefined) payload.adminPin = prop.adminPin;
  if (prop.isPublic !== undefined) payload.isPublic = prop.isPublic;
  payload.updatedAt = new Date().toISOString();
  return payload;
}

export function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return `${base}-${Math.random().toString(36).substring(2, 7)}`;
}

// Inizializza una nuova proprietà su Firestore per un Host
export async function seedInitialPropertyForUser(
  userId: string,
  customName?: string
): Promise<Property | null> {
  if (!isFirebaseConfigured) return null;

  try {
    const propertyId = crypto.randomUUID();
    const defaultData = getDefaultPropertyData(propertyId);
    const finalName = customName?.trim() || defaultData.name;
    const slug = generateSlug(finalName);
    const now = new Date().toISOString();

    const propertyDoc = {
      id: propertyId,
      userId,
      slug,
      name: finalName,
      description: defaultData.description,
      hostName: defaultData.hostName,
      hostPhone: defaultData.hostPhone,
      hostPhotoUrl: defaultData.hostPhotoUrl,
      logoUrl: defaultData.logoUrl || '',
      coverPhotos: [],
      wifiName: defaultData.wifiName,
      wifiPassword: defaultData.wifiPassword,
      checkinTime: defaultData.checkinTime,
      checkoutTime: defaultData.checkoutTime,
      checkinInstructions: defaultData.checkinInstructions,
      checkoutInstructions: defaultData.checkoutInstructions,
      welcomeText: defaultData.welcomeText,
      address: defaultData.address,
      city: defaultData.city,
      adminPin: defaultData.adminPin || '1234',
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    };

    // 1. Crea prima il documento genitore così le Security Rules delle subcollection lo trovano subito
    await setDoc(doc(firestore, 'properties', propertyId), propertyDoc);

    // 2. Popola regole e luoghi consigliati in un batch atomico
    const batch = writeBatch(firestore);

    const defaultRules = getDefaultRulesData(propertyId);
    defaultRules.forEach((rule: HouseRule, idx: number) => {
      const ruleId = crypto.randomUUID();
      const ruleRef = doc(collection(firestore, 'properties', propertyId, 'house_rules'), ruleId);
      batch.set(ruleRef, {
        id: ruleId,
        propertyId,
        icon: rule.icon,
        label: rule.label,
        sortOrder: idx,
      });
    });

    const defaultPlaces = getDefaultPlacesData(propertyId);
    defaultPlaces.forEach((place: LocalPlace, idx: number) => {
      const placeId = crypto.randomUUID();
      const placeRef = doc(collection(firestore, 'properties', propertyId, 'local_places'), placeId);
      batch.set(placeRef, {
        id: placeId,
        propertyId,
        category: place.category,
        name: place.name,
        address: place.address,
        description: place.description,
        mapsUrl: place.mapsUrl,
        phone: place.phone,
        sortOrder: idx,
      });
    });

    await batch.commit();

    return mapFirestoreToProperty(propertyId, propertyDoc);
  } catch (err) {
    console.error('Eccezione durante seed proprietà Firestore:', err);
    throw err;
  }
}
