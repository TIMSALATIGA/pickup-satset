import {
  UndeliveryItem,
  UndeliveryLogSource,
  UndeliveryStatus,
  calculateUndeliveryAging,
  formatUndeliveryDateDisplay,
  isUndeliveryClosed,
} from '../../types';

export interface UndeliveryStatusStyle {
  label: string;
  shortLabel: string;
  badgeClass: string;
  accentHex: string;
  sparkPath: string;
  sparkColor: string;
  reportCardClass: string;
  reportValueClass: string;
}

export const UNDELIVERY_STATUS_STYLE: Record<UndeliveryStatus, UndeliveryStatusStyle> = {
  OPEN: {
    label: 'OPEN',
    shortLabel: 'OPEN (BARU)',
    badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
    accentHex: '#C83232',
    sparkPath: 'M2 18 L14 14 L26 16 L38 8 L50 11 L62 5 L74 9',
    sparkColor: '#E11D48',
    reportCardClass: 'bg-rose-50/70 border-rose-100',
    reportValueClass: 'text-rose-700',
  },
  'IN PROGRESS': {
    label: 'IN PROGRESS',
    shortLabel: 'IN PROGRESS',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    accentHex: '#B45309',
    sparkPath: 'M2 16 L14 11 L26 14 L38 10 L50 6 L62 12 L74 7',
    sparkColor: '#D97706',
    reportCardClass: 'bg-amber-50/70 border-amber-100',
    reportValueClass: 'text-amber-700',
  },
  'SUKSES TERKIRIM': {
    label: 'SUKSES TERKIRIM',
    shortLabel: 'TERKIRIM',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    accentHex: '#047857',
    sparkPath: 'M2 19 L14 15 L26 13 L38 11 L50 8 L62 6 L74 3',
    sparkColor: '#059669',
    reportCardClass: 'bg-emerald-50/70 border-emerald-100',
    reportValueClass: 'text-emerald-700',
  },
  RETURN: {
    label: 'RETURN',
    shortLabel: 'RETURN',
    badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200',
    accentHex: '#0369A1',
    sparkPath: 'M2 7 L14 12 L26 9 L38 15 L50 12 L62 16 L74 14',
    sparkColor: '#0284C7',
    reportCardClass: 'bg-sky-50/70 border-sky-100',
    reportValueClass: 'text-sky-700',
  },
  'CLOSED - KENDALA': {
    label: 'CLOSED - KENDALA',
    shortLabel: 'CLOSED KENDALA',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-300',
    accentHex: '#475569',
    sparkPath: 'M2 13 L14 12 L26 15 L38 9 L50 13 L62 10 L74 12',
    sparkColor: '#64748B',
    reportCardClass: 'bg-slate-100/80 border-slate-200',
    reportValueClass: 'text-slate-700',
  },
};

export const UNDELIVERY_LOG_SOURCE_LABELS: Record<UndeliveryLogSource, string> = {
  manual: 'Follow Up',
  import: 'Import',
  apex_sync: 'Sync APEX',
  quick_close: 'Close Tiket',
  edit: 'Koreksi Data',
};

export function buildSingleAwbWaText(item: UndeliveryItem): string {
  const aging = calculateUndeliveryAging(item.tglEntry);
  return [
    '*UPDATE MONITORING UNDELIVERY JNE SALATIGA*',
    `AWB      : ${item.awb}`,
    `Tgl Entry: ${formatUndeliveryDateDisplay(item.tglEntry)} (${aging.label})`,
    `Shipper  : ${item.shipper || '-'}`,
    `Consignee: ${item.consignee || '-'}`,
    `Dest/Svc : ${item.dest || '-'}${item.service ? ` / ${item.service}` : ''}`,
    `Status   : ${item.statusMonitoring}${item.lastUpdateSistem ? ` (${item.lastUpdateSistem})` : ''}`,
    item.remarkSistem ? `Remark   : ${item.remarkSistem}` : '',
    item.lastFollowUp ? `Follow Up: ${item.lastFollowUp}` : '',
    isUndeliveryClosed(item.statusMonitoring) ? 'Catatan  : Tiket sudah ditutup.' : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return Promise.resolve(false);
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
