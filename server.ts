import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const PROOFS_DIR = path.resolve(__dirname, 'uploads', 'proofs');

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'jne-salatiga-pickup-command' });
  });

  // Legacy fallback endpoint for local proof image upload
  app.post('/api/proofs', (req, res) => {
    try {
      const { dataUrl, ticketCode } = req.body as {
        dataUrl?: string;
        ticketCode?: string;
      };

      if (!dataUrl || typeof dataUrl !== 'string') {
        res.status(400).json({ error: 'Data gambar wajib disertakan.' });
        return;
      }

      const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Format gambar tidak valid. Gunakan JPEG, PNG, atau WebP.' });
        return;
      }

      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');

      if (buffer.byteLength > 2.5 * 1024 * 1024) {
        res.status(413).json({ error: 'Ukuran gambar maksimal 2.5 MB setelah kompresi.' });
        return;
      }

      if (!fs.existsSync(PROOFS_DIR)) {
        fs.mkdirSync(PROOFS_DIR, { recursive: true });
      }

      const safeTicket = (ticketCode || 'SLG')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 28);
      const rand = Math.random().toString(36).slice(2, 8);
      const filename = `${safeTicket}_${Date.now()}_${rand}.${ext}`;
      const targetPath = path.join(PROOFS_DIR, filename);

      fs.writeFileSync(targetPath, buffer);
      res.json({ url: `/api/proofs/${filename}` });
    } catch (err) {
      console.error('Upload proof error:', err);
      res.status(500).json({ error: 'Gagal menyimpan foto bukti.' });
    }
  });

  app.get('/api/proofs/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    const filePath = path.join(PROOFS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Foto bukti tidak ditemukan.' });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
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
