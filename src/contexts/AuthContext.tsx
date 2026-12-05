import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  type User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, Timestamp } from 'firebase/firestore';
import { auth, firestore, isFirebaseConfigured } from '@/lib/firebase';
import {
  TRIAL_DURATION_DAYS,
  evaluateSubscriptionAccess,
  type SubscriptionAccessState,
} from '@/lib/plans';
import type { HostSubscription, LemonSqueezyStatus, PlanTier } from '@/types';

interface AuthContextType {
  user: User | null;
  subscription: HostSubscription | null;
  subscriptionStatus: SubscriptionAccessState;
  isSuperAdmin: boolean;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, hostName?: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshSubscription: () => Promise<HostSubscription | null>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SUPERADMIN_EMAILS = [
  'silveriopintus@gmail.com',
  (import.meta.env.VITE_SUPERADMIN_EMAIL || '').toLowerCase().trim(),
].filter(Boolean);

export const isSuperAdminEmail = (email?: string | null): boolean => {
  if (!email) return false;
  return SUPERADMIN_EMAILS.includes(email.toLowerCase().trim());
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<HostSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchOrCreateSubscription = useCallback(
    async (uid: string, userEmail: string): Promise<HostSubscription | null> => {
      if (!isFirebaseConfigured) return null;
      const isUserOwner = isSuperAdminEmail(userEmail);
      const subRef = doc(firestore, 'host_subscriptions', uid);

      try {
        const snap = await getDoc(subRef);

        if (snap.exists()) {
          const data = snap.data();

          // Se è il SuperAdmin ma sul DB non è ancora marcato superadmin/lifetime, aggiornalo
          if (isUserOwner && (data.role !== 'superadmin' || data.accessType !== 'lifetime')) {
            const now = new Date().toISOString();
            await updateDoc(subRef, {
              role: 'superadmin',
              accessType: 'lifetime',
              planTier: 'lifetime',
              validUntil: null,
              validUntilTs: null,
              maxProperties: 99,
              isActive: true,
              updatedAt: now,
            });
            const superSub: HostSubscription = {
              id: uid,
              userId: uid,
              email: (data.email as string) || userEmail,
              role: 'superadmin',
              accessType: 'lifetime',
              planTier: 'lifetime',
              validUntil: null,
              hasValidUntilTs: true,
              maxProperties: 99,
              isActive: true,
              adminNotes: (data.adminNotes as string) || '',
              createdAt: (data.createdAt as string) || now,
            };
            setSubscription(superSub);
            return superSub;
          }

          const mappedSub: HostSubscription = {
            id: snap.id,
            userId: (data.userId as string) || uid,
            email: (data.email as string) || userEmail,
            role: isUserOwner ? 'superadmin' : (data.role as 'host' | 'superadmin') || 'host',
            accessType: isUserOwner
              ? 'lifetime'
              : (data.accessType as HostSubscription['accessType']) || 'free_trial',
            planTier: isUserOwner
              ? 'lifetime'
              : (data.planTier as PlanTier | undefined),
            validUntil: isUserOwner ? null : (data.validUntil as string | null) ?? null,
            hasValidUntilTs: 'validUntilTs' in data,
            maxProperties: isUserOwner ? 99 : Number(data.maxProperties ?? 1),
            isActive: data.isActive !== false,
            adminNotes: (data.adminNotes as string) || '',
            lsCustomerId: (data.lsCustomerId as string | undefined) || undefined,
            lsSubscriptionId: (data.lsSubscriptionId as string | undefined) || undefined,
            lsVariantId: (data.lsVariantId as string | undefined) || undefined,
            lsStatus: (data.lsStatus as LemonSqueezyStatus | undefined) || undefined,
            createdAt: data.createdAt as string | undefined,
          };
          setSubscription(mappedSub);
          return mappedSub;
        } else {
          const nowMs = Date.now();
          const now = new Date(nowMs).toISOString();
          const trialEndMs = nowMs + TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
          const trialEndIso = new Date(trialEndMs).toISOString();

          const newSubDoc = {
            userId: uid,
            email: userEmail,
            role: isUserOwner ? ('superadmin' as const) : ('host' as const),
            accessType: isUserOwner ? ('lifetime' as const) : ('free_trial' as const),
            planTier: isUserOwner ? ('lifetime' as const) : ('trial' as const),
            validUntil: isUserOwner ? null : trialEndIso,
            validUntilTs: isUserOwner ? null : Timestamp.fromMillis(trialEndMs),
            maxProperties: isUserOwner ? 99 : 1,
            isActive: true,
            adminNotes: '',
            createdAt: now,
            updatedAt: now,
          };

          await setDoc(subRef, newSubDoc);

          const createdSub: HostSubscription = {
            id: uid,
            userId: uid,
            email: userEmail,
            role: newSubDoc.role,
            accessType: newSubDoc.accessType,
            planTier: newSubDoc.planTier,
            validUntil: newSubDoc.validUntil,
            hasValidUntilTs: true,
            maxProperties: newSubDoc.maxProperties,
            isActive: newSubDoc.isActive,
            adminNotes: newSubDoc.adminNotes,
            createdAt: newSubDoc.createdAt,
          };
          setSubscription(createdSub);
          return createdSub;
        }
      } catch (err) {
        console.warn('Errore lettura/creazione sottoscrizione Firestore:', err);
        if (isUserOwner) {
          const fallbackSuper: HostSubscription = {
            id: uid,
            userId: uid,
            email: userEmail,
            role: 'superadmin',
            accessType: 'lifetime',
            planTier: 'lifetime',
            validUntil: null,
            hasValidUntilTs: true,
            maxProperties: 99,
            isActive: true,
          };
          setSubscription(fallbackSuper);
          return fallbackSuper;
        }
        return null;
      }
    },
    []
  );

  const refreshSubscription = useCallback(async () => {
    if (user) {
      return await fetchOrCreateSubscription(user.uid, user.email || '');
    }
    return null;
  }, [user, fetchOrCreateSubscription]);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setIsLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await fetchOrCreateSubscription(firebaseUser.uid, firebaseUser.email || '');
      } else {
        setSubscription(null);
      }
      setIsLoading(false);
    });

    return () => {
      unsubscribe();
    };
  }, [fetchOrCreateSubscription]);

  const signIn = async (email: string, password: string) => {
    if (!isFirebaseConfigured) {
      return { error: new Error('Firebase non è configurato. Controlla il file .env.') };
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error('Errore durante il login.') };
    }
  };

  const signUp = async (email: string, password: string, hostName?: string) => {
    if (!isFirebaseConfigured) {
      return { error: new Error('Firebase non è configurato. Controlla il file .env.') };
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (hostName && hostName.trim()) {
        await updateProfile(cred.user, { displayName: hostName.trim() });
      }
      await fetchOrCreateSubscription(cred.user.uid, cred.user.email || email.trim());
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error('Errore durante la registrazione.') };
    }
  };

  const signOut = async () => {
    if (isFirebaseConfigured) {
      await firebaseSignOut(auth);
    }
    setUser(null);
    setSubscription(null);
  };

  const isSuperAdmin = Boolean(
    isSuperAdminEmail(user?.email) || subscription?.role === 'superadmin'
  );

  const subscriptionStatus = useMemo(
    () => evaluateSubscriptionAccess(subscription, isSuperAdmin),
    [subscription, isSuperAdmin]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        subscription,
        subscriptionStatus,
        isSuperAdmin,
        isLoading,
        signIn,
        signUp,
        signOut,
        refreshSubscription,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve essere utilizzato all'interno di un AuthProvider");
  }
  return context;
};
