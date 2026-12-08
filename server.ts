import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const BOOTSTRAPPED_SUPERADMIN_EMAIL = 'jnesala3@gmail.com';
const SHARED_DISPATCHER_EMAIL = 'srg.salatiga@jne.co.id';
const DISPATCHER_EMAIL_REGEX = /^[a-z0-9._-]{3,32}@dispatcher\.jnesalatiga\.local$/;

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function readFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  return JSON.parse(raw) as FirebaseAppletConfig;
}

function getAdminServices() {
  const cfg = readFirebaseConfig();
  const app = getApps().length ? getApp() : initializeApp({ projectId: cfg.projectId });
  return {
    adminAuth: getAdminAuth(app),
    adminDb: cfg.firestoreDatabaseId
      ? getAdminFirestore(app, cfg.firestoreDatabaseId)
      : getAdminFirestore(app),
  };
}

function isIamOrStarterTierError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code || '';
  return (
    code === 'auth/insufficient-permission' ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('Unable to detect a Project Id')
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'jne-salatiga-pickup-command' });
  });

  app.post('/api/admin/provision-dispatcher', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Token otorisasi tidak ditemukan.' });
      return;
    }

    const { internalEmail, password } = req.body as {
      internalEmail?: unknown;
      password?: unknown;
    };

    const cleanEmail = typeof internalEmail === 'string' ? internalEmail.trim().toLowerCase() : '';
    const cleanPassword = typeof password === 'string' ? password : '';

    if (cleanEmail !== SHARED_DISPATCHER_EMAIL && !DISPATCHER_EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Format email atau username dispatcher tidak valid.' });
      return;
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 128) {
      res.status(400).json({ error: 'Password harus antara 6 hingga 128 karakter.' });
      return;
    }

    let adminAuth;
    let adminDb;
    try {
      const services = getAdminServices();
      adminAuth = services.adminAuth;
      adminDb = services.adminDb;
    } catch (err) {
      console.error('Firebase Admin init failed:', err instanceof Error ? err.message : err);
      res.status(503).json({
        error: 'Layanan Admin backend belum siap. Periksa konfigurasi project Firebase.',
      });
      return;
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(match[1]);
    } catch {
      res.status(401).json({ error: 'Sesi login tidak valid atau telah berakhir.' });
      return;
    }

    const callerEmail = String(decoded.email || '').toLowerCase();
    const isBootstrappedOwner =
      decoded.email_verified === true && callerEmail === BOOTSTRAPPED_SUPERADMIN_EMAIL;

    if (!isBootstrappedOwner) {
      if (decoded.email_verified !== true) {
        res.status(403).json({ error: 'Hanya Control Tower Lead terverifikasi yang diizinkan.' });
        return;
      }
      try {
        const callerSnap = await adminDb.collection('users').doc(decoded.uid).get();
        const callerData = callerSnap.data();
        if (!callerSnap.exists || !callerData?.isActive || callerData?.role !== 'superadmin') {
          res.status(403).json({
            error: 'Akses ditolak: hanya Control Tower Lead aktif yang dapat membuat akun Dispatcher.',
          });
          return;
        }
      } catch (err) {
        if (isIamOrStarterTierError(err)) {
          res.status(503).json({
            error:
              'Backend belum memiliki izin IAM Firestore/Auth untuk verifikasi peran Admin SDK. Gunakan akun Superadmin utama atau aktifkan IAM service account.',
          });
          return;
        }
        res.status(500).json({ error: 'Gagal memverifikasi otorisasi Superadmin.' });
        return;
      }
    }

    try {
      const userRecord = await adminAuth.createUser({
        email: cleanEmail,
        password: cleanPassword,
        emailVerified: true,
      });
      res.status(201).json({ uid: userRecord.uid });
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-exists') {
        res.status(409).json({
          error: 'Username tersebut sudah terdaftar di sistem autentikasi. Gunakan username lain.',
        });
        return;
      }
      if (code === 'auth/invalid-password') {
        res.status(400).json({ error: 'Password terlalu lemah (minimal 6 karakter).' });
        return;
      }
      if (isIamOrStarterTierError(err)) {
        res.status(503).json({
          error:
            'Pembuatan akun Dispatcher dari backend membutuhkan izin IAM Firebase Authentication Admin pada service account server (atau project milik sendiri di Firebase Console).',
        });
        return;
      }
      console.error('Dispatcher provisioning error:', code || (err instanceof Error ? err.message : err));
      res.status(500).json({ error: 'Gagal membuat akun login Dispatcher di server.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JNE Salatiga Pickup Command server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
