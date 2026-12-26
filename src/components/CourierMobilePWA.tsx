import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronRight,
  ClipboardList,
  Flag,
  History,
  Lock,
  MapPin,
  Play,
  Smartphone,
  Truck,
} from 'lucide-react';
import { usePageVisibility } from '../hooks/usePageVisibility';
import { upsertCourierLocation } from '../services/firestoreService';
import {
  CourierLocation,
  PickupRequest,
  ROLE_LABELS,
  SALATIGA_HUB,
  STATUS_META,
  UserProfile,
} from '../types';
import { LazySalatigaMap } from './LazySalatigaMap';
import { PWAInstallButton } from './PWAInstallButton';
import { StatusBadge } from './StatusBadge';

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const GPS_MIN_INTERVAL_MS = 30_000;
const GPS_MIN_DISTANCE_METERS = 50;

interface CourierMobilePWAProps {
  currentUser: UserProfile;
  courierIdentityKeys?: string[];
  pickups: PickupRequest[];
  courierLocations: CourierLocation[];
  loading?: boolean;
  onSelectPickup: (pickup: PickupRequest) => void;
}

type MobileTab = 'tasks' | 'map' | 'history' | 'account';

export const CourierMobilePWA: React.FC<CourierMobilePWAProps> = ({
  currentUser,
  courierIdentityKeys,
  pickups,
  courierLocations,
  loading = false,
  onSelectPickup,
}) => {
  const [activeTab, setActiveTab] = useState<MobileTab>('tasks');
  const existingLocation = useMemo(
    () => courierLocations.find((l) => l.courierId === currentUser.uid),
    [courierLocations, currentUser.uid]
  );
  const [hasStarted, setHasStarted] = useState<boolean>(() => Boolean(existingLocation?.isSharing));
  const [shiftFeedback, setShiftFeedback] = useState('');
  const isPageVisible = usePageVisibility();
  const lastCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const lastPushedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastPushAtRef = useRef<number>(0);

  const myTasks = useMemo(() => {
    const keys = new Set<string>([
      currentUser.uid,
      ...(currentUser.inviteId ? [currentUser.inviteId] : []),
      ...(courierIdentityKeys || []),
    ]);
    return pickups.filter((p) => keys.has(p.assignedCourierId));
  }, [pickups, currentUser, courierIdentityKeys]);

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
    if (existingLocation?.isSharing && !hasStarted) {
      setHasStarted(true);
    }
  }, [existingLocation?.isSharing, hasStarted]);

  // Background geolocation tracking for authorized live monitoring (paused when app is hidden)
  useEffect(() => {
    if (!hasStarted || !isPageVisible) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      return;
    }

    const activePickupId = activeTasks[0]?.id;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy;
        lastCoordsRef.current = { lat, lng, accuracy };

        const now = Date.now();
        const elapsed = now - lastPushAtRef.current;
        const prevPushed = lastPushedCoordsRef.current;
        const movedMeters = prevPushed
          ? haversineMeters(prevPushed.lat, prevPushed.lng, lat, lng)
          : Infinity;

        if (elapsed >= GPS_MIN_INTERVAL_MS || movedMeters > GPS_MIN_DISTANCE_METERS) {
          lastPushAtRef.current = now;
          lastPushedCoordsRef.current = { lat, lng };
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
      () => {
        // Keep OS permission flow intact without exposing internal location telemetry in courier UI
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );

    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [hasStarted, isPageVisible, currentUser, activeTasks]);

  const handleStartShift = async () => {
    setShiftFeedback('');
    const initLat = lastCoordsRef.current?.lat ?? existingLocation?.lat ?? SALATIGA_HUB.lat;
    const initLng = lastCoordsRef.current?.lng ?? existingLocation?.lng ?? SALATIGA_HUB.lng;
    lastPushAtRef.current = Date.now();
    lastPushedCoordsRef.current = { lat: initLat, lng: initLng };
    setHasStarted(true);

    await upsertCourierLocation({
      courierId: currentUser.uid,
      courierName: currentUser.displayName,
      lat: initLat,
      lng: initLng,
      accuracy: lastCoordsRef.current?.accuracy,
      isSharing: true,
      activePickupId: activeTasks[0]?.id,
    }).catch(() => undefined);
  };

  const handleFinishShift = async () => {
    if (activeTasks.length > 0) return;
    setHasStarted(false);
    setShiftFeedback('Tugas selesai. Shift bertugas hari ini telah ditutup.');
    const finalLat = lastCoordsRef.current?.lat ?? existingLocation?.lat ?? SALATIGA_HUB.lat;
    const finalLng = lastCoordsRef.current?.lng ?? existingLocation?.lng ?? SALATIGA_HUB.lng;
    await upsertCourierLocation({
      courierId: currentUser.uid,
      courierName: currentUser.displayName,
      lat: finalLat,
      lng: finalLng,
      isSharing: false,
    }).catch(() => undefined);
  };

  return (
    <div className="max-w-5xl mx-auto pb-24 lg:pb-8 space-y-5">
      {/* Shift Strip: Start & Finish (no GPS indicators or telemetry shown to courier) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              hasStarted ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              {hasStarted ? 'Sedang Bertugas' : 'Belum Mulai Bertugas'}
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {hasStarted
                ? activeTasks.length > 0
                  ? `${activeTasks.length} tugas aktif — ketuk kartu tugas untuk detail & tindakan`
                  : 'Semua tugas selesai — tekan Finish untuk menutup shift'
                : activeTasks.length > 0
                  ? `${activeTasks.length} tugas aktif terkunci — tekan Start untuk membuka & mulai bertugas`
                  : 'Tekan tombol Start saat mulai bertugas'}
            </div>
          </div>
        </div>

        {!hasStarted ? (
          <button
            type="button"
            onClick={handleStartShift}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F3D4C] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0A2C37] transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            Start
          </button>
        ) : (
          <button
            type="button"
            disabled={activeTasks.length > 0}
            onClick={handleFinishShift}
            title={
              activeTasks.length > 0
                ? 'Tombol Finish hanya aktif setelah semua tugas aktif selesai dikerjakan'
                : 'Selesaikan shift bertugas'
            }
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTasks.length === 0
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Flag className="w-4 h-4" />
            {activeTasks.length > 0 ? `Finish (${activeTasks.length} tersisa)` : 'Finish'}
          </button>
        )}
      </div>

      {shiftFeedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            !hasStarted
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {shiftFeedback}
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
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === t.id
                ? 'bg-[#0F3D4C] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Active Tasks (Locked until Start is pressed; tap card once started for full detail & actions) */}
      {activeTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {!hasStarted && activeTasks.length > 0 && (
            <div className="lg:col-span-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-amber-950">Daftar Tugas Terkunci</p>
                  <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                    Tekan tombol <strong>Start</strong> untuk mengaktifkan GPS dan membuka semua
                    tugas agar dapat dikerjakan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartShift}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Start Sekarang
              </button>
            </div>
          )}

          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={`sk_${idx}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                aria-hidden="true"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="ui-skeleton h-4 w-32 rounded" />
                  <div className="ui-skeleton h-5 w-24 rounded-md" />
                </div>
                <div className="ui-skeleton h-5 w-3/4 rounded" />
                <div className="ui-skeleton h-3.5 w-1/2 rounded" />
                <div className="ui-skeleton h-12 w-full rounded-xl" />
              </div>
            ))
          ) : activeTasks.length === 0 ? (
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                Tidak ada tugas pickup aktif saat ini
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tugas baru yang ditugaskan kepada Anda akan muncul otomatis di layar ini.
              </p>
            </div>
          ) : (
            activeTasks.map((p) => {
              const isLocked = !hasStarted;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-disabled={isLocked}
                  onClick={() => {
                    if (isLocked) {
                      setShiftFeedback(
                        'Tugas masih terkunci. Tekan tombol Start terlebih dahulu untuk mulai bertugas dan mengerjakan tugas.'
                      );
                      return;
                    }
                    onSelectPickup(p);
                  }}
                  className={`w-full text-left rounded-2xl border p-5 transition-colors flex flex-col gap-2.5 ${
                    isLocked
                      ? 'border-slate-200 bg-slate-50/80 opacity-75 cursor-not-allowed'
                      : 'border-slate-200 bg-white hover:border-[#0F3D4C]/45 hover:bg-slate-50/70 cursor-pointer'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs w-full">
                    <span className="font-mono font-bold text-[#0F3D4C] tabular-nums">
                      {p.ticketCode}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusBadge status={p.status} compact />
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          <Lock className="w-3 h-3" />
                          Terkunci
                        </span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">{p.customerName}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {p.district ? `Kec. ${p.district} · ` : ''}
                      {p.packageCount} koli · {p.estimatedWeightKg} kg
                    </p>
                  </div>

                  <div className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100 w-full">
                    <MapPin className="w-4 h-4 text-[#C83232] shrink-0 mt-0.5" />
                    <span className="leading-relaxed line-clamp-2">{p.address}</span>
                  </div>

                  {p.notes && (
                    <p className="text-xs text-slate-600 line-clamp-2">
                      <strong>Catatan:</strong> {p.notes}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Map View (Task pins only — never expose other couriers' or GPS markers in courier PWA) */}
      {activeTab === 'map' && (
        <div className="space-y-3">
          {!hasStarted && activeTasks.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                Tugas masih terkunci. Tekan tombol <strong>Start</strong> terlebih dahulu untuk
                membuka detail dan mengerjakan tugas dari peta.
              </span>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <LazySalatigaMap
              pickups={activeTasks}
              courierLocations={[]}
              onSelectPickup={(p) => {
                if (!hasStarted) {
                  setShiftFeedback(
                    'Tugas masih terkunci. Tekan tombol Start terlebih dahulu untuk mulai bertugas dan mengerjakan tugas.'
                  );
                  return;
                }
                onSelectPickup(p);
              }}
              heightClass="h-[460px]"
            />
          </div>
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
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {p.ticketCode}
                    </span>
                    <StatusBadge status={p.status} compact />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                    {p.customerName}
                  </div>
                </div>
                {p.proofPhotoUrl && (
                  <span
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 shrink-0"
                    title="Ketuk untuk membuka detail dan melihat foto bukti"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#0F3D4C]" />
                    Foto
                  </span>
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
            <div className="w-12 h-12 rounded-full bg-[#0F3D4C] text-white flex items-center justify-center font-bold">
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
              Aplikasi ini siap dipasang langsung ke layar utama Android untuk akses layar penuh
              dan unggah foto bukti penjemputan langsung.
            </p>
            <PWAInstallButton />
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (15% cap compliant: 64px height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-4 h-16 items-center">
          {(
            [
              { id: 'tasks', label: 'Tugas', icon: ClipboardList },
              { id: 'map', label: 'Peta Area', icon: MapPin },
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
                  active ? 'text-[#C83232]' : 'text-slate-500'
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
