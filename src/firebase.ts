import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
function createDb() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Use a separate Firebase app instance so creating a Dispatcher password account
// does not sign the Superadmin out of the main application session.
const provisionerApp = initializeApp(firebaseConfig, 'dispatcher-provisioner');
const provisionerAuth = getAuth(provisionerApp);

export async function provisionPasswordAccount(
  internalEmail: string,
  password: string
): Promise<string> {
  const cleanEmail = internalEmail.trim().toLowerCase();
  if (password.length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }

  try {
    const credential = await createUserWithEmailAndPassword(
      provisionerAuth,
      cleanEmail,
      password
    );
    const uid = credential.user.uid;
    await signOut(provisionerAuth).catch(() => undefined);
    return uid;
  } catch (error) {
    await signOut(provisionerAuth).catch(() => undefined);
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error('Username atau email tersebut sudah terdaftar. Gunakan username lain.');
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error('Metode login Email/Password belum diaktifkan di Firebase Authentication.');
    }
    throw error;
  }
}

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
  code: string;
  operationType: OperationType;
  path: string | null;
  context?: Record<string, unknown>;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
    }>;
  };
}

function describePathStage(path: string | null): string {
  if (!path) return '';
  if (path.startsWith('pickup_proofs')) return ' (unggah foto bukti)';
  if (path.startsWith('undelivery_items') && path.includes('/logs')) {
    return ' (riwayat follow up undelivery)';
  }
  if (path.startsWith('undelivery_items')) return ' (data undelivery)';
  if (path.includes('/logs')) return ' (catatan riwayat pickup)';
  if (path.startsWith('pickups')) return ' (pembaruan status pickup)';
  if (path.startsWith('courier_locations')) return ' (lokasi kurir)';
  if (path.startsWith('retur_')) return ' (data return)';
  if (path.startsWith('complaints')) return ' (tiket komplain)';
  if (path.startsWith('saved_customers')) return ' (buku pelanggan)';
  return '';
}

function mapFriendlyFirestoreMessage(
  code: string,
  rawMessage: string,
  path: string | null
): string {
  const stage = describePathStage(path);
  if (code === 'permission-denied' || rawMessage.includes('Missing or insufficient permissions')) {
    return `Akses data ditolak oleh aturan keamanan sistem${stage}.`;
  }
  if (code === 'unauthenticated') {
    return 'Sesi login Anda telah berakhir. Silakan masuk kembali.';
  }
  if (code === 'failed-precondition') {
    return `Operasi tidak memenuhi syarat keamanan atau urutan proses yang diizinkan${stage}.`;
  }
  if (code === 'not-found') {
    return `Data yang diminta tidak ditemukan${stage}.`;
  }
  if (
    code === 'unavailable' ||
    rawMessage.includes('the client is offline') ||
    rawMessage.includes('network')
  ) {
    return 'Koneksi ke database sedang terganggu. Periksa jaringan internet Anda.';
  }
  return `Terjadi kendala saat memproses data${stage}. Silakan coba lagi.`;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  context?: Record<string, unknown>
): never {
  const code = (error as { code?: string })?.code || 'unknown';
  const rawMessage = error instanceof Error ? error.message : String(error);

  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    code,
    operationType,
    path,
    ...(context ? { context } : {}),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) || [],
    },
  };

  console.error('Firestore Error:', JSON.stringify(errInfo));

  throw new Error(mapFriendlyFirestoreMessage(code, rawMessage, path));
}
