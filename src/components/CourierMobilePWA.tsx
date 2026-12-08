import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import {
  updateCourierPickupStatus,
  upsertCourierLocation,
} from '../services/firestoreService';
import {
  CourierLocation,
  FAILURE_REASONS,
  PickupRequest,
  ROLE_LABELS,
  STATUS_META,
  UserProfile,
} from '../types';
import { uploadProofPhoto } from '../utils/imageUpload';
import { LiveSalatigaMap } from './LiveSalatigaMap';
import { PWAInstallButton } from './PWAInstallButton';
import { ProofImage } from './ProofImage';

interface CourierMobilePWAProps {
  currentUser: UserProfile;
  pickups: PickupRequest[];
  courierLocations: CourierLocation[];
  onSelectPickup: (pickup: PickupRequest) => void;
}

type MobileTab = 'tasks' | 'map' | 'history' | 'account';
type ProofSheetMode =
  | { kind: 'picked_up'; pickup: PickupRequest }
  | { kind: 'failed'; pickup: PickupRequest }
  | { kind: 'mismatch'; pickup: PickupRequest };

export const CourierMobilePWA: React.FC<CourierMobilePWAProps> = ({
  currentUser,
  pickups,
  courierLocations,
  onSelectPickup,
}) => {
  const [activeTab, setActiveTab] = useState<MobileTab>('tasks');
  const [gpsSharing, setGpsSharing] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(
    null
  );
  const watchIdRef = useRef<number | null>(null);
  const lastPushAtRef = useRef<number>(0);

  const [sheet, setSheet] = useState<ProofSheetMode | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string>('');
  const [proofNote, setProofNote] = useState('');
  const [failureReason, setFailureReason] = useState<string>(FAILURE_REASONS[0]);
  const [mismatchNote, setMismatchNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  const myTasks = useMemo(() => {
    if (currentUser.role === 'superadmin') {
      // Allow superadmin previewing mobile courier mode to see all active tasks
      return pickups;
    }
    return pickups.filter(
      (p) =>
        p.assignedCourierId === currentUser.uid ||
        (currentUser.inviteId && p.assignedCourierId === currentUser.inviteId)
    );
  }, [pickups, currentUser]);

  const activeTasks = useMemo(
    () =>
      myTasks.filter(
        (p) =>
          p.status === 'assigned' ||
          p.status === 'on_the_way' ||
          p.status === 'arrived' ||
          p.status === 'pending'
      ),
    [myTasks]
  );

  const historyTasks = useMemo(
    () =>
      myTasks.filter(
        (p) =>
          p.status === 'picked_up' ||
          p.status === 'failed' ||
          p.status === 'reassigned_needed'
      ),
    [myTasks]
  );

  useEffect(() => {
    if (!gpsSharing) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError('Perangkat ini tidak mendukung GPS browser.');
      setGpsSharing(false);
      return;
    }

    setGpsError('');
    const activePickupId = activeTasks[0]?.id;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy;
        setLastCoords({ lat, lng, accuracy });

        const now = Date.now();
        if (now - lastPushAtRef.current >= 12000) {
          lastPushAtRef.current = now;
          void upsertCourierLocation({
            courierId: currentUser.uid,
            courierName: currentUser.displayName,
            lat,
            lng,
            accuracy,
            isSharing: true,
            activePickupId,
          });
        }
      },
      (err) => {
        setGpsError(`GPS error: ${err.message}. Pastikan izin lokasi aktif.`);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [gpsSharing, currentUser, activeTasks]);

  const handleToggleGps = async () => {
    if (gpsSharing) {
      setGpsSharing(false);
      if (lastCoords) {
        await upsertCourierLocation({
          courierId: currentUser.uid,
          courierName: currentUser.displayName,
          lat: lastCoords.lat,
          lng: lastCoords.lng,
          isSharing: false,
        }).catch(() => undefined);
      }
    } else {
      lastPushAtRef.current = 0;
      setGpsSharing(true);
    }
  };

  const openProofSheet = (mode: ProofSheetMode) => {
    setSheet(mode);
    setProofFile(null);
    setProofPreview('');
    setProofNote('');
    setFailureReason(FAILURE_REASONS[0]);
    setMismatchNote('');
    setActionError('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofFile(file);
    const url = URL.createObjectURL(file);
    setProofPreview(url);
  };

  const handleQuickStep = async (pickup: PickupRequest, status: 'on_the_way' | 'arrived') => {
    setSubmitting(true);
    try {
      await updateCourierPickupStatus(currentUser, pickup, { status });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSheetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet) return;
    setActionError('');
    setSubmitting(true);

    try {
      if (sheet.kind === 'mismatch') {
        await updateCourierPickupStatus(currentUser, sheet.pickup, {
          status: 'reassigned_needed',
          areaMismatchNote: mismatchNote,
        });
      } else {
        if (!proofFile) {
          throw new Error('Wajib ambil atau unggah foto bukti terlebih dahulu.');
        }
        const uploadedUrl = await uploadProofPhoto(
          proofFile,
          sheet.pickup.ticketCode,
          sheet.pickup.id,
          currentUser.uid
        );
        if (sheet.kind === 'picked_up') {
          await updateCourierPickupStatus(currentUser, sheet.pickup, {
            status: 'picked_up',
            proofPhotoUrl: uploadedUrl,
            proofNote,
          });
        } else {
          await updateCourierPickupStatus(currentUser, sheet.pickup, {
            status: 'failed',
            proofPhotoUrl: uploadedUrl,
            failureReason,
            proofNote,
          });
        }
      }
      setSheet(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menyimpan laporan tugas.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto pb-24 lg:pb-8 space-y-5">
      {/* Live GPS Broadcast Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              gpsSharing ? 'bg-[#E31E24] text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <LocateFixed className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              {gpsSharing ? 'Siaran Lokasi GPS Live Aktif' : 'Lokasi GPS Live Nonaktif'}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {lastCoords
                ? `${lastCoords.lat.toFixed(5)}, ${lastCoords.lng.toFixed(5)} (±${Math.round(
                    lastCoords.accuracy || 0
                  )}m)`
                : 'Siap menerima tugas pickup'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleGps}
          className={`min-h-[44px] rounded-xl px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
            gpsSharing
              ? 'bg-slate-900 text-white hover:bg-slate-800'
              : 'bg-[#0B2265] text-white hover:bg-[#071747]'
          }`}
        >
          {gpsSharing ? 'Hentikan Siaran GPS' : 'Mulai Bagikan Lokasi Live'}
        </button>
      </div>

      {gpsError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          {gpsError}
        </div>
      )}

      {/* Desktop sub-navigation tabs (mobile uses bottom tab bar) */}
      <div className="hidden lg:flex items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'tasks', label: `Tugas Aktif (${activeTasks.length})` },
            { id: 'map', label: 'Peta Area Salatiga' },
            { id: 'history', label: `Riwayat (${historyTasks.length})` },
            { id: 'account', label: 'Aplikasi Android & Akun' },
          ] as { id: MobileTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-[#0B2265] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Active Tasks */}
      {activeTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {activeTasks.length === 0 ? (
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                Tidak ada tugas pickup aktif saat ini
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tugas baru dari CS akan muncul otomatis di layar ini beserta notifikasi.
              </p>
            </div>
          ) : (
            activeTasks.map((p) => {
              const meta = STATUS_META[p.status];
              const mapsLink = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
              const telLink = `tel:${p.customerPhone.replace(/\s+/g, '')}`;

              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-[#0B2265] tabular-nums">
                        {p.ticketCode}
                      </span>
                      <span className={`font-bold ${meta.textClass}`}>{meta.label}</span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900">{p.customerName}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Kec. {p.district} · {p.packageCount} koli · {p.estimatedWeightKg} kg
                      </p>
                    </div>

                    <div className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
                      <MapPin className="w-4 h-4 text-[#E31E24] shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{p.address}</span>
                    </div>

                    {p.notes && (
                      <p className="text-xs text-slate-600">
                        <strong>Catatan:</strong> {p.notes}
                      </p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={mapsLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Navigation className="w-4 h-4 text-[#0B2265]" />
                        Rute Maps
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                      <a
                        href={telLink}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Phone className="w-4 h-4 text-emerald-700" />
                        Hubungi Pengirim
                      </a>
                    </div>
                  </div>

                  {/* Thumb-zone Action Stack */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {p.status === 'assigned' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleQuickStep(p, 'on_the_way')}
                        className="w-full min-h-[48px] rounded-xl bg-[#0B2265] text-sm font-bold text-white hover:bg-[#071747] transition-colors"
                      >
                        Berangkat Menuju Lokasi
                      </button>
                    )}

                    {p.status === 'on_the_way' && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleQuickStep(p, 'arrived')}
                        className="w-full min-h-[48px] rounded-xl bg-[#0B2265] text-sm font-bold text-white hover:bg-[#071747] transition-colors"
                      >
                        Tandai Tiba di Lokasi
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openProofSheet({ kind: 'picked_up', pickup: p })}
                        className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <Camera className="w-4 h-4" />
                        Selesai (Foto)
                      </button>
                      <button
                        type="button"
                        onClick={() => openProofSheet({ kind: 'failed', pickup: p })}
                        className="min-h-[46px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E31E24] px-3 text-xs font-bold text-white hover:bg-[#C8191E]"
                      >
                        <AlertCircle className="w-4 h-4" />
                        Gagal (Foto)
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => openProofSheet({ kind: 'mismatch', pickup: p })}
                      className="w-full min-h-[44px] rounded-xl border border-orange-200 bg-orange-50 text-xs font-semibold text-orange-900 hover:bg-orange-100"
                    >
                      Bukan Area Saya (Minta Alih Kurir ke CS)
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Map View */}
      {activeTab === 'map' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <LiveSalatigaMap
            pickups={activeTasks}
            courierLocations={courierLocations}
            onSelectPickup={onSelectPickup}
            heightClass="h-[460px]"
          />
        </div>
      )}

      {/* TAB 3: History */}
      {activeTab === 'history' && (
        <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {historyTasks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada riwayat penjemputan selesai atau gagal.
            </div>
          ) : (
            historyTasks.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPickup(p)}
                className="w-full text-left px-5 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 min-h-[60px]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {p.ticketCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${STATUS_META[p.status].textClass}`}>
                      {STATUS_META[p.status].label}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                    {p.customerName}
                  </div>
                </div>
                {p.proofPhotoUrl && (
                  <ProofImage
                    src={p.proofPhotoUrl}
                    alt={p.ticketCode}
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                )}
              </button>
            ))
          )}
        </div>
      )}

      {/* TAB 4: Account & Android PWA Install */}
      {activeTab === 'account' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#0B2265] text-white flex items-center justify-center font-bold">
              {currentUser.displayName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{currentUser.displayName}</h3>
              <p className="text-xs text-slate-500">{ROLE_LABELS[currentUser.role]}</p>
              {currentUser.vehicleInfo && (
                <p className="text-xs text-slate-500 mt-0.5">{currentUser.vehicleInfo}</p>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Pasang Aplikasi Kurir di Android (PWA)
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Aplikasi ini siap dipasang langsung ke layar utama Android untuk akses layar penuh,
              unggah foto kamera langsung, dan pelacakan lokasi real-time.
            </p>
            <PWAInstallButton />
          </div>
        </div>
      )}

      {/* Bottom Sheet for Photo Proof / Failure / Area Mismatch */}
      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 p-6 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {sheet.kind === 'picked_up'
                    ? 'Validasi Selesai Pickup'
                    : sheet.kind === 'failed'
                      ? 'Laporan Gagal Pickup'
                      : 'Laporkan Bukan Area Saya'}
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {sheet.pickup.ticketCode} · {sheet.pickup.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheet(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSheetSubmit} className="space-y-4">
              {sheet.kind === 'mismatch' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Keterangan Area Sebenarnya
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={mismatchNote}
                    onChange={(e) => setMismatchNote(e.target.value)}
                    placeholder="Contoh: Alamat masuk wilayah Tingkir Tengah, bukan area Sidorejo"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0B2265] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  {sheet.kind === 'failed' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Alasan Gagal Pickup
                      </label>
                      <select
                        value={failureReason}
                        onChange={(e) => setFailureReason(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-[#0B2265] focus:outline-none"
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
                      {sheet.kind === 'picked_up'
                        ? 'Foto Bukti Barang Paket (Wajib)'
                        : 'Foto Bukti Lokasi / Kendala (Wajib)'}
                    </label>
                    <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 cursor-pointer hover:bg-slate-100 transition-colors min-h-[120px]">
                      {proofPreview ? (
                        <img
                          src={proofPreview}
                          alt="Preview Bukti"
                          className="max-h-48 rounded-lg object-contain"
                        />
                      ) : (
                        <div className="text-center">
                          <Camera className="w-7 h-7 text-[#0B2265] mx-auto mb-1.5" />
                          <span className="text-xs font-semibold text-slate-700">
                            Ketuk untuk Ambil Foto / Pilih Galeri
                          </span>
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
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
                      className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-[#0B2265] focus:outline-none"
                    />
                  </div>
                </>
              )}

              {actionError && (
                <p className="text-xs font-medium text-[#E31E24] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {actionError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B2265] text-sm font-bold text-white hover:bg-[#071747] disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Menyimpan...' : 'Kirim Validasi Sekarang'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (15% cap compliant: 64px height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-4 h-16 items-center">
          {(
            [
              { id: 'tasks', label: 'Tugas', icon: ClipboardList },
              { id: 'map', label: 'Peta GPS', icon: MapPin },
              { id: 'history', label: 'Riwayat', icon: History },
              { id: 'account', label: 'Android App', icon: Smartphone },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  active ? 'text-[#E31E24]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold mt-1 tracking-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
