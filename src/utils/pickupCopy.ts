import { PickupRequest, STATUS_META } from '../types';

function formatShortDate(date: Date | null | undefined, dateKey?: string): string {
  if (date && !Number.isNaN(date.getTime())) {
    return date.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  if (dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return '';
}

function formatAddressLine(pickup: PickupRequest): string {
  const addr = pickup.address.trim();
  if (!pickup.district) return addr;
  if (addr.toLowerCase().includes(pickup.district.toLowerCase())) return addr;
  return `${addr} (Kec. ${pickup.district})`;
}

/**
 * Formats a single pickup task into clean, SMS/WhatsApp-friendly plain text
 * optimized for field officers without internet access (no heavy URLs/emojis).
 */
export function formatPickupCopyText(pickup: PickupRequest): string {
  const dateText = formatShortDate(pickup.createdAt, pickup.dateKey);
  const ticketLine = dateText ? `${pickup.ticketCode} (${dateText})` : pickup.ticketCode;
  const lines: string[] = [
    'INFO PICKUP JNE SALATIGA',
    `Tiket: ${ticketLine}`,
    `Nama: ${pickup.customerName.trim()}`,
    `HP/WA: ${pickup.customerPhone.trim()}`,
    `Alamat: ${formatAddressLine(pickup)}`,
    `Muatan: ${pickup.packageCount} koli / ${pickup.estimatedWeightKg} kg`,
  ];

  const cleanNote = (pickup.notes || '').trim();
  if (cleanNote) {
    lines.push(`Catatan: ${cleanNote}`);
  }

  const courierName = (pickup.assignedCourierName || '').trim();
  if (courierName && courierName !== 'Belum Ditugaskan') {
    lines.push(`Petugas: ${courierName}`);
  }

  lines.push(`Status: ${STATUS_META[pickup.status].label}`);

  return lines.join('\n');
}

/**
 * Formats multiple tasks assigned to one courier into a single numbered plain-text
 * list so dispatchers can forward the whole day's schedule in one SMS/chat.
 */
export function formatCourierBatchCopyText(
  courierName: string,
  pickups: PickupRequest[],
  dateLabel?: string
): string {
  const headerDate = dateLabel ? ` (${dateLabel})` : '';
  const header = [
    `DAFTAR PICKUP JNE SALATIGA${headerDate}`,
    `Petugas: ${courierName}`,
    `Total: ${pickups.length} task`,
    '',
  ].join('\n');

  const items = pickups.map((p, idx) => {
    const itemLines = [
      `${idx + 1}. ${p.customerName.trim()} [${p.ticketCode}]`,
      `   HP: ${p.customerPhone.trim()}`,
      `   Alamat: ${formatAddressLine(p)}`,
      `   Muatan: ${p.packageCount} koli / ${p.estimatedWeightKg} kg`,
    ];
    const cleanNote = (p.notes || '').trim();
    if (cleanNote) {
      itemLines.push(`   Catatan: ${cleanNote}`);
    }
    return itemLines.join('\n');
  });

  return `${header}${items.join('\n\n')}`;
}

/**
 * Copies text with a hidden-textarea fallback for iframes and older mobile browsers.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
