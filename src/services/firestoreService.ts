import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import {
  BOOTSTRAPPED_SUPERADMIN_EMAIL,
  COMPLAINT_STATUS_META,
  ComplaintCategory,
  ComplaintChannel,
  ComplaintFollowUp,
  ComplaintFollowUpAction,
  ComplaintFollowUpChannel,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintTicket,
  CourierLocation,
  FIELD_LIMITS,
  FIELD_PATTERNS,
  NotificationItem,
  NotificationType,
  PickupLog,
  PickupLogAction,
  PickupRequest,
  PickupStatus,
  RETUR_LIMITS,
  ReturItem,
  ReturMasterOption,
  SALATIGA_CENTER_COORDS,
  STATUS_META,
  SalatigaDistrict,
  SavedCustomer,
  StaffAccount,
  UNDELIVERY_LIMITS,
  UndeliveryItem,
  UndeliveryLog,
  UndeliveryLogSource,
  UndeliveryStatus,
  UserProfile,
  UserRole,
  canAccessReturFeature,
  canDeleteComplaints,
  canExecutePickupTasks,
  canManageCustomerDirectory,
  canManageReturAdmin,
  canMergeCustomerDuplicates,
  canReopenClosedComplaints,
  canReopenFailedPickups,
  detectUndeliveryStatus,
  formatJakartaDateTime,
  getJakartaTodayIso,
  normalizeResi,
  normalizeUndeliveryStatus,
  sanitizeAwbDocId,
  toIsoDateKey,
} from '../types';
import type {
  ParsedApexRow,
  ParsedLogHistoryRow,
  ParsedUndeliveryImportRow,
} from '../utils/undeliveryParser';

function toDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateTicketCode(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const seq = String(Math.floor(100 + Math.random() * 900));
  return `SLG-${ymd}-${seq}`;
}

export function generateComplaintTicketCode(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const seq = String(Math.floor(100 + Math.random() * 900));
  return `CMP-${ymd}-${seq}`;
}

export function generateReturBatchCode(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const hm = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const seq = String(Math.floor(1000 + Math.random() * 9000));
  return `RTR-${ymd}-${hm}-${seq}`;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function mapStaffAccount(id: string, data: Record<string, unknown>): StaffAccount {
  return {
    id,
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    phone: String(data.phone || ''),
    role: (data.role as UserRole) || 'kurir',
    vehicleInfo: data.vehicleInfo ? String(data.vehicleInfo) : undefined,
    isActive: Boolean(data.isActive),
    linkedUid: data.linkedUid ? String(data.linkedUid) : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapUserProfile(id: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: String(data.uid || id),
    inviteId: data.inviteId ? String(data.inviteId) : undefined,
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    phone: String(data.phone || ''),
    role: (data.role as UserRole) || 'kurir',
    vehicleInfo: data.vehicleInfo ? String(data.vehicleInfo) : undefined,
    isActive: Boolean(data.isActive),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapPickup(id: string, data: Record<string, unknown>): PickupRequest {
  return {
    id,
    ticketCode: String(data.ticketCode || ''),
    customerName: String(data.customerName || ''),
    customerPhone: String(data.customerPhone || ''),
    address: String(data.address || ''),
    district: data.district ? (data.district as SalatigaDistrict) : undefined,
    lat: Number(data.lat ?? SALATIGA_CENTER_COORDS.lat),
    lng: Number(data.lng ?? SALATIGA_CENTER_COORDS.lng),
    packageCount: Number(data.packageCount ?? 1),
    estimatedWeightKg: Number(data.estimatedWeightKg ?? 1),
    notes: data.notes ? String(data.notes) : undefined,
    rawWhatsappText: data.rawWhatsappText ? String(data.rawWhatsappText) : undefined,
    status: (data.status as PickupStatus) || 'assigned',
    assignedCourierId: String(data.assignedCourierId || ''),
    assignedCourierName: String(data.assignedCourierName || ''),
    createdById: String(data.createdById || ''),
    createdByName: String(data.createdByName || ''),
    inputOperatorName: data.inputOperatorName ? String(data.inputOperatorName) : undefined,
    inputOperatorUid: data.inputOperatorUid ? String(data.inputOperatorUid) : undefined,
    proofPhotoUrl: data.proofPhotoUrl ? String(data.proofPhotoUrl) : undefined,
    proofNote: data.proofNote ? String(data.proofNote) : undefined,
    failureReason: data.failureReason ? String(data.failureReason) : undefined,
    areaMismatchNote: data.areaMismatchNote ? String(data.areaMismatchNote) : undefined,
    reassignmentCount: Number(data.reassignmentCount ?? 0),
    dateKey: String(data.dateKey || getTodayDateKey()),
    lastCorrectionId: data.lastCorrectionId ? String(data.lastCorrectionId) : undefined,
    assignedAt: toDate(data.assignedAt),
    pickedUpAt: toDate(data.pickedUpAt),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapPickupLog(id: string, data: Record<string, unknown>): PickupLog {
  return {
    id,
    action: (data.action as PickupLogAction) || 'status_changed',
    actorId: String(data.actorId || ''),
    actorName: String(data.actorName || ''),
    actorRole: (data.actorRole as UserRole) || 'cs',
    fromCourierName: data.fromCourierName ? String(data.fromCourierName) : undefined,
    toCourierName: data.toCourierName ? String(data.toCourierName) : undefined,
    fromStatus: data.fromStatus ? (data.fromStatus as PickupStatus) : undefined,
    toStatus: data.toStatus ? (data.toStatus as PickupStatus) : undefined,
    reason: data.reason ? String(data.reason) : undefined,
    note: String(data.note || ''),
    timestamp: toDate(data.timestamp),
  };
}

export function mapCourierLocation(id: string, data: Record<string, unknown>): CourierLocation {
  return {
    courierId: String(data.courierId || id),
    courierName: String(data.courierName || ''),
    lat: Number(data.lat ?? SALATIGA_CENTER_COORDS.lat),
    lng: Number(data.lng ?? SALATIGA_CENTER_COORDS.lng),
    accuracy: typeof data.accuracy === 'number' ? data.accuracy : undefined,
    isSharing: Boolean(data.isSharing),
    activePickupId: data.activePickupId ? String(data.activePickupId) : undefined,
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapNotification(id: string, data: Record<string, unknown>): NotificationItem {
  return {
    id,
    targetUserId: String(data.targetUserId || ''),
    title: String(data.title || ''),
    message: String(data.message || ''),
    type: (data.type as NotificationType) || 'new_pickup',
    pickupId: String(data.pickupId || ''),
    ticketCode: String(data.ticketCode || ''),
    isRead: Boolean(data.isRead),
    createdById: String(data.createdById || ''),
    createdAt: toDate(data.createdAt),
  };
}

export function mapSavedCustomer(id: string, data: Record<string, unknown>): SavedCustomer {
  return {
    id,
    customerName: String(data.customerName || ''),
    customerPhone: String(data.customerPhone || ''),
    address: String(data.address || ''),
    lat: Number(data.lat ?? SALATIGA_CENTER_COORDS.lat),
    lng: Number(data.lng ?? SALATIGA_CENTER_COORDS.lng),
    notes: data.notes ? String(data.notes) : undefined,
    usageCount: Number(data.usageCount ?? 1),
    lastPickupId: data.lastPickupId ? String(data.lastPickupId) : undefined,
    lastTicketCode: data.lastTicketCode ? String(data.lastTicketCode) : undefined,
    lastPickupAt: toDate(data.lastPickupAt),
    createdById: String(data.createdById || ''),
    lastUsedById: data.lastUsedById ? String(data.lastUsedById) : undefined,
    ignoredDuplicateIds: Array.isArray(data.ignoredDuplicateIds)
      ? data.ignoredDuplicateIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
      : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapComplaintTicket(id: string, data: Record<string, unknown>): ComplaintTicket {
  return {
    id,
    ticketCode: String(data.ticketCode || ''),
    awbNumber: data.awbNumber ? String(data.awbNumber) : undefined,
    relatedPickupCode: data.relatedPickupCode ? String(data.relatedPickupCode) : undefined,
    customerName: String(data.customerName || ''),
    customerPhone: String(data.customerPhone || ''),
    category: (data.category as ComplaintCategory) || 'lainnya',
    priority: (data.priority as ComplaintPriority) || 'normal',
    status: (data.status as ComplaintStatus) || 'open',
    sourceChannel: (data.sourceChannel as ComplaintChannel) || 'whatsapp',
    summary: String(data.summary || ''),
    description: String(data.description || ''),
    picUid: data.picUid ? String(data.picUid) : undefined,
    picName: data.picName ? String(data.picName) : undefined,
    nextFollowUpDate: data.nextFollowUpDate ? String(data.nextFollowUpDate) : undefined,
    lastFollowUpNote: data.lastFollowUpNote ? String(data.lastFollowUpNote) : undefined,
    lastFollowUpAt: toDate(data.lastFollowUpAt),
    followUpCount: Number(data.followUpCount ?? 0),
    resolutionNote: data.resolutionNote ? String(data.resolutionNote) : undefined,
    createdById: String(data.createdById || ''),
    createdByName: String(data.createdByName || ''),
    updatedById: data.updatedById ? String(data.updatedById) : undefined,
    resolvedAt: toDate(data.resolvedAt),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapComplaintFollowUp(id: string, data: Record<string, unknown>): ComplaintFollowUp {
  return {
    id,
    action: (data.action as ComplaintFollowUpAction) || 'follow_up',
    channel: data.channel ? (data.channel as ComplaintFollowUpChannel) : undefined,
    fromStatus: data.fromStatus ? (data.fromStatus as ComplaintStatus) : undefined,
    toStatus: data.toStatus ? (data.toStatus as ComplaintStatus) : undefined,
    note: String(data.note || ''),
    nextFollowUpDate: data.nextFollowUpDate ? String(data.nextFollowUpDate) : undefined,
    actorId: String(data.actorId || ''),
    actorName: String(data.actorName || ''),
    actorRole: (data.actorRole as UserRole) || 'cs',
    timestamp: toDate(data.timestamp),
  };
}

function hashFnv1a32(input: string, seed = 0x811c9dc5): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}

export function buildSavedCustomerDocId(
  customerName: string,
  customerPhone: string,
  address: string
): string {
  const normName = customerName.trim().toLowerCase().replace(/\s+/g, ' ');
  const normPhone = customerPhone.trim().replace(/[\s-]+/g, '');
  const normAddress = address.trim().toLowerCase().replace(/\s+/g, ' ');
  const composite = `${normName}|${normPhone}|${normAddress}`;
  const h1 = hashFnv1a32(composite, 0x811c9dc5);
  const h2 = hashFnv1a32(`${normAddress}|${normName}|${normPhone}`, 0x9e3779b9);
  const slug = normName
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'cust';
  return `cust_${slug}_${h1}_${h2}`.slice(0, 64);
}

export type AuthResolution =
  | { status: 'ready'; profile: UserProfile }
  | { status: 'uninvited'; email: string }
  | { status: 'inactive'; email: string };

export async function resolveOrCreateUserProfile(user: User): Promise<AuthResolution> {
  const email = (user.email || '').toLowerCase().trim();
  const userRef = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  if (existingSnap.exists()) {
    const profile = mapUserProfile(existingSnap.id, existingSnap.data());
    if (email && email !== BOOTSTRAPPED_SUPERADMIN_EMAIL) {
      try {
        const qStaff = query(
          collection(db, 'staff_accounts'),
          where('email', '==', email),
          limit(5)
        );
        const staffSnaps = await getDocs(qStaff);
        for (const sDoc of staffSnaps.docs) {
          const sData = sDoc.data();
          if (!sData.linkedUid && sData.isActive === true) {
            await updateDoc(doc(db, 'staff_accounts', sDoc.id), {
              linkedUid: user.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } catch {
        // Non-fatal: continue with existing user profile
      }
    }
    if (!profile.isActive) {
      return { status: 'inactive', email };
    }
    return { status: 'ready', profile };
  }

  // Bootstrapped owner auto-provisions as Superadmin
  if (email === BOOTSTRAPPED_SUPERADMIN_EMAIL) {
    const profilePayload = {
      uid: user.uid,
      email,
      displayName: (user.displayName || 'Superadmin JNE Salatiga').slice(0, FIELD_LIMITS.displayNameMax),
      phone: '08112900001',
      role: 'superadmin' as UserRole,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, profilePayload);
      const staffId = `stf_owner_${user.uid.slice(0, 12)}`;
      const staffRef = doc(db, 'staff_accounts', staffId);
      const staffSnap = await getDoc(staffRef);
      if (!staffSnap.exists()) {
        await setDoc(staffRef, {
          email,
          displayName: profilePayload.displayName,
          phone: profilePayload.phone,
          role: 'superadmin',
          isActive: true,
          linkedUid: user.uid,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const createdSnap = await getDoc(userRef);
      return {
        status: 'ready',
        profile: mapUserProfile(createdSnap.id, createdSnap.data() || {}),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  }

  // Check staff_accounts invite allowlist
  try {
    const q = query(
      collection(db, 'staff_accounts'),
      where('email', '==', email),
      limit(1)
    );
    const inviteSnaps = await getDocs(q);
    if (inviteSnaps.empty) {
      return { status: 'uninvited', email };
    }

    const inviteDoc = inviteSnaps.docs[0];
    const invite = mapStaffAccount(inviteDoc.id, inviteDoc.data());
    if (!invite.isActive) {
      return { status: 'inactive', email };
    }

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: user.uid,
      inviteId: invite.id,
      email,
      displayName: invite.displayName.slice(0, FIELD_LIMITS.displayNameMax),
      phone: invite.phone.slice(0, FIELD_LIMITS.phoneMax),
      role: invite.role,
      ...(invite.vehicleInfo ? { vehicleInfo: invite.vehicleInfo } : {}),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'staff_accounts', invite.id), {
      linkedUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const createdSnap = await getDoc(userRef);
    return {
      status: 'ready',
      profile: mapUserProfile(createdSnap.id, createdSnap.data() || {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function createStaffAccount(
  actorUid: string,
  input: {
    email: string;
    displayName: string;
    phone: string;
    role: UserRole;
    vehicleInfo?: string;
    linkedUid?: string;
  }
): Promise<string> {
  const email = input.email.trim().toLowerCase().slice(0, FIELD_LIMITS.emailMax);
  const displayName = input.displayName.trim().slice(0, FIELD_LIMITS.displayNameMax);
  const phone = input.phone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const vehicleInfo = (input.vehicleInfo || '').trim().slice(0, FIELD_LIMITS.vehicleInfoMax);

  if (!FIELD_PATTERNS.email.test(email)) {
    throw new Error('Format email atau username tidak valid.');
  }
  if (displayName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (!FIELD_PATTERNS.phone.test(phone)) {
    throw new Error('Format nomor HP/WA tidak valid (8–24 digit).');
  }

  const accountId = makeSafeId('stf');
  try {
    await setDoc(doc(db, 'staff_accounts', accountId), {
      email,
      displayName,
      phone,
      role: input.role,
      ...(vehicleInfo ? { vehicleInfo } : {}),
      ...(input.linkedUid ? { linkedUid: input.linkedUid } : {}),
      isActive: true,
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return accountId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff_accounts/${accountId}`);
  }
}

export async function updateStaffAccount(
  account: StaffAccount,
  updates: {
    displayName: string;
    phone: string;
    role: UserRole;
    vehicleInfo?: string;
    isActive: boolean;
  }
): Promise<void> {
  const displayName = updates.displayName.trim().slice(0, FIELD_LIMITS.displayNameMax);
  const phone = updates.phone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const vehicleInfo = (updates.vehicleInfo || '').trim().slice(0, FIELD_LIMITS.vehicleInfoMax);

  const batch = writeBatch(db);
  batch.update(doc(db, 'staff_accounts', account.id), {
    displayName,
    phone,
    role: updates.role,
    vehicleInfo,
    isActive: updates.isActive,
    updatedAt: serverTimestamp(),
  });

  if (account.linkedUid) {
    batch.update(doc(db, 'users', account.linkedUid), {
      displayName,
      phone,
      role: updates.role,
      vehicleInfo,
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_accounts/${account.id}`);
  }
}

export async function removeStaffAccount(account: StaffAccount): Promise<void> {
  try {
    if (account.linkedUid) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'staff_accounts', account.id), {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', account.linkedUid), {
        isActive: false,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }
    await deleteDoc(doc(db, 'staff_accounts', account.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff_accounts/${account.id}`);
  }
}

export async function deletePickupTask(actor: UserProfile, pickupId: string): Promise<void> {
  if (actor.role !== 'superadmin' || !actor.isActive) {
    throw new Error('Hanya Superadmin aktif yang dapat menghapus task pickup.');
  }

  try {
    await deleteDoc(doc(db, 'pickups', pickupId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pickups/${pickupId}`);
  }
}

export async function createPickupRequest(
  actor: UserProfile,
  input: {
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
    assignedCourierId: string;
    assignedCourierName: string;
    inputOperatorName?: string;
  }
): Promise<{ pickupId: string; ticketCode: string }> {
  const customerName = input.customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
  const customerPhone = input.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const address = input.address.trim().slice(0, FIELD_LIMITS.addressMax);
  const notes = (input.notes || '').trim().slice(0, FIELD_LIMITS.notesMax);
  const rawWhatsappText = (input.rawWhatsappText || '').trim().slice(0, FIELD_LIMITS.rawWhatsappMax);
  const rawInputOperator = input.inputOperatorName ?? '';
  const trimmedOperatorName = rawInputOperator.trim().slice(0, FIELD_LIMITS.displayNameMax);

  if (actor.role === 'cs') {
    if (trimmedOperatorName.length < 2) {
      throw new Error(
        'Nama Petugas Input wajib diisi minimal 2 karakter (tidak boleh kosong atau hanya spasi).'
      );
    }
  } else if (rawInputOperator.length > 0 && trimmedOperatorName.length < 2) {
    throw new Error('Nama Petugas Input tidak boleh hanya spasi (minimal 2 karakter).');
  }

  const resolvedOperatorName =
    trimmedOperatorName.length >= 2
      ? trimmedOperatorName
      : actor.displayName.trim().slice(0, FIELD_LIMITS.displayNameMax);

  if (resolvedOperatorName.length < 2) {
    throw new Error('Nama Petugas Input tidak valid.');
  }
  if (customerName.length < 2) throw new Error('Nama pelanggan minimal 2 karakter.');
  if (!FIELD_PATTERNS.phone.test(customerPhone)) {
    throw new Error('Nomor WA pelanggan tidak valid (minimal 8 digit).');
  }
  if (address.length < 5) throw new Error('Alamat pickup minimal 5 karakter.');

  const hasCourier = Boolean(input.assignedCourierId.trim());
  const courierId = hasCourier ? input.assignedCourierId.trim() : '';
  const courierName = hasCourier
    ? input.assignedCourierName.trim().slice(0, FIELD_LIMITS.displayNameMax)
    : 'Belum Ditugaskan';

  const pickupId = makeSafeId('pck');
  const ticketCode = generateTicketCode();
  const logId = makeSafeId('log');
  const notifId = makeSafeId('ntf');
  const dateKey = getTodayDateKey();

  const batch = writeBatch(db);
  batch.set(doc(db, 'pickups', pickupId), {
    ticketCode,
    customerName,
    customerPhone,
    address,
    ...(input.district ? { district: input.district } : {}),
    lat: Number(input.lat),
    lng: Number(input.lng),
    packageCount: Math.max(1, Math.min(9999, Math.round(input.packageCount || 1))),
    estimatedWeightKg: Math.max(0, Math.min(50000, Number(input.estimatedWeightKg || 1))),
    ...(notes ? { notes } : {}),
    ...(rawWhatsappText ? { rawWhatsappText } : {}),
    status: (hasCourier ? 'assigned' : 'pending') as PickupStatus,
    assignedCourierId: courierId,
    assignedCourierName: courierName,
    createdById: actor.uid,
    createdByName: actor.displayName.slice(0, FIELD_LIMITS.displayNameMax),
    inputOperatorName: resolvedOperatorName,
    inputOperatorUid: actor.uid,
    reassignmentCount: 0,
    dateKey,
    ...(hasCourier ? { assignedAt: serverTimestamp() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const areaSuffix = input.district ? ` (Area ${input.district})` : '';
  const districtParen = input.district ? ` (${input.district})` : '';

  batch.set(doc(db, 'pickups', pickupId, 'logs', logId), {
    action: 'created' as PickupLogAction,
    actorId: actor.uid,
    actorName: actor.displayName.slice(0, FIELD_LIMITS.displayNameMax),
    actorRole: actor.role,
    ...(hasCourier ? { toCourierName: courierName } : {}),
    note: (hasCourier
      ? `Tiket pickup dibuat oleh petugas ${resolvedOperatorName} dan ditugaskan ke ${courierName}${areaSuffix}.`
      : `Tiket pickup dibuat oleh petugas ${resolvedOperatorName} dan masuk ke Pickup List${input.district ? ` (Area ${input.district}, menunggu penugasan kurir)` : ' (menunggu penugasan kurir)'}.`
    ).slice(0, FIELD_LIMITS.notesMax),
    timestamp: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    targetUserId: hasCourier ? courierId : 'role:cs_admin',
    title: hasCourier ? `Pickup Baru · ${ticketCode}` : `Pickup List Baru · ${ticketCode}`,
    message: (hasCourier
      ? `${customerName}${districtParen} — ${input.packageCount} koli. Segera proses penjemputan.`
      : `${customerName}${districtParen} — ${input.packageCount} koli masuk ke Pickup List menunggu assign kurir.`
    ).slice(0, 320),
    type: 'new_pickup' as NotificationType,
    pickupId,
    ticketCode,
    isRead: false,
    createdById: actor.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pickups/${pickupId}`);
  }

  // Non-blocking auto-save of customer address profile for autocomplete suggestions
  await upsertSavedCustomerFromPickup(actor, {
    customerName,
    customerPhone,
    address,
    lat: Number(input.lat),
    lng: Number(input.lng),
    notes,
    pickupId,
    ticketCode,
  }).catch(() => undefined);

  return { pickupId, ticketCode };
}

export async function upsertSavedCustomerFromPickup(
  actor: UserProfile,
  params: {
    customerName: string;
    customerPhone: string;
    address: string;
    lat: number;
    lng: number;
    notes?: string;
    pickupId: string;
    ticketCode: string;
  }
): Promise<string> {
  const customerName = params.customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
  const customerPhone = params.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const address = params.address.trim().slice(0, FIELD_LIMITS.addressMax);
  const cleanNotes = (params.notes || '').trim().slice(0, FIELD_LIMITS.notesMax);

  if (customerName.length < 2 || !FIELD_PATTERNS.phone.test(customerPhone) || address.length < 5) {
    return '';
  }

  const customerId = buildSavedCustomerDocId(customerName, customerPhone, address);
  const customerRef = doc(db, 'saved_customers', customerId);
  const lat = Math.max(-90, Math.min(90, Number(params.lat) || SALATIGA_CENTER_COORDS.lat));
  const lng = Math.max(-180, Math.min(180, Number(params.lng) || SALATIGA_CENTER_COORDS.lng));

  const existingSnap = await getDoc(customerRef);
  if (!existingSnap.exists()) {
    await setDoc(customerRef, {
      customerName,
      customerPhone,
      address,
      lat,
      lng,
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      usageCount: 1,
      lastPickupId: params.pickupId,
      lastTicketCode: params.ticketCode,
      lastPickupAt: serverTimestamp(),
      createdById: actor.uid,
      lastUsedById: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return customerId;
  }

  const existingData = existingSnap.data();
  const prevCount = Math.max(1, Number(existingData.usageCount || 1));
  const nextCount = Math.min(100000, prevCount + 1);

  await updateDoc(customerRef, {
    lat,
    lng,
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    usageCount: nextCount,
    lastUsedById: actor.uid,
    lastPickupId: params.pickupId,
    lastTicketCode: params.ticketCode,
    lastPickupAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return customerId;
}

export async function updateSavedCustomerDetails(
  actor: UserProfile,
  customerId: string,
  updates: {
    customerName: string;
    customerPhone: string;
    address: string;
    lat: number;
    lng: number;
    notes?: string;
  }
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canManageCustomerDirectory(effectiveRole)) {
    throw new Error(
      'Hanya Control Tower Lead (Superadmin) dan Branch Head yang dapat mengedit data pelanggan tersimpan.'
    );
  }

  const customerName = updates.customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
  const customerPhone = updates.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const address = updates.address.trim().slice(0, FIELD_LIMITS.addressMax);
  const notes = (updates.notes || '').trim().slice(0, FIELD_LIMITS.notesMax);

  if (customerName.length < 2) throw new Error('Nama pengirim minimal 2 karakter.');
  if (!FIELD_PATTERNS.phone.test(customerPhone)) {
    throw new Error('Nomor WA pengirim tidak valid (8–24 digit).');
  }
  if (address.length < 5) throw new Error('Alamat pickup minimal 5 karakter.');

  const lat = Math.max(-90, Math.min(90, Number(updates.lat) || SALATIGA_CENTER_COORDS.lat));
  const lng = Math.max(-180, Math.min(180, Number(updates.lng) || SALATIGA_CENTER_COORDS.lng));

  try {
    await updateDoc(doc(db, 'saved_customers', customerId), {
      customerName,
      customerPhone,
      address,
      lat,
      lng,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `saved_customers/${customerId}`);
  }
}

export async function deleteSavedCustomer(
  actor: UserProfile,
  customerId: string
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canManageCustomerDirectory(effectiveRole)) {
    throw new Error(
      'Hanya Control Tower Lead (Superadmin) dan Branch Head yang dapat menghapus data pelanggan tersimpan.'
    );
  }

  try {
    await deleteDoc(doc(db, 'saved_customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `saved_customers/${customerId}`);
  }
}

export async function mergeSavedCustomers(
  actor: UserProfile,
  primaryCustomerId: string,
  duplicateCustomerIds: string[],
  options: {
    adoptPinnedCoords?: boolean;
    mergeNotes?: boolean;
  } = {}
): Promise<{ mergedCount: number; newUsageCount: number }> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canMergeCustomerDuplicates(effectiveRole)) {
    throw new Error(
      'Hanya Control Tower Lead (Superadmin) yang dapat menggabungkan dan menghapus data pelanggan duplikat.'
    );
  }

  const uniqueDuplicateIds = Array.from(
    new Set(
      duplicateCustomerIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && id !== primaryCustomerId)
    )
  ).slice(0, 20);

  if (uniqueDuplicateIds.length === 0) {
    throw new Error('Pilih minimal 1 data duplikat untuk digabungkan dan dihapus.');
  }

  const primaryRef = doc(db, 'saved_customers', primaryCustomerId);
  const dupRefs = uniqueDuplicateIds.map((id) => doc(db, 'saved_customers', id));

  const [primarySnap, ...dupSnaps] = await Promise.all([
    getDoc(primaryRef),
    ...dupRefs.map((refItem) => getDoc(refItem)),
  ]);

  if (!primarySnap.exists()) {
    throw new Error('Data pelanggan utama tidak ditemukan atau sudah dihapus.');
  }

  const existingDupSnaps = dupSnaps.filter((snap) => snap.exists());
  if (existingDupSnaps.length === 0) {
    throw new Error('Data pelanggan duplikat yang dipilih sudah tidak tersedia.');
  }

  const primaryData = primarySnap.data() as Record<string, unknown>;
  const primaryCount = Math.max(1, Number(primaryData.usageCount || 1));
  const addedCount = existingDupSnaps.reduce(
    (sum, snap) => sum + Math.max(1, Number(snap.data().usageCount || 1)),
    0
  );
  const newUsageCount = Math.min(100000, primaryCount + addedCount);

  const allSources: Record<string, unknown>[] = [
    primaryData,
    ...existingDupSnaps.map((s) => s.data() as Record<string, unknown>),
  ];

  // Keep the most recent pickup reference across primary and merged duplicates
  let latestSource = primaryData;
  let latestMs =
    toDate(primaryData.lastPickupAt)?.getTime() ??
    toDate(primaryData.updatedAt)?.getTime() ??
    0;

  for (const src of allSources) {
    const ms =
      toDate(src.lastPickupAt)?.getTime() ??
      toDate(src.updatedAt)?.getTime() ??
      0;
    if (ms > latestMs) {
      latestMs = ms;
      latestSource = src;
    }
  }

  let nextLat = Math.max(
    -90,
    Math.min(90, Number(primaryData.lat ?? SALATIGA_CENTER_COORDS.lat))
  );
  let nextLng = Math.max(
    -180,
    Math.min(180, Number(primaryData.lng ?? SALATIGA_CENTER_COORDS.lng))
  );

  const primaryIsDefaultCoords =
    Math.abs(nextLat - SALATIGA_CENTER_COORDS.lat) < 0.0001 &&
    Math.abs(nextLng - SALATIGA_CENTER_COORDS.lng) < 0.0001;

  if (options.adoptPinnedCoords !== false && primaryIsDefaultCoords) {
    for (const snap of existingDupSnaps) {
      const d = snap.data() as Record<string, unknown>;
      const dLat = Number(d.lat ?? SALATIGA_CENTER_COORDS.lat);
      const dLng = Number(d.lng ?? SALATIGA_CENTER_COORDS.lng);
      const isDefault =
        Math.abs(dLat - SALATIGA_CENTER_COORDS.lat) < 0.0001 &&
        Math.abs(dLng - SALATIGA_CENTER_COORDS.lng) < 0.0001;
      if (!isDefault && Number.isFinite(dLat) && Number.isFinite(dLng)) {
        nextLat = Math.max(-90, Math.min(90, dLat));
        nextLng = Math.max(-180, Math.min(180, dLng));
        break;
      }
    }
  }

  let nextNotes = String(primaryData.notes || '').trim();
  if (options.mergeNotes !== false) {
    const noteParts: string[] = [];
    const seenLower = new Set<string>();
    for (const src of allSources) {
      const n = String(src.notes || '').trim();
      if (n && !seenLower.has(n.toLowerCase())) {
        seenLower.add(n.toLowerCase());
        noteParts.push(n);
      }
    }
    if (noteParts.length > 0) {
      nextNotes = noteParts.join(' · ').slice(0, FIELD_LIMITS.notesMax);
    }
  }

  const updatePayload: Record<string, unknown> = {
    lat: nextLat,
    lng: nextLng,
    usageCount: newUsageCount,
    lastUsedById: actor.uid,
    updatedAt: serverTimestamp(),
  };

  if (nextNotes) {
    updatePayload.notes = nextNotes;
  }

  const latestPickupId = String(latestSource.lastPickupId || '').trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(latestPickupId)) {
    updatePayload.lastPickupId = latestPickupId;
  }

  const latestTicketCode = String(latestSource.lastTicketCode || '').trim();
  if (FIELD_PATTERNS.ticketCode.test(latestTicketCode)) {
    updatePayload.lastTicketCode = latestTicketCode;
  }

  if (latestSource.lastPickupAt instanceof Timestamp) {
    updatePayload.lastPickupAt = latestSource.lastPickupAt;
  }

  const deletedSet = new Set(existingDupSnaps.map((s) => s.id));
  if (Array.isArray(primaryData.ignoredDuplicateIds)) {
    const cleanedIgnored = primaryData.ignoredDuplicateIds
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !deletedSet.has(id))
      .slice(0, 50);
    updatePayload.ignoredDuplicateIds = cleanedIgnored;
  }

  const batch = writeBatch(db);
  batch.update(primaryRef, updatePayload);
  for (const dupSnap of existingDupSnaps) {
    batch.delete(dupSnap.ref);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `saved_customers/${primaryCustomerId}`);
  }

  return {
    mergedCount: existingDupSnaps.length,
    newUsageCount,
  };
}

export async function setCustomerDuplicateIgnored(
  actor: UserProfile,
  customerIdA: string,
  customerIdB: string,
  ignore: boolean
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canMergeCustomerDuplicates(effectiveRole)) {
    throw new Error(
      'Hanya Control Tower Lead (Superadmin) yang dapat menandai atau membatalkan pengecualian duplikat.'
    );
  }

  if (!customerIdA || !customerIdB || customerIdA === customerIdB) {
    throw new Error('Pasangan data pelanggan tidak valid.');
  }

  const refA = doc(db, 'saved_customers', customerIdA);
  const refB = doc(db, 'saved_customers', customerIdB);
  const [snapA, snapB] = await Promise.all([getDoc(refA), getDoc(refB)]);

  if (!snapA.exists() || !snapB.exists()) {
    throw new Error('Salah satu data pelanggan tidak ditemukan.');
  }

  const rawListA: unknown[] = Array.isArray(snapA.data().ignoredDuplicateIds)
    ? snapA.data().ignoredDuplicateIds
    : [];
  const rawListB: unknown[] = Array.isArray(snapB.data().ignoredDuplicateIds)
    ? snapB.data().ignoredDuplicateIds
    : [];

  const listA = rawListA.filter((id): id is string => typeof id === 'string' && id.length > 0);
  const listB = rawListB.filter((id): id is string => typeof id === 'string' && id.length > 0);

  const nextA = ignore
    ? Array.from(new Set([...listA, customerIdB])).slice(-50)
    : listA.filter((id) => id !== customerIdB);
  const nextB = ignore
    ? Array.from(new Set([...listB, customerIdA])).slice(-50)
    : listB.filter((id) => id !== customerIdA);

  const batch = writeBatch(db);
  batch.update(refA, {
    ignoredDuplicateIds: nextA,
    lastUsedById: actor.uid,
    updatedAt: serverTimestamp(),
  });
  batch.update(refB, {
    ignoredDuplicateIds: nextB,
    lastUsedById: actor.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `saved_customers/${customerIdA}`);
  }
}

export async function updatePickupDetails(
  actor: UserProfile,
  pickup: PickupRequest,
  updates: {
    customerName: string;
    customerPhone: string;
    address: string;
    lat: number;
    lng: number;
    packageCount: number;
    estimatedWeightKg: number;
    notes?: string;
  }
): Promise<void> {
  const customerName = updates.customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
  const customerPhone = updates.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const address = updates.address.trim().slice(0, FIELD_LIMITS.addressMax);
  const notes = (updates.notes || '').trim().slice(0, FIELD_LIMITS.notesMax);

  if (customerName.length < 2) throw new Error('Nama pengirim minimal 2 karakter.');
  if (!FIELD_PATTERNS.phone.test(customerPhone)) {
    throw new Error('Nomor WA pengirim tidak valid (8–24 digit).');
  }
  if (address.length < 5) throw new Error('Alamat pickup minimal 5 karakter.');

  const batch = writeBatch(db);
  batch.update(doc(db, 'pickups', pickup.id), {
    customerName,
    customerPhone,
    address,
    lat: Number(updates.lat),
    lng: Number(updates.lng),
    packageCount: Math.max(1, Math.min(9999, Math.round(updates.packageCount || 1))),
    estimatedWeightKg: Math.max(0, Math.min(50000, Number(updates.estimatedWeightKg || 1))),
    notes,
    updatedAt: serverTimestamp(),
  });

  const changes: string[] = [];
  if (customerName !== pickup.customerName) {
    changes.push(`Nama: ${pickup.customerName} -> ${customerName}`);
  }
  if (customerPhone !== pickup.customerPhone) {
    changes.push(`HP: ${pickup.customerPhone} -> ${customerPhone}`);
  }
  if (updates.packageCount !== pickup.packageCount) {
    changes.push(`Koli: ${pickup.packageCount} -> ${updates.packageCount}`);
  }

  batch.set(doc(db, 'pickups', pickup.id, 'logs', makeSafeId('log')), {
    action: 'status_changed' as PickupLogAction,
    actorId: actor.uid,
    actorName: actor.displayName.slice(0, FIELD_LIMITS.displayNameMax),
    actorRole: actor.role,
    note: (changes.length > 0
      ? `Data order diperbarui oleh ${actor.displayName} (${changes.join('; ')}).`
      : `Data order pickup diperbarui oleh ${actor.displayName} (${customerName}, ${updates.packageCount} koli).`
    ).slice(0, FIELD_LIMITS.notesMax),
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`);
  }
}

export async function correctPickupStatus(
  actor: UserProfile,
  pickup: PickupRequest,
  updates: {
    toStatus: 'pending' | 'assigned' | 'reassigned_needed' | 'failed';
    reason: string;
    failureReason?: string;
    areaMismatchNote?: string;
  }
): Promise<void> {
  if (actor.role !== 'admin' && actor.role !== 'superadmin') {
    throw new Error('Hanya Hub & Traffic Admin atau Control Tower Lead yang dapat melakukan koreksi status.');
  }
  if (updates.toStatus === pickup.status) {
    throw new Error('Status koreksi harus berbeda dari status saat ini.');
  }
  if (updates.toStatus === 'assigned' && !pickup.assignedCourierId) {
    throw new Error('Order belum memiliki kurir. Gunakan fitur tugaskan kurir terlebih dahulu.');
  }

  const cleanReason = updates.reason.trim().slice(0, 300);
  if (cleanReason.length < 5) {
    throw new Error('Alasan koreksi status wajib diisi minimal 5 karakter.');
  }

  const correctionId = makeSafeId('cor');
  const batch = writeBatch(db);
  const pickupPatch: Record<string, unknown> = {
    status: updates.toStatus,
    lastCorrectionId: correctionId,
    updatedAt: serverTimestamp(),
  };

  if (updates.toStatus === 'pending') {
    pickupPatch.assignedCourierId = '';
    pickupPatch.assignedCourierName = 'Belum Ditugaskan';
  } else if (updates.toStatus === 'failed') {
    const cleanFail = (updates.failureReason || cleanReason).trim().slice(0, FIELD_LIMITS.failureReasonMax);
    if (cleanFail.length < 3) {
      throw new Error('Keterangan alasan gagal wajib diisi.');
    }
    pickupPatch.failureReason = cleanFail;
  } else if (updates.toStatus === 'reassigned_needed') {
    const cleanMismatch = (updates.areaMismatchNote || cleanReason).trim().slice(0, FIELD_LIMITS.areaMismatchNoteMax);
    if (cleanMismatch.length >= 3) {
      pickupPatch.areaMismatchNote = cleanMismatch;
    }
  }

  batch.update(doc(db, 'pickups', pickup.id), pickupPatch);
  batch.set(doc(db, 'pickups', pickup.id, 'logs', correctionId), {
    action: 'status_corrected' as PickupLogAction,
    actorId: actor.uid,
    actorName: actor.displayName.slice(0, FIELD_LIMITS.displayNameMax),
    actorRole: actor.role,
    fromStatus: pickup.status,
    toStatus: updates.toStatus,
    reason: cleanReason,
    note: `Koreksi status (${STATUS_META[pickup.status].label} -> ${STATUS_META[updates.toStatus].label}): ${cleanReason}`.slice(
      0,
      FIELD_LIMITS.notesMax
    ),
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`);
  }
}

export async function reopenFailedPickup(
  actor: UserProfile,
  pickup: PickupRequest
): Promise<void> {
  if (!canReopenFailedPickups(actor.role) || !actor.isActive) {
    throw new Error(
      'Hanya Control Tower Lead, Branch Head, atau Hub & Traffic Admin aktif yang dapat melakukan Re-open.'
    );
  }
  if (pickup.status !== 'failed') {
    throw new Error('Hanya task berstatus Gagal Pickup yang dapat di-Re-open.');
  }

  const prevReasonRaw = (pickup.failureReason || 'Gagal pickup sebelumnya').trim();
  const reason = (
    prevReasonRaw.length >= 5
      ? prevReasonRaw
      : `Alasan gagal sebelumnya: ${prevReasonRaw}`
  ).slice(0, 300);

  const reopenId = makeSafeId('rop');
  const previousCourier = (pickup.assignedCourierName || '').trim();
  const batch = writeBatch(db);

  batch.update(doc(db, 'pickups', pickup.id), {
    status: 'pending' as PickupStatus,
    assignedCourierId: '',
    assignedCourierName: 'Belum Ditugaskan',
    lastCorrectionId: reopenId,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'pickups', pickup.id, 'logs', reopenId), {
    action: 'reopened' as PickupLogAction,
    actorId: actor.uid,
    actorName: actor.displayName.slice(0, FIELD_LIMITS.displayNameMax),
    actorRole: actor.role,
    ...(previousCourier
      ? { fromCourierName: previousCourier.slice(0, FIELD_LIMITS.displayNameMax) }
      : {}),
    fromStatus: 'failed' as PickupStatus,
    toStatus: 'pending' as PickupStatus,
    reason,
    note: `Task di-reopen ke Menunggu Penugasan oleh ${actor.displayName}. Alasan gagal sebelumnya: ${prevReasonRaw}`.slice(
      0,
      FIELD_LIMITS.notesMax
    ),
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`);
  }
}

async function resolveFreshActorIdentity(
  actor: UserProfile,
  options: { requireFresh?: boolean } = {}
): Promise<{ effectiveRole: UserRole; safeActorName: string }> {
  let effectiveRole: UserRole = actor.role;
  let effectiveName = actor.displayName;
  const maxAttempts = options.requireFresh ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const freshUserSnap = await getDoc(doc(db, 'users', actor.uid));
      if (freshUserSnap.exists()) {
        const freshData = freshUserSnap.data();
        if (freshData.isActive === false) {
          throw new Error('Akun Anda sedang dinonaktifkan oleh Control Tower Lead.');
        }
        if (typeof freshData.role === 'string' && freshData.role) {
          effectiveRole = freshData.role as UserRole;
        }
        if (typeof freshData.displayName === 'string' && freshData.displayName.trim()) {
          effectiveName = freshData.displayName.trim();
        }
      }
      break;
    } catch (err) {
      if (err instanceof Error && err.message.includes('dinonaktifkan')) {
        throw err;
      }
      if (attempt < maxAttempts) {
        continue;
      }
      if (options.requireFresh) {
        throw new Error(
          'Gagal memverifikasi status akun terbaru. Periksa koneksi internet lalu coba kirim kembali.'
        );
      }
    }
  }
  return {
    effectiveRole,
    safeActorName: (effectiveName || 'Petugas Operasional').slice(0, FIELD_LIMITS.displayNameMax),
  };
}

export async function returnPickupToBucket(
  actor: UserProfile,
  pickup: PickupRequest,
  note?: string
): Promise<void> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  if (
    effectiveRole !== 'superadmin' &&
    effectiveRole !== 'atasan' &&
    effectiveRole !== 'admin' &&
    effectiveRole !== 'cs'
  ) {
    throw new Error('Hanya Dispatcher, Hub & Traffic Admin, Branch Head, atau Control Tower Lead yang dapat mengembalikan task ke Pickup List.');
  }
  if (pickup.status === 'picked_up' || pickup.status === 'failed') {
    throw new Error('Task yang sudah berstatus Selesai atau Gagal tidak dapat dikembalikan ke Bucket.');
  }

  const oldCourierId = (pickup.assignedCourierId || '').trim();
  const prevCourierName = (pickup.assignedCourierName || '').trim();
  if (!oldCourierId && pickup.status === 'pending') {
    return;
  }

  let oldCourierRecipientExists = false;
  if (oldCourierId && /^[a-zA-Z0-9_-]{1,128}$/.test(oldCourierId)) {
    try {
      const [userSnap, staffSnap] = await Promise.all([
        getDoc(doc(db, 'users', oldCourierId)).catch(() => null),
        getDoc(doc(db, 'staff_accounts', oldCourierId)).catch(() => null),
      ]);
      oldCourierRecipientExists = Boolean(userSnap?.exists() || staffSnap?.exists());
    } catch {
      oldCourierRecipientExists = false;
    }
  }

  const cleanNote = (note || '').trim();
  const nextReassignmentCount = oldCourierId
    ? (pickup.reassignmentCount || 0) + 1
    : pickup.reassignmentCount || 0;

  const batch = writeBatch(db);
  batch.update(doc(db, 'pickups', pickup.id), {
    status: 'pending' as PickupStatus,
    assignedCourierId: '',
    assignedCourierName: 'Belum Ditugaskan',
    areaMismatchNote: '',
    reassignmentCount: nextReassignmentCount,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'pickups', pickup.id, 'logs', makeSafeId('log')), {
    action: 'status_changed' as PickupLogAction,
    actorId: actor.uid,
    actorName: safeActorName,
    actorRole: effectiveRole,
    ...(prevCourierName && prevCourierName !== 'Belum Ditugaskan'
      ? { fromCourierName: prevCourierName.slice(0, FIELD_LIMITS.displayNameMax) }
      : {}),
    fromStatus: pickup.status,
    toStatus: 'pending' as PickupStatus,
    note: (
      cleanNote ||
      (prevCourierName && prevCourierName !== 'Belum Ditugaskan'
        ? `Task dikembalikan dari ${prevCourierName} ke Bucket Pickup List oleh ${safeActorName}.`
        : `Task dikembalikan ke Bucket Pickup List oleh ${safeActorName}.`)
    ).slice(0, FIELD_LIMITS.notesMax),
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`);
  }

  if (oldCourierRecipientExists) {
    await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
      targetUserId: oldCourierId,
      title: `Tugas Ditarik ke Pickup List · ${pickup.ticketCode}`.slice(0, 120),
      message: `Pickup ${pickup.customerName} ditarik kembali ke Bucket Pickup List untuk dijadwalkan ulang.`.slice(0, 320),
      type: 'reassigned' as NotificationType,
      pickupId: pickup.id,
      ticketCode: pickup.ticketCode,
      isRead: false,
      createdById: actor.uid,
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function reassignPickupCourier(
  actor: UserProfile,
  pickup: PickupRequest,
  newCourierId: string,
  newCourierName: string,
  note?: string
): Promise<void> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  const cleanNote = (note || '').trim().slice(0, FIELD_LIMITS.notesMax);
  const isFirstAssignment = !pickup.assignedCourierId || pickup.status === 'pending';
  const oldCourierId = (pickup.assignedCourierId || '').trim();

  let oldCourierRecipientExists = false;
  if (
    !isFirstAssignment &&
    oldCourierId &&
    oldCourierId !== newCourierId &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(oldCourierId)
  ) {
    try {
      const [userSnap, staffSnap] = await Promise.all([
        getDoc(doc(db, 'users', oldCourierId)).catch(() => null),
        getDoc(doc(db, 'staff_accounts', oldCourierId)).catch(() => null),
      ]);
      oldCourierRecipientExists = Boolean(userSnap?.exists() || staffSnap?.exists());
    } catch {
      oldCourierRecipientExists = false;
    }
  }

  const logId = makeSafeId('log');
  const notifNewId = makeSafeId('ntf');
  const batch = writeBatch(db);

  batch.update(doc(db, 'pickups', pickup.id), {
    status: 'assigned' as PickupStatus,
    assignedCourierId: newCourierId,
    assignedCourierName: newCourierName.slice(0, FIELD_LIMITS.displayNameMax),
    reassignmentCount: isFirstAssignment
      ? pickup.reassignmentCount || 0
      : (pickup.reassignmentCount || 0) + 1,
    assignedAt: serverTimestamp(),
    areaMismatchNote: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'pickups', pickup.id, 'logs', logId), {
    action: (isFirstAssignment ? 'assigned' : 'reassigned') as PickupLogAction,
    actorId: actor.uid,
    actorName: safeActorName,
    actorRole: effectiveRole,
    ...(isFirstAssignment
      ? {}
      : { fromCourierName: pickup.assignedCourierName.slice(0, FIELD_LIMITS.displayNameMax) }),
    toCourierName: newCourierName.slice(0, FIELD_LIMITS.displayNameMax),
    note: (
      cleanNote ||
      (isFirstAssignment
        ? `Ditugaskan ke ${newCourierName} melalui Pickup List.`
        : `Penugasan ulang dari ${pickup.assignedCourierName} ke ${newCourierName}.`)
    ).slice(0, FIELD_LIMITS.notesMax),
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`);
  }

  await setDoc(doc(db, 'notifications', notifNewId), {
    targetUserId: newCourierId,
    title: (isFirstAssignment
      ? `Pickup Baru · ${pickup.ticketCode}`
      : `Penugasan Ulang · ${pickup.ticketCode}`
    ).slice(0, 120),
    message: (isFirstAssignment
      ? `Tugas pickup baru untuk Anda: ${pickup.customerName}${pickup.district ? ` (${pickup.district})` : ''}.`
      : `Tugas dialihkan kepada Anda: ${pickup.customerName}${pickup.district ? ` (${pickup.district})` : ''}.`
    ).slice(0, 320),
    type: (isFirstAssignment ? 'new_pickup' : 'reassigned') as NotificationType,
    pickupId: pickup.id,
    ticketCode: pickup.ticketCode,
    isRead: false,
    createdById: actor.uid,
    createdAt: serverTimestamp(),
  }).catch(() => undefined);

  if (oldCourierRecipientExists) {
    const notifOldId = makeSafeId('ntf');
    await setDoc(doc(db, 'notifications', notifOldId), {
      targetUserId: oldCourierId,
      title: `Tugas Dialihkan · ${pickup.ticketCode}`.slice(0, 120),
      message: `Pickup ${pickup.customerName} telah dialihkan ke ${newCourierName}.`.slice(0, 320),
      type: 'reassigned' as NotificationType,
      pickupId: pickup.id,
      ticketCode: pickup.ticketCode,
      isRead: false,
      createdById: actor.uid,
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function assignPickupsBatch(
  actor: UserProfile,
  targetPickups: PickupRequest[],
  newCourierId: string,
  newCourierName: string
): Promise<number> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  const assignable = targetPickups.filter(
    (p) =>
      p.status !== 'picked_up' &&
      p.status !== 'failed' &&
      p.assignedCourierId !== newCourierId
  );
  if (assignable.length === 0) return 0;

  const batch = writeBatch(db);
  const safeCourierName = newCourierName.slice(0, FIELD_LIMITS.displayNameMax);
  const committedItems = assignable.slice(0, 100);

  for (const pickup of committedItems) {
    const isFirstAssignment = !pickup.assignedCourierId || pickup.status === 'pending';
    batch.update(doc(db, 'pickups', pickup.id), {
      status: 'assigned' as PickupStatus,
      assignedCourierId: newCourierId,
      assignedCourierName: safeCourierName,
      reassignmentCount: isFirstAssignment
        ? pickup.reassignmentCount || 0
        : (pickup.reassignmentCount || 0) + 1,
      assignedAt: serverTimestamp(),
      areaMismatchNote: '',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'pickups', pickup.id, 'logs', makeSafeId('log')), {
      action: (isFirstAssignment ? 'assigned' : 'reassigned') as PickupLogAction,
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: effectiveRole,
      ...(isFirstAssignment
        ? {}
        : { fromCourierName: pickup.assignedCourierName.slice(0, FIELD_LIMITS.displayNameMax) }),
      toCourierName: safeCourierName,
      note: isFirstAssignment
        ? `Ditugaskan ke ${safeCourierName} melalui Pickup List.`
        : `Dialihkan dari ${pickup.assignedCourierName} ke ${safeCourierName} melalui Pickup List.`,
      timestamp: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'pickups');
  }

  await Promise.all(
    committedItems.map((pickup) => {
      const isFirstAssignment = !pickup.assignedCourierId || pickup.status === 'pending';
      return setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        targetUserId: newCourierId,
        title: isFirstAssignment
          ? `Pickup Baru · ${pickup.ticketCode}`
          : `Penugasan Ulang · ${pickup.ticketCode}`,
        message: `${pickup.customerName}${pickup.district ? ` (${pickup.district})` : ''} — ${pickup.packageCount} koli.`.slice(0, 320),
        type: (isFirstAssignment ? 'new_pickup' : 'reassigned') as NotificationType,
        pickupId: pickup.id,
        ticketCode: pickup.ticketCode,
        isRead: false,
        createdById: actor.uid,
        createdAt: serverTimestamp(),
      }).catch(() => undefined);
    })
  );

  return committedItems.length;
}

async function diagnosePickupUpdateDenial(params: {
  actor: UserProfile;
  effectiveRole: UserRole;
  pickup: PickupRequest;
  targetStatus: string;
  proofPhotoUrl?: string;
  failureReason?: string;
  stage: 'UPD' | 'LOG';
}): Promise<string> {
  const parts: string[] = [
    `S:${params.stage}`,
    `R:${params.effectiveRole}`,
    `T:${params.targetStatus}`,
    `P:${params.proofPhotoUrl ? '1' : '0'}`,
  ];

  const fbUser = auth.currentUser;
  parts.push(`V:${fbUser?.emailVerified ? '1' : '0'}`);
  if (!fbUser || fbUser.uid !== params.actor.uid) {
    parts.push('UID-MISMATCH');
  }

  try {
    const rawSnap = await getDoc(doc(db, 'pickups', params.pickup.id));
    if (!rawSnap.exists()) {
      parts.push('DOC:MISSING');
    } else {
      const d = rawSnap.data() as Record<string, unknown>;
      parts.push(`ST:${String(d.status || '?')}`);
      const allowedKeys = new Set([
        'ticketCode', 'customerName', 'customerPhone', 'address', 'district',
        'lat', 'lng', 'packageCount', 'estimatedWeightKg', 'notes', 'rawWhatsappText',
        'status', 'assignedCourierId', 'assignedCourierName', 'createdById', 'createdByName',
        'inputOperatorName', 'inputOperatorUid',
        'proofPhotoUrl', 'proofNote', 'failureReason', 'areaMismatchNote',
        'reassignmentCount', 'dateKey', 'lastCorrectionId', 'assignedAt', 'pickedUpAt', 'createdAt', 'updatedAt',
      ]);
      const extraKeys = Object.keys(d).filter((k) => !allowedKeys.has(k));
      if (extraKeys.length > 0) parts.push(`EX:${extraKeys.slice(0, 3).join(',')}`);

      const requiredKeys = [
        'ticketCode', 'customerName', 'customerPhone', 'address',
        'lat', 'lng', 'packageCount', 'estimatedWeightKg', 'status',
        'assignedCourierId', 'assignedCourierName', 'createdById', 'createdByName',
        'reassignmentCount', 'dateKey', 'createdAt', 'updatedAt',
      ];
      const missingKeys = requiredKeys.filter((k) => !(k in d) || d[k] === undefined);
      if (missingKeys.length > 0) parts.push(`MS:${missingKeys.slice(0, 3).join(',')}`);

      const bad: string[] = [];
      const idRe = /^[a-zA-Z0-9_-]{1,128}$/;
      if (typeof d.ticketCode !== 'string' || !/^SLG-[0-9]{8}-[0-9]{3,4}$/.test(d.ticketCode)) bad.push('ticket');
      if (typeof d.customerName !== 'string' || d.customerName.length < 2 || d.customerName.length > 100) bad.push('name');
      if (typeof d.customerPhone !== 'string' || !/^[0-9+\-\s]{8,24}$/.test(d.customerPhone)) bad.push('phone');
      if (typeof d.address !== 'string' || d.address.length < 5 || d.address.length > 300) bad.push('addr');
      if (d.district !== undefined && !['Sidorejo', 'Sidomukti', 'Argomulyo', 'Tingkir'].includes(String(d.district))) bad.push('dist');
      if (typeof d.lat !== 'number' || d.lat < -90 || d.lat > 90) bad.push('lat');
      if (typeof d.lng !== 'number' || d.lng < -180 || d.lng > 180) bad.push('lng');
      if (typeof d.packageCount !== 'number' || d.packageCount < 1 || d.packageCount > 9999) bad.push('pkg');
      if (typeof d.estimatedWeightKg !== 'number' || d.estimatedWeightKg < 0 || d.estimatedWeightKg > 50000) bad.push('wt');
      if (d.notes !== undefined && (typeof d.notes !== 'string' || d.notes.length > 400)) bad.push('notes');
      if (d.rawWhatsappText !== undefined && (typeof d.rawWhatsappText !== 'string' || d.rawWhatsappText.length > 1200)) bad.push('wa');
      if (typeof d.createdById !== 'string' || !idRe.test(d.createdById)) bad.push('cby');
      if (d.inputOperatorUid !== undefined && (typeof d.inputOperatorUid !== 'string' || !idRe.test(d.inputOperatorUid))) bad.push('opuid');
      if (typeof d.dateKey !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d.dateKey)) bad.push('date');
      if (typeof d.reassignmentCount !== 'number' || d.reassignmentCount < 0 || d.reassignmentCount > 100) bad.push('rc');
      if (d.lastCorrectionId !== undefined && (typeof d.lastCorrectionId !== 'string' || !idRe.test(d.lastCorrectionId))) bad.push('lcid');
      if (d.assignedAt !== undefined && !(d.assignedAt instanceof Timestamp)) bad.push('aat');
      if (d.pickedUpAt !== undefined && !(d.pickedUpAt instanceof Timestamp)) bad.push('pat');
      if (!(d.createdAt instanceof Timestamp)) bad.push('cat');
      if (!(d.updatedAt instanceof Timestamp)) bad.push('uat');
      if (d.proofPhotoUrl !== undefined && (typeof d.proofPhotoUrl !== 'string' || d.proofPhotoUrl.length > 500)) bad.push('pUrl');
      if (d.proofNote !== undefined && (typeof d.proofNote !== 'string' || d.proofNote.length > 400)) bad.push('pNote');
      if (d.failureReason !== undefined && (typeof d.failureReason !== 'string' || d.failureReason.length > 200)) bad.push('fRsn');
      if (d.areaMismatchNote !== undefined && (typeof d.areaMismatchNote !== 'string' || d.areaMismatchNote.length > 200)) bad.push('aNote');
      if (bad.length > 0) parts.push(`BAD:${bad.join(',')}`);

      const assignedId = String(d.assignedCourierId || '');
      if (assignedId === params.actor.uid) {
        parts.push('L:UID');
      } else if (params.actor.inviteId && assignedId === params.actor.inviteId) {
        parts.push('L:INV');
      } else if (idRe.test(assignedId)) {
        try {
          const staffSnap = await getDoc(doc(db, 'staff_accounts', assignedId));
          if (!staffSnap.exists()) {
            parts.push('L:NO-STF');
          } else {
            const sd = staffSnap.data() as Record<string, unknown>;
            const linked = String(sd.linkedUid || '');
            const active = sd.isActive === true;
            const emMatch =
              typeof sd.email === 'string' &&
              typeof fbUser?.email === 'string' &&
              sd.email.trim().toLowerCase() === fbUser.email.trim().toLowerCase();
            parts.push(`L:STF(${active ? 'A' : 'I'}/${linked === params.actor.uid ? 'ME' : linked ? 'OTH' : 'UNL'}/${emMatch ? 'EM' : 'NO'})`);
          }
        } catch {
          parts.push('L:STF-ERR');
        }
      } else {
        parts.push('L:BAD-ID');
      }
    }
  } catch {
    parts.push('DOC:ERR');
  }

  if (params.proofPhotoUrl && params.proofPhotoUrl.startsWith('fsproof://')) {
    const pid = params.proofPhotoUrl.slice('fsproof://'.length);
    try {
      const pSnap = await getDoc(doc(db, 'pickup_proofs', pid));
      if (!pSnap.exists()) {
        parts.push('PF:MISS');
      } else {
        const pd = pSnap.data() as Record<string, unknown>;
        const pm = pd.pickupId === params.pickup.id ? '1' : '0';
        const um = pd.uploadedById === params.actor.uid ? '1' : '0';
        parts.push(`PF:${pm}/${um}`);
      }
    } catch {
      parts.push('PF:ERR');
    }
  }

  return parts.join(' ');
}

export async function updateCourierPickupStatus(
  actor: UserProfile,
  pickup: PickupRequest,
  payload:
    | { status: 'on_the_way' | 'arrived' }
    | { status: 'reassigned_needed'; areaMismatchNote: string }
    | { status: 'picked_up'; proofPhotoUrl?: string; proofNote?: string }
    | { status: 'failed'; proofPhotoUrl?: string; failureReason: string; proofNote?: string }
): Promise<void> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor, {
    requireFresh: true,
  });

  if (!canExecutePickupTasks(effectiveRole)) {
    throw new Error(
      'Peran akun Anda saat ini tidak memiliki izin untuk memperbarui status eksekusi pickup.'
    );
  }
  if (!pickup.assignedCourierId.trim()) {
    throw new Error(
      'Task ini belum ditugaskan ke kurir. Hubungi Dispatcher untuk penugasan terlebih dahulu.'
    );
  }
  if (pickup.status === 'picked_up' || pickup.status === 'failed') {
    throw new Error(
      `Task ${pickup.ticketCode} sudah berstatus final (${STATUS_META[pickup.status].label}) dan tidak dapat diubah langsung.`
    );
  }

  const logId = makeSafeId('log');
  const pickupRef = doc(db, 'pickups', pickup.id);
  const logRef = doc(db, 'pickups', pickup.id, 'logs', logId);
  const fsProofPattern = /^fsproof:\/\/[a-zA-Z0-9_-]+$/;
  let affectedFields: string[] = [];
  let hasProof = false;
  let validatedProofUrl: string | undefined;
  let validatedFailureReason: string | undefined;

  let pickupPatch: Record<string, unknown> = {};
  let logPayload: Record<string, unknown> = {};

  let pendingNotif: {
    targetUserId: string;
    title: string;
    message: string;
    type: NotificationType;
    pickupId: string;
    ticketCode: string;
  } | null = null;

  if (payload.status === 'on_the_way' || payload.status === 'arrived') {
    affectedFields = ['status', 'updatedAt'];
    pickupPatch = {
      status: payload.status,
      updatedAt: serverTimestamp(),
    };
    logPayload = {
      action: 'status_changed' as PickupLogAction,
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: effectiveRole,
      note:
        payload.status === 'on_the_way'
          ? 'Kurir sedang dalam perjalanan menuju lokasi pickup.'
          : 'Kurir telah tiba di lokasi penjemputan.',
      timestamp: serverTimestamp(),
    };
  } else if (payload.status === 'reassigned_needed') {
    const note = payload.areaMismatchNote.trim().slice(0, FIELD_LIMITS.areaMismatchNoteMax);
    if (note.length < 3) throw new Error('Tuliskan keterangan area yang benar.');

    affectedFields = ['status', 'areaMismatchNote', 'updatedAt'];
    pickupPatch = {
      status: 'reassigned_needed',
      areaMismatchNote: note,
      updatedAt: serverTimestamp(),
    };
    logPayload = {
      action: 'area_mismatch' as PickupLogAction,
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: effectiveRole,
      note: `Kurir melaporkan bukan areanya: ${note}`.slice(0, FIELD_LIMITS.notesMax),
      timestamp: serverTimestamp(),
    };
    pendingNotif = {
      targetUserId: 'role:cs_admin',
      title: `Butuh Alih Area · ${pickup.ticketCode}`.slice(0, 120),
      message: `${safeActorName} melaporkan ${pickup.customerName} bukan areanya (${note}). Segera tugaskan ulang.`.slice(
        0,
        320
      ),
      type: 'area_mismatch',
      pickupId: pickup.id,
      ticketCode: pickup.ticketCode,
    };
  } else if (payload.status === 'picked_up') {
    const proofPhotoUrl = (payload.proofPhotoUrl || '').trim().slice(0, FIELD_LIMITS.proofPhotoUrlMax);
    if (proofPhotoUrl && !fsProofPattern.test(proofPhotoUrl)) {
      throw new Error('Format lampiran foto bukti tidak valid. Silakan pilih ulang foto.');
    }
    const proofNote = (payload.proofNote || '').trim().slice(0, FIELD_LIMITS.proofNoteMax);
    validatedProofUrl = proofPhotoUrl || undefined;
    hasProof = Boolean(proofPhotoUrl);
    affectedFields = [
      'status',
      ...(proofPhotoUrl ? ['proofPhotoUrl'] : []),
      'proofNote',
      'pickedUpAt',
      'updatedAt',
    ];

    pickupPatch = {
      status: 'picked_up',
      ...(proofPhotoUrl ? { proofPhotoUrl } : {}),
      proofNote,
      pickedUpAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const completedNote = proofPhotoUrl
      ? proofNote
        ? `Pickup selesai dengan foto bukti. Catatan: ${proofNote}`
        : 'Pickup selesai dan foto bukti barang telah divalidasi.'
      : proofNote
        ? `Pickup selesai (tanpa foto bukti). Catatan: ${proofNote}`
        : 'Pickup selesai oleh kurir yang ditugaskan.';

    logPayload = {
      action: 'completed' as PickupLogAction,
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: effectiveRole,
      note: completedNote.slice(0, FIELD_LIMITS.notesMax),
      timestamp: serverTimestamp(),
    };
    pendingNotif = {
      targetUserId: 'role:cs_admin',
      title: `Pickup Selesai · ${pickup.ticketCode}`.slice(0, 120),
      message: (proofPhotoUrl
        ? `${safeActorName} menyelesaikan pickup ${pickup.customerName} dengan bukti foto.`
        : `${safeActorName} menyelesaikan pickup ${pickup.customerName}.`
      ).slice(0, 320),
      type: 'completed',
      pickupId: pickup.id,
      ticketCode: pickup.ticketCode,
    };
  } else if (payload.status === 'failed') {
    const proofPhotoUrl = (payload.proofPhotoUrl || '').trim().slice(0, FIELD_LIMITS.proofPhotoUrlMax);
    if (proofPhotoUrl && !fsProofPattern.test(proofPhotoUrl)) {
      throw new Error('Format lampiran foto bukti tidak valid. Silakan pilih ulang foto.');
    }
    const failureReason = payload.failureReason.trim().slice(0, FIELD_LIMITS.failureReasonMax);
    const proofNote = (payload.proofNote || '').trim().slice(0, FIELD_LIMITS.proofNoteMax);
    if (failureReason.length < 3) throw new Error('Alasan gagal pickup minimal 3 karakter.');
    validatedProofUrl = proofPhotoUrl || undefined;
    validatedFailureReason = failureReason;
    hasProof = Boolean(proofPhotoUrl);
    affectedFields = [
      'status',
      ...(proofPhotoUrl ? ['proofPhotoUrl'] : []),
      'failureReason',
      'proofNote',
      'updatedAt',
    ];

    pickupPatch = {
      status: 'failed',
      ...(proofPhotoUrl ? { proofPhotoUrl } : {}),
      failureReason,
      proofNote,
      updatedAt: serverTimestamp(),
    };
    const failedNote = (
      proofNote ? `Gagal pickup (${failureReason}). ${proofNote}` : `Gagal pickup (${failureReason}).`
    )
      .trim()
      .slice(0, FIELD_LIMITS.notesMax);

    logPayload = {
      action: 'failed' as PickupLogAction,
      actorId: actor.uid,
      actorName: safeActorName,
      actorRole: effectiveRole,
      note: failedNote,
      timestamp: serverTimestamp(),
    };
    pendingNotif = {
      targetUserId: 'role:cs_admin',
      title: `Gagal Pickup · ${pickup.ticketCode}`.slice(0, 120),
      message: `${pickup.customerName}: ${failureReason} (${safeActorName}).`.slice(0, 320),
      type: 'failed',
      pickupId: pickup.id,
      ticketCode: pickup.ticketCode,
    };
  }

  // Write pickup update separately from the audit log so each Firestore rule
  // evaluation stays minimal and any denial pinpoints the exact collection/step.
  try {
    await updateDoc(pickupRef, pickupPatch);
  } catch (err) {
    const diag = await diagnosePickupUpdateDenial({
      actor,
      effectiveRole,
      pickup,
      targetStatus: payload.status,
      proofPhotoUrl: validatedProofUrl,
      failureReason: validatedFailureReason,
      stage: 'UPD',
    }).catch(() => `S:UPD R:${effectiveRole}`);

    try {
      handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickup.id}`, {
        targetStatus: payload.status,
        existingStatus: pickup.status,
        actorRole: effectiveRole,
        isSelfUid: pickup.assignedCourierId === actor.uid,
        matchesInviteId: Boolean(actor.inviteId && pickup.assignedCourierId === actor.inviteId),
        hasProof,
        affectedFields,
        diag,
      });
    } catch (friendlyErr) {
      const baseMsg =
        friendlyErr instanceof Error
          ? friendlyErr.message
          : 'Akses data ditolak oleh aturan keamanan sistem (pembaruan status pickup).';
      throw new Error(`${baseMsg} [${diag}]`);
    }
  }

  await setDoc(logRef, logPayload).catch((err) => {
    console.error('Pickup log write failed after status update:', {
      pickupId: pickup.id,
      logId,
      code: (err as { code?: string })?.code || 'unknown',
      message: err instanceof Error ? err.message : String(err),
    });
  });

  if (pendingNotif) {
    await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
      ...pendingNotif,
      isRead: false,
      createdById: actor.uid,
      createdAt: serverTimestamp(),
    }).catch(() => undefined);
  }
}

export async function upsertCourierLocation(params: {
  courierId: string;
  courierName: string;
  lat: number;
  lng: number;
  accuracy?: number;
  isSharing: boolean;
  activePickupId?: string;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'courier_locations', params.courierId), {
      courierId: params.courierId,
      courierName: params.courierName.slice(0, FIELD_LIMITS.displayNameMax),
      lat: params.lat,
      lng: params.lng,
      ...(typeof params.accuracy === 'number' ? { accuracy: Math.round(params.accuracy) } : {}),
      isSharing: params.isSharing,
      ...(params.activePickupId ? { activePickupId: params.activePickupId } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courier_locations/${params.courierId}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function fetchPickupLogs(pickupId: string): Promise<PickupLog[]> {
  try {
    const q = query(
      collection(db, 'pickups', pickupId, 'logs'),
      orderBy('timestamp', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapPickupLog(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `pickups/${pickupId}/logs`);
  }
}

export async function seedInitialSalatigaTeam(actor: UserProfile): Promise<number> {
  const existingStaff = await getDocs(query(collection(db, 'staff_accounts'), limit(10)));
  if (existingStaff.size >= 4) {
    return 0;
  }

  const starterStaff: Array<{
    id: string;
    email: string;
    displayName: string;
    phone: string;
    role: UserRole;
    vehicleInfo?: string;
  }> = [
    {
      id: 'stf_kurir_1',
      email: 'kurir.andi@gmail.com',
      displayName: 'Andi Pratama',
      phone: '081226011101',
      role: 'kurir',
      vehicleInfo: 'Motor Box · H 4120 SA',
    },
    {
      id: 'stf_kurir_2',
      email: 'kurir.bagus@gmail.com',
      displayName: 'Bagus Setiawan',
      phone: '081226011102',
      role: 'kurir',
      vehicleInfo: 'Motor Box · H 4892 SB',
    },
    {
      id: 'stf_driver_3',
      email: 'driver.dimas@gmail.com',
      displayName: 'Dimas Nugroho',
      phone: '081226011103',
      role: 'driver',
      vehicleInfo: 'Blind Van · H 8821 CC',
    },
    {
      id: 'stf_kurir_4',
      email: 'kurir.rizky@gmail.com',
      displayName: 'Rizky Hidayat',
      phone: '081226011104',
      role: 'kurir',
      vehicleInfo: 'Motor Box · H 5519 SD',
    },
    {
      id: 'stf_cs_salatiga',
      email: 'cs.salatiga@gmail.com',
      displayName: 'Siti Rahmawati',
      phone: '081226011105',
      role: 'cs',
    },
    {
      id: 'stf_admin_salatiga',
      email: 'admin.salatiga@gmail.com',
      displayName: 'Hendra Wijaya',
      phone: '081226011106',
      role: 'admin',
    },
    {
      id: 'stf_atasan_salatiga',
      email: 'atasan.salatiga@gmail.com',
      displayName: 'Bapak Agus Santoso',
      phone: '081226011107',
      role: 'atasan',
    },
  ];

  const batch = writeBatch(db);
  let count = 0;
  for (const s of starterStaff) {
    batch.set(doc(db, 'staff_accounts', s.id), {
      email: s.email,
      displayName: s.displayName,
      phone: s.phone,
      role: s.role,
      ...(s.vehicleInfo ? { vehicleInfo: s.vehicleInfo } : {}),
      isActive: true,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  try {
    await batch.commit();
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'staff_accounts');
  }
}

export async function createComplaintTicket(
  actor: UserProfile,
  input: {
    customerName: string;
    customerPhone: string;
    awbNumber?: string;
    relatedPickupCode?: string;
    category: ComplaintCategory;
    priority: ComplaintPriority;
    sourceChannel: ComplaintChannel;
    summary: string;
    description: string;
    picUid?: string;
    picName?: string;
    nextFollowUpDate?: string;
  }
): Promise<{ complaintId: string; ticketCode: string }> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  if (
    effectiveRole !== 'superadmin' &&
    effectiveRole !== 'atasan' &&
    effectiveRole !== 'admin' &&
    effectiveRole !== 'cs'
  ) {
    throw new Error('Hanya peran kantor/CS yang dapat membuat tiket komplain.');
  }

  const customerName = input.customerName.trim().slice(0, FIELD_LIMITS.customerNameMax);
  const customerPhone = input.customerPhone.trim().slice(0, FIELD_LIMITS.phoneMax);
  const awbNumber = (input.awbNumber || '').trim().slice(0, FIELD_LIMITS.awbMax);
  const relatedPickupCode = (input.relatedPickupCode || '').trim().slice(0, 32);
  const summary = input.summary.trim().slice(0, FIELD_LIMITS.complaintSummaryMax);
  const description = input.description.trim().slice(0, FIELD_LIMITS.complaintDescMax);
  const picUid = (input.picUid || '').trim();
  const picName = (input.picName || '').trim().slice(0, FIELD_LIMITS.displayNameMax);
  const nextFollowUpDate = (input.nextFollowUpDate || '').trim();

  if (customerName.length < 2) throw new Error('Nama pelanggan minimal 2 karakter.');
  if (!FIELD_PATTERNS.phone.test(customerPhone)) {
    throw new Error('Nomor HP / WhatsApp pelanggan tidak valid (8–24 digit).');
  }
  if (summary.length < 3) throw new Error('Judul / ringkasan keluhan minimal 3 karakter.');
  if (description.length < 5) throw new Error('Kronologi keluhan minimal 5 karakter.');
  if (nextFollowUpDate && !FIELD_PATTERNS.dateKey.test(nextFollowUpDate)) {
    throw new Error('Format tanggal target follow-up tidak valid.');
  }
  if (picUid && !/^[a-zA-Z0-9_-]{1,128}$/.test(picUid)) {
    throw new Error('ID PIC penanganan tidak valid.');
  }

  const complaintId = makeSafeId('cmp');
  const ticketCode = generateComplaintTicketCode();
  const followupId = makeSafeId('fu');

  const batch = writeBatch(db);
  batch.set(doc(db, 'complaints', complaintId), {
    ticketCode,
    ...(awbNumber ? { awbNumber } : {}),
    ...(relatedPickupCode ? { relatedPickupCode } : {}),
    customerName,
    customerPhone,
    category: input.category,
    priority: input.priority,
    status: 'open' as ComplaintStatus,
    sourceChannel: input.sourceChannel,
    summary,
    description,
    ...(picUid ? { picUid, picName: picName || safeActorName } : {}),
    ...(nextFollowUpDate ? { nextFollowUpDate } : {}),
    followUpCount: 0,
    createdById: actor.uid,
    createdByName: safeActorName,
    updatedById: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const initialNote = `Tiket komplain dibuat oleh ${safeActorName}${
    awbNumber ? ` untuk resi ${awbNumber}` : ''
  }${picName ? ` dan ditugaskan ke ${picName}` : ''}.`.slice(0, FIELD_LIMITS.complaintFollowUpMax);

  batch.set(doc(db, 'complaints', complaintId, 'followups', followupId), {
    action: 'created' as ComplaintFollowUpAction,
    channel: 'internal' as ComplaintFollowUpChannel,
    toStatus: 'open' as ComplaintStatus,
    note: initialNote,
    ...(nextFollowUpDate ? { nextFollowUpDate } : {}),
    actorId: actor.uid,
    actorName: safeActorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `complaints/${complaintId}`);
  }

  return { complaintId, ticketCode };
}

export async function addComplaintFollowUp(
  actor: UserProfile,
  complaint: ComplaintTicket,
  payload: {
    status: ComplaintStatus;
    priority: ComplaintPriority;
    channel: ComplaintFollowUpChannel;
    note: string;
    nextFollowUpDate?: string;
    picUid?: string;
    picName?: string;
    awbNumber?: string;
    relatedPickupCode?: string;
    resolutionNote?: string;
  }
): Promise<void> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  if (
    effectiveRole !== 'superadmin' &&
    effectiveRole !== 'atasan' &&
    effectiveRole !== 'admin' &&
    effectiveRole !== 'cs'
  ) {
    throw new Error('Hanya peran kantor/CS yang dapat mencatat follow-up komplain.');
  }

  if (complaint.status === 'closed' && !canReopenClosedComplaints(effectiveRole)) {
    throw new Error(
      'Tiket sudah ditutup. Hubungi Branch Head, Hub & Traffic Admin, atau Control Tower Lead untuk membuka ulang.'
    );
  }
  if (
    complaint.status === 'resolved' &&
    payload.status !== 'resolved' &&
    payload.status !== 'closed' &&
    !canReopenClosedComplaints(effectiveRole)
  ) {
    throw new Error(
      'Hanya atasan/admin/superadmin yang dapat membuka ulang tiket berstatus Selesai.'
    );
  }

  const note = payload.note.trim().slice(0, FIELD_LIMITS.complaintFollowUpMax);
  if (note.length < 3) {
    throw new Error('Catatan follow-up minimal 3 karakter.');
  }

  const nextFollowUpDate = (payload.nextFollowUpDate || '').trim();
  if (nextFollowUpDate && !FIELD_PATTERNS.dateKey.test(nextFollowUpDate)) {
    throw new Error('Format tanggal follow-up berikutnya tidak valid.');
  }

  const picUid = (payload.picUid || '').trim();
  const picName = (payload.picName || '').trim().slice(0, FIELD_LIMITS.displayNameMax);
  if (picUid && !/^[a-zA-Z0-9_-]{1,128}$/.test(picUid)) {
    throw new Error('ID PIC penanganan tidak valid.');
  }

  const isTerminalTarget = payload.status === 'resolved' || payload.status === 'closed';
  const cleanResolution = (payload.resolutionNote || complaint.resolutionNote || note)
    .trim()
    .slice(0, FIELD_LIMITS.complaintResolutionMax);

  if (isTerminalTarget && cleanResolution.length < 3) {
    throw new Error('Ringkasan solusi / penyelesaian wajib diisi minimal 3 karakter.');
  }

  const awbNumber = (payload.awbNumber ?? complaint.awbNumber ?? '').trim().slice(0, FIELD_LIMITS.awbMax);
  const relatedPickupCode = (payload.relatedPickupCode ?? complaint.relatedPickupCode ?? '')
    .trim()
    .slice(0, 32);

  let action: ComplaintFollowUpAction = 'follow_up';
  if (isTerminalTarget && complaint.status !== 'resolved' && complaint.status !== 'closed') {
    action = 'resolved';
  } else if (payload.status === 'escalated' && complaint.status !== 'escalated') {
    action = 'escalated';
  } else if (
    (complaint.status === 'resolved' || complaint.status === 'closed') &&
    !isTerminalTarget
  ) {
    action = 'reopened';
  }

  const followupId = makeSafeId('fu');
  const nextFollowUpCount = Math.min(1000, Math.max(0, Number(complaint.followUpCount || 0)) + 1);
  const effectiveNextDate = isTerminalTarget ? '' : nextFollowUpDate;

  const updatePayload: Record<string, unknown> = {
    status: payload.status,
    priority: payload.priority,
    awbNumber,
    relatedPickupCode,
    picUid,
    picName: picUid ? picName || safeActorName : '',
    nextFollowUpDate: effectiveNextDate,
    lastFollowUpNote: note.slice(0, FIELD_LIMITS.complaintLastFollowUpMax),
    lastFollowUpAt: serverTimestamp(),
    followUpCount: nextFollowUpCount,
    updatedById: actor.uid,
    updatedAt: serverTimestamp(),
  };

  if (isTerminalTarget) {
    updatePayload.resolutionNote = cleanResolution;
    updatePayload.resolvedAt = serverTimestamp();
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.id), updatePayload);
  batch.set(doc(db, 'complaints', complaint.id, 'followups', followupId), {
    action,
    channel: payload.channel,
    fromStatus: complaint.status,
    toStatus: payload.status,
    note,
    ...(effectiveNextDate ? { nextFollowUpDate: effectiveNextDate } : {}),
    actorId: actor.uid,
    actorName: safeActorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.id}`);
  }
}

export async function reopenComplaintTicket(
  actor: UserProfile,
  complaint: ComplaintTicket,
  reason: string
): Promise<void> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  if (!canReopenClosedComplaints(effectiveRole)) {
    throw new Error(
      'Hanya Control Tower Lead, Branch Head, atau Hub & Traffic Admin yang dapat membuka ulang tiket selesai/ditutup.'
    );
  }
  if (complaint.status !== 'resolved' && complaint.status !== 'closed') {
    throw new Error('Hanya tiket berstatus Selesai atau Ditutup yang perlu dibuka ulang.');
  }

  const cleanReason = reason.trim().slice(0, FIELD_LIMITS.complaintFollowUpMax);
  if (cleanReason.length < 3) {
    throw new Error('Alasan pembukaan ulang tiket wajib diisi minimal 3 karakter.');
  }

  const followupId = makeSafeId('fu');
  const todayKey = getTodayDateKey();
  const nextFollowUpCount = Math.min(1000, Math.max(0, Number(complaint.followUpCount || 0)) + 1);
  const note = `Tiket dibuka ulang dari ${COMPLAINT_STATUS_META[complaint.status].label} oleh ${safeActorName}: ${cleanReason}`.slice(
    0,
    FIELD_LIMITS.complaintFollowUpMax
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.id), {
    status: 'in_progress' as ComplaintStatus,
    nextFollowUpDate: todayKey,
    lastFollowUpNote: note.slice(0, FIELD_LIMITS.complaintLastFollowUpMax),
    lastFollowUpAt: serverTimestamp(),
    followUpCount: nextFollowUpCount,
    updatedById: actor.uid,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'complaints', complaint.id, 'followups', followupId), {
    action: 'reopened' as ComplaintFollowUpAction,
    channel: 'internal' as ComplaintFollowUpChannel,
    fromStatus: complaint.status,
    toStatus: 'in_progress' as ComplaintStatus,
    note,
    nextFollowUpDate: todayKey,
    actorId: actor.uid,
    actorName: safeActorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.id}`);
  }
}

export async function deleteComplaintTicket(
  actor: UserProfile,
  complaintId: string
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canDeleteComplaints(effectiveRole)) {
    throw new Error('Hanya Control Tower Lead (Superadmin) yang dapat menghapus tiket komplain.');
  }

  try {
    await deleteDoc(doc(db, 'complaints', complaintId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `complaints/${complaintId}`);
  }
}

function buildDetailedReturError(err: unknown, operationDetail: string): Error {
  const code = (err as { code?: string })?.code || '';
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (code === 'permission-denied' || rawMessage.includes('Missing or insufficient permissions')) {
    return new Error(
      `Akses ditolak (permission-denied) saat operasi ${operationDetail}. Pastikan akun memiliki hak akses aktif dan seluruh kolom wajib valid.`
    );
  }
  if (code === 'unauthenticated') {
    return new Error(`Sesi login berakhir saat operasi ${operationDetail}. Silakan masuk kembali.`);
  }
  if (code === 'unavailable' || rawMessage.includes('offline') || rawMessage.includes('network')) {
    return new Error(`Koneksi internet terganggu saat operasi ${operationDetail}. Draft Anda tetap tersimpan lokal.`);
  }
  return new Error(`Gagal menjalankan operasi ${operationDetail}: ${rawMessage || 'Silakan coba lagi.'}`);
}

export function mapReturItem(id: string, data: Record<string, unknown>): ReturItem {
  const resi = String(data.resi || '');
  return {
    id,
    tanggalMasuk: String(data.tanggalMasuk || ''),
    seller: String(data.seller || ''),
    resi,
    resiNorm: String(data.resiNorm || normalizeResi(resi)),
    remark: String(data.remark || ''),
    alasan: String(data.alasan || ''),
    petugasName: String(data.petugasName || ''),
    savedBy: String(data.savedBy || ''),
    savedByName: String(data.savedByName || ''),
    savedAt: toDate(data.savedAt),
    batchId: String(data.batchId || ''),
    updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapReturMasterOption(id: string, data: Record<string, unknown>): ReturMasterOption {
  return {
    id,
    nama: String(data.nama || ''),
    aktif: data.aktif !== false,
    updatedBy: data.updatedBy ? String(data.updatedBy) : undefined,
    updatedAt: toDate(data.updatedAt),
  };
}

export async function checkResiDuplicateInDb(
  resiNorm: string
): Promise<{ exists: boolean; tanggalMasuk?: string; seller?: string; petugasName?: string }> {
  const norm = normalizeResi(resiNorm);
  if (!norm || norm.length < RETUR_LIMITS.resiMin) {
    return { exists: false };
  }
  try {
    const q = query(
      collection(db, 'retur_items'),
      where('resiNorm', '==', norm),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return { exists: false };
    }
    const items = snap.docs
      .map((d) => mapReturItem(d.id, d.data()))
      .sort((a, b) => (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0));
    const latest = items[0];
    return {
      exists: true,
      tanggalMasuk: latest?.tanggalMasuk || '',
      seller: latest?.seller || '',
      petugasName: latest?.petugasName || '',
    };
  } catch (err) {
    throw buildDetailedReturError(err, `QUERY retur_items (resiNorm == ${norm})`);
  }
}

export interface ResiDbMatchInfo {
  tanggalMasuk: string;
  seller: string;
  petugasName: string;
}

export async function checkResiDuplicatesBatchInDb(
  resiNorms: string[]
): Promise<Record<string, ResiDbMatchInfo>> {
  const uniqueNorms = Array.from(
    new Set(
      resiNorms
        .map((r) => normalizeResi(r))
        .filter((norm) => norm.length >= RETUR_LIMITS.resiMin && norm.length <= RETUR_LIMITS.resiMax)
    )
  );
  const matches: Record<string, ResiDbMatchInfo> = {};
  if (uniqueNorms.length === 0) {
    return matches;
  }

  const chunkSize = 30;
  try {
    for (let i = 0; i < uniqueNorms.length; i += chunkSize) {
      const chunk = uniqueNorms.slice(i, i + chunkSize);
      const q = query(
        collection(db, 'retur_items'),
        where('resiNorm', 'in', chunk),
        limit(100)
      );
      const snap = await getDocs(q);
      const items = snap.docs
        .map((d) => mapReturItem(d.id, d.data()))
        .sort((a, b) => (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0));

      for (const item of items) {
        const key = item.resiNorm || normalizeResi(item.resi);
        if (key && !matches[key]) {
          matches[key] = {
            tanggalMasuk: item.tanggalMasuk || '',
            seller: item.seller || '',
            petugasName: item.petugasName || '',
          };
        }
      }
    }
    return matches;
  } catch (err) {
    throw buildDetailedReturError(
      err,
      `QUERY retur_items batch (${uniqueNorms.length} resi)`
    );
  }
}

export async function saveReturBatch(
  actor: UserProfile,
  params: {
    petugasName: string;
    batchTanggal: string;
    rows: Array<{
      tanggalMasuk: string;
      seller: string;
      resi: string;
      remark: string;
      alasan: string;
    }>;
  }
): Promise<{ batchId: string; count: number }> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor);
  if (!canAccessReturFeature(effectiveRole)) {
    throw new Error(
      'Akses ditolak: peran Anda tidak diizinkan menyimpan data Serah Terima Return.'
    );
  }

  const cleanPetugas = params.petugasName.trim();
  if (cleanPetugas.length < RETUR_LIMITS.petugasMin || cleanPetugas.length > RETUR_LIMITS.petugasMax) {
    throw new Error(
      `Nama Petugas wajib diisi (${RETUR_LIMITS.petugasMin}–${RETUR_LIMITS.petugasMax} karakter).`
    );
  }

  if (params.rows.length === 0) {
    throw new Error('Tidak ada paket resi di tabel untuk disimpan.');
  }
  if (params.rows.length > RETUR_LIMITS.maxBatchItems) {
    throw new Error(
      `Jumlah paket melebihi batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan. Simpan sebagian terlebih dahulu atau pisahkan batch.`
    );
  }

  const batchTanggal = FIELD_PATTERNS.dateKey.test(params.batchTanggal.trim())
    ? params.batchTanggal.trim()
    : getTodayDateKey();

  const normalizedRows = params.rows.map((row, idx) => {
    const tanggalMasuk = row.tanggalMasuk.trim();
    const seller = row.seller.trim().slice(0, RETUR_LIMITS.sellerMax);
    const resi = row.resi.trim().slice(0, RETUR_LIMITS.resiMax);
    const resiNorm = normalizeResi(resi).slice(0, RETUR_LIMITS.resiMax);
    const remark = row.remark.trim().slice(0, RETUR_LIMITS.remarkMax);
    const alasan = row.alasan.trim().slice(0, RETUR_LIMITS.alasanMax);

    if (!FIELD_PATTERNS.dateKey.test(tanggalMasuk)) {
      throw new Error(`Baris #${idx + 1}: Format Tanggal Masuk tidak valid.`);
    }
    if (!seller) {
      throw new Error(`Baris #${idx + 1}: Nama Seller tidak boleh kosong.`);
    }
    if (resiNorm.length < RETUR_LIMITS.resiMin) {
      throw new Error(`Baris #${idx + 1}: No. Resi minimal ${RETUR_LIMITS.resiMin} karakter.`);
    }
    if (alasan.length < 2) {
      throw new Error(`Baris #${idx + 1}: Alasan pengembalian tidak boleh kosong.`);
    }
    return { tanggalMasuk, seller, resi, resiNorm, remark, alasan };
  });

  const batchId = generateReturBatchCode();
  const batch = writeBatch(db);

  batch.set(doc(db, 'retur_batches', batchId), {
    tanggal: batchTanggal,
    jumlah: normalizedRows.length,
    petugasName: cleanPetugas,
    savedBy: actor.uid,
    savedAt: serverTimestamp(),
  });

  for (const row of normalizedRows) {
    const itemId = makeSafeId('rit');
    batch.set(doc(db, 'retur_items', itemId), {
      tanggalMasuk: row.tanggalMasuk,
      seller: row.seller,
      resi: row.resi,
      resiNorm: row.resiNorm,
      remark: row.remark,
      alasan: row.alasan,
      petugasName: cleanPetugas,
      savedBy: actor.uid,
      savedByName: safeActorName,
      savedAt: serverTimestamp(),
      batchId,
    });
  }

  try {
    await batch.commit();
    return { batchId, count: normalizedRows.length };
  } catch (err) {
    throw buildDetailedReturError(
      err,
      `WRITE_BATCH retur_batches/${batchId} + ${normalizedRows.length} retur_items`
    );
  }
}

export async function getReturItemsByBatchId(batchId: string): Promise<ReturItem[]> {
  const cleanBatchId = batchId.trim();
  if (!cleanBatchId || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanBatchId)) {
    throw new Error('Nomor penanda laporan tidak valid.');
  }
  try {
    const q = query(
      collection(db, 'retur_items'),
      where('batchId', '==', cleanBatchId),
      limit(450)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapReturItem(d.id, d.data()))
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (err) {
    throw buildDetailedReturError(err, `QUERY retur_items (batchId == ${cleanBatchId})`);
  }
}

export async function fetchReturItemsByDateRange(params: {
  startDate: string;
  endDate: string;
  maxLimit?: number;
}): Promise<{ items: ReturItem[]; truncated: boolean }> {
  const startDate = params.startDate.trim();
  const endDate = params.endDate.trim();
  if (!FIELD_PATTERNS.dateKey.test(startDate) || !FIELD_PATTERNS.dateKey.test(endDate)) {
    throw new Error('Rentang tanggal tidak valid.');
  }
  if (startDate > endDate) {
    throw new Error('Tanggal awal tidak boleh melebihi tanggal akhir.');
  }

  const safeLimit = Math.min(Math.max(params.maxLimit ?? 2500, 100), 3000);
  try {
    const q = query(
      collection(db, 'retur_items'),
      where('tanggalMasuk', '>=', startDate),
      where('tanggalMasuk', '<=', endDate),
      orderBy('tanggalMasuk', 'desc'),
      limit(safeLimit + 1)
    );
    const snap = await getDocs(q);
    const truncated = snap.docs.length > safeLimit;
    const docsToMap = truncated ? snap.docs.slice(0, safeLimit) : snap.docs;
    const items = docsToMap
      .map((d) => mapReturItem(d.id, d.data()))
      .sort((a, b) => {
        const dateCmp = b.tanggalMasuk.localeCompare(a.tanggalMasuk);
        if (dateCmp !== 0) return dateCmp;
        return (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0);
      });
    return { items, truncated };
  } catch (err) {
    throw buildDetailedReturError(
      err,
      `QUERY retur_items (${startDate} s/d ${endDate})`
    );
  }
}

export async function searchReturItemsInServer(rawQuery: string): Promise<ReturItem[]> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const resiNorm = normalizeResi(trimmed);
  const candidateBatchExact = trimmed;
  const candidateBatchUpper = trimmed.toUpperCase();
  const isValidIdFormat = (val: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(val);

  const queries: Promise<ReturItem[]>[] = [];

  if (resiNorm.length >= RETUR_LIMITS.resiMin && resiNorm.length <= RETUR_LIMITS.resiMax) {
    queries.push(
      getDocs(
        query(collection(db, 'retur_items'), where('resiNorm', '==', resiNorm), limit(50))
      ).then((snap) => snap.docs.map((d) => mapReturItem(d.id, d.data())))
    );
  }

  const batchCandidates = Array.from(
    new Set([candidateBatchExact, candidateBatchUpper].filter((v) => isValidIdFormat(v)))
  );
  for (const batchKey of batchCandidates) {
    queries.push(
      getDocs(
        query(collection(db, 'retur_items'), where('batchId', '==', batchKey), limit(450))
      ).then((snap) => snap.docs.map((d) => mapReturItem(d.id, d.data())))
    );
  }

  if (queries.length === 0) {
    return [];
  }

  try {
    const results = await Promise.all(queries);
    const byId = new Map<string, ReturItem>();
    for (const group of results) {
      for (const item of group) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0)
    );
  } catch (err) {
    throw buildDetailedReturError(err, `SEARCH retur_items (${trimmed})`);
  }
}

export async function updateReturItem(
  actor: UserProfile,
  item: ReturItem,
  updates: {
    tanggalMasuk: string;
    seller: string;
    resi: string;
    remark: string;
    alasan: string;
  }
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canManageReturAdmin(effectiveRole)) {
    throw new Error('Hanya Control Tower Lead dan Hub & Traffic Admin yang dapat mengedit data return.');
  }

  const tanggalMasuk = updates.tanggalMasuk.trim();
  const seller = updates.seller.trim().slice(0, RETUR_LIMITS.sellerMax);
  const resi = updates.resi.trim().slice(0, RETUR_LIMITS.resiMax);
  const resiNorm = normalizeResi(resi).slice(0, RETUR_LIMITS.resiMax);
  const remark = updates.remark.trim().slice(0, RETUR_LIMITS.remarkMax);
  const alasan = updates.alasan.trim().slice(0, RETUR_LIMITS.alasanMax);

  if (!FIELD_PATTERNS.dateKey.test(tanggalMasuk)) {
    throw new Error('Format Tanggal Masuk tidak valid.');
  }
  if (!seller) throw new Error('Nama Seller wajib diisi.');
  if (resiNorm.length < RETUR_LIMITS.resiMin) {
    throw new Error('No. Resi minimal 2 karakter.');
  }
  if (alasan.length < 2) {
    throw new Error('Alasan pengembalian minimal 2 karakter.');
  }

  try {
    await updateDoc(doc(db, 'retur_items', item.id), {
      tanggalMasuk,
      seller,
      resi,
      resiNorm,
      remark,
      alasan,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw buildDetailedReturError(err, `UPDATE retur_items/${item.id}`);
  }
}

export async function deleteReturItem(
  actor: UserProfile,
  itemId: string
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canManageReturAdmin(effectiveRole)) {
    throw new Error('Hanya Control Tower Lead dan Hub & Traffic Admin yang dapat menghapus data return.');
  }

  try {
    await deleteDoc(doc(db, 'retur_items', itemId));
  } catch (err) {
    throw buildDetailedReturError(err, `DELETE retur_items/${itemId}`);
  }
}

export async function saveReturMasterOption(
  actor: UserProfile,
  collectionName: 'retur_sellers' | 'retur_reasons',
  params: {
    id?: string;
    nama: string;
    aktif: boolean;
  }
): Promise<string> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (!canManageReturAdmin(effectiveRole)) {
    throw new Error('Hanya Control Tower Lead dan Hub & Traffic Admin yang dapat mengelola pengaturan return.');
  }

  const nama = params.nama.trim().slice(0, RETUR_LIMITS.sellerMax);
  if (nama.length < 2) {
    throw new Error('Nama minimal 2 karakter.');
  }

  const docId = params.id || makeSafeId(collectionName === 'retur_sellers' ? 'rsel' : 'rrsn');
  const payload = {
    nama,
    aktif: Boolean(params.aktif),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.id) {
      await updateDoc(doc(db, collectionName, docId), payload);
    } else {
      await setDoc(doc(db, collectionName, docId), payload);
    }
    return docId;
  } catch (err) {
    throw buildDetailedReturError(
      err,
      `${params.id ? 'UPDATE' : 'CREATE'} ${collectionName}/${docId}`
    );
  }
}

// ---------------------------------------------------------------------------
// Undelivery & Exception Control Firestore Service
// ---------------------------------------------------------------------------

// Firestore security rules limit get/exists/existsAfter to 20 calls per batch.
// Each undelivery log create calls existsAfter(undelivery_items/{awbId}) once per distinct parent,
// plus 1 cached lookup for /users/{uid}. Keeping distinct parents <= 15 stays safely under 20.
const UNDELIVERY_BATCH_MAX_ITEMS = 15;

function safeUndeliveryActorName(actor: UserProfile): string {
  const n = String(actor.displayName || actor.email || 'Petugas').trim();
  return (n.length >= 2 ? n : 'Petugas').slice(0, UNDELIVERY_LIMITS.actorNameMax);
}

function clampUndelivery(raw: string, max: number): string {
  return String(raw || '').trim().slice(0, max);
}

function makeUndeliveryLogId(prefix = 'ulog'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function assertUndeliveryAccess(role: UserRole): void {
  if (!['superadmin', 'atasan', 'admin', 'cs'].includes(role)) {
    throw new Error('Akun lapangan tidak memiliki akses ke modul Complain & Undelivery Control.');
  }
}

export function mapUndeliveryItem(id: string, data: Record<string, unknown>): UndeliveryItem {
  const awb = String(data.awb || id).trim().toUpperCase();
  const lastFollowUp = String(data.lastFollowUp || '').trim();
  const tglFollowUp = toDate(data.tglFollowUp);
  const tglFollowUpTextRaw = String(data.tglFollowUpText || '').trim();
  return {
    id,
    awb,
    tglEntry: String(data.tglEntry || '').trim(),
    tglInputWeb: String(data.tglInputWeb || data.tglEntry || '').trim(),
    shipper: String(data.shipper || '').trim(),
    consignee: String(data.consignee || '').trim(),
    dest: String(data.dest || '').trim().toUpperCase(),
    service: String(data.service || '').trim().toUpperCase(),
    statusMonitoring: normalizeUndeliveryStatus(
      String(data.statusMonitoring || 'OPEN'),
      Boolean(lastFollowUp)
    ),
    lastUpdateSistem: String(data.lastUpdateSistem || '').trim().toUpperCase(),
    remarkSistem: String(data.remarkSistem || '').trim(),
    lastFollowUp,
    tglFollowUpText:
      tglFollowUpTextRaw || (tglFollowUp ? formatJakartaDateTime(tglFollowUp) : ''),
    tglFollowUp,
    createdById: String(data.createdById || ''),
    createdByName: String(data.createdByName || ''),
    updatedById: data.updatedById ? String(data.updatedById) : undefined,
    updatedByName: data.updatedByName ? String(data.updatedByName) : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapUndeliveryLog(id: string, data: Record<string, unknown>): UndeliveryLog {
  const rawRole = String(data.actorRole || 'cs') as UserRole;
  const rawSource = String(data.source || 'manual') as UndeliveryLogSource;
  return {
    id,
    awb: String(data.awb || '').trim().toUpperCase(),
    statusMonitoring: normalizeUndeliveryStatus(String(data.statusMonitoring || 'OPEN')),
    lastUpdateSistem: String(data.lastUpdateSistem || '').trim().toUpperCase(),
    catatan: String(data.catatan || '').trim(),
    source: ['manual', 'import', 'apex_sync', 'quick_close', 'edit'].includes(rawSource)
      ? rawSource
      : 'manual',
    actorId: String(data.actorId || ''),
    actorName: String(data.actorName || ''),
    actorRole: rawRole,
    timestamp: toDate(data.timestamp),
  };
}

export async function fetchUndeliveryLogs(awbId: string): Promise<UndeliveryLog[]> {
  const safeId = sanitizeAwbDocId(awbId);
  if (!safeId) return [];
  try {
    const qLogs = query(
      collection(db, 'undelivery_items', safeId, 'logs'),
      orderBy('timestamp', 'desc'),
      limit(100)
    );
    const snap = await getDocs(qLogs);
    return snap.docs.map((d) => mapUndeliveryLog(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `undelivery_items/${safeId}/logs`);
  }
}

export async function createSingleUndeliveryItem(
  actor: UserProfile,
  input: {
    awb: string;
    tglEntry: string; // ISO yyyy-MM-dd or ''
    shipper: string;
    consignee: string;
    dest: string;
    service: string;
    lastUpdateSistem: string;
    remarkSistem: string;
  }
): Promise<{ status: 'added' | 'duplicate'; docId: string; awb: string }> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  assertUndeliveryAccess(effectiveRole);

  const awb = clampUndelivery(input.awb, UNDELIVERY_LIMITS.awbMax).toUpperCase();
  const docId = sanitizeAwbDocId(awb);
  if (docId.length < UNDELIVERY_LIMITS.awbMin) {
    throw new Error('Nomor Resi (AWB) minimal 3 karakter alfanumerik.');
  }

  const itemRef = doc(db, 'undelivery_items', docId);
  let existingSnap;
  try {
    existingSnap = await getDoc(itemRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `undelivery_items/${docId}`);
  }
  if (existingSnap.exists()) {
    return { status: 'duplicate', docId, awb };
  }

  const todayIso = getJakartaTodayIso();
  const tglEntry = toIsoDateKey(input.tglEntry);
  const lastUpdateSistem =
    clampUndelivery(input.lastUpdateSistem || 'UNDEL', UNDELIVERY_LIMITS.lastUpdateSistemMax).toUpperCase() ||
    'UNDEL';
  const remarkSistem = clampUndelivery(input.remarkSistem, UNDELIVERY_LIMITS.remarkSistemMax);
  const initialStatus = detectUndeliveryStatus(lastUpdateSistem, 'OPEN');
  const actorName = safeUndeliveryActorName(actor);

  const batch = writeBatch(db);
  batch.set(itemRef, {
    awb,
    tglEntry,
    tglInputWeb: todayIso,
    shipper: clampUndelivery(input.shipper, UNDELIVERY_LIMITS.shipperMax),
    consignee: clampUndelivery(input.consignee, UNDELIVERY_LIMITS.consigneeMax),
    dest: clampUndelivery(input.dest, UNDELIVERY_LIMITS.destMax).toUpperCase(),
    service: clampUndelivery(input.service, UNDELIVERY_LIMITS.serviceMax).toUpperCase(),
    statusMonitoring: initialStatus,
    lastUpdateSistem,
    remarkSistem,
    lastFollowUp: '',
    tglFollowUpText: '',
    createdById: actor.uid,
    createdByName: actorName,
    updatedById: actor.uid,
    updatedByName: actorName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logId = makeUndeliveryLogId('init');
  batch.set(doc(db, 'undelivery_items', docId, 'logs', logId), {
    awb,
    statusMonitoring: initialStatus,
    lastUpdateSistem,
    catatan: clampUndelivery(
      `Input manual (${initialStatus} | Sistem: ${lastUpdateSistem})${remarkSistem ? ` - ${remarkSistem}` : ''}`,
      UNDELIVERY_LIMITS.logNoteMax
    ),
    source: 'manual' as UndeliveryLogSource,
    actorId: actor.uid,
    actorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { status: 'added', docId, awb };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `undelivery_items/${docId}`);
  }
}

export async function saveUndeliveryFollowUp(
  actor: UserProfile,
  payload: {
    item: UndeliveryItem;
    statusMonitoring: UndeliveryStatus;
    lastUpdateSistem: string;
    catatan: string;
    source?: UndeliveryLogSource;
  }
): Promise<UndeliveryStatus> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  assertUndeliveryAccess(effectiveRole);

  const safeId = sanitizeAwbDocId(payload.item.id || payload.item.awb);
  if (!safeId) {
    throw new Error('ID Resi tidak valid.');
  }

  const catatan = clampUndelivery(payload.catatan, UNDELIVERY_LIMITS.logNoteMax);
  const updateSistem = clampUndelivery(
    payload.lastUpdateSistem,
    UNDELIVERY_LIMITS.lastUpdateSistemMax
  ).toUpperCase();

  let selectedStatus: UndeliveryStatus = normalizeUndeliveryStatus(payload.statusMonitoring);
  if (selectedStatus === 'OPEN' && catatan !== '') {
    selectedStatus = 'IN PROGRESS';
  }

  const nowDisplay = formatJakartaDateTime(new Date());
  const actorName = safeUndeliveryActorName(actor);
  const finalSystemStatus = updateSistem || payload.item.lastUpdateSistem || 'UNDEL';
  const finalFollowUp = catatan
    ? clampUndelivery(catatan, UNDELIVERY_LIMITS.lastFollowUpMax)
    : payload.item.lastFollowUp;

  const batch = writeBatch(db);
  batch.update(doc(db, 'undelivery_items', safeId), {
    statusMonitoring: selectedStatus,
    lastUpdateSistem: finalSystemStatus,
    lastFollowUp: finalFollowUp,
    tglFollowUpText: nowDisplay,
    tglFollowUp: serverTimestamp(),
    updatedById: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  });

  const logId = makeUndeliveryLogId('fu');
  batch.set(doc(db, 'undelivery_items', safeId, 'logs', logId), {
    awb: payload.item.awb,
    statusMonitoring: selectedStatus,
    lastUpdateSistem: finalSystemStatus,
    catatan: clampUndelivery(
      catatan || `(Update status menjadi ${selectedStatus})`,
      UNDELIVERY_LIMITS.logNoteMax
    ),
    source: (payload.source || 'manual') as UndeliveryLogSource,
    actorId: actor.uid,
    actorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
    return selectedStatus;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `undelivery_items/${safeId}`);
  }
}

export async function updateUndeliveryEntryDetails(
  actor: UserProfile,
  item: UndeliveryItem,
  updates: {
    tglEntry: string; // ISO yyyy-MM-dd or ''
    shipper: string;
    consignee: string;
    dest: string;
    service: string;
    remarkSistem: string;
  }
): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  assertUndeliveryAccess(effectiveRole);

  const safeId = sanitizeAwbDocId(item.id || item.awb);
  const tglEntry = toIsoDateKey(updates.tglEntry);
  const shipper = clampUndelivery(updates.shipper, UNDELIVERY_LIMITS.shipperMax);
  const consignee = clampUndelivery(updates.consignee, UNDELIVERY_LIMITS.consigneeMax);
  const dest = clampUndelivery(updates.dest, UNDELIVERY_LIMITS.destMax).toUpperCase();
  const service = clampUndelivery(updates.service, UNDELIVERY_LIMITS.serviceMax).toUpperCase();
  const remarkSistem = clampUndelivery(updates.remarkSistem, UNDELIVERY_LIMITS.remarkSistemMax);
  const actorName = safeUndeliveryActorName(actor);

  const changedParts: string[] = [];
  if (tglEntry !== item.tglEntry) changedParts.push(`Tgl Entry: ${tglEntry || 'kosong'}`);
  if (shipper !== item.shipper) changedParts.push('Shipper');
  if (consignee !== item.consignee) changedParts.push('Consignee');
  if (dest !== item.dest) changedParts.push(`Dest: ${dest || '-'}`);
  if (service !== item.service) changedParts.push(`Service: ${service || '-'}`);
  if (remarkSistem !== item.remarkSistem) changedParts.push('Remark Sistem');

  if (changedParts.length === 0) return;

  const batch = writeBatch(db);
  batch.update(doc(db, 'undelivery_items', safeId), {
    tglEntry,
    shipper,
    consignee,
    dest,
    service,
    remarkSistem,
    updatedById: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  });

  const logId = makeUndeliveryLogId('edit');
  batch.set(doc(db, 'undelivery_items', safeId, 'logs', logId), {
    awb: item.awb,
    statusMonitoring: item.statusMonitoring,
    lastUpdateSistem: item.lastUpdateSistem || 'UNDEL',
    catatan: clampUndelivery(
      `Koreksi data resi (${changedParts.join(', ')})`,
      UNDELIVERY_LIMITS.logNoteMax
    ),
    source: 'edit' as UndeliveryLogSource,
    actorId: actor.uid,
    actorName,
    actorRole: effectiveRole,
    timestamp: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `undelivery_items/${safeId}`);
  }
}

export async function batchSwapUndeliveryEntryDates(
  actor: UserProfile,
  entries: Array<{ item: UndeliveryItem; newTglEntryIso: string }>,
  options: { onProgress?: (done: number, total: number) => void } = {}
): Promise<{ updated: number }> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (effectiveRole !== 'superadmin') {
    throw new Error(
      'Hanya Control Tower Lead (Superadmin) yang dapat menggunakan fitur Koreksi Tanggal Terbalik.'
    );
  }

  const valid = entries
    .map((e) => ({
      item: e.item,
      safeId: sanitizeAwbDocId(e.item.id || e.item.awb),
      newIso: toIsoDateKey(e.newTglEntryIso),
    }))
    .filter((e) => e.safeId && e.newIso && e.newIso !== e.item.tglEntry);

  if (valid.length === 0) return { updated: 0 };

  const actorName = safeUndeliveryActorName(actor);
  let committed = 0;
  options.onProgress?.(0, valid.length);

  for (let i = 0; i < valid.length; i += UNDELIVERY_BATCH_MAX_ITEMS) {
    const slice = valid.slice(i, i + UNDELIVERY_BATCH_MAX_ITEMS);
    const batch = writeBatch(db);

    for (const entry of slice) {
      batch.update(doc(db, 'undelivery_items', entry.safeId), {
        tglEntry: entry.newIso,
        updatedById: actor.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });

      const logId = makeUndeliveryLogId('dfix');
      batch.set(doc(db, 'undelivery_items', entry.safeId, 'logs', logId), {
        awb: entry.item.awb,
        statusMonitoring: entry.item.statusMonitoring,
        lastUpdateSistem: entry.item.lastUpdateSistem || 'UNDEL',
        catatan: clampUndelivery(
          `Koreksi tanggal terbalik (DD↔MM): ${entry.item.tglEntry || '-'} -> ${entry.newIso}`,
          UNDELIVERY_LIMITS.logNoteMax
        ),
        source: 'edit' as UndeliveryLogSource,
        actorId: actor.uid,
        actorName,
        actorRole: effectiveRole,
        timestamp: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      committed += slice.length;
      options.onProgress?.(committed, valid.length);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `undelivery_items (koreksi tanggal batch)`
      );
    }
  }

  return { updated: committed };
}

export interface BulkImportSummary {
  added: number;
  overwritten: number;
  skipped: number;
  serverDuplicates: number;
}

const UNDELIVERY_LOOKUP_CONCURRENCY = 10;

export async function bulkImportUndeliveryItems(
  actor: UserProfile,
  parsedRows: ParsedUndeliveryImportRow[],
  existingItemsById: Map<string, UndeliveryItem>,
  options: { overwriteExisting?: boolean } = {}
): Promise<BulkImportSummary> {
  const { effectiveRole, safeActorName } = await resolveFreshActorIdentity(actor, {
    requireFresh: true,
  });
  assertUndeliveryAccess(effectiveRole);

  const overwrite = Boolean(options.overwriteExisting);
  const rawActorName = safeActorName.trim();
  const actorName = (
    rawActorName.length >= 2 ? rawActorName : safeUndeliveryActorName(actor)
  ).slice(0, UNDELIVERY_LIMITS.actorNameMax);

  // Deduplicate incoming rows by docId defensively so a single batch never writes the same doc twice.
  const uniqueRows: ParsedUndeliveryImportRow[] = [];
  const seenDocIds = new Set<string>();
  for (const row of parsedRows) {
    if (seenDocIds.has(row.docId)) continue;
    seenDocIds.add(row.docId);
    uniqueRows.push(row);
  }

  // The UI listener is capped (limit(300)), so rows absent from existingItemsById may still
  // exist in Firestore. Calling batch.set() on an existing doc triggers allow update and fails
  // immutable-field checks (tglInputWeb, createdById, createdByName, createdAt).
  const missingFromCache = uniqueRows.filter((row) => !existingItemsById.has(row.docId));
  const serverExistingById = new Map<string, UndeliveryItem>();

  for (let i = 0; i < missingFromCache.length; i += UNDELIVERY_LOOKUP_CONCURRENCY) {
    const chunk = missingFromCache.slice(i, i + UNDELIVERY_LOOKUP_CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (row) => {
        try {
          const snap = await getDoc(doc(db, 'undelivery_items', row.docId));
          return snap;
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `undelivery_items/${row.docId}`, {
            stage: 'bulk_import_existence_check',
          });
        }
      })
    );
    for (const snap of results) {
      if (snap.exists()) {
        serverExistingById.set(snap.id, mapUndeliveryItem(snap.id, snap.data()));
      }
    }
  }

  const toCreate: ParsedUndeliveryImportRow[] = [];
  const toOverwrite: Array<{ row: ParsedUndeliveryImportRow; existing: UndeliveryItem }> = [];
  let skipped = 0;
  let serverDuplicates = 0;

  for (const row of uniqueRows) {
    const cached = existingItemsById.get(row.docId);
    const fromServer = cached ? undefined : serverExistingById.get(row.docId);
    const existing = cached || fromServer;
    if (existing) {
      if (fromServer) serverDuplicates++;
      if (overwrite) {
        toOverwrite.push({ row, existing });
      } else {
        skipped++;
      }
    } else {
      toCreate.push(row);
    }
  }

  const allOps: Array<{
    kind: 'create' | 'overwrite';
    row: ParsedUndeliveryImportRow;
    existing?: UndeliveryItem;
  }> = [
    ...toCreate.map((row) => ({ kind: 'create' as const, row })),
    ...toOverwrite.map(({ row, existing }) => ({ kind: 'overwrite' as const, row, existing })),
  ];

  const totalBatches = Math.ceil(allOps.length / UNDELIVERY_BATCH_MAX_ITEMS);
  for (let i = 0; i < allOps.length; i += UNDELIVERY_BATCH_MAX_ITEMS) {
    const batchNumber = Math.floor(i / UNDELIVERY_BATCH_MAX_ITEMS) + 1;
    const slice = allOps.slice(i, i + UNDELIVERY_BATCH_MAX_ITEMS);
    const batch = writeBatch(db);

    for (const op of slice) {
      const r = op.row;
      const itemRef = doc(db, 'undelivery_items', r.docId);
      const logId = makeUndeliveryLogId('imp');

      if (op.kind === 'create') {
        const masterPayload: Record<string, unknown> = {
          awb: r.awb,
          tglEntry: r.tglEntry,
          tglInputWeb: r.tglInputWeb || getJakartaTodayIso(),
          shipper: r.shipper,
          consignee: r.consignee,
          dest: r.dest,
          service: r.service,
          statusMonitoring: r.statusMonitoring,
          lastUpdateSistem: r.lastUpdateSistem || 'UNDEL',
          remarkSistem: r.remarkSistem,
          lastFollowUp: r.lastFollowUp,
          tglFollowUpText: r.tglFollowUpText,
          createdById: actor.uid,
          createdByName: actorName,
          updatedById: actor.uid,
          updatedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (r.tglFollowUpText) {
          masterPayload.tglFollowUp = serverTimestamp();
        }
        batch.set(itemRef, masterPayload);

        const noteParts: string[] = [];
        if (r.tglFollowUpText) noteParts.push(`[${r.tglFollowUpText}]`);
        noteParts.push(
          r.sourceFormat === 'full_export' ? 'Import CSV Monitoring' : 'Input awal import',
          `(${r.statusMonitoring} | Sistem: ${r.lastUpdateSistem || 'UNDEL'})`
        );
        if (r.lastFollowUp) noteParts.push(`FU: ${r.lastFollowUp}`);
        else if (r.remarkSistem) noteParts.push(`- ${r.remarkSistem}`);

        batch.set(doc(db, 'undelivery_items', r.docId, 'logs', logId), {
          awb: r.awb,
          statusMonitoring: r.statusMonitoring,
          lastUpdateSistem: r.lastUpdateSistem || 'UNDEL',
          catatan: clampUndelivery(noteParts.join(' '), UNDELIVERY_LIMITS.logNoteMax),
          source: 'import' as UndeliveryLogSource,
          actorId: actor.uid,
          actorName,
          actorRole: effectiveRole,
          timestamp: serverTimestamp(),
        });
      } else {
        const ex = op.existing!;
        const updatePayload: Record<string, unknown> = {
          tglEntry: r.tglEntry || ex.tglEntry,
          shipper: r.shipper || ex.shipper,
          consignee: r.consignee || ex.consignee,
          dest: r.dest || ex.dest,
          service: r.service || ex.service,
          statusMonitoring: r.statusMonitoring,
          lastUpdateSistem: r.lastUpdateSistem || ex.lastUpdateSistem || 'UNDEL',
          remarkSistem: r.remarkSistem || ex.remarkSistem,
          lastFollowUp: r.lastFollowUp || ex.lastFollowUp,
          tglFollowUpText: r.tglFollowUpText || ex.tglFollowUpText,
          updatedById: actor.uid,
          updatedByName: actorName,
          updatedAt: serverTimestamp(),
        };
        batch.update(itemRef, updatePayload);

        const overwriteParts: string[] = [];
        if (r.tglFollowUpText) overwriteParts.push(`[${r.tglFollowUpText}]`);
        overwriteParts.push(
          `Update timpa via import (${r.statusMonitoring} | Sistem: ${r.lastUpdateSistem || 'UNDEL'})`
        );
        if (r.lastFollowUp) overwriteParts.push(`FU: ${r.lastFollowUp}`);

        batch.set(doc(db, 'undelivery_items', r.docId, 'logs', logId), {
          awb: ex.awb,
          statusMonitoring: r.statusMonitoring,
          lastUpdateSistem: r.lastUpdateSistem || ex.lastUpdateSistem || 'UNDEL',
          catatan: clampUndelivery(overwriteParts.join(' '), UNDELIVERY_LIMITS.logNoteMax),
          source: 'import' as UndeliveryLogSource,
          actorId: actor.uid,
          actorName,
          actorRole: effectiveRole,
          timestamp: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'undelivery_items (bulk import)', {
        batch: `${batchNumber}/${totalBatches}`,
        sampleDocIds: slice.map((s) => `${s.kind}:${s.row.docId}`),
        effectiveRole,
      });
    }
  }

  return {
    added: toCreate.length,
    overwritten: toOverwrite.length,
    skipped,
    serverDuplicates,
  };
}

export interface LogHistoryImportSummary {
  added: number;
  skippedNoAwb: number;
}

const UNDELIVERY_LOG_BATCH_MAX = 350;

export async function bulkImportUndeliveryLogs(
  actor: UserProfile,
  parsedLogs: ParsedLogHistoryRow[],
  existingItemsById: Map<string, UndeliveryItem>,
  options: { onProgress?: (done: number, total: number) => void } = {}
): Promise<LogHistoryImportSummary> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  assertUndeliveryAccess(effectiveRole);

  const actorName = safeUndeliveryActorName(actor);
  const logsByParent = new Map<string, ParsedLogHistoryRow[]>();
  let skippedNoAwb = 0;
  let totalValid = 0;

  for (const row of parsedLogs) {
    if (!existingItemsById.has(row.docId)) {
      skippedNoAwb++;
      continue;
    }
    const list = logsByParent.get(row.docId);
    if (list) list.push(row);
    else logsByParent.set(row.docId, [row]);
    totalValid++;
  }

  // Group logs into batches with at most UNDELIVERY_BATCH_MAX_ITEMS distinct parent AWBs
  // and at most UNDELIVERY_LOG_BATCH_MAX total log writes per batch.
  const batches: ParsedLogHistoryRow[][] = [];
  let currentBatch: ParsedLogHistoryRow[] = [];
  let currentParentCount = 0;

  for (const group of logsByParent.values()) {
    let offset = 0;
    while (offset < group.length) {
      const remainingCap = UNDELIVERY_LOG_BATCH_MAX - currentBatch.length;
      if (
        currentBatch.length > 0 &&
        (currentParentCount >= UNDELIVERY_BATCH_MAX_ITEMS || remainingCap <= 0)
      ) {
        batches.push(currentBatch);
        currentBatch = [];
        currentParentCount = 0;
      }

      const take = Math.min(group.length - offset, UNDELIVERY_LOG_BATCH_MAX - currentBatch.length);
      for (let k = 0; k < take; k++) {
        currentBatch.push(group[offset + k]);
      }
      currentParentCount++;
      offset += take;
    }
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  let committed = 0;
  options.onProgress?.(0, totalValid);

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const slice = batches[bIdx];
    const batch = writeBatch(db);

    for (let j = 0; j < slice.length; j++) {
      const r = slice[j];
      const existing = existingItemsById.get(r.docId)!;
      const logId = makeUndeliveryLogId(`hlog${committed + j}`);
      const noteText = r.timestampText
        ? `[${r.timestampText}] ${r.catatan}`
        : r.catatan;

      batch.set(doc(db, 'undelivery_items', r.docId, 'logs', logId), {
        awb: existing.awb,
        statusMonitoring: r.statusMonitoring,
        lastUpdateSistem: r.lastUpdateSistem || existing.lastUpdateSistem || 'UNDEL',
        catatan: clampUndelivery(noteText, UNDELIVERY_LIMITS.logNoteMax),
        source: 'import' as UndeliveryLogSource,
        actorId: actor.uid,
        actorName,
        actorRole: effectiveRole,
        timestamp: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      committed += slice.length;
      options.onProgress?.(committed, totalValid);
    } catch (err) {
      const firstDocId = slice[0]?.docId || '*';
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `undelivery_items/${firstDocId}/logs (batch ${bIdx + 1}/${batches.length})`
      );
    }
  }

  return {
    added: totalValid,
    skippedNoAwb,
  };
}

export interface ApexSyncSummary {
  delivered: number;
  returned: number;
  kendala: number;
  updated: number;
  notFound: number;
  notFoundAwbs: string[];
  changedAwbs: Array<{
    awb: string;
    oldStatus: UndeliveryStatus;
    newStatus: UndeliveryStatus;
    rawApex: string;
  }>;
}

export async function syncUndeliveryApexStatus(
  actor: UserProfile,
  parsedRows: ParsedApexRow[],
  currentItems: UndeliveryItem[]
): Promise<ApexSyncSummary> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  assertUndeliveryAccess(effectiveRole);

  const itemsByDocId = new Map<string, UndeliveryItem>();
  for (const it of currentItems) {
    itemsByDocId.set(it.id, it);
  }

  const matchedIds = new Set<string>();
  const ops: Array<{
    item: UndeliveryItem;
    rawApex: string;
    remarkApex: string;
    oldStatus: UndeliveryStatus;
    newStatus: UndeliveryStatus;
    writeLog: boolean;
  }> = [];

  let delivered = 0;
  let returned = 0;
  let kendala = 0;
  const changedAwbs: ApexSyncSummary['changedAwbs'] = [];

  for (const row of parsedRows) {
    const item = itemsByDocId.get(row.docId);
    if (!item) continue;

    matchedIds.add(item.id);
    const oldStatus = item.statusMonitoring;
    const newStatus = detectUndeliveryStatus(row.statusApex, oldStatus);

    if (newStatus === 'SUKSES TERKIRIM' && oldStatus !== 'SUKSES TERKIRIM') delivered++;
    else if (newStatus === 'RETURN' && oldStatus !== 'RETURN') returned++;
    else if (newStatus === 'CLOSED - KENDALA' && oldStatus !== 'CLOSED - KENDALA') kendala++;

    const statusChanged = newStatus !== oldStatus;
    const systemChanged = row.statusApex !== item.lastUpdateSistem;
    const remarkChanged = Boolean(row.remarkApex && row.remarkApex !== item.remarkSistem);

    if (statusChanged || systemChanged || remarkChanged) {
      ops.push({
        item,
        rawApex: row.statusApex,
        remarkApex: row.remarkApex,
        oldStatus,
        newStatus,
        writeLog: statusChanged || systemChanged,
      });
      if (statusChanged) {
        changedAwbs.push({
          awb: item.awb,
          oldStatus,
          newStatus,
          rawApex: row.statusApex,
        });
      }
    }
  }

  const actorName = safeUndeliveryActorName(actor);
  const nowDisplay = formatJakartaDateTime(new Date());

  for (let i = 0; i < ops.length; i += UNDELIVERY_BATCH_MAX_ITEMS) {
    const slice = ops.slice(i, i + UNDELIVERY_BATCH_MAX_ITEMS);
    const batch = writeBatch(db);

    for (const op of slice) {
      const updatePayload: Record<string, unknown> = {
        statusMonitoring: op.newStatus,
        lastUpdateSistem: op.rawApex,
        remarkSistem: op.remarkApex || op.item.remarkSistem,
        updatedById: actor.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      };
      if (op.newStatus !== op.oldStatus) {
        updatePayload.tglFollowUpText = nowDisplay;
        updatePayload.tglFollowUp = serverTimestamp();
      }
      batch.update(doc(db, 'undelivery_items', op.item.id), updatePayload);

      if (op.writeLog) {
        const logId = makeUndeliveryLogId('apex');
        const noteText =
          op.newStatus !== op.oldStatus
            ? `Auto-Sync APEX: Status menjadi ${op.newStatus} (${op.rawApex})${op.remarkApex ? ` - ${op.remarkApex}` : ''}`
            : `Auto-Sync APEX: Status sistem diperbarui ke ${op.rawApex}${op.remarkApex ? ` - ${op.remarkApex}` : ''}`;

        batch.set(doc(db, 'undelivery_items', op.item.id, 'logs', logId), {
          awb: op.item.awb,
          statusMonitoring: op.newStatus,
          lastUpdateSistem: op.rawApex,
          catatan: clampUndelivery(noteText, UNDELIVERY_LIMITS.logNoteMax),
          source: 'apex_sync' as UndeliveryLogSource,
          actorId: actor.uid,
          actorName,
          actorRole: effectiveRole,
          timestamp: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'undelivery_items (apex sync)');
    }
  }

  const notFoundAwbs = parsedRows
    .filter((r) => !matchedIds.has(r.docId))
    .map((r) => r.awb);

  return {
    delivered,
    returned,
    kendala,
    updated: matchedIds.size,
    notFound: notFoundAwbs.length,
    notFoundAwbs,
    changedAwbs,
  };
}

export async function deleteUndeliveryItem(actor: UserProfile, awbId: string): Promise<void> {
  const { effectiveRole } = await resolveFreshActorIdentity(actor);
  if (effectiveRole !== 'superadmin') {
    throw new Error('Hanya Control Tower Lead (Superadmin) yang dapat menghapus data undelivery.');
  }
  const safeId = sanitizeAwbDocId(awbId);
  if (!safeId) throw new Error('ID Resi tidak valid.');

  try {
    await deleteDoc(doc(db, 'undelivery_items', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `undelivery_items/${safeId}`);
  }
}

