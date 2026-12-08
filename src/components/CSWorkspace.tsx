import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  MapPin,
  MessageSquarePlus,
  Search,
  Send,
} from 'lucide-react';
import { createPickupRequest } from '../services/firestoreService';
import {
  CourierLocation,
  FIELD_LIMITS,
  PickupRequest,
  PickupStatus,
  ROLE_LABELS,
  SALATIGA_DISTRICTS,
  STATUS_META,
  SalatigaDistrict,
  StaffAccount,
  UserProfile,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';
import {
  SAMPLE_WHATSAPP_TEMPLATE,
  buildWhatsAppCustomerConfirmation,
  parseWhatsAppPickupText,
} from '../utils/whatsappParser';
import { LiveSalatigaMap } from './LiveSalatigaMap';

interface CSWorkspaceProps {
  currentUser: UserProfile;
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  courierLocations: CourierLocation[];
  activeTaskCountByCourier: Record<string, number>;
  onSelectPickup: (pickup: PickupRequest) => void;
  onRequestReassign: (pickup: PickupRequest) => void;
  onRequestEdit: (pickup: PickupRequest) => void;
}

export const CSWorkspace: React.FC<CSWorkspaceProps> = ({
  currentUser,
  pickups,
  couriers,
  courierLocations,
  activeTaskCountByCourier,
  onSelectPickup,
  onRequestReassign,
  onRequestEdit,
}) => {
  const activeCouriers = useMemo(
    () => couriers.filter((c) => canExecutePickupTasks(c.role) && c.isActive),
    [couriers]
  );
  const isCsRole = currentUser.role === 'cs';

  const [inputOperatorName, setInputOperatorName] = useState('');
  const [rawWhatsappText, setRawWhatsappText] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState<SalatigaDistrict>('Sidorejo');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: SALATIGA_DISTRICTS.Sidorejo.lat,
    lng: SALATIGA_DISTRICTS.Sidorejo.lng,
  });
  const [packageCount, setPackageCount] = useState(1);
  const [estimatedWeightKg, setEstimatedWeightKg] = useState(1);
  const [notes, setNotes] = useState('');
  const [selectedCourierId, setSelectedCourierId] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [lastCreatedReply, setLastCreatedReply] = useState<{
    ticketCode: string;
    message: string;
  } | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | 'mismatch' | PickupStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const suggestCourier = (): string => {
    if (activeCouriers.length === 0) return '';
    const sorted = [...activeCouriers].sort((a, b) => {
      const aCount = activeTaskCountByCourier[a.linkedUid || a.id] || 0;
      const bCount = activeTaskCountByCourier[b.linkedUid || b.id] || 0;
      return aCount - bCount;
    });
    return sorted[0].linkedUid || sorted[0].id;
  };

  const handleDistrictChange = (nextDistrict: SalatigaDistrict) => {
    setDistrict(nextDistrict);
    setCoords({
      lat: SALATIGA_DISTRICTS[nextDistrict].lat,
      lng: SALATIGA_DISTRICTS[nextDistrict].lng,
    });
  };

  const handleParseWhatsApp = (textToParse: string) => {
    setRawWhatsappText(textToParse);
    if (!textToParse.trim()) return;
    const parsed = parseWhatsAppPickupText(textToParse);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
    if (parsed.address) setAddress(parsed.address);
    setDistrict(parsed.district);
    setCoords({
      lat: SALATIGA_DISTRICTS[parsed.district].lat,
      lng: SALATIGA_DISTRICTS[parsed.district].lng,
    });
    setPackageCount(parsed.packageCount);
    setEstimatedWeightKg(parsed.estimatedWeightKg);
    if (parsed.notes) setNotes(parsed.notes);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedOperator = inputOperatorName.trim();
    if (isCsRole) {
      if (!trimmedOperator) {
        setFormError('Nama Petugas Input wajib diisi (tidak boleh kosong atau hanya spasi).');
        return;
      }
      if (trimmedOperator.length < 2) {
        setFormError('Nama Petugas Input minimal 2 karakter.');
        return;
      }
    } else if (inputOperatorName.length > 0 && trimmedOperator.length < 2) {
      setFormError('Nama Petugas Input tidak boleh hanya spasi (minimal 2 karakter).');
      return;
    }

    const chosenCourier = selectedCourierId
      ? activeCouriers.find((c) => (c.linkedUid || c.id) === selectedCourierId)
      : undefined;

    if (selectedCourierId && !chosenCourier) {
      setFormError('Kurir yang dipilih tidak ditemukan atau tidak aktif.');
      return;
    }

    setSubmitting(true);
    try {
      const { ticketCode } = await createPickupRequest(currentUser, {
        customerName,
        customerPhone,
        address,
        district,
        lat: coords.lat,
        lng: coords.lng,
        packageCount,
        estimatedWeightKg,
        notes,
        rawWhatsappText,
        assignedCourierId: chosenCourier ? chosenCourier.linkedUid || chosenCourier.id : '',
        assignedCourierName: chosenCourier ? chosenCourier.displayName : 'Belum Ditugaskan',
        inputOperatorName: trimmedOperator,
      });

      const reply = buildWhatsAppCustomerConfirmation({
        ticketCode,
        customerName: customerName.trim(),
        district,
        courierName: chosenCourier
          ? chosenCourier.displayName
          : 'Tim Pickup JNE Salatiga (sedang dijadwalkan)',
      });
      setLastCreatedReply({ ticketCode, message: reply });
      setCopiedReply(false);

      // Reset form fields (including inputOperatorName so shared CS shifts stay isolated)
      setInputOperatorName('');
      setRawWhatsappText('');
      setCustomerName('');
      setCustomerPhone('');
      setAddress('');
      setPackageCount(1);
      setEstimatedWeightKg(1);
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat tiket pickup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReply = async () => {
    if (!lastCreatedReply) return;
    await navigator.clipboard.writeText(lastCreatedReply.message).catch(() => undefined);
    setCopiedReply(true);
    setTimeout(() => setCopiedReply(false), 2000);
  };

  const mismatchPickups = useMemo(
    () => pickups.filter((p) => p.status === 'reassigned_needed'),
    [pickups]
  );

  const filteredPickups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pickups.filter((p) => {
      if (statusFilter === 'mismatch' && p.status !== 'reassigned_needed') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'mismatch' &&
        p.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.ticketCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.assignedCourierName.toLowerCase().includes(q) ||
        (p.inputOperatorName || '').toLowerCase().includes(q)
      );
    });
  }, [pickups, statusFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {mismatchPickups.length > 0 && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-[#C83232] shrink-0" />
            <div className="text-sm text-orange-950">
              <strong className="tabular-nums">{mismatchPickups.length} tugas pickup</strong>{' '}
              dilaporkan bukan area kurir. Segera lakukan penugasan ulang ke kurir zona sesuai.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('mismatch')}
            className="rounded-lg bg-[#C83232] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#A82424] whitespace-nowrap"
          >
            Tampilkan Tugas Alih Area
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Input Pickup Form + WhatsApp Parser */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MessageSquarePlus className="w-5 h-5 text-[#0F3D4C]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Input Pickup Request (WhatsApp)
                </h2>
                <p className="text-xs text-slate-500">
                  Tempel format pesan WA pelanggan atau isi manual
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleParseWhatsApp(SAMPLE_WHATSAPP_TEMPLATE)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[#0F3D4C]" />
              Contoh WA
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Petugas Input{' '}
                {isCsRole ? (
                  <span className="text-[#C83232]">*</span>
                ) : (
                  <span className="text-slate-400 font-normal">
                    (Opsional — default {currentUser.displayName})
                  </span>
                )}
              </label>
              <input
                type="text"
                required={isCsRole}
                maxLength={FIELD_LIMITS.displayNameMax}
                value={inputOperatorName}
                onChange={(e) => setInputOperatorName(e.target.value)}
                placeholder="Masukkan nama lengkap petugas"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
              {isCsRole && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Wajib diisi oleh petugas yang sedang menginput order di akun bersama Pickup Dispatcher.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tempel Pesan Formulir WhatsApp Pelanggan
              </label>
              <textarea
                rows={4}
                maxLength={FIELD_LIMITS.rawWhatsappMax}
                value={rawWhatsappText}
                onChange={(e) => handleParseWhatsApp(e.target.value)}
                placeholder="Tempel chat WhatsApp dari pelanggan di sini — Nama, No WA, Alamat, Kecamatan, Koli, dan Catatan akan terisi otomatis..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:bg-white focus:outline-none leading-relaxed"
              />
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
                  placeholder="Contoh: Toko Batik Merbabu"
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
                  placeholder="0812xxxxxxxx"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Lengkap Penjemputan
              </label>
              <textarea
                rows={2}
                required
                maxLength={FIELD_LIMITS.addressMax}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. / Gang / No. Rumah / Patokan lokasi"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kecamatan
                </label>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jml Koli
                </label>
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
                <label className="text-xs font-semibold text-slate-700">
                  Titik Koordinat Penjemputan
                </label>
                <button
                  type="button"
                  onClick={() => setShowMapPicker((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {showMapPicker ? 'Tutup Peta' : 'Pilih Titik di Peta'}
                </button>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Lat: {coords.lat.toFixed(5)} · Lng: {coords.lng.toFixed(5)} (Default pusat Kec.{' '}
                {district})
              </div>
              {showMapPicker && (
                <div className="mt-2">
                  <LiveSalatigaMap
                    pickerMode
                    pickedCoords={coords}
                    onPickCoords={setCoords}
                    heightClass="h-[240px]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Klik pada peta Salatiga untuk menggeser pin lokasi pickup.
                  </p>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Tugaskan ke Kurir Area (Opsional)
                </label>
                {activeCouriers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCourierId(suggestCourier())}
                    className="text-[11px] font-semibold text-[#0F3D4C] hover:underline"
                  >
                    Pilih Kurir Tersepi
                  </button>
                )}
              </div>
              <select
                value={selectedCourierId}
                onChange={(e) => setSelectedCourierId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="">-- Masuk ke Pickup List dulu (Belum Ditugaskan) --</option>
                {activeCouriers.map((c) => {
                  const cId = c.linkedUid || c.id;
                  const count = activeTaskCountByCourier[cId] || 0;
                  return (
                    <option key={c.id} value={cId}>
                      {c.displayName} · {ROLE_LABELS[c.role]}
                      {c.vehicleInfo ? ` (${c.vehicleInfo})` : ''} · {count} aktif
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Biarkan kosong jika ingin menampung order di tab <strong>Pickup List</strong> terlebih dahulu.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.notesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Jam buka toko, akses gang, atau instruksi khusus"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            {formError && (
              <p className="text-xs font-medium text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#C83232] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A82424] disabled:opacity-60 transition-colors"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Menyimpan Tiket...'
                : selectedCourierId
                  ? 'Buat Tiket & Kirim Notifikasi Kurir'
                  : 'Simpan Tiket ke Pickup List'}
            </button>
          </form>

          {lastCreatedReply && (
            <div className="mx-5 mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900">
                  Tiket {lastCreatedReply.ticketCode} Terkirim ke Kurir
                </span>
                <button
                  type="button"
                  onClick={handleCopyReply}
                  className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {copiedReply ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedReply ? 'Tersalin' : 'Salin Balasan WA'}
                </button>
              </div>
              <pre className="text-[11px] text-emerald-950 whitespace-pre-wrap font-sans leading-relaxed">
                {lastCreatedReply.message}
              </pre>
            </div>
          )}
        </section>

        {/* Right: Live Map + Dispatch Queue */}
        <section className="xl:col-span-7 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Peta Sebaran Pickup & Posisi Kurir Live
                </h2>
                <p className="text-xs text-slate-500">
                  {courierLocations.filter((l) => l.isSharing).length} kurir membagikan GPS aktif
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span>Merah: Kurir Live</span>
                <span aria-hidden="true">·</span>
                <span>Navy: Ditugaskan</span>
                <span aria-hidden="true">·</span>
                <span>Hijau: Selesai</span>
              </div>
            </div>
            <div className="p-3">
              <LiveSalatigaMap
                pickups={pickups.slice(0, 60)}
                courierLocations={courierLocations}
                onSelectPickup={onSelectPickup}
                heightClass="h-[340px]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Antrean Tugas Pickup</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari tiket / pelanggan..."
                    className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none w-48"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'mismatch' | PickupStatus)
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="all">Semua Status</option>
                  <option value="pending">Masuk Pickup List (Pending)</option>
                  <option value="mismatch">Butuh Alih Area ({mismatchPickups.length})</option>
                  <option value="assigned">Ditugaskan</option>
                  <option value="on_the_way">Menuju Lokasi</option>
                  <option value="arrived">Tiba di Lokasi</option>
                  <option value="picked_up">Selesai Pickup</option>
                  <option value="failed">Gagal Pickup</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {filteredPickups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada data pickup pada filter ini.
                </div>
              ) : (
                filteredPickups.map((p) => {
                  const meta = STATUS_META[p.status];
                  const canReassign = p.status !== 'picked_up' && p.status !== 'failed';
                  return (
                    <div
                      key={p.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPickup(p)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {p.ticketCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Kec. {p.district}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                          {p.customerName}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {p.address} · Kurir: {p.assignedCourierName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          Petugas Input: <span className="font-medium text-slate-700">{formatInputOperatorLabel(p.inputOperatorName)}</span>
                        </div>
                        {p.areaMismatchNote && (
                          <div className="text-xs font-medium text-[#C83232] mt-1">
                            Bukan area: {p.areaMismatchNote}
                          </div>
                        )}
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {canReassign && (
                          <button
                            type="button"
                            onClick={() => onRequestEdit(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                        {canReassign && (
                          <button
                            type="button"
                            onClick={() => onRequestReassign(p)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                              p.status === 'reassigned_needed'
                                ? 'bg-[#C83232] text-white hover:bg-[#A82424]'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            Alihkan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectPickup(p)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Detail
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
