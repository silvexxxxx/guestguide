import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBhHddz6sV75h7CpSsqqIDcDt4qo6AuC0g',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'guestguide-home-app.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'guestguide-home-app',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'guestguide-home-app.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '794377766842',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:794377766842:web:e339c72a992b1b6298bf83',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const firestore = getFirestore(firebaseApp);
