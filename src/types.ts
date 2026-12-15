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
