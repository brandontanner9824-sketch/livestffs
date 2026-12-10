import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  FacebookAuthProvider,
  getAuth,
  GoogleAuthProvider,
  OAuthProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL, listAll } from 'firebase/storage';
import appletConfig from '../firebase-applet-config.json';

export const SOURCE_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB6_-w6WisHSGVod3xz4SmcXVc3I9N_VRQ',
  authDomain: 'petsnow-aa844.firebaseapp.com',
  projectId: 'petsnow-aa844',
  storageBucket: 'petsnow-aa844.firebasestorage.app',
  messagingSenderId: '339637246997',
  appId: '1:339637246997:web:ec0b20a5c7e995bddb021c',
};

export const STUDIO_FIRESTORE_DB_ID =
  appletConfig.firestoreDatabaseId || 'ai-studio-26d2e2a9-8fcb-49ad-8d44-9ecf746b98b5';

export const SOURCE_DB_ID_STORAGE_KEY = 'sfs_petsnow_db_id';
export const SOURCE_COLLECTION_STORAGE_KEY = 'sfs_petsnow_products_col';
export const SOURCE_TARGET_STORAGE_KEY = 'sfs_petsnow_db_target';

export function getConfiguredDatabaseId(): string {
  if (typeof window === 'undefined') return '(default)';
  const param = new URLSearchParams(window.location.search).get('db')?.trim();
  if (param) return param;
  try {
    return localStorage.getItem(SOURCE_DB_ID_STORAGE_KEY)?.trim() || '(default)';
  } catch {
    return '(default)';
  }
}

export function setConfiguredDatabaseId(databaseId: string): void {
  try {
    const clean = databaseId.trim() || '(default)';
    if (clean === '(default)') {
      localStorage.removeItem(SOURCE_DB_ID_STORAGE_KEY);
    } else {
      localStorage.setItem(SOURCE_DB_ID_STORAGE_KEY, clean);
    }
  } catch {
    // ignore
  }
}

export function getConfiguredProductsCollection(): string {
  if (typeof window === 'undefined') return 'products';
  const param = new URLSearchParams(window.location.search).get('collection')?.trim();
  if (param) return param;
  try {
    return localStorage.getItem(SOURCE_COLLECTION_STORAGE_KEY)?.trim() || 'products';
  } catch {
    return 'products';
  }
}

export function setConfiguredProductsCollection(collectionName: string): void {
  try {
    const clean = collectionName.trim() || 'products';
    localStorage.setItem(SOURCE_COLLECTION_STORAGE_KEY, clean);
  } catch {
    // ignore
  }
}

function getOrInitApp(name: string | undefined, config: Record<string, string>): FirebaseApp {
  const existing = getApps().find((a) => (name ? a.name === name : a.name === '[DEFAULT]'));
  if (existing) return existing;
  return name ? initializeApp(config, name) : initializeApp(config);
}

function createPersistentFirestore(targetApp: FirebaseApp, databaseId?: string): Firestore {
  const cleanDb = databaseId && databaseId !== '(default)' ? databaseId : undefined;
  try {
    return cleanDb
      ? initializeFirestore(
          targetApp,
          {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          },
          cleanDb
        )
      : initializeFirestore(targetApp, {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        });
  } catch {
    return cleanDb ? getFirestore(targetApp, cleanDb) : getFirestore(targetApp);
  }
}

const activeDatabaseId = getConfiguredDatabaseId();
const app = getOrInitApp(undefined, SOURCE_FIREBASE_CONFIG);

export const petsnowDefaultDb: Firestore =
  activeDatabaseId === '(default)'
    ? createPersistentFirestore(app, '(default)')
    : getFirestore(app);

export const petsnowStudioDb: Firestore =
  activeDatabaseId === STUDIO_FIRESTORE_DB_ID
    ? createPersistentFirestore(app, STUDIO_FIRESTORE_DB_ID)
    : getFirestore(app, STUDIO_FIRESTORE_DB_ID);

const appletFirebaseApp = getOrInitApp('applet-secondary', appletConfig as Record<string, string>);
export const appletStudioDb: Firestore = getFirestore(appletFirebaseApp, STUDIO_FIRESTORE_DB_ID);

export const db: Firestore =
  activeDatabaseId === STUDIO_FIRESTORE_DB_ID
    ? petsnowStudioDb
    : activeDatabaseId && activeDatabaseId !== '(default)'
    ? createPersistentFirestore(app, activeDatabaseId)
    : petsnowDefaultDb;

export type FirestoreTargetKey = 'petsnow-default' | 'petsnow-studio' | 'applet-studio';

export const FIRESTORE_TARGETS: Array<{
  key: FirestoreTargetKey;
  projectId: string;
  databaseId: string;
  firestore: Firestore;
}> = [
  {
    key: 'petsnow-default',
    projectId: SOURCE_FIREBASE_CONFIG.projectId,
    databaseId: '(default)',
    firestore: petsnowDefaultDb,
  },
  {
    key: 'petsnow-studio',
    projectId: SOURCE_FIREBASE_CONFIG.projectId,
    databaseId: STUDIO_FIRESTORE_DB_ID,
    firestore: petsnowStudioDb,
  },
  {
    key: 'applet-studio',
    projectId: appletConfig.projectId,
    databaseId: STUDIO_FIRESTORE_DB_ID,
    firestore: appletStudioDb,
  },
];

export function getFirestoreByTargetKey(key: FirestoreTargetKey): Firestore {
  return FIRESTORE_TARGETS.find((t) => t.key === key)?.firestore || db;
}

export const auth = getAuth(app);
export const appletAuth = getAuth(getApp('applet-secondary'));
export const storage = getStorage(app);
export const petsnowAppspotStorage = getStorage(app, 'gs://petsnow-aa844.appspot.com');
export const appletStorage = getStorage(appletFirebaseApp);
export { listAll as listStorageAll, ref as storageRef };

export interface ConfiguredStorageBucket {
  bucket: string;
  projectId: string;
  label: string;
  instance: ReturnType<typeof getStorage>;
}

export const STORAGE_BUCKETS: ConfiguredStorageBucket[] = [
  {
    bucket: SOURCE_FIREBASE_CONFIG.storageBucket,
    projectId: SOURCE_FIREBASE_CONFIG.projectId,
    label: 'Primary Catalog Storage (petsnow-aa844.firebasestorage.app)',
    instance: storage,
  },
  {
    bucket: 'petsnow-aa844.appspot.com',
    projectId: SOURCE_FIREBASE_CONFIG.projectId,
    label: 'Legacy Catalog Storage (petsnow-aa844.appspot.com)',
    instance: petsnowAppspotStorage,
  },
  ...(appletConfig.storageBucket &&
  appletConfig.storageBucket !== SOURCE_FIREBASE_CONFIG.storageBucket
    ? [
        {
          bucket: appletConfig.storageBucket,
          projectId: appletConfig.projectId,
          label: `Secondary Applet Storage (${appletConfig.storageBucket})`,
          instance: appletStorage,
        },
      ]
    : []),
];

export interface StorageAccessDiagnostic {
  bucket: string;
  path: string;
  operation: 'list' | 'getDownloadURL' | 'fetch';
  status: 'ok' | 'permission_denied' | 'unauthenticated' | 'not_found' | 'bucket_error' | 'network_error';
  code: string;
  message: string;
  recordedAt: string;
}

const runtimeStorageDiagnostics = new Map<string, StorageAccessDiagnostic>();
const resolvedDownloadUrlCache = new Map<string, string | null>();
const inflightDownloadUrlRequests = new Map<string, Promise<string | null>>();

export function recordStorageDiagnostic(entry: Omit<StorageAccessDiagnostic, 'recordedAt'>): void {
  const key = `${entry.bucket}|${entry.operation}|${entry.path}|${entry.code}`;
  runtimeStorageDiagnostics.set(key, {
    ...entry,
    recordedAt: new Date().toISOString(),
  });
}

export function getRecordedStorageDiagnostics(): StorageAccessDiagnostic[] {
  return Array.from(runtimeStorageDiagnostics.values());
}

export function clearRecordedStorageDiagnostics(): void {
  runtimeStorageDiagnostics.clear();
}

export function classifyFirebaseStorageError(err: unknown): {
  status: StorageAccessDiagnostic['status'];
  code: string;
  message: string;
} {
  const code = String((err as { code?: string })?.code || '');
  const message = err instanceof Error ? err.message : String(err || 'Unknown Storage error');
  const lower = `${code} ${message}`.toLowerCase();

  if (code === 'storage/unauthorized' || lower.includes('permission') || lower.includes('403')) {
    return { status: 'permission_denied', code: code || 'storage/unauthorized', message };
  }
  if (code === 'storage/unauthenticated' || lower.includes('401') || lower.includes('unauthenticated')) {
    return { status: 'unauthenticated', code: code || 'storage/unauthenticated', message };
  }
  if (code === 'storage/object-not-found' || lower.includes('404') || lower.includes('not found')) {
    return { status: 'not_found', code: code || 'storage/object-not-found', message };
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return { status: 'bucket_error', code, message };
  }
  return { status: 'network_error', code: code || 'storage/unknown', message };
}

export function parseBucketAndPathFromInput(
  rawUrlOrPath: string
): { bucket: string | null; objectPath: string | null } {
  const trimmed = (rawUrlOrPath || '').trim();
  if (!trimmed) return { bucket: null, objectPath: null };

  const safeDecode = (v: string) => {
    let out = v;
    for (let i = 0; i < 2; i++) {
      try {
        const next = decodeURIComponent(out);
        if (next === out) break;
        out = next;
      } catch {
        break;
      }
    }
    return out.replace(/^\/+/, '');
  };

  if (trimmed.startsWith('gs://')) {
    const m = trimmed.match(/^gs:\/\/([^/]+)\/(.+)$/i);
    if (m?.[1] && m?.[2]) {
      return { bucket: m[1], objectPath: safeDecode(m[2]) };
    }
    return { bucket: null, objectPath: null };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const fbMatch = parsed.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/i);
      if (fbMatch?.[1] && fbMatch?.[2]) {
        return { bucket: fbMatch[1], objectPath: safeDecode(fbMatch[2]) };
      }
      if (
        parsed.hostname.includes('storage.googleapis.com') ||
        parsed.hostname.includes('storage.cloud.google.com')
      ) {
        const gcsMatch = parsed.pathname.match(/^\/([^/]+)\/(.+)$/);
        if (gcsMatch?.[1] && gcsMatch?.[2]) {
          return { bucket: gcsMatch[1], objectPath: safeDecode(gcsMatch[2]) };
        }
      }
      if (
        parsed.hostname.endsWith('.firebasestorage.app') ||
        parsed.hostname.endsWith('.appspot.com')
      ) {
        const cleanPath = safeDecode(parsed.pathname);
        if (cleanPath) return { bucket: parsed.hostname, objectPath: cleanPath };
      }
    } catch {
      return { bucket: null, objectPath: null };
    }
    return { bucket: null, objectPath: null };
  }

  // Relative Storage path (e.g. products/SKU/img.jpg or /images/item.webp)
  if (!trimmed.startsWith('/assets/') && !trimmed.startsWith('blob:') && !trimmed.startsWith('data:')) {
    const cleanRel = safeDecode(trimmed.split(/[?#]/)[0]);
    if (cleanRel) {
      return { bucket: null, objectPath: cleanRel };
    }
  }

  return { bucket: null, objectPath: null };
}

/**
 * Dynamically resolves a live tokenized Firebase Storage HTTPS download URL
 * via Firebase SDK getDownloadURL() across configured buckets, with memoization.
 */
export async function resolveFirebaseDownloadUrl(rawUrlOrPath: string): Promise<string | null> {
  const key = (rawUrlOrPath || '').trim();
  if (!key) return null;
  if (resolvedDownloadUrlCache.has(key)) {
    return resolvedDownloadUrlCache.get(key) ?? null;
  }
  const existing = inflightDownloadUrlRequests.get(key);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    const { bucket, objectPath } = parseBucketAndPathFromInput(key);
    if (!objectPath) {
      resolvedDownloadUrlCache.set(key, null);
      return null;
    }

    // Prioritize matching bucket first, then cascade across remaining configured buckets
    const orderedBuckets = [...STORAGE_BUCKETS].sort((a, b) => {
      if (bucket && a.bucket.toLowerCase() === bucket.toLowerCase()) return -1;
      if (bucket && b.bucket.toLowerCase() === bucket.toLowerCase()) return 1;
      return 0;
    });

    // If URL referenced an unlisted bucket on the same project, try instantiating it too
    const dynamicTargets: Array<{ bucket: string; instance: ReturnType<typeof getStorage> }> = [
      ...orderedBuckets,
    ];
    if (
      bucket &&
      !orderedBuckets.some((b) => b.bucket.toLowerCase() === bucket.toLowerCase()) &&
      (bucket.includes('petsnow-aa844') || bucket.includes(appletConfig.projectId))
    ) {
      try {
        const targetApp = bucket.includes(appletConfig.projectId) ? appletFirebaseApp : app;
        dynamicTargets.unshift({ bucket, instance: getStorage(targetApp, `gs://${bucket}`) });
      } catch {
        // ignore invalid bucket URI
      }
    }

    for (const target of dynamicTargets) {
      try {
        const url = await getDownloadURL(ref(target.instance, objectPath));
        if (url) {
          resolvedDownloadUrlCache.set(key, url);
          return url;
        }
      } catch (err) {
        const diag = classifyFirebaseStorageError(err);
        if (diag.status !== 'not_found') {
          recordStorageDiagnostic({
            bucket: target.bucket,
            path: objectPath,
            operation: 'getDownloadURL',
            status: diag.status,
            code: diag.code,
            message: diag.message,
          });
        }
      }
    }

    resolvedDownloadUrlCache.set(key, null);
    return null;
  })();

  inflightDownloadUrlRequests.set(key, task);
  try {
    return await task;
  } finally {
    inflightDownloadUrlRequests.delete(key);
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const facebookProvider = new FacebookAuthProvider();
export const appleProvider = new OAuthProvider('apple.com');
export const microsoftProvider = new OAuthProvider('microsoft.com');

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

testConnection();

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithProviderPopup(
  providerType: 'google' | 'facebook' | 'apple' | 'microsoft'
) {
  const provider =
    providerType === 'facebook'
      ? facebookProvider
      : providerType === 'apple'
      ? appleProvider
      : providerType === 'microsoft'
      ? microsoftProvider
      : googleProvider;
  try {
    return await signInWithPopup(auth, provider);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${window.location.hostname}" is not authorized under Firebase Console Authentication settings.`
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        `The ${providerType} sign-in provider is not yet enabled in Firebase Console -> Authentication -> Sign-in method.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup blocked by browser. Please allow popups or open in a full tab.');
    }
    throw err;
  }
}

export async function signInWithGoogle() {
  return signInWithProviderPopup('google');
}

export async function registerWithEmailAccount(opts: {
  email: string;
  password: string;
  fullName: string;
}) {
  const cred = await createUserWithEmailAndPassword(auth, opts.email, opts.password);
  if (opts.fullName.trim()) {
    await updateProfile(cred.user, { displayName: opts.fullName.trim() });
  }
  await sendEmailVerification(cred.user);
  return cred;
}

export async function signInWithEmailAccount(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function sendAccountEmailVerification() {
  if (!auth.currentUser) throw new Error('No authenticated session.');
  await sendEmailVerification(auth.currentUser);
}

export async function startPhoneOtpSignIn(
  phoneNumber: string,
  containerId: string
): Promise<ConfirmationResult> {
  const verifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
  return signInWithPhoneNumber(auth, phoneNumber, verifier);
}

export async function logoutUser() {
  return signOut(auth);
}

export type StorageFolder =
  | 'products'
  | 'categories'
  | 'brands'
  | 'banners'
  | 'blog'
  | 'customers'
  | 'documents'
  | 'reviews'
  | 'media'
  | 'videos'
  | 'pdfs'
  | 'brochures'
  | 'guides';

export async function uploadToStorage(
  folder: StorageFolder,
  file: File,
  subPath?: string
): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = subPath
    ? `${folder}/${subPath}/${Date.now()}_${safeName}`
    : `${folder}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, objectPath);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}
