import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

function mapFriendlyFirestoreMessage(code: string, rawMessage: string): string {
  if (code === 'permission-denied' || rawMessage.includes('Missing or insufficient permissions')) {
    return 'Akses data ditolak oleh aturan keamanan sistem.';
  }
  if (code === 'unauthenticated') {
    return 'Sesi login Anda telah berakhir. Silakan masuk kembali.';
  }
  if (code === 'failed-precondition') {
    return 'Operasi tidak memenuhi syarat keamanan atau urutan proses yang diizinkan.';
  }
  if (code === 'not-found') {
    return 'Data yang diminta tidak ditemukan.';
  }
  if (
    code === 'unavailable' ||
    rawMessage.includes('the client is offline') ||
    rawMessage.includes('network')
  ) {
    return 'Koneksi ke database sedang terganggu. Periksa jaringan internet Anda.';
  }
  return 'Terjadi kendala saat memproses data. Silakan coba lagi.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const code = (error as { code?: string })?.code || 'unknown';
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (import.meta.env.DEV) {
    console.error('Firestore Error:', {
      operationType,
      path,
      code,
      authenticated: Boolean(auth.currentUser),
    });
  } else {
    console.error('Firestore Error:', { operationType, code });
  }

  throw new Error(mapFriendlyFirestoreMessage(code, rawMessage));
}
