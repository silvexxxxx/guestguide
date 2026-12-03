import { useState, useEffect, useCallback } from 'react';
import {
  collection,
  doc,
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
import type { Property, HouseRule, LocalPlace, Transaction } from '@/types';

export function useProperty() {
  const { user } = useAuth();
  const [property, setProperty] = useState<Property | null>(null);
  const [houseRules, setHouseRules] = useState<HouseRule[]>([]);
  const [localPlaces, setLocalPlaces] = useState<LocalPlace[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    // 1. CARICAMENTO IMMEDIATO DA CACHE LOCALE (0 ms)
    try {
      const cached = await getOrCreateProperty();
      if (cached) {
        setProperty(cached);
        const rules = await db.houseRules.where('propertyId').equals(cached.id).sortBy('sortOrder');
        setHouseRules(rules);
        const places = await db.localPlaces.where('propertyId').equals(cached.id).sortBy('sortOrder');
        setLocalPlaces(places);
      }
    } catch (cacheErr) {
      console.warn('Avviso lettura cache locale:', cacheErr);
    } finally {
      setLoading(false);
    }

    // 2. SINCRONIZZAZIONE ASINCRONA IN BACKGROUND CON FIRESTORE CLOUD (con timeout 8s)
    if (user && isFirebaseConfigured) {
      try {
        const cloudSyncPromise = async () => {
          const propsQuery = query(
            collection(firestore, 'properties'),
            where('userId', '==', user.uid)
          );
          const propSnap = await getDocs(propsQuery);

          let currentProp: Property | null = null;

          if (!propSnap.empty) {
            const sortedDocs = [...propSnap.docs].sort((a, b) => {
              const aTime = (a.data().createdAt as string) || '';
              const bTime = (b.data().createdAt as string) || '';
              return bTime.localeCompare(aTime);
            });
            const latest = sortedDocs[0];
            currentProp = mapFirestoreToProperty(latest.id, latest.data());
          } else {
            currentProp = await seedInitialPropertyForUser(user.uid);
          }

          if (currentProp) {
            setProperty(currentProp);
            await db.properties.put(currentProp);

            // Carica Regole dalla subcollection
            const rulesQuery = query(
              collection(firestore, 'properties', currentProp.id, 'house_rules'),
              orderBy('sortOrder', 'asc')
            );
            const rulesSnap = await getDocs(rulesQuery);
            const mappedRules: HouseRule[] = rulesSnap.docs.map((d) => {
              const r = d.data();
              return {
                id: d.id,
                propertyId: currentProp!.id,
                icon: (r.icon as string) || 'Shield',
                label: (r.label as HouseRule['label']) || {},
                sortOrder: Number(r.sortOrder ?? 0),
              };
            });
            setHouseRules(mappedRules);
            await db.houseRules.where('propertyId').equals(currentProp.id).delete();
            if (mappedRules.length > 0) {
              await db.houseRules.bulkPut(mappedRules);
            }

            // Carica Luoghi Consigliati dalla subcollection
            const placesQuery = query(
              collection(firestore, 'properties', currentProp.id, 'local_places'),
              orderBy('sortOrder', 'asc')
            );
            const placesSnap = await getDocs(placesQuery);
            const mappedPlaces: LocalPlace[] = placesSnap.docs.map((d) => {
              const p = d.data();
              return {
                id: d.id,
                propertyId: currentProp!.id,
                category: p.category as LocalPlace['category'],
                name: (p.name as string) || '',
                address: (p.address as string) || '',
                description: (p.description as LocalPlace['description']) || {},
                mapsUrl: (p.mapsUrl as string) || '',
                phone: (p.phone as string) || '',
                sortOrder: Number(p.sortOrder ?? 0),
              };
            });
            setLocalPlaces(mappedPlaces);
            await db.localPlaces.where('propertyId').equals(currentProp.id).delete();
            if (mappedPlaces.length > 0) {
              await db.localPlaces.bulkPut(mappedPlaces);
            }
          }
        };

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Cloud sync timeout')), 8000)
        );

        await Promise.race([cloudSyncPromise(), timeoutPromise]);
      } catch (cloudErr) {
        console.warn('Sincronizzazione Firestore in background completata con fallback locale:', cloudErr);
      }
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const saveProperty = useCallback(
    async (updates: Partial<Property>) => {
      if (!property) return;
      const updated = { ...property, ...updates };

      if (user && isFirebaseConfigured) {
        try {
          const payload = buildPropertyUpdatePayload(updates);
          await updateDoc(doc(firestore, 'properties', property.id), payload);
        } catch (err) {
          console.error('Errore salvataggio proprietà su Firestore:', err);
        }
      }

      await db.properties.put(updated);
      setProperty(updated);
    },
    [property, user]
  );

  const addRule = useCallback(
    async (rule: Omit<HouseRule, 'id' | 'propertyId'>) => {
      if (!property) return;
      const newRule: HouseRule = { ...rule, id: crypto.randomUUID(), propertyId: property.id };

      if (user && isFirebaseConfigured) {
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
        try {
          const payload: UpdateData<DocumentData> = { propertyId: property.id };
          if (updates.icon !== undefined) payload.icon = updates.icon;
          if (updates.label !== undefined) payload.label = updates.label;
          if (updates.sortOrder !== undefined) payload.sortOrder = updates.sortOrder;
          await updateDoc(doc(firestore, 'properties', property.id, 'house_rules', id), payload);
        } catch (err) {
          console.error('Errore aggiornamento regola su Firestore:', err);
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
        try {
          await deleteDoc(doc(firestore, 'properties', property.id, 'house_rules', id));
        } catch (err) {
          console.error('Errore cancellazione regola su Firestore:', err);
        }
      }

      await db.houseRules.delete(id);
      setHouseRules((prev) => prev.filter((r) => r.id !== id));
    },
    [property, user]
  );

  const addPlace = useCallback(
    async (place: Omit<LocalPlace, 'id' | 'propertyId'>) => {
      if (!property) return;
      const newPlace: LocalPlace = { ...place, id: crypto.randomUUID(), propertyId: property.id };

      if (user && isFirebaseConfigured) {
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
        }
      }

      await db.localPlaces.add(newPlace);
      setLocalPlaces((prev) => [...prev, newPlace]);
    },
    [property, user]
  );

  const updatePlace = useCallback(
    async (id: string, updates: Partial<LocalPlace>) => {
      if (user && isFirebaseConfigured && property) {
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
        try {
          await deleteDoc(doc(firestore, 'properties', property.id, 'local_places', id));
        } catch (err) {
          console.error('Errore cancellazione luogo su Firestore:', err);
        }
      }

      await db.localPlaces.delete(id);
      setLocalPlaces((prev) => prev.filter((p) => p.id !== id));
    },
    [property, user]
  );

  return {
    property,
    houseRules,
    localPlaces,
    loading,
    saveProperty,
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
      if (!propertyId) return;
      const newTx: Transaction = { ...tx, id: crypto.randomUUID(), propertyId };

      if (user && isFirebaseConfigured) {
        try {
          await setDoc(doc(firestore, 'properties', propertyId, 'transactions', newTx.id), {
            id: newTx.id,
            propertyId,
            date: newTx.date,
            type: newTx.type,
            category: newTx.category,
            description: newTx.description,
            amount: Number(newTx.amount),
            notes: newTx.notes || '',
            createdAt: new Date().toISOString(),
          });
        } catch (err) {
          console.error('Errore inserimento transazione Firestore:', err);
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
        }
      }

      await db.transactions.delete(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    },
    [propertyId, user]
  );

  return { transactions, loading, addTransaction, deleteTransaction, reload: load };
}
