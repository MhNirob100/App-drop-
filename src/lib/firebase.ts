import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  initializeFirestore,
  memoryLocalCache,
  setLogLevel,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import appletFirebaseConfig from '../../firebase-applet-config.json';
import type { QuotaStatus } from '../types';

const QUOTA_STORAGE_KEY = 'appdrop_firestore_quota_state_v1';

// SHA-256 hash of the authorized portal account email so the email itself is never exposed in client code or UI.
const AUTHORIZED_EMAIL_SHA256 =
  '4429561186ef574d40d4dcdc024e39f46bb146fd92de123566077cb59cd2f988';

const PLACEHOLDER_TOKENS = new Set([
  '',
  'YOUR_PROJECT_ID',
  'YOUR_FIREBASE_API_KEY',
  'YOUR_FIREBASE_APP_ID',
  'YOUR_MESSAGING_SENDER_ID',
  'YOUR_PROJECT_ID.firebaseapp.com',
  'YOUR_PROJECT_ID.firebasestorage.app',
]);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

function readEnv(key: string): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  if (metaEnv?.[key]) return String(metaEnv[key]);
  if (typeof process !== 'undefined' && process.env?.[key]) {
    return String(process.env[key]);
  }
  return '';
}

export const firebaseConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY') || appletFirebaseConfig.apiKey || '',
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') || appletFirebaseConfig.authDomain || '',
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID') || appletFirebaseConfig.projectId || '',
  storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET') || appletFirebaseConfig.storageBucket || '',
  messagingSenderId:
    readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || appletFirebaseConfig.messagingSenderId || '',
  appId: readEnv('VITE_FIREBASE_APP_ID') || appletFirebaseConfig.appId || '',
  firestoreDatabaseId:
    readEnv('VITE_FIREBASE_FIRESTORE_DATABASE_ID') ||
    appletFirebaseConfig.firestoreDatabaseId ||
    '(default)',
};

export const isFirebaseConfigured =
  !PLACEHOLDER_TOKENS.has(firebaseConfig.apiKey) &&
  !PLACEHOLDER_TOKENS.has(firebaseConfig.projectId) &&
  !PLACEHOLDER_TOKENS.has(firebaseConfig.appId);

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies whether the signed-in email matches the authorized portal account hash.
 * Authoritative enforcement is performed server-side by firestore.rules.
 */
export async function verifyAuthorizedAdminEmail(candidateEmail?: string | null): Promise<boolean> {
  if (!candidateEmail) return false;
  const normalized = candidateEmail.trim().toLowerCase();
  if (!normalized) return false;

  const envOverride = readEnv('VITE_ADMIN_EMAIL');
  if (envOverride) {
    const allowed = envOverride
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.includes(normalized)) return true;
  }

  try {
    const candidateHash = await sha256Hex(normalized);
    return candidateHash === AUTHORIZED_EMAIL_SHA256;
  } catch {
    return false;
  }
}

export function getPacificDayKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

let quotaState: QuotaStatus = {
  exceeded: false,
  dayKey: null,
  metric: null,
  message: null,
  lastOccurredAt: null,
};

function hydrateQuotaState(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as QuotaStatus;
    if (parsed.exceeded && parsed.dayKey === getPacificDayKey()) {
      quotaState = parsed;
    } else if (parsed.dayKey && parsed.dayKey !== getPacificDayKey()) {
      window.localStorage.removeItem(QUOTA_STORAGE_KEY);
    }
  } catch {
    // Ignore storage read errors
  }
}

hydrateQuotaState();

const quotaListeners = new Set<(status: QuotaStatus) => void>();

export function getQuotaStatus(): QuotaStatus {
  return { ...quotaState };
}

export function subscribeQuotaStatus(listener: (status: QuotaStatus) => void): () => void {
  quotaListeners.add(listener);
  listener(getQuotaStatus());
  return () => {
    quotaListeners.delete(listener);
  };
}

function notifyQuotaListeners(): void {
  const snapshot = getQuotaStatus();
  quotaListeners.forEach((fn) => fn(snapshot));
}

export function applyRemoteQuotaState(remote?: QuotaStatus | null): void {
  if (!remote) return;
  if (remote.exceeded && remote.dayKey === getPacificDayKey()) {
    quotaState = remote;
    try {
      window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(remote));
    } catch {
      // Ignore
    }
    notifyQuotaListeners();
  }
}

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let firebaseStorage: FirebaseStorage | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (isFirebaseConfigured && typeof window !== 'undefined') {
  try {
    setLogLevel('silent');
    firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    firestoreDb = initializeFirestore(
      firebaseApp,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
    if (firebaseConfig.storageBucket && !PLACEHOLDER_TOKENS.has(firebaseConfig.storageBucket)) {
      firebaseStorage = getStorage(firebaseApp);
    }
    if (quotaState.exceeded) {
      void disableNetwork(firestoreDb).catch(() => {});
    }
  } catch {
    firebaseApp = null;
    firebaseAuth = null;
    firestoreDb = null;
    firebaseStorage = null;
  }
}

export { firebaseApp, firebaseAuth, firestoreDb, firebaseStorage, googleProvider };

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth?.currentUser?.uid ?? null,
      email: firebaseAuth?.currentUser?.email ?? null,
      emailVerified: firebaseAuth?.currentUser?.emailVerified ?? null,
      isAnonymous: firebaseAuth?.currentUser?.isAnonymous ?? null,
      tenantId: firebaseAuth?.currentUser?.tenantId ?? null,
      providerInfo:
        firebaseAuth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

async function testConnection(): Promise<void> {
  if (!firestoreDb || !isFirebaseConfigured || quotaState.exceeded) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    const code = String((error as { code?: string })?.code ?? '').toLowerCase();
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();
    // Transient network drops or unavailable preview connections are not config errors.
    if (
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      msg.includes('the client is offline') ||
      msg.includes('network')
    ) {
      return;
    }
    if (code === 'invalid-argument' || code === 'not-found') {
      console.warn('Firestore connection check warning:', error);
    }
  }
}

if (typeof window !== 'undefined' && isFirebaseConfigured) {
  setTimeout(() => {
    void testConnection();
  }, 1500);
}

export function shouldAttemptFirestoreWrite(): boolean {
  if (!isFirebaseConfigured || !firestoreDb) return false;
  if (!firebaseAuth?.currentUser) return false;
  if (quotaState.exceeded && quotaState.dayKey === getPacificDayKey()) return false;
  return true;
}

export function isQuotaError(err: unknown): boolean {
  const msg = String((err as { message?: string; code?: string })?.message ?? err ?? '').toLowerCase();
  const code = String((err as { code?: string })?.code ?? '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('quota') ||
    msg.includes('resource-exhausted') ||
    msg.includes('deadline-exceeded')
  );
}

export function markQuotaExceeded(err: unknown, contextLabel = 'write', apiBasePath = ''): void {
  const message =
    err instanceof Error ? err.message : String(err ?? 'Firestore quota limit reached');
  quotaState = {
    exceeded: true,
    dayKey: getPacificDayKey(),
    metric: contextLabel,
    message,
    lastOccurredAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(quotaState));
    }
  } catch {
    // Ignore
  }
  if (firestoreDb) {
    void disableNetwork(firestoreDb).catch(() => {});
  }
  if (typeof fetch !== 'undefined') {
    void fetch(`${apiBasePath.replace(/\/$/, '')}/api/catalog/quota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quotaState),
    }).catch(() => {});
  }
  notifyQuotaListeners();
}

export async function clearQuotaExceededAndReconnect(apiBasePath = ''): Promise<boolean> {
  quotaState = {
    exceeded: false,
    dayKey: null,
    metric: null,
    message: null,
    lastOccurredAt: null,
  };
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(QUOTA_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  if (typeof fetch !== 'undefined') {
    void fetch(`${apiBasePath.replace(/\/$/, '')}/api/catalog/quota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quotaState),
    }).catch(() => {});
  }
  notifyQuotaListeners();
  if (!firestoreDb || !isFirebaseConfigured) return false;
  try {
    await enableNetwork(firestoreDb);
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return true;
  } catch {
    return false;
  }
}

export async function runFirestoreWriteWithTimeout<T>(
  op: Promise<T>,
  timeoutMs = 3500,
  contextLabel = 'firestore_write'
): Promise<{ ok: boolean; value?: T; error?: unknown }> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const value = await Promise.race([
      op,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Firestore timeout during ${contextLabel}`)),
          timeoutMs
        );
      }),
    ]);
    return { ok: true, value };
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded(error, contextLabel);
    } else {
      handleFirestoreError(error, OperationType.WRITE, contextLabel);
    }
    return { ok: false, error };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
