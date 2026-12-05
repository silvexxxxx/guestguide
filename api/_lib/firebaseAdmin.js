import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const DEFAULT_PROJECT_ID = 'guestguide-home-app';

function parseServiceAccountFromEnv() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = rawJson.startsWith('{')
        ? JSON.parse(rawJson)
        : JSON.parse(Buffer.from(rawJson, 'base64').toString('utf8'));
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed;
    } catch (err) {
      throw new Error(`FIREBASE_SERVICE_ACCOUNT_JSON non valido: ${err.message}`);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (clientEmail && privateKeyRaw) {
    return {
      projectId:
        process.env.FIREBASE_PROJECT_ID ||
        process.env.VITE_FIREBASE_PROJECT_ID ||
        DEFAULT_PROJECT_ID,
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export function isFirebaseAdminConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.FIREBASE_CLIENT_EMAIL?.trim() && process.env.FIREBASE_PRIVATE_KEY?.trim())
  );
}

function getOrInitAdminApp() {
  const existing = getApps();
  if (existing.length > 0) return existing[0];

  const serviceAccount = parseServiceAccountFromEnv();
  if (!serviceAccount) {
    throw new Error(
      'Firebase Admin non configurato: imposta FIREBASE_SERVICE_ACCOUNT_JSON (oppure FIREBASE_CLIENT_EMAIL e FIREBASE_PRIVATE_KEY) nelle variabili d\'ambiente Vercel.'
    );
  }

  return initializeApp({
    credential: cert(serviceAccount),
    projectId:
      serviceAccount.project_id ||
      serviceAccount.projectId ||
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      DEFAULT_PROJECT_ID,
  });
}

export function getAdminDb() {
  return getFirestore(getOrInitAdminApp());
}

export function getAdminAuth() {
  return getAuth(getOrInitAdminApp());
}

export async function verifyFirebaseBearerToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  if (!match) {
    return null;
  }

  const token = match[1].trim();
  if (!token) return null;

  const decoded = await getAdminAuth().verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: decoded.email || '',
  };
}

export { Timestamp };
