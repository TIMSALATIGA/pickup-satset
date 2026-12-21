export type UserRole = 'superadmin' | 'atasan' | 'admin' | 'cs' | 'kurir' | 'driver';

export type SalatigaDistrict = 'Sidorejo' | 'Sidomukti' | 'Argomulyo' | 'Tingkir';

export type PickupStatus =
  | 'pending'
  | 'assigned'
  | 'on_the_way'
  | 'arrived'
  | 'picked_up'
  | 'failed'
  | 'reassigned_needed';

export type NotificationType =
  | 'new_pickup'
  | 'reassigned'
  | 'area_mismatch'
  | 'completed'
  | 'failed';

export type PickupLogAction =
  | 'created'
  | 'assigned'
  | 'status_changed'
  | 'status_corrected'
  | 'reopened'
  | 'area_mismatch'
  | 'reassigned'
  | 'completed'
  | 'failed';

export interface StaffAccount {
  id: string;
  email: string;
  displayName: string;
  phone: string;
  role: UserRole;
  vehicleInfo?: string;
  isActive: boolean;
  linkedUid?: string;
  createdByUid: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface UserProfile {
  uid: string;
  inviteId?: string;
  email: string;
  displayName: string;
  phone: string;
  role: UserRole;
  vehicleInfo?: string;
  isActive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface PickupRequest {
  id: string;
  ticketCode: string;
  customerName: string;
  customerPhone: string;
  address: string;
  district?: SalatigaDistrict;
  lat: number;
  lng: number;
  packageCount: number;
  estimatedWeightKg: number;
  notes?: string;
  rawWhatsappText?: string;
  status: PickupStatus;
  assignedCourierId: string;
  assignedCourierName: string;
  createdById: string;
  createdByName: string;
  inputOperatorName?: string;
  inputOperatorUid?: string;
  proofPhotoUrl?: string;
  proofNote?: string;
  failureReason?: string;
  areaMismatchNote?: string;
  reassignmentCount: number;
  dateKey: string;
  lastCorrectionId?: string;
  assignedAt: Date | null;
  pickedUpAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface PickupLog {
  id: string;
  action: PickupLogAction;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  fromCourierName?: string;
  toCourierName?: string;
  fromStatus?: PickupStatus;
  toStatus?: PickupStatus;
  reason?: string;
  note: string;
  timestamp: Date | null;
}

export interface CourierLocation {
  courierId: string;
  courierName: string;
  lat: number;
  lng: number;
  accuracy?: number;
  isSharing: boolean;
  activePickupId?: string;
  updatedAt: Date | null;
}

export interface NotificationItem {
  id: string;
  targetUserId: string;
  title: string;
  message: string;
  type: NotificationType;
  pickupId: string;
  ticketCode: string;
  isRead: boolean;
  createdById: string;
  createdAt: Date | null;
}

export interface SavedCustomer {
  id: string;
  customerName: string;
  customerPhone: string;
  address: string;
  lat: number;
  lng: number;
  notes?: string;
  usageCount: number;
  lastPickupId?: string;
  lastTicketCode?: string;
  lastPickupAt: Date | null;
  createdById: string;
  lastUsedById?: string;
  ignoredDuplicateIds?: string[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type ComplaintCategory =
  | 'paket_terlambat'
  | 'paket_rusak'
  | 'paket_hilang'
  | 'salah_kirim'
  | 'kurir_pickup'
  | 'cod_masalah'
  | 'lainnya';

export type ComplaintPriority = 'normal' | 'high' | 'urgent';

export type ComplaintStatus =
  | 'open'
  | 'in_progress'
  | 'waiting_customer'
  | 'escalated'
  | 'resolved'
  | 'closed';

export type ComplaintChannel = 'whatsapp' | 'telepon' | 'walk_in' | 'sosmed' | 'internal';

export type ComplaintFollowUpAction =
  | 'created'
  | 'follow_up'
  | 'status_changed'
  | 'escalated'
  | 'resolved'
  | 'reopened';

export type ComplaintFollowUpChannel = 'whatsapp' | 'telepon' | 'internal' | 'pusat';

export interface ComplaintTicket {
  id: string;
  ticketCode: string;
  awbNumber?: string;
  relatedPickupCode?: string;
  customerName: string;
  customerPhone: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  sourceChannel: ComplaintChannel;
  summary: string;
  description: string;
  picUid?: string;
  picName?: string;
  nextFollowUpDate?: string;
  lastFollowUpNote?: string;
  lastFollowUpAt: Date | null;
  followUpCount: number;
  resolutionNote?: string;
  createdById: string;
  createdByName: string;
  updatedById?: string;
  resolvedAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ComplaintFollowUp {
  id: string;
  action: ComplaintFollowUpAction;
  channel?: ComplaintFollowUpChannel;
  fromStatus?: ComplaintStatus;
  toStatus?: ComplaintStatus;
  note: string;
  nextFollowUpDate?: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  timestamp: Date | null;
}

export interface ReturItem {
  id: string;
  tanggalMasuk: string;
  seller: string;
  resi: string;
  resiNorm: string;
  remark: string;
  alasan: string;
  petugasName: string;
  savedBy: string;
  savedByName: string;
  savedAt: Date | null;
  batchId: string;
  updatedBy?: string;
  updatedAt?: Date | null;
}

export interface ReturMasterOption {
  id: string;
  nama: string;
  aktif: boolean;
  updatedBy?: string;
  updatedAt?: Date | null;
}

export interface ReturDraftRow {
  localId: string;
  tanggalMasuk: string;
  seller: string;
  resi: string;
  resiNorm: string;
  remark: string;
  alasan: string;
  dbMatchTanggal?: string | null;
}

export const RETUR_LIMITS = {
  maxBatchItems: 450,
  petugasMin: 2,
  petugasMax: 80,
  sellerMax: 120,
  resiMin: 2,
  resiMax: 80,
  remarkMax: 300,
  alasanMax: 120,
  defaultAlasan: 'Barang Double',
} as const;

export const DEFAULT_RETUR_REASONS = [
  'Return',
  'Barang Double',
  'Cancel Marketplace',
  'Lain-lain',
] as const;

export const FIELD_LIMITS = {
  emailMax: 160,
  displayNameMax: 80,
  phoneMax: 24,
  vehicleInfoMax: 60,
  customerNameMax: 100,
  addressMax: 300,
  notesMax: 400,
  rawWhatsappMax: 1200,
  proofPhotoUrlMax: 500,
  proofNoteMax: 400,
  failureReasonMax: 200,
  areaMismatchNoteMax: 200,
  awbMax: 40,
  complaintSummaryMax: 160,
  complaintDescMax: 1000,
  complaintFollowUpMax: 600,
  complaintLastFollowUpMax: 400,
  complaintResolutionMax: 500,
} as const;

export const FIELD_PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  username: /^[a-z0-9._-]{3,32}$/,
  phone: /^[0-9+\-\s]{8,24}$/,
  ticketCode: /^SLG-[0-9]{8}-[0-9]{3,4}$/,
  complaintTicketCode: /^CMP-[0-9]{8}-[0-9]{3,4}$/,
  dateKey: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
} as const;

export const BOOTSTRAPPED_SUPERADMIN_EMAIL = 'jnesala3@gmail.com';
export const SHARED_DISPATCHER_EMAIL = 'srg.salatiga@jne.co.id';
export const DISPATCHER_EMAIL_DOMAIN = '@dispatcher.jnesalatiga.local';

export function formatInputOperatorLabel(inputOperatorName?: string): string {
  const trimmed = (inputOperatorName || '').trim();
  return trimmed || 'Data lama / belum tersedia';
}

export function isFieldAgentRole(role: UserRole): boolean {
  return role === 'kurir' || role === 'driver';
}

export function canExecutePickupTasks(role: UserRole): boolean {
  return role === 'kurir' || role === 'driver' || role === 'admin';
}

export function canReopenFailedPickups(role: UserRole): boolean {
  return role === 'superadmin' || role === 'atasan' || role === 'admin';
}

export function canManageCustomerDirectory(role: UserRole): boolean {
  return role === 'superadmin' || role === 'atasan';
}

export function canMergeCustomerDuplicates(role: UserRole): boolean {
  return role === 'superadmin';
}

export function canReopenClosedComplaints(role: UserRole): boolean {
  return role === 'superadmin' || role === 'atasan' || role === 'admin';
}

export function canDeleteComplaints(role: UserRole): boolean {
  return role === 'superadmin';
}

export function canAccessReturFeature(role: UserRole): boolean {
  return role === 'superadmin' || role === 'atasan' || role === 'admin' || role === 'cs';
}

export function canManageReturAdmin(role: UserRole): boolean {
  return role === 'superadmin' || role === 'admin';
}

export function normalizeResi(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function formatReturDateIndonesian(dateKey: string): string {
  const clean = (dateKey || '').trim();
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(clean);
  if (!match) return clean || '-';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = INDONESIAN_MONTHS[monthIdx];
  if (!monthName || day < 1 || day > 31) return clean;
  return `${day} ${monthName} ${year}`;
}

export function usernameToDispatcherEmail(username: string): string {
  const clean = username.trim().toLowerCase().replace(/^@+/, '');
  if (clean.includes('@')) return clean;
  return `${clean}${DISPATCHER_EMAIL_DOMAIN}`;
}

export function isDispatcherLocalEmail(email: string): boolean {
  return email.toLowerCase().endsWith(DISPATCHER_EMAIL_DOMAIN);
}

export function formatAccountIdentifier(email: string): string {
  if (isDispatcherLocalEmail(email)) {
    return `Username: ${email.slice(0, -DISPATCHER_EMAIL_DOMAIN.length)}`;
  }
  return email;
}

export const SALATIGA_CENTER_COORDS = {
  lat: -7.3264,
  lng: 110.4996,
} as const;

export const SALATIGA_HUB = {
  name: 'Kantor Cabang Salatiga',
  address: 'Sidorejo Lor, Kec. Sidorejo, Kota Salatiga',
  lat: SALATIGA_CENTER_COORDS.lat,
  lng: SALATIGA_CENTER_COORDS.lng,
} as const;

export const SALATIGA_DISTRICTS: Record<
  SalatigaDistrict,
  { label: string; lat: number; lng: number; keywords: string[] }
> = {
  Sidorejo: {
    label: 'Kec. Sidorejo',
    lat: -7.3195,
    lng: 110.4968,
    keywords: ['sidorejo', 'blotongan', 'bugel', 'kauman', 'pulutan', 'kemiri', 'diponegoro', 'imam bonjol', 'osamaliki'],
  },
  Sidomukti: {
    label: 'Kec. Sidomukti',
    lat: -7.3348,
    lng: 110.4932,
    keywords: ['sidomukti', 'kalicacing', 'kecandran', 'dukuh', 'mangunsari', 'ahmad yani', 'merak', 'wisanggeni'],
  },
  Argomulyo: {
    label: 'Kec. Argomulyo',
    lat: -7.3502,
    lng: 110.5021,
    keywords: ['argomulyo', 'tegalrejo', 'cebongan', 'ledok', 'noborejo', 'randuacir', 'kumpulrejo', 'widosari'],
  },
  Tingkir: {
    label: 'Kec. Tingkir',
    lat: -7.3396,
    lng: 110.5224,
    keywords: ['tingkir', 'kutowinangun', 'gendongan', 'kalibening', 'sudirman', 'bringin'],
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  superadmin: 'Control Tower Lead',
  atasan: 'Branch Head',
  admin: 'Hub & Traffic Admin',
  cs: 'Pickup Dispatcher',
  kurir: 'Express Pickup Rider',
  driver: 'Express Pickup Driver',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  superadmin: 'Kendali penuh seluruh modul, manajemen user & otorisasi cabang',
  atasan: 'Dashboard, live tracking, tarik laporan, buat & edit order pickup',
  admin: 'Pengawasan SLA, audit foto bukti, koreksi status & dapat merangkap tugas pickup',
  cs: 'Penerimaan order WhatsApp & dispatch (bisa login username & password)',
  kurir: 'Armada motor/lapangan, tombol Start/Finish & unggah bukti foto',
  driver: 'Armada mobil/van, tombol Start/Finish & unggah bukti foto',
};

export const STATUS_META: Record<
  PickupStatus,
  { label: string; textClass: string; mapColor: string }
> = {
  pending: {
    label: 'Menunggu Penugasan',
    textClass: 'text-slate-600',
    mapColor: '#64748B',
  },
  assigned: {
    label: 'Ditugaskan',
    textClass: 'text-blue-700',
    mapColor: '#0F3D4C',
  },
  on_the_way: {
    label: 'Menuju Lokasi',
    textClass: 'text-amber-700',
    mapColor: '#D97706',
  },
  arrived: {
    label: 'Tiba di Lokasi',
    textClass: 'text-indigo-700',
    mapColor: '#4338CA',
  },
  picked_up: {
    label: 'Selesai Pickup',
    textClass: 'text-emerald-700',
    mapColor: '#16A34A',
  },
  failed: {
    label: 'Gagal Pickup',
    textClass: 'text-red-700',
    mapColor: '#DC2626',
  },
  reassigned_needed: {
    label: 'Butuh Alih Area',
    textClass: 'text-orange-700',
    mapColor: '#C83232',
  },
};

export const FAILURE_REASONS = [
  'Toko / Rumah Tutup',
  'Paket Belum Siap Dikirim',
  'Alamat Tidak Ditemukan',
  'Pengirim Membatalkan Pickup',
  'Pelanggan Tidak Dapat Dihubungi',
  'Muatan Melebihi Kapasitas',
] as const;

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  paket_terlambat: 'Paket Terlambat / Over SLA',
  paket_rusak: 'Paket Rusak / Kemasan Sobek',
  paket_hilang: 'Paket Hilang / Belum Ditemukan',
  salah_kirim: 'Salah Alamat / Salah Kurir',
  kurir_pickup: 'Kendala Pickup / Pelayanan Kurir',
  cod_masalah: 'Selisih / Kendala COD',
  lainnya: 'Keluhan Umum Lainnya',
};

export const COMPLAINT_PRIORITY_META: Record<
  ComplaintPriority,
  { label: string; textClass: string }
> = {
  normal: { label: 'Normal', textClass: 'text-slate-600' },
  high: { label: 'Prioritas Tinggi', textClass: 'text-amber-700' },
  urgent: { label: 'Urgent / Kritis', textClass: 'text-[#C83232]' },
};

export const COMPLAINT_STATUS_META: Record<
  ComplaintStatus,
  { label: string; textClass: string }
> = {
  open: { label: 'Tiket Baru', textClass: 'text-blue-700' },
  in_progress: { label: 'Diproses / Cek Tim', textClass: 'text-[#0F3D4C]' },
  waiting_customer: { label: 'Menunggu Info Pelanggan', textClass: 'text-amber-700' },
  escalated: { label: 'Eskalasi Hub / Pusat', textClass: 'text-[#C83232]' },
  resolved: { label: 'Selesai (Perlu Konfirmasi)', textClass: 'text-emerald-700' },
  closed: { label: 'Ditutup', textClass: 'text-slate-500' },
};

export const COMPLAINT_CHANNEL_LABELS: Record<ComplaintChannel, string> = {
  whatsapp: 'WhatsApp CS',
  telepon: 'Telepon Cabang',
  walk_in: 'Walk-in / Agen',
  sosmed: 'Media Sosial / DM',
  internal: 'Temuan Internal',
};

export const FOLLOWUP_CHANNEL_LABELS: Record<ComplaintFollowUpChannel, string> = {
  whatsapp: 'WhatsApp ke Pelanggan',
  telepon: 'Telepon ke Pelanggan',
  internal: 'Koordinasi Tim / Kurir Internal',
  pusat: 'Eskalasi JNE Pusat / Hub',
};

export const FOLLOWUP_ACTION_LABELS: Record<ComplaintFollowUpAction, string> = {
  created: 'Tiket Dibuat',
  follow_up: 'Follow Up',
  status_changed: 'Perubahan Status',
  escalated: 'Eskalasi',
  resolved: 'Penyelesaian',
  reopened: 'Dibuka Ulang',
};

export const FOLLOWUP_QUICK_TEMPLATES = [
  'Sudah menghubungi pelanggan via WA untuk meminta foto resi/paket & konfirmasi alamat.',
  'Sudah dikoordinasikan dengan tim operasional/kurir area terkait untuk pengecekan lapangan.',
  'Resi dieskalasikan ke tim tracing / hub tujuan, menunggu update status pengiriman.',
  'Kendala sudah terselesaikan dan pelanggan mengonfirmasi menerima solusi dengan baik.',
] as const;

// ---------------------------------------------------------------------------
// Undelivery & Exception Control (Integrated from Apps Script -> Firestore)
// ---------------------------------------------------------------------------

export type UndeliveryStatus =
  | 'OPEN'
  | 'IN PROGRESS'
  | 'SUKSES TERKIRIM'
  | 'RETURN'
  | 'CLOSED - KENDALA';

export type UndeliveryLogSource = 'manual' | 'import' | 'apex_sync' | 'quick_close' | 'edit';

export const UNDELIVERY_CLOSED_STATUSES: readonly UndeliveryStatus[] = [
  'SUKSES TERKIRIM',
  'RETURN',
  'CLOSED - KENDALA',
];

export const UNDELIVERY_ALL_STATUSES: readonly UndeliveryStatus[] = [
  'OPEN',
  'IN PROGRESS',
  'SUKSES TERKIRIM',
  'RETURN',
  'CLOSED - KENDALA',
];

export const UNDELIVERY_LIMITS = {
  awbMin: 3,
  awbMax: 64,
  shipperMax: 160,
  consigneeMax: 160,
  destMax: 24,
  serviceMax: 40,
  lastUpdateSistemMax: 120,
  remarkSistemMax: 600,
  lastFollowUpMax: 600,
  tglFollowUpTextMax: 32,
  logNoteMax: 700,
  actorNameMax: 80,
} as const;

export interface UndeliveryItem {
  id: string;
  awb: string;
  tglEntry: string; // ISO yyyy-MM-dd or '' when unknown (#N/A)
  tglInputWeb: string; // ISO yyyy-MM-dd (first entry into monitoring)
  shipper: string;
  consignee: string;
  dest: string;
  service: string;
  statusMonitoring: UndeliveryStatus;
  lastUpdateSistem: string;
  remarkSistem: string;
  lastFollowUp: string;
  tglFollowUpText: string; // dd/MM/yyyy HH:mm display string
  tglFollowUp: Date | null;
  createdById: string;
  createdByName: string;
  updatedById?: string;
  updatedByName?: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface UndeliveryLog {
  id: string;
  awb: string;
  statusMonitoring: UndeliveryStatus;
  lastUpdateSistem: string;
  catatan: string;
  source: UndeliveryLogSource;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  timestamp: Date | null;
}

const MONTH_SHORT_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  mei: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  agu: 7,
  sep: 8,
  oct: 9,
  okt: 9,
  nov: 10,
  dec: 11,
  des: 11,
};

export function sanitizeAwbDocId(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, UNDELIVERY_LIMITS.awbMax);
}

export function isUndeliveryClosed(status: string): boolean {
  return UNDELIVERY_CLOSED_STATUSES.includes(
    String(status || '').trim().toUpperCase() as UndeliveryStatus
  );
}

export function normalizeUndeliveryStatus(
  raw: string,
  hasFollowUp = false
): UndeliveryStatus {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'SUKSES TERKIRIM' || s === 'TERKIRIM' || s === 'DELIVERED') {
    return 'SUKSES TERKIRIM';
  }
  if (s === 'RETURN' || s === 'RETUR') {
    return 'RETURN';
  }
  if (s === 'CLOSED - KENDALA' || s === 'CLOSED KENDALA' || s === 'KENDALA') {
    return 'CLOSED - KENDALA';
  }
  if (s === 'IN PROGRESS' || s === 'ON PROCESS') {
    return 'IN PROGRESS';
  }
  if (s === 'OPEN') {
    return 'OPEN';
  }
  return hasFollowUp ? 'IN PROGRESS' : 'OPEN';
}

export function detectUndeliveryStatus(
  rawSystemStatus: string,
  currentMonStatus: string
): UndeliveryStatus {
  const s = String(rawSystemStatus || '').trim().toUpperCase();
  const curr = String(currentMonStatus || '').trim().toUpperCase();

  if (
    s === 'SUCCESS' ||
    s.includes('DELIVERED') ||
    s.includes('TERKIRIM') ||
    s.includes('PROOF OF DELIVERY') ||
    /\bPOD\b/.test(s)
  ) {
    return 'SUKSES TERKIRIM';
  }

  if (s.includes('RETURN') || s.includes('RETUR') || /\bRTO\b/.test(s)) {
    return 'RETURN';
  }

  if (
    s.includes('DAMAGE') ||
    s.includes('BREACH') ||
    s.includes('MISSING') ||
    s.includes('LOST') ||
    s.includes('HILANG') ||
    s.includes('RUSAK') ||
    s.includes('TIDAK RESPON') ||
    s.includes('NO RESPONSE')
  ) {
    return 'CLOSED - KENDALA';
  }

  if (isUndeliveryClosed(curr)) return curr as UndeliveryStatus;
  if (curr === 'IN PROGRESS') return 'IN PROGRESS';
  return 'OPEN';
}

export function getJakartaParts(date: Date = new Date()): {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
} {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const hour = pick('hour');
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: hour === 24 ? 0 : hour,
    minute: pick('minute'),
  };
}

export function getJakartaTodayMidday(): Date {
  const p = getJakartaParts(new Date());
  return new Date(p.year, p.month - 1, p.day, 12, 0, 0, 0);
}

export function getJakartaTodayIso(): string {
  const p = getJakartaParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function formatJakartaDateTime(date: Date = new Date()): string {
  const p = getJakartaParts(date);
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export type UndeliveryDateOrder = 'DMY' | 'MDY';

function resolveDayMonth(
  first: number,
  second: number,
  order: UndeliveryDateOrder
): { day: number; month: number } | null {
  let day = order === 'MDY' ? second : first;
  let month = order === 'MDY' ? first : second;
  // Unambiguous fallback: if preferred month exceeds 12 and day fits in 1..12, swap cleanly
  if (month > 12 && day >= 1 && day <= 12) {
    const tmp = day;
    day = month;
    month = tmp;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { day, month };
}

export function parseFlexibleUndeliveryDate(
  val: string | Date | null | undefined,
  order: UndeliveryDateOrder = 'DMY'
): Date | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const p = getJakartaParts(val);
    return new Date(p.year, p.month - 1, p.day, 12, 0, 0, 0);
  }

  const raw = String(val).trim();
  if (!raw || raw.toUpperCase() === '#N/A' || raw === '-' || raw === '0') return null;
  const clean = raw.split(' ')[0].trim();
  if (!clean) return null;

  // yyyy-MM-dd or yyyy/MM/dd
  let m = clean.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // dd/MM/yyyy or MM/dd/yyyy
  m = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const dm = resolveDayMonth(Number(m[1]), Number(m[2]), order);
    if (!dm) return null;
    const year = Number(m[3]);
    const d = new Date(year, dm.month - 1, dm.day, 12, 0, 0, 0);
    if (Number.isNaN(d.getTime()) || d.getMonth() !== dm.month - 1) return null;
    return d;
  }

  // dd/MM/yy or MM/dd/yy
  m = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
  if (m) {
    const dm = resolveDayMonth(Number(m[1]), Number(m[2]), order);
    if (!dm) return null;
    const year = 2000 + Number(m[3]);
    const d = new Date(year, dm.month - 1, dm.day, 12, 0, 0, 0);
    if (Number.isNaN(d.getTime()) || d.getMonth() !== dm.month - 1) return null;
    return d;
  }

  // dd-Dec-26 or 1-Dec-2026
  m = clean.match(/^(\d{1,2})[-\s/]([a-zA-Z]{3,})[-\s/](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const monthIdx = MONTH_SHORT_MAP[m[2].slice(0, 3).toLowerCase()];
    const rawYear = Number(m[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (monthIdx === undefined || day < 1 || day > 31) return null;
    const d = new Date(year, monthIdx, day, 12, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // dd/MM or MM/dd (current Jakarta year)
  m = clean.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (m) {
    const dm = resolveDayMonth(Number(m[1]), Number(m[2]), order);
    if (!dm) return null;
    const nowYear = getJakartaParts(new Date()).year;
    const d = new Date(nowYear, dm.month - 1, dm.day, 12, 0, 0, 0);
    if (Number.isNaN(d.getTime()) || d.getMonth() !== dm.month - 1) return null;
    return d;
  }

  return null;
}

export function swapIsoDayMonth(iso: string | null | undefined): string | null {
  const m = String(iso || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (day < 1 || day > 12 || month < 1 || month > 12 || day === month) return null;
  const swapped = new Date(year, day - 1, month, 12, 0, 0, 0);
  if (
    Number.isNaN(swapped.getTime()) ||
    swapped.getFullYear() !== year ||
    swapped.getMonth() !== day - 1 ||
    swapped.getDate() !== month
  ) {
    return null;
  }
  return `${year}-${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}`;
}

export function isDateLikeToken(val: string): boolean {
  const s = String(val || '').trim();
  if (!s) return false;
  return (
    /^\d{1,4}[/-]\d{1,2}([/-]\d{2,4})?$/.test(s) ||
    /^\d{1,2}[-\s/][a-zA-Z]{3,}[-\s/]\d{2,4}$/.test(s)
  );
}

export function toIsoDateKey(
  val: string | Date | null | undefined,
  order: UndeliveryDateOrder = 'DMY'
): string {
  const d = parseFlexibleUndeliveryDate(val, order);
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatUndeliveryDateDisplay(val: string | null | undefined): string {
  if (!val) return '-';
  const d = parseFlexibleUndeliveryDate(val);
  if (!d) return String(val).trim() || '-';
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${m}/${d.getFullYear()}`;
}

export function calculateUndeliveryAging(
  tglEntryIso: string | null | undefined,
  todayMidday?: Date
): { label: string; days: number } {
  if (!tglEntryIso) return { label: 'H+00', days: 0 };
  const entry = parseFlexibleUndeliveryDate(tglEntryIso);
  if (!entry) return { label: 'H+00', days: 0 };
  const today = todayMidday || getJakartaTodayMidday();
  const diffDays = Math.max(0, Math.round((today.getTime() - entry.getTime()) / 86400000));
  return {
    label: `H+${String(diffDays).padStart(2, '0')}`,
    days: diffDays,
  };
}

