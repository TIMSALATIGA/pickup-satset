import React, { useState } from 'react';
import { ArrowRightLeft, X } from 'lucide-react';
import { reassignPickupCourier } from '../services/firestoreService';
import { PickupRequest, ROLE_LABELS, StaffAccount, UserProfile, canExecutePickupTasks } from '../types';

interface ReassignModalProps {
  pickup: PickupRequest;
  actor: UserProfile;
  couriers: StaffAccount[];
  activeTaskCountByCourier: Record<string, number>;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export const ReassignModal: React.FC<ReassignModalProps> = ({
  pickup,
  actor,
  couriers,
  activeTaskCountByCourier,
  onClose,
  onSuccess,
}) => {
  const availableCouriers = couriers.filter((c) => c.isActive && canExecutePickupTasks(c.role));
  const [selectedId, setSelectedId] = useState<string>(() => {
    const others = availableCouriers
      .filter((c) => (c.linkedUid || c.id) !== pickup.assignedCourierId)
      .sort((a, b) => {
        const aCount = activeTaskCountByCourier[a.linkedUid || a.id] || 0;
        const bCount = activeTaskCountByCourier[b.linkedUid || b.id] || 0;
        return aCount - bCount;
      });
    return others[0] ? others[0].linkedUid || others[0].id : '';
  });
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = availableCouriers.find((c) => (c.linkedUid || c.id) === selectedId);
    if (!target) {
      setError('Pilih kurir pengganti terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await reassignPickupCourier(
        actor,
        pickup,
        target.linkedUid || target.id,
        target.displayName,
        note
      );
      onSuccess?.(`Tiket ${pickup.ticketCode} berhasil dialihkan ke ${target.displayName}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengalihkan penugasan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <ArrowRightLeft className="w-5 h-5 text-[#C83232]" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Penugasan Ulang Kurir
              </h3>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {pickup.ticketCode}
                {pickup.district ? ` · Kec. ${pickup.district}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
            <div className="font-semibold text-slate-900">{pickup.customerName}</div>
            <div className="text-slate-600">{pickup.address}</div>
            <div className="text-slate-500">
              Kurir saat ini: <strong className="text-slate-800">{pickup.assignedCourierName}</strong>
            </div>
            {pickup.areaMismatchNote && (
              <div className="text-[#C83232] font-medium pt-1">
                Laporan kurir: {pickup.areaMismatchNote}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Pilih Kurir Pengganti (Notifikasi Real-Time Otomatis)
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
            >
              <option value="">-- Pilih Kurir --</option>
              {availableCouriers.map((c) => {
                const courierId = c.linkedUid || c.id;
                const activeCount = activeTaskCountByCourier[courierId] || 0;
                return (
                  <option key={c.id} value={courierId}>
                    {c.displayName} · {ROLE_LABELS[c.role]} ({activeCount} tugas aktif)
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Catatan Penugasan Ulang (Opsional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Misal: Area masuk zona Tingkir Selatan"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-[#C83232] font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedId}
              className="rounded-lg bg-[#C83232] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A82424] disabled:opacity-50"
            >
              {submitting ? 'Mengirim...' : 'Tugaskan Ulang & Kirim Notifikasi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
