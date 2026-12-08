import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Clock,
  Edit3,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { correctPickupStatus, fetchPickupLogs } from '../services/firestoreService';
import {
  PickupLog,
  PickupRequest,
  STATUS_META,
  UserProfile,
  formatInputOperatorLabel,
} from '../types';
import { ProofImage } from './ProofImage';

interface PickupDetailModalProps {
  pickup: PickupRequest;
  currentUser?: UserProfile;
  onClose: () => void;
  onReassign?: () => void;
  onEdit?: () => void;
  onSuccess?: (message: string) => void;
}

type CorrectableStatus = 'pending' | 'assigned' | 'reassigned_needed' | 'failed';

export const PickupDetailModal: React.FC<PickupDetailModalProps> = ({
  pickup,
  currentUser,
  onClose,
  onReassign,
  onEdit,
  onSuccess,
}) => {
  const [logs, setLogs] = useState<PickupLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  const canCorrectStatus =
    currentUser?.role === 'admin' || currentUser?.role === 'superadmin';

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

  const statusMeta = STATUS_META[pickup.status];
  const waHref = `https://wa.me/${pickup.customerPhone.replace(/^0/, '62').replace(/\D/g, '')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div>
            <div className="flex items-center gap-2.5 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {pickup.ticketCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>Kec. {pickup.district}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusMeta.textClass}`}>{statusMeta.label}</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">{pickup.customerName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <div className="flex items-start gap-2 text-slate-700">
                <MapPin className="w-4 h-4 mt-0.5 text-[#C83232] shrink-0" />
                <span>{pickup.address}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 tabular-nums">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{pickup.customerPhone}</span>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline ml-2"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Chat WA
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
                ditugaskan dengan foto bukti. Koreksi admin akan mencatat identitas pelaku, waktu,
                status awal & akhir, dan alasan secara permanen.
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
                      <p className="text-slate-600 mt-0.5">{log.note}</p>
                    </div>
                    <span className="text-slate-400 font-mono tabular-nums shrink-0">
                      {log.timestamp
                        ? log.timestamp.toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '--:--'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-slate-200 bg-slate-50 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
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
            {onReassign && pickup.status !== 'picked_up' && pickup.status !== 'failed' && (
              <button
                type="button"
                onClick={onReassign}
                className="rounded-lg bg-[#C83232] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A82424]"
              >
                Tugaskan Ulang ke Kurir Lain
              </button>
            )}
            {canCorrectStatus && !showCorrectForm && (
              <button
                type="button"
                onClick={() => setShowCorrectForm(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Koreksi Status (Admin)
              </button>
            )}
          </div>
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
  );
};
