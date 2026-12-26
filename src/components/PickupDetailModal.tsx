import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  RotateCcw,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  correctPickupStatus,
  deletePickupTask,
  fetchPickupLogs,
  updateCourierPickupStatus,
} from '../services/firestoreService';
import {
  FAILURE_REASONS,
  PickupLog,
  PickupRequest,
  STATUS_META,
  UserProfile,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';
import { uploadProofPhoto } from '../utils/imageUpload';
import { copyTextToClipboard, formatPickupCopyText } from '../utils/pickupCopy';
import { ProofImage } from './ProofImage';
import { StatusBadge } from './StatusBadge';

interface PickupDetailModalProps {
  pickup: PickupRequest;
  currentUser?: UserProfile;
  courierIdentityKeys?: string[];
  requireShiftStartLocked?: boolean;
  variant?: 'modal' | 'panel';
  onClose: () => void;
  onEdit?: () => void;
  onReopen?: (pickup: PickupRequest) => void;
  onOptimisticStatus?: (pickupId: string, patch: Partial<PickupRequest>) => void;
  onRollbackStatus?: (pickupId: string) => void;
  onSuccess?: (message: string) => void;
}

type CorrectableStatus = 'pending' | 'assigned' | 'reassigned_needed' | 'failed';
type CourierActionKind = 'picked_up' | 'failed' | 'mismatch';

function formatShortPickupDate(date: Date | null | undefined, fallbackDateKey?: string): string {
  if (date && !Number.isNaN(date.getTime())) {
    return date.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  if (fallbackDateKey && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDateKey)) {
    const [y, m, d] = fallbackDateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return '';
}

export const PickupDetailModal: React.FC<PickupDetailModalProps> = ({
  pickup,
  currentUser,
  courierIdentityKeys,
  requireShiftStartLocked = false,
  variant = 'modal',
  onClose,
  onEdit,
  onReopen,
  onOptimisticStatus,
  onRollbackStatus,
  onSuccess,
}) => {
  const [logs, setLogs] = useState<PickupLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [deletingPickup, setDeletingPickup] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [copiedTask, setCopiedTask] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const canCorrectStatus =
    currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

  const isAssignedToCurrentUser = Boolean(
    currentUser &&
      pickup.assignedCourierId &&
      (pickup.assignedCourierId === currentUser.uid ||
        (currentUser.inviteId && pickup.assignedCourierId === currentUser.inviteId) ||
        (courierIdentityKeys && courierIdentityKeys.includes(pickup.assignedCourierId)))
  );

  const isActivePickupStatus =
    pickup.status === 'assigned' ||
    pickup.status === 'on_the_way' ||
    pickup.status === 'arrived' ||
    pickup.status === 'pending';

  const isLockedForCourier = Boolean(
    requireShiftStartLocked &&
      currentUser &&
      currentUser.isActive &&
      canExecutePickupTasks(currentUser.role) &&
      isAssignedToCurrentUser &&
      isActivePickupStatus
  );

  const canPerformCourierActions = Boolean(
    !requireShiftStartLocked &&
      currentUser &&
      currentUser.isActive &&
      canExecutePickupTasks(currentUser.role) &&
      isAssignedToCurrentUser &&
      isActivePickupStatus
  );

  const correctableOptions = useMemo<CorrectableStatus[]>(() => {
    const all: CorrectableStatus[] = ['pending', 'assigned', 'reassigned_needed', 'failed'];
    return all.filter((s) => {
      if (s === pickup.status) return false;
      if (s === 'assigned' && !pickup.assignedCourierId) return false;
      return true;
    });
  }, [pickup.status, pickup.assignedCourierId]);

  const [showCorrectForm, setShowCorrectForm] = useState(false);
  const [targetStatus, setTargetStatus] = useState<CorrectableStatus>(
    correctableOptions[0] || 'pending'
  );
  const [correctionReason, setCorrectionReason] = useState('');
  const [submittingCorrection, setSubmittingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState('');

  const [courierAction, setCourierAction] = useState<CourierActionKind | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [failureReason, setFailureReason] = useState<string>(FAILURE_REASONS[0]);
  const [mismatchNote, setMismatchNote] = useState('');
  const [submittingCourier, setSubmittingCourier] = useState(false);
  const [courierActionError, setCourierActionError] = useState('');
  const courierFormRef = useRef<HTMLFormElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedProofRef = useRef<{ file: File; url: string; pickupId: string } | null>(null);

  useEffect(() => {
    if (courierAction) {
      window.setTimeout(() => {
        courierFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 60);
    }
  }, [courierAction, proofPreview, courierActionError]);

  useEffect(() => {
    return () => {
      if (proofPreview) {
        URL.revokeObjectURL(proofPreview);
      }
    };
  }, [proofPreview]);

  useEffect(() => {
    setCourierAction(null);
    setProofFile(null);
    setProofPreview('');
    setProofNote('');
    setMismatchNote('');
    setCourierActionError('');
    uploadedProofRef.current = null;
  }, [pickup.id]);

  useEffect(() => {
    if (correctableOptions.length > 0 && !correctableOptions.includes(targetStatus)) {
      setTargetStatus(correctableOptions[0]);
    }
  }, [correctableOptions, targetStatus]);

  useEffect(() => {
    let active = true;
    setLoadingLogs(true);
    fetchPickupLogs(pickup.id)
      .then((items) => {
        if (active) setLogs(items);
      })
      .finally(() => {
        if (active) setLoadingLogs(false);
      });
    return () => {
      active = false;
    };
  }, [pickup.id]);

  const clearProofPhoto = () => {
    setProofFile(null);
    setProofPreview('');
    uploadedProofRef.current = null;
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const openCourierActionForm = (kind: CourierActionKind) => {
    setShowCorrectForm(false);
    setCourierAction(kind);
    clearProofPhoto();
    setProofNote('');
    setFailureReason(FAILURE_REASONS[0]);
    setMismatchNote('');
    setCourierActionError('');
  };

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCourierActionError('Pilih file gambar yang valid (JPG, PNG, atau WebP).');
      e.target.value = '';
      return;
    }
    setCourierActionError('');
    uploadedProofRef.current = null;
    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
    e.target.value = '';
  };

  const handleCourierActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !courierAction || !canPerformCourierActions) return;
    setCourierActionError('');
    setSubmittingCourier(true);

    try {
      if (courierAction === 'mismatch') {
        await updateCourierPickupStatus(currentUser, pickup, {
          status: 'reassigned_needed',
          areaMismatchNote: mismatchNote,
        });
        onSuccess?.(`Laporan bukan area untuk ${pickup.ticketCode} dikirim ke Dispatcher.`);
      } else {
        if (courierAction === 'failed' && failureReason.trim().length < 3) {
          throw new Error('Alasan gagal pickup wajib diisi minimal 3 karakter.');
        }
        let uploadedUrl: string | undefined;
        if (proofFile) {
          if (
            uploadedProofRef.current &&
            uploadedProofRef.current.file === proofFile &&
            uploadedProofRef.current.pickupId === pickup.id
          ) {
            uploadedUrl = uploadedProofRef.current.url;
          } else {
            uploadedUrl = await uploadProofPhoto(
              proofFile,
              pickup.ticketCode,
              pickup.id,
              currentUser.uid
            );
            uploadedProofRef.current = {
              file: proofFile,
              url: uploadedUrl,
              pickupId: pickup.id,
            };
          }
        }
        if (courierAction === 'picked_up') {
          onOptimisticStatus?.(pickup.id, {
            status: 'picked_up',
            ...(uploadedUrl ? { proofPhotoUrl: uploadedUrl } : {}),
            ...(proofNote ? { proofNote } : {}),
            pickedUpAt: new Date(),
            updatedAt: new Date(),
          });
          await updateCourierPickupStatus(currentUser, pickup, {
            status: 'picked_up',
            ...(uploadedUrl ? { proofPhotoUrl: uploadedUrl } : {}),
            proofNote,
          });
          onSuccess?.(
            uploadedUrl
              ? `Pickup ${pickup.ticketCode} selesai dengan foto bukti.`
              : `Pickup ${pickup.ticketCode} berhasil diselesaikan.`
          );
        } else {
          onOptimisticStatus?.(pickup.id, {
            status: 'failed',
            ...(uploadedUrl ? { proofPhotoUrl: uploadedUrl } : {}),
            failureReason,
            ...(proofNote ? { proofNote } : {}),
            updatedAt: new Date(),
          });
          await updateCourierPickupStatus(currentUser, pickup, {
            status: 'failed',
            ...(uploadedUrl ? { proofPhotoUrl: uploadedUrl } : {}),
            failureReason,
            proofNote,
          });
          onSuccess?.(
            uploadedUrl
              ? `Laporan gagal pickup ${pickup.ticketCode} dengan foto bukti berhasil disimpan.`
              : `Laporan gagal pickup ${pickup.ticketCode} berhasil disimpan.`
          );
        }
      }
      clearProofPhoto();
      setCourierAction(null);
    } catch (err) {
      if (courierAction === 'picked_up' || courierAction === 'failed') {
        onRollbackStatus?.(pickup.id);
      }
      setCourierActionError(
        err instanceof Error ? err.message : 'Gagal menyimpan laporan tugas.'
      );
    } finally {
      setSubmittingCourier(false);
    }
  };

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setCorrectionError('');
    setSubmittingCorrection(true);
    try {
      await correctPickupStatus(currentUser, pickup, {
        toStatus: targetStatus,
        reason: correctionReason,
      });
      const refreshed = await fetchPickupLogs(pickup.id).catch(() => logs);
      setLogs(refreshed);
      setShowCorrectForm(false);
      setCorrectionReason('');
      onSuccess?.(
        `Status ${pickup.ticketCode} dikoreksi menjadi ${STATUS_META[targetStatus].label} dan dicatat di audit log.`
      );
    } catch (err) {
      setCorrectionError(
        err instanceof Error ? err.message : 'Gagal menyimpan koreksi status.'
      );
    } finally {
      setSubmittingCorrection(false);
    }
  };

  const handleRequestDeletePickup = () => {
    if (!currentUser || currentUser.role !== 'superadmin' || deletingPickup) return;
    setDeleteError('');
    setShowDeleteConfirm(true);
  };

  const handleConfirmDeletePickup = async () => {
    if (!currentUser || currentUser.role !== 'superadmin' || deletingPickup) return;
    setDeletingPickup(true);
    setDeleteError('');
    try {
      await deletePickupTask(currentUser, pickup.id);
      setShowDeleteConfirm(false);
      onSuccess?.(`Task pickup ${pickup.ticketCode} berhasil dihapus.`);
    } catch (err) {
      setShowDeleteConfirm(false);
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus task pickup.');
    } finally {
      setDeletingPickup(false);
    }
  };

  const handleCopyTask = async () => {
    const ok = await copyTextToClipboard(formatPickupCopyText(pickup));
    if (!ok) return;
    setCopiedTask(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedTask(false), 2000);
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isPanel = variant === 'panel';
  const shortPickupDate = formatShortPickupDate(pickup.createdAt, pickup.dateKey);
  const waHref = `https://wa.me/${pickup.customerPhone.replace(/^0/, '62').replace(/\D/g, '')}`;
  const telHref = `tel:${pickup.customerPhone.replace(/\s+/g, '')}`;
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${pickup.lat},${pickup.lng}`;

  const containerClass = isPanel
    ? 'w-full max-h-[calc(100vh-5.5rem)] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden'
    : 'w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden';

  const innerContent = (
    <>
      <div className={containerClass} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2 px-5 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {pickup.ticketCode}
              </span>
              {shortPickupDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-600 tabular-nums">{shortPickupDate}</span>
                </>
              )}
              {pickup.district && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Kec. {pickup.district}</span>
                </>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1 break-words">
              {pickup.customerName}
            </h3>
            <div className="mt-1.5">
              <StatusBadge status={pickup.status} />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail pickup (Esc)"
            title="Tutup (Esc)"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-6 overflow-y-auto space-y-5 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2.5">
              <div className="flex items-start gap-2 text-slate-700">
                <MapPin className="w-4 h-4 mt-0.5 text-[#C83232] shrink-0" />
                <span>{pickup.address}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-slate-700 tabular-nums">
                <div className="inline-flex items-center gap-1.5">
                  <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>{pickup.customerPhone}</span>
                </div>
                <a
                  href={telHref}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
                >
                  Telepon
                </a>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Chat WA
                </a>
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Rute Maps
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
              </div>
            </div>

            <div className="space-y-2 text-slate-700">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#0F3D4C] shrink-0" />
                <span>
                  Kurir: <strong>{pickup.assignedCourierName}</strong>
                </span>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                Muatan: {pickup.packageCount} koli · {pickup.estimatedWeightKg} kg
              </div>
              <div className="text-xs text-slate-600">
                Nama Petugas Input:{' '}
                <strong
                  className={
                    pickup.inputOperatorName
                      ? 'text-slate-900'
                      : 'text-slate-500 font-medium italic'
                  }
                >
                  {formatInputOperatorLabel(pickup.inputOperatorName)}
                </strong>
                <span className="text-slate-400"> · Akun: {pickup.createdByName}</span>
              </div>
              {pickup.notes && (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Catatan: {pickup.notes}
                </div>
              )}
            </div>
          </div>

          {pickup.areaMismatchNote && (
            <div className="rounded-xl bg-orange-50 border border-orange-200 p-4 text-xs text-orange-900">
              <strong>Laporan Salah Area:</strong> {pickup.areaMismatchNote}
            </div>
          )}

          {pickup.failureReason && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-xs text-red-900">
              <strong>Alasan Gagal Pickup:</strong> {pickup.failureReason}
            </div>
          )}

          {/* Assigned Courier Action Sheet inside Detail Modal */}
          {courierAction && canPerformCourierActions && (
            <form
              ref={courierFormRef}
              onSubmit={handleCourierActionSubmit}
              className="rounded-xl border border-slate-300 bg-slate-50 p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-slate-900">
                  {courierAction === 'picked_up'
                    ? 'Validasi Selesai Pickup'
                    : courierAction === 'failed'
                      ? 'Laporan Gagal Pickup'
                      : 'Laporkan Bukan Area Saya'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCourierAction(null);
                    setCourierActionError('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Tutup
                </button>
              </div>

              {courierAction === 'mismatch' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Keterangan Area Sebenarnya
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={3}
                    maxLength={200}
                    value={mismatchNote}
                    onChange={(e) => setMismatchNote(e.target.value)}
                    placeholder="Contoh: Alamat masuk wilayah Tingkir Tengah, bukan area Sidorejo"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  {courierAction === 'failed' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Alasan Gagal Pickup
                      </label>
                      <select
                        value={failureReason}
                        onChange={(e) => setFailureReason(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#0F3D4C] focus:outline-none"
                      >
                        {FAILURE_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {courierAction === 'picked_up'
                        ? 'Foto Bukti Barang Paket (Opsional)'
                        : 'Foto Bukti Lokasi / Kendala (Opsional)'}
                    </label>
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleProofFileChange}
                      className="hidden"
                    />
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleProofFileChange}
                      className="hidden"
                    />
                    {proofPreview ? (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                        <img
                          src={proofPreview}
                          alt="Preview Bukti"
                          className="max-h-48 w-full rounded-lg object-contain bg-slate-50"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            {proofFile?.name || 'Foto terlampir'}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => galleryInputRef.current?.click()}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              Ganti
                            </button>
                            <button
                              type="button"
                              onClick={clearProofPhoto}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#C83232] hover:bg-red-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus Foto
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="min-h-[88px] flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white p-3 text-center hover:border-[#0F3D4C]/50 hover:bg-slate-50 transition-colors"
                        >
                          <Camera className="w-6 h-6 text-[#0F3D4C]" />
                          <span className="text-xs font-semibold text-slate-700">
                            Ambil Foto
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="min-h-[88px] flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white p-3 text-center hover:border-[#0F3D4C]/50 hover:bg-slate-50 transition-colors"
                        >
                          <ImageIcon className="w-6 h-6 text-[#0F3D4C]" />
                          <span className="text-xs font-semibold text-slate-700">
                            Pilih Galeri
                          </span>
                        </button>
                      </div>
                    )}
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Opsional — laporan tetap bisa dikirim tanpa foto bukti.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Catatan Lapangan (Opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={proofNote}
                      onChange={(e) => setProofNote(e.target.value)}
                      placeholder="Contoh: 6 koli diterima dalam kondisi segel rapi"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#0F3D4C] focus:outline-none"
                    />
                  </div>
                </>
              )}

              {courierActionError && (
                <p className="text-xs font-medium text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {courierActionError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCourierAction(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingCourier ||
                    (courierAction === 'failed' && failureReason.trim().length < 3)
                  }
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F3D4C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingCourier ? 'Menyimpan...' : 'Kirim Sekarang'}
                </button>
              </div>
            </form>
          )}

          {showCorrectForm && canCorrectStatus && (
            <form
              onSubmit={handleCorrectSubmit}
              className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Koreksi Status Operasional (Audit Trail Wajib)</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCorrectForm(false);
                    setCorrectionError('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Tutup
                </button>
              </div>
              <p className="text-[11px] text-amber-900 leading-relaxed">
                Status <strong>Selesai Pickup</strong> hanya dapat divalidasi oleh kurir yang
                ditugaskan (foto bukti opsional). Koreksi admin akan mencatat identitas pelaku,
                waktu, status awal & akhir, dan alasan secara permanen.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ubah ke Status
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as CorrectableStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                >
                  {correctableOptions.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan Koreksi Status (Wajib min. 5 karakter)
                </label>
                <textarea
                  rows={2}
                  required
                  minLength={5}
                  maxLength={300}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Contoh: Kesalahan input gagal pickup oleh kurir, dijadwalkan ulang untuk penugasan sore."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              {correctionError && (
                <p className="text-xs font-medium text-[#C83232]">{correctionError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCorrectForm(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingCorrection || correctableOptions.length === 0}
                  className="rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  {submittingCorrection ? 'Menyimpan...' : 'Simpan Koreksi Status'}
                </button>
              </div>
            </form>
          )}

          {pickup.proofPhotoUrl && (
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-2">
                <Camera className="w-4 h-4 text-[#0F3D4C]" />
                <span>
                  {pickup.status === 'failed'
                    ? 'Foto Bukti Kendala / Gagal Pickup'
                    : 'Foto Bukti Validasi Barang'}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                <ProofImage
                  src={pickup.proofPhotoUrl}
                  alt={`Bukti ${pickup.ticketCode}`}
                  className="w-full max-h-72 object-contain bg-slate-900/5"
                />
                {pickup.proofNote && (
                  <p className="px-4 py-2.5 text-xs text-slate-700 bg-white border-t border-slate-200">
                    Catatan kurir: {pickup.proofNote}
                  </p>
                )}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 mb-3">
              <Clock className="w-4 h-4 text-slate-400" />
              <span>Riwayat Status & Penugasan</span>
            </div>
            {loadingLogs ? (
              <p className="text-xs text-slate-400">Memuat riwayat...</p>
            ) : logs.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada catatan riwayat.</p>
            ) : (
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                {logs.map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-4 text-xs">
                    <div>
                      <span className="font-semibold text-slate-800">{log.actorName}</span>
                      <span className="text-slate-400"> ({log.actorRole})</span>
                      {log.action === 'status_corrected' && log.fromStatus && log.toStatus && (
                        <div className="mt-1 inline-block rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                          Koreksi: {STATUS_META[log.fromStatus]?.label || log.fromStatus} {'->'}{' '}
                          {STATUS_META[log.toStatus]?.label || log.toStatus}
                        </div>
                      )}
                      {log.action === 'reopened' && log.fromStatus && log.toStatus && (
                        <div className="mt-1 inline-block rounded bg-sky-50 border border-sky-200 px-2 py-0.5 text-[11px] font-semibold text-sky-900">
                          Re-open: {STATUS_META[log.fromStatus]?.label || log.fromStatus} {'->'}{' '}
                          {STATUS_META[log.toStatus]?.label || log.toStatus}
                        </div>
                      )}
                      <p className="text-slate-600 mt-0.5">{log.note}</p>
                    </div>
                    <span className="text-slate-400 font-mono tabular-nums shrink-0 text-[11px]">
                      {log.timestamp
                        ? `${log.timestamp.toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                          })} · ${log.timestamp.toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : '--:--'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="sticky bottom-0 px-5 py-3.5 border-t border-slate-200 bg-slate-50 shrink-0 space-y-2.5 pb-safe">
          {isLockedForCourier && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                Tugas masih terkunci. Tekan tombol <strong>Start</strong> di menu Task Ready
                terlebih dahulu untuk mengerjakan tugas ini.
              </span>
            </div>
          )}

          {canPerformCourierActions && !courierAction && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={telHref}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-[#0F3D4C] hover:bg-slate-100 whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  Telepon
                </a>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  WA
                </a>
                <a
                  href={mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-[#0F3D4C] hover:bg-slate-100 whitespace-nowrap"
                >
                  <Navigation className="w-4 h-4 shrink-0" />
                  Rute
                </a>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openCourierActionForm('picked_up')}
                  className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700 whitespace-nowrap shadow-xs"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  Sukses
                </button>
                <button
                  type="button"
                  onClick={() => openCourierActionForm('failed')}
                  className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C83232] px-3 text-sm font-bold text-white hover:bg-[#A82424] whitespace-nowrap shadow-xs"
                >
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  Gagal
                </button>
              </div>
              <button
                type="button"
                onClick={() => openCourierActionForm('mismatch')}
                className="w-full min-h-[38px] inline-flex items-center justify-center rounded-xl border border-orange-200 bg-orange-50 px-3 text-xs font-semibold text-orange-900 hover:bg-orange-100 whitespace-nowrap"
              >
                Bukan Area Saya
              </button>
            </div>
          )}

          {deleteError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {deleteError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {currentUser?.role === 'superadmin' && (
                <button
                  type="button"
                  onClick={handleRequestDeletePickup}
                  disabled={deletingPickup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {deletingPickup ? 'Menghapus...' : 'Hapus Task'}
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A2C37]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Data Pickup
                </button>
              )}
              {onReopen && pickup.status === 'failed' && (
                <button
                  type="button"
                  onClick={() => onReopen(pickup)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Re-open
                </button>
              )}
              {canCorrectStatus && !showCorrectForm && (
                <button
                  type="button"
                  onClick={() => {
                    setCourierAction(null);
                    setShowCorrectForm(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Koreksi Status (Admin)
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleCopyTask}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  copiedTask
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {copiedTask ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedTask ? 'Tersalin' : 'Salin Data'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-pickup-title"
          aria-describedby="confirm-delete-pickup-desc"
          onClick={() => {
            if (!deletingPickup) setShowDeleteConfirm(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="confirm-delete-pickup-title"
                  className="text-base font-bold text-slate-900"
                >
                  Hapus Task Pickup?
                </h3>
                <p
                  id="confirm-delete-pickup-desc"
                  className="text-sm text-slate-600 leading-relaxed"
                >
                  Hapus task pickup{' '}
                  <strong className="font-mono text-slate-900">{pickup.ticketCode}</strong> atas
                  nama <strong className="text-slate-900">{pickup.customerName}</strong>? Tindakan
                  ini tidak dapat dibatalkan.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deletingPickup}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePickup}
                disabled={deletingPickup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingPickup ? 'Menghapus...' : 'Ya, Hapus Task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (isPanel) {
    return (
      <>
        {innerContent}
      </>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4"
      onClick={onClose}
    >
      {innerContent}
    </div>
  );
};
