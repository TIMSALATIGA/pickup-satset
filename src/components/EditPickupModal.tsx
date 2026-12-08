import React, { useState } from 'react';
import { MapPin, Save, X } from 'lucide-react';
import { updatePickupDetails } from '../services/firestoreService';
import {
  FIELD_LIMITS,
  PickupRequest,
  SALATIGA_DISTRICTS,
  SalatigaDistrict,
  UserProfile,
  formatInputOperatorLabel,
} from '../types';
import { LiveSalatigaMap } from './LiveSalatigaMap';

interface EditPickupModalProps {
  pickup: PickupRequest;
  actor: UserProfile;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export const EditPickupModal: React.FC<EditPickupModalProps> = ({
  pickup,
  actor,
  onClose,
  onSuccess,
}) => {
  const [customerName, setCustomerName] = useState(pickup.customerName);
  const [customerPhone, setCustomerPhone] = useState(pickup.customerPhone);
  const [address, setAddress] = useState(pickup.address);
  const [district, setDistrict] = useState<SalatigaDistrict>(pickup.district);
  const [coords, setCoords] = useState({ lat: pickup.lat, lng: pickup.lng });
  const [packageCount, setPackageCount] = useState(pickup.packageCount);
  const [estimatedWeightKg, setEstimatedWeightKg] = useState(pickup.estimatedWeightKg);
  const [notes, setNotes] = useState(pickup.notes || '');
  const [showMap, setShowMap] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleDistrictChange = (nextDistrict: SalatigaDistrict) => {
    setDistrict(nextDistrict);
    setCoords({
      lat: SALATIGA_DISTRICTS[nextDistrict].lat,
      lng: SALATIGA_DISTRICTS[nextDistrict].lng,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await updatePickupDetails(actor, pickup, {
        customerName,
        customerPhone,
        address,
        district,
        lat: coords.lat,
        lng: coords.lng,
        packageCount,
        estimatedWeightKg,
        notes,
      });
      onSuccess?.(`Data pickup ${pickup.ticketCode} berhasil diperbarui.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui data pickup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">Edit Data Pickup</h3>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {pickup.ticketCode} · Rider/Driver: {pickup.assignedCourierName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            <div>
              Nama Petugas Input Awal:{' '}
              <strong className="text-slate-900">
                {formatInputOperatorLabel(pickup.inputOperatorName)}
              </strong>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Identitas petugas penginput awal bersifat permanen dan tidak berubah saat data diedit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Pengirim / Toko
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.customerNameMax}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                No. WhatsApp
              </label>
              <input
                type="tel"
                required
                maxLength={FIELD_LIMITS.phoneMax}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Alamat Penjemputan
            </label>
            <textarea
              rows={2}
              required
              maxLength={FIELD_LIMITS.addressMax}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kecamatan</label>
              <select
                value={district}
                onChange={(e) => handleDistrictChange(e.target.value as SalatigaDistrict)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              >
                {(Object.keys(SALATIGA_DISTRICTS) as SalatigaDistrict[]).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jml Koli</label>
              <input
                type="number"
                min={1}
                max={9999}
                value={packageCount}
                onChange={(e) => setPackageCount(Math.max(1, Number(e.target.value)))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Est. Berat (kg)
              </label>
              <input
                type="number"
                min={0.5}
                step={0.5}
                max={50000}
                value={estimatedWeightKg}
                onChange={(e) => setEstimatedWeightKg(Math.max(0.5, Number(e.target.value)))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-700">Koordinat Lokasi</span>
              <button
                type="button"
                onClick={() => setShowMap((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
              >
                <MapPin className="w-3.5 h-3.5" />
                {showMap ? 'Tutup Peta' : 'Ubah Pin di Peta'}
              </button>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              Lat: {coords.lat.toFixed(5)} · Lng: {coords.lng.toFixed(5)}
            </div>
            {showMap && (
              <div className="mt-2">
                <LiveSalatigaMap
                  pickerMode
                  pickedCoords={coords}
                  onPickCoords={setCoords}
                  heightClass="h-[220px]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan Tambahan
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.notesMax}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-[#C83232] font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A2C37] disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
