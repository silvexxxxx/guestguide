import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  type DocumentData,
  type UpdateData,
} from 'firebase/firestore';
import { db, getOrCreateProperty } from '@/lib/db';
import { firestore, isFirebaseConfigured } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import {
  mapFirestoreToProperty,
  buildPropertyUpdatePayload,
  seedInitialPropertyForUser,
} from '@/lib/firebaseService';
import {
  HOST_PHOTO_MAX_LENGTH,
  LOGO_MAX_LENGTH,
  COVER_PHOTO_MAX_LENGTH,
  MAX_COVER_PHOTOS,
  isValidHttpUrl,
  isValidImageValue,
} from '@/lib/imageUtils';
import type { Property, HouseRule, LocalPlace, Transaction } from '@/types';

function formatFirestoreError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message : '';

  if (code.includes('permission-denied') || msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
    return 'Salvataggio rifiutato dal server (permessi o formato dati non valido). Verifica di aver effettuato l\'accesso e che foto/link siano validi.';
  }
  if (code.includes('not-found') || msg.includes('No document to update')) {
    return 'Proprietà non ancora sincronizzata sul cloud. Ricarica la pagina e riprova.';
  }
  if (code.includes('unavailable') || msg.includes('offline') || msg.includes('network')) {
    return 'Connessione al cloud non disponibile. Controlla Internet e riprova.';
  }
  if (code.includes('resource-exhausted') || code.includes('invalid-argument') || msg.includes('exceeds the maximum')) {
    return 'I dati o le foto superano la dimensione massima consentita. Prova a rimuovere una foto o usarne una più leggera.';
  }
  return msg || 'Errore imprevisto durante il salvataggio sul cloud. Riprova.';
}

async function fetchSubcollections(propertyId: string): Promise<{
  rules: HouseRule[];
  places: LocalPlace[];
}> {
  const rulesQuery = query(
    collection(firestore, 'properties', propertyId, 'house_rules'),
    orderBy('sortOrder', 'asc')
  );
  const rulesSnap = await getDocs(rulesQuery);
  const rules: HouseRule[] = rulesSnap.docs.map((d) => {
    const r = d.data();
    return {
      id: d.id,
      propertyId,
      icon: (r.icon as string) || 'Shield',
      label: (r.label as HouseRule['label']) || {},
      sortOrder: Number(r.sortOrder ?? 0),
    };
  });

  const placesQuery = query(
    collection(firestore, 'properties', propertyId, 'local_places'),
    orderBy('sortOrder', 'asc')
  );
  const placesSnap = await getDocs(placesQuery);
  const places: LocalPlace[] = placesSnap.docs.map((d) => {
    const p = d.data();
    return {
      id: d.id,
      propertyId,
      category: p.category as LocalPlace['category'],
      name: (p.name as string) || '',
      address: (p.address as string) || '',
      description: (p.description as LocalPlace['description']) || {},
      mapsUrl: (p.mapsUrl as string) || '',
      phone: (p.phone as string) || '',
      sortOrder: Number(p.sortOrder ?? 0),
    };
  });

  return { rules, places };
}

export function useProperty() {
  const { user, subscription, subscriptionStatus, isSuperAdmin, isLoading: authLoading } = useAuth();
  const [properties, setProperties] = useState<Property[]>([]);
  const [property, setProperty] = useState<Property | null>(null);
  const [houseRules, setHouseRules] = useState<HouseRule[]>([]);
  const [localPlaces, setLocalPlaces] = useState<LocalPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isPublicGuestView, setIsPublicGuestView] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const publicPropertyId = params.get('p')?.trim() || null;
    const publicSlug = params.get('guide')?.trim() || null;

    // 1. MODALITÀ LINK PUBBLICO OSPITE (/?p=<propertyId> o /?guide=<slug>)
    if ((publicPropertyId || publicSlug) && isFirebaseConfigured) {
      setCloudSyncing(true);
      setSyncError(null);
      try {
        let publicProp: Property | null = null;

        if (publicPropertyId) {
          const snap = await getDoc(doc(firestore, 'properties', publicPropertyId));
          if (snap.exists()) {
            const data = snap.data();
            if (data.isPublic === true || (user && data.userId === user.uid)) {
              publicProp = mapFirestoreToProperty(snap.id, data);
            }
          }
        } else if (publicSlug) {
          const slugQuery = query(
            collection(firestore, 'properties'),
            where('slug', '==', publicSlug),
            where('isPublic', '==', true)
          );
          const slugSnap = await getDocs(slugQuery);
          if (!slugSnap.empty) {
            const first = slugSnap.docs[0];
            publicProp = mapFirestoreToProperty(first.id, first.data());
          }
        }

        if (publicProp) {
          const { rules, places } = await fetchSubcollections(publicProp.id);
          setProperty(publicProp);
          setHouseRules(rules);
          setLocalPlaces(places);
          setIsPublicGuestView(!user || publicProp.userId !== user.uid);
          setLoading(false);
          setCloudSyncing(false);
          return;
        }
      } catch (pubErr) {
        console.warn('Errore caricamento guida pubblica da Firestore:', pubErr);
      }
    }

    setIsPublicGuestView(false);

    // 2. CARICAMENTO RAPIDO DA CACHE LOCALE (per mostrare subito la UI mentre Auth/Cloud risolvono)
    try {
      const cached = await getOrCreateProperty();
      if (cached) {
        setProperty((prev) => prev ?? cached);
        const rules = await db.houseRules.where('propertyId').equals(cached.id).sortBy('sortOrder');
        setHouseRules((prev) => (prev.length > 0 ? prev : rules));
        const places = await db.localPlaces.where('propertyId').equals(cached.id).sortBy('sortOrder');
        setLocalPlaces((prev) => (prev.length > 0 ? prev : places));
      }
    } catch (cacheErr) {
      console.warn('Avviso lettura cache locale:', cacheErr);
    } finally {
      setLoading(false);
    }

    // Attendi che Firebase Auth termini il controllo sessione prima di decidere se sincronizzare dal cloud
    if (authLoading) {
      setCloudSyncing(true);
      return;
    }

    // 3. SINCRONIZZAZIONE CLOUD FIRESTORE PER L'HOST AUTENTICATO
    if (user && isFirebaseConfigured) {
      setCloudSyncing(true);
      setSyncError(null);
      try {
        const cloudSyncPromise = async () => {
          const propsQuery = query(
            collection(firestore, 'properties'),
            where('userId', '==', user.uid)
          );
          const propSnap = await getDocs(propsQuery);

          let allUserProps: Property[] = [];
          let currentProp: Property | null = null;

          if (!propSnap.empty) {
            const sortedDocs = [...propSnap.docs].sort((a, b) => {
              const aTime = (a.data().createdAt as string) || '';
              const bTime = (b.data().createdAt as string) || '';
              return bTime.localeCompare(aTime);
            });
            allUserProps = sortedDocs.map((d) => mapFirestoreToProperty(d.id, d.data()));
            const savedActiveId = (() => {
              try {
                return localStorage.getItem(`gg_active_property_${user.uid}`);
              } catch {
                return null;
              }
            })();
            currentProp =
              (savedActiveId && allUserProps.find((p) => p.id === savedActiveId)) ||
              allUserProps[0];
          } else if (subscriptionStatus.hasAdminAccess || isSuperAdmin) {
            const created = await seedInitialPropertyForUser(user.uid);
            if (created) {
              allUserProps = [created];
              currentProp = created;
            }
          }

          setProperties(allUserProps);

          if (!currentProp) {
            if (!subscriptionStatus.hasAdminAccess && !isSuperAdmin) {
              return;
            }
            throw new Error('Impossibile creare o caricare la proprietà sul cloud.');
          }

          // Sostituisci completamente la cache locale per evitare duplicati tra UUID demo e UUID cloud
          await db.properties.clear();
          await db.properties.put(currentProp);
          setProperty(currentProp);

          const { rules: mappedRules, places: mappedPlaces } = await fetchSubcollections(currentProp.id);

          setHouseRules(mappedRules);
          await db.houseRules.clear();
          if (mappedRules.length > 0) {
            await db.houseRules.bulkPut(mappedRules);
          }

          setLocalPlaces(mappedPlaces);
          await db.localPlaces.clear();
          if (mappedPlaces.length > 0) {
            await db.localPlaces.bulkPut(mappedPlaces);
          }
        };

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Timeout sincronizzazione cloud (12s). Controlla la connessione Internet.')), 12000)
        );

        await Promise.race([cloudSyncPromise(), timeoutPromise]);
      } catch (cloudErr) {
        console.error('Errore sincronizzazione Firestore:', cloudErr);
        setSyncError(formatFirestoreError(cloudErr));
      } finally {
        setCloudSyncing(false);
      }
    } else {
      setProperties([]);
      setCloudSyncing(false);
      setSyncError(null);
    }
  }, [user, authLoading, subscriptionStatus.hasAdminAccess, isSuperAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const saveProperty = useCallback(
    async (updates: Partial<Property>) => {
      if (!property) {
        throw new Error('Nessuna proprietà caricata.');
      }

      // Non permettere mai a form/updates di sovrascrivere campi immutabili (id, userId, slug)
      const safeUpdates: Partial<Property> = { ...updates };
      delete safeUpdates.id;
      delete safeUpdates.userId;
      delete safeUpdates.slug;

      const nextName = (safeUpdates.name !== undefined ? safeUpdates.name : property.name).trim();
      if (!nextName) {
        throw new Error('Il Nome Proprietà è obbligatorio.');
      }

      const nextHostPhotoUrl = (
        safeUpdates.hostPhotoUrl !== undefined ? safeUpdates.hostPhotoUrl : property.hostPhotoUrl
      ).trim();

      if (!isValidImageValue(nextHostPhotoUrl, HOST_PHOTO_MAX_LENGTH, true)) {
        throw new Error(
          'La Foto Host non è valida: scegli una foto dal telefono oppure incolla un link che inizi con https:// (oppure lascia vuoto).'
        );
      }

      const nextLogoUrl = (
        safeUpdates.logoUrl !== undefined ? safeUpdates.logoUrl : property.logoUrl || ''
      ).trim();

      if (!isValidImageValue(nextLogoUrl, LOGO_MAX_LENGTH, true)) {
        throw new Error(
          'Il Logo non è valido o è troppo pesante: carica un\'immagine con il pulsante "Carica Logo" oppure incolla un link https:// valido.'
        );
      }

      let nextCoverPhotos = property.coverPhotos ?? [];
      if (safeUpdates.coverPhotos !== undefined) {
        nextCoverPhotos = safeUpdates.coverPhotos
          .map((u) => u.trim())
          .filter((u) => u.length > 0)
          .slice(0, MAX_COVER_PHOTOS);

        for (const photo of nextCoverPhotos) {
          if (!isValidImageValue(photo, COVER_PHOTO_MAX_LENGTH, false)) {
            throw new Error('Una delle foto della struttura non è valida o è troppo pesante. Riprova a caricarla.');
          }
        }
      }

      const normalizedUpdates: Partial<Property> = {
        ...safeUpdates,
        name: nextName,
        hostPhotoUrl: nextHostPhotoUrl,
        ...(safeUpdates.logoUrl !== undefined ? { logoUrl: nextLogoUrl } : {}),
        ...(safeUpdates.coverPhotos !== undefined ? { coverPhotos: nextCoverPhotos } : {}),
      };

      const updated: Property = { ...property, ...normalizedUpdates };

      if (user && isFirebaseConfigured) {
        if (property.userId !== user.uid) {
          throw new Error(
            'Sincronizzazione cloud non completata. Clicca su "Ricarica dal Cloud" o aggiorna la pagina prima di salvare.'
          );
        }

        try {
          const payload = buildPropertyUpdatePayload(normalizedUpdates);
          await updateDoc(doc(firestore, 'properties', property.id), payload);
        } catch (err) {
          console.error('Errore salvataggio proprietà su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.properties.put(updated);
      setProperty(updated);
      setProperties((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setSyncError(null);
    },
    [property, user]
  );

  const selectProperty = useCallback(
    async (propertyId: string) => {
      const target = properties.find((p) => p.id === propertyId);
      if (!target || target.id === property?.id) return;

      setCloudSyncing(true);
      setSyncError(null);
      try {
        if (user) {
          try {
            localStorage.setItem(`gg_active_property_${user.uid}`, target.id);
          } catch {
            // ignore storage errors
          }
        }
        await db.properties.clear();
        await db.properties.put(target);
        setProperty(target);

        if (user && isFirebaseConfigured) {
          const { rules: mappedRules, places: mappedPlaces } = await fetchSubcollections(target.id);
          setHouseRules(mappedRules);
          await db.houseRules.clear();
          if (mappedRules.length > 0) await db.houseRules.bulkPut(mappedRules);

          setLocalPlaces(mappedPlaces);
          await db.localPlaces.clear();
          if (mappedPlaces.length > 0) await db.localPlaces.bulkPut(mappedPlaces);
        }
      } catch (err) {
        console.error('Errore cambio struttura:', err);
        setSyncError(formatFirestoreError(err));
      } finally {
        setCloudSyncing(false);
      }
    },
    [properties, property?.id, user]
  );

  const createProperty = useCallback(
    async (customName?: string) => {
      if (!user || !isFirebaseConfigured) {
        throw new Error('Accedi con il tuo account cloud per creare nuove strutture.');
      }

      const maxAllowed = isSuperAdmin ? 99 : subscription?.maxProperties ?? 1;
      if (properties.length >= maxAllowed) {
        throw new Error(
          `Hai raggiunto il limite massimo di ${maxAllowed} ${
            maxAllowed === 1 ? 'struttura' : 'strutture'
          } del tuo piano attuale. Passa a un piano superiore per aggiungerne altre.`
        );
      }

      setCloudSyncing(true);
      setSyncError(null);
      try {
        const created = await seedInitialPropertyForUser(user.uid, customName);
        if (!created) {
          throw new Error('Impossibile creare la nuova struttura su Firestore.');
        }

        try {
          localStorage.setItem(`gg_active_property_${user.uid}`, created.id);
        } catch {
          // ignore
        }

        setProperties((prev) => [created, ...prev]);
        await db.properties.clear();
        await db.properties.put(created);
        setProperty(created);

        const { rules: mappedRules, places: mappedPlaces } = await fetchSubcollections(created.id);
        setHouseRules(mappedRules);
        await db.houseRules.clear();
        if (mappedRules.length > 0) await db.houseRules.bulkPut(mappedRules);

        setLocalPlaces(mappedPlaces);
        await db.localPlaces.clear();
        if (mappedPlaces.length > 0) await db.localPlaces.bulkPut(mappedPlaces);

        return created;
      } catch (err) {
        const formatted = formatFirestoreError(err);
        setSyncError(formatted);
        throw new Error(formatted);
      } finally {
        setCloudSyncing(false);
      }
    },
    [user, isSuperAdmin, subscription?.maxProperties, properties.length]
  );

  const addRule = useCallback(
    async (rule: Omit<HouseRule, 'id' | 'propertyId'>) => {
      if (!property) throw new Error('Nessuna proprietà caricata.');
      const newRule: HouseRule = { ...rule, id: crypto.randomUUID(), propertyId: property.id };

      if (user && isFirebaseConfigured) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata. Riprova tra un attimo.');
        }
        try {
          await setDoc(doc(firestore, 'properties', property.id, 'house_rules', newRule.id), {
            id: newRule.id,
            propertyId: property.id,
            icon: newRule.icon,
            label: newRule.label,
            sortOrder: newRule.sortOrder,
          });
        } catch (err) {
          console.error('Errore inserimento regola su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.houseRules.add(newRule);
      setHouseRules((prev) => [...prev, newRule].sort((a, b) => a.sortOrder - b.sortOrder));
    },
    [property, user]
  );

  const updateRule = useCallback(
    async (id: string, updates: Partial<HouseRule>) => {
      if (user && isFirebaseConfigured && property) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata.');
        }
        try {
          const payload: UpdateData<DocumentData> = { propertyId: property.id };
          if (updates.icon !== undefined) payload.icon = updates.icon;
          if (updates.label !== undefined) payload.label = updates.label;
          if (updates.sortOrder !== undefined) payload.sortOrder = updates.sortOrder;
          await updateDoc(doc(firestore, 'properties', property.id, 'house_rules', id), payload);
        } catch (err) {
          console.error('Errore aggiornamento regola su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.houseRules.update(id, updates);
      setHouseRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...updates } : r)));
    },
    [property, user]
  );

  const deleteRule = useCallback(
    async (id: string) => {
      if (user && isFirebaseConfigured && property) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata.');
        }
        try {
          await deleteDoc(doc(firestore, 'properties', property.id, 'house_rules', id));
        } catch (err) {
          console.error('Errore cancellazione regola su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.houseRules.delete(id);
      setHouseRules((prev) => prev.filter((r) => r.id !== id));
    },
    [property, user]
  );

  const addPlace = useCallback(
    async (place: Omit<LocalPlace, 'id' | 'propertyId'>) => {
      if (!property) throw new Error('Nessuna proprietà caricata.');

      const trimmedMapsUrl = (place.mapsUrl || '').trim();
      if (trimmedMapsUrl && !isValidHttpUrl(trimmedMapsUrl)) {
        throw new Error('Il link Google Maps deve iniziare con https:// oppure essere lasciato vuoto.');
      }

      const newPlace: LocalPlace = {
        ...place,
        name: place.name.trim(),
        mapsUrl: trimmedMapsUrl,
        id: crypto.randomUUID(),
        propertyId: property.id,
      };

      if (user && isFirebaseConfigured) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata. Riprova tra un attimo.');
        }
        try {
          await setDoc(doc(firestore, 'properties', property.id, 'local_places', newPlace.id), {
            id: newPlace.id,
            propertyId: property.id,
            category: newPlace.category,
            name: newPlace.name,
            address: newPlace.address,
            description: newPlace.description,
            mapsUrl: newPlace.mapsUrl,
            phone: newPlace.phone,
            sortOrder: newPlace.sortOrder,
          });
        } catch (err) {
          console.error('Errore inserimento luogo su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.localPlaces.add(newPlace);
      setLocalPlaces((prev) => [...prev, newPlace]);
    },
    [property, user]
  );

  const updatePlace = useCallback(
    async (id: string, updates: Partial<LocalPlace>) => {
      if (updates.mapsUrl !== undefined) {
        const trimmed = updates.mapsUrl.trim();
        if (trimmed && !isValidHttpUrl(trimmed)) {
          throw new Error('Il link Google Maps deve iniziare con https:// oppure essere lasciato vuoto.');
        }
        updates = { ...updates, mapsUrl: trimmed };
      }

      if (user && isFirebaseConfigured && property) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata.');
        }
        try {
          const payload: UpdateData<DocumentData> = { propertyId: property.id };
          if (updates.category !== undefined) payload.category = updates.category;
          if (updates.name !== undefined) payload.name = updates.name;
          if (updates.address !== undefined) payload.address = updates.address;
          if (updates.description !== undefined) payload.description = updates.description;
          if (updates.mapsUrl !== undefined) payload.mapsUrl = updates.mapsUrl;
          if (updates.phone !== undefined) payload.phone = updates.phone;
          if (updates.sortOrder !== undefined) payload.sortOrder = updates.sortOrder;
          await updateDoc(doc(firestore, 'properties', property.id, 'local_places', id), payload);
        } catch (err) {
          console.error('Errore aggiornamento luogo su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.localPlaces.update(id, updates);
      setLocalPlaces((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
    },
    [property, user]
  );

  const deletePlace = useCallback(
    async (id: string) => {
      if (user && isFirebaseConfigured && property) {
        if (property.userId !== user.uid) {
          throw new Error('Sincronizzazione cloud non ancora completata.');
        }
        try {
          await deleteDoc(doc(firestore, 'properties', property.id, 'local_places', id));
        } catch (err) {
          console.error('Errore cancellazione luogo su Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.localPlaces.delete(id);
      setLocalPlaces((prev) => prev.filter((p) => p.id !== id));
    },
    [property, user]
  );

  return {
    property,
    properties,
    houseRules,
    localPlaces,
    loading,
    cloudSyncing,
    syncError,
    isPublicGuestView,
    saveProperty,
    selectProperty,
    createProperty,
    addRule,
    updateRule,
    deleteRule,
    addPlace,
    updatePlace,
    deletePlace,
    reload: load,
  };
}

export function useTransactions(propertyId: string | undefined) {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!propertyId) return;

    try {
      const txs = await db.transactions.where('propertyId').equals(propertyId).reverse().sortBy('date');
      setTransactions(txs);
    } catch (e) {
      console.warn('Errore lettura transazioni locali:', e);
    } finally {
      setLoading(false);
    }

    if (user && isFirebaseConfigured) {
      try {
        const txQuery = query(
          collection(firestore, 'properties', propertyId, 'transactions'),
          orderBy('date', 'desc')
        );
        const snap = await getDocs(txQuery);
        const mapped: Transaction[] = snap.docs.map((d) => {
          const t = d.data();
          return {
            id: d.id,
            propertyId,
            date: (t.date as string) || '',
            type: t.type as Transaction['type'],
            category: (t.category as string) || '',
            description: (t.description as string) || '',
            amount: Number(t.amount ?? 0),
            notes: (t.notes as string) || '',
          };
        });
        setTransactions(mapped);
        await db.transactions.where('propertyId').equals(propertyId).delete();
        if (mapped.length > 0) {
          await db.transactions.bulkPut(mapped);
        }
      } catch (err) {
        console.warn('Errore transazioni Firestore:', err);
      }
    }
  }, [propertyId, user]);

  useEffect(() => {
    load();
  }, [load]);

  const addTransaction = useCallback(
    async (tx: Omit<Transaction, 'id' | 'propertyId'>) => {
      if (!propertyId) throw new Error('Nessuna proprietà selezionata.');
      const newTx: Transaction = { ...tx, id: crypto.randomUUID(), propertyId };

      if (user && isFirebaseConfigured) {
        try {
          await setDoc(doc(firestore, 'properties', propertyId, 'transactions', newTx.id), {
            id: newTx.id,
            propertyId,
            date: newTx.date,
            type: newTx.type,
            category: newTx.category,
            description: newTx.description.trim(),
            amount: Number(newTx.amount),
            notes: newTx.notes || '',
            createdAt: new Date().toISOString(),
          });
        } catch (err) {
          console.error('Errore inserimento transazione Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.transactions.add(newTx);
      setTransactions((prev) => [newTx, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
    },
    [propertyId, user]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      if (user && isFirebaseConfigured && propertyId) {
        try {
          await deleteDoc(doc(firestore, 'properties', propertyId, 'transactions', id));
        } catch (err) {
          console.error('Errore eliminazione transazione Firestore:', err);
          throw new Error(formatFirestoreError(err));
        }
      }

      await db.transactions.delete(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [propertyId, user]
  );

  return { transactions, loading, addTransaction, deleteTransaction, reload: load };
}
