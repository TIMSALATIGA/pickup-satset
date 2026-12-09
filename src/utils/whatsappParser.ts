import { FIELD_LIMITS, SalatigaDistrict } from '../types';

export interface ParsedWhatsAppPickup {
  customerName: string;
  customerPhone: string;
  address: string;
  packageCount: number;
  estimatedWeightKg: number;
  notes: string;
}

function cleanPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return '';
  return digits.slice(0, FIELD_LIMITS.phoneMax);
}

export function parseWhatsAppPickupText(rawText: string): ParsedWhatsAppPickup {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let customerName = '';
  let customerPhone = '';
  let address = '';
  let packageCount = 1;
  let estimatedWeightKg = 1;
  const noteParts: string[] = [];

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    const eqIdx = line.indexOf('=');
    const splitIdx =
      colonIdx > 0 && colonIdx < 28
        ? colonIdx
        : eqIdx > 0 && eqIdx < 28
          ? eqIdx
          : -1;

    if (splitIdx > 0) {
      const key = line.slice(0, splitIdx).toLowerCase().trim();
      const val = line.slice(splitIdx + 1).trim();

      if (/(nama|pengirim|customer|toko|sender)/.test(key) && !customerName) {
        customerName = val.slice(0, FIELD_LIMITS.customerNameMax);
        continue;
      }
      if (/(wa|hp|telp|telepon|no\.?|nomor|phone|kontak)/.test(key) && !customerPhone) {
        customerPhone = cleanPhone(val);
        continue;
      }
      if (/(alamat|lokasi|jemput|pickup|address)/.test(key)) {
        address = address ? `${address}, ${val}` : val;
        continue;
      }
      if (/(kec|kecamatan|area|zona|wilayah)/.test(key)) {
        continue;
      }
      if (/(jumlah|paket|koli|pcs|item|barang)/.test(key)) {
        const countMatch = val.match(/(\d+)/);
        if (countMatch) {
          packageCount = Math.max(1, Math.min(9999, Number(countMatch[1])));
        }
        const kgMatch = val.match(/(\d+(?:[.,]\d+)?)\s*kg/i);
        if (kgMatch) {
          estimatedWeightKg = Math.max(0.5, Number(kgMatch[1].replace(',', '.')));
        }
        continue;
      }
      if (/(berat|kg|weight)/.test(key)) {
        const kgMatch = val.match(/(\d+(?:[.,]\d+)?)/);
        if (kgMatch) {
          estimatedWeightKg = Math.max(0.5, Number(kgMatch[1].replace(',', '.')));
        }
        continue;
      }
      if (/(catatan|note|ket|keterangan|jam|waktu)/.test(key)) {
        noteParts.push(val);
        continue;
      }
    }

    // Heuristic fallback for unlabeled lines
    const phoneCandidate = line.match(/(?:\+62|62|08)[0-9\-\s]{7,16}/);
    if (phoneCandidate && !customerPhone) {
      customerPhone = cleanPhone(phoneCandidate[0]);
      continue;
    }

    if (!customerName && line.length <= 45 && !/\d{4,}/.test(line)) {
      customerName = line.slice(0, FIELD_LIMITS.customerNameMax);
      continue;
    }

    if (
      !address &&
      /(jl\.?|jalan|gang|gg\.?|rt|rw|kel\.?|kec\.?|salatiga|no\.?)/i.test(line)
    ) {
      address = line.slice(0, FIELD_LIMITS.addressMax);
      continue;
    }

    noteParts.push(line);
  }

  return {
    customerName: customerName.slice(0, FIELD_LIMITS.customerNameMax),
    customerPhone,
    address: address.slice(0, FIELD_LIMITS.addressMax),
    packageCount,
    estimatedWeightKg,
    notes: noteParts.join(' · ').slice(0, FIELD_LIMITS.notesMax),
  };
}

export function buildWhatsAppCustomerConfirmation(params: {
  ticketCode: string;
  customerName: string;
  district?: SalatigaDistrict;
  courierName: string;
}): string {
  return [
    `Halo Kak ${params.customerName}, terima kasih telah konfirmasi pickup paket ke JNE Salatiga.`,
    `Tiket Pickup: ${params.ticketCode}`,
    ...(params.district ? [`Area: Kec. ${params.district}, Salatiga`] : ['Area: Kota Salatiga']),
    `Kurir Penjemput: ${params.courierName}`,
    `Kurir kami telah menerima notifikasi penugasan dan akan segera menuju lokasi penjemputan.`,
  ].join('\n');
}
