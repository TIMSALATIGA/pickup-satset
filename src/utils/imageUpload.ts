import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

const proofDataCache = new Map<string, string>();

export async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const maxDim = 760;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia di browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.65;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 260_000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length > 340_000) {
          reject(new Error('Ukuran foto terlalu besar setelah kompresi. Gunakan foto lain.'));
          return;
        }

        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadProofPhoto(
  file: File,
  ticketCode: string,
  pickupId: string,
  uploadedById: string
): Promise<string> {
  const dataUrl = await compressImageToDataUrl(file);
  const rand = Math.random().toString(36).slice(2, 8);
  const proofId = `prf_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');

  try {
    await setDoc(doc(db, 'pickup_proofs', proofId), {
      pickupId,
      ticketCode: ticketCode.slice(0, 32),
      uploadedById,
      dataUrl,
      createdAt: serverTimestamp(),
    });
    proofDataCache.set(proofId, dataUrl);
    return `fsproof://${proofId}`;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pickup_proofs/${proofId}`);
  }
}

export async function resolveProofPhotoUrl(src?: string): Promise<string> {
  if (!src) return '';
  if (!src.startsWith('fsproof://')) {
    return src;
  }

  const proofId = src.slice('fsproof://'.length).trim();
  if (!proofId) return '';

  const cached = proofDataCache.get(proofId);
  if (cached) return cached;

  try {
    const snap = await getDoc(doc(db, 'pickup_proofs', proofId));
    if (!snap.exists()) return '';
    const dataUrl = String(snap.data()?.dataUrl || '');
    if (dataUrl) {
      proofDataCache.set(proofId, dataUrl);
    }
    return dataUrl;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `pickup_proofs/${proofId}`);
  }
}
