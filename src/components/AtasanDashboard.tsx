import React, { useMemo } from 'react';
import { getTodayDateKey } from '../services/firestoreService';
import {
  CourierLocation,
  PickupRequest,
  SALATIGA_DISTRICTS,
  SalatigaDistrict,
  StaffAccount,
} from '../types';
import { LiveSalatigaMap } from './LiveSalatigaMap';

interface AtasanDashboardProps {
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  courierLocations: CourierLocation[];
  onSelectPickup: (pickup: PickupRequest) => void;
}

export const AtasanDashboard: React.FC<AtasanDashboardProps> = ({
  pickups,
  couriers,
  courierLocations,
  onSelectPickup,
}) => {
  const todayKey = getTodayDateKey();
  const todayPickups = useMemo(
    () => pickups.filter((p) => p.dateKey === todayKey),
    [pickups, todayKey]
  );

  const summary = useMemo(() => {
    const activeSet = todayPickups.length > 0 ? todayPickups : pickups;
    const completed = activeSet.filter((p) => p.status === 'picked_up');
    const failed = activeSet.filter((p) => p.status === 'failed');
    const inProgress = activeSet.filter(
      (p) =>
        p.status === 'assigned' ||
        p.status === 'on_the_way' ||
        p.status === 'arrived' ||
        p.status === 'reassigned_needed'
    );
    const totalKoli = activeSet.reduce((acc, p) => acc + (p.packageCount || 0), 0);
    const terminal = completed.length + failed.length;
    const successRate = terminal > 0 ? Math.round((completed.length / terminal) * 100) : 0;
    const liveFleet = courierLocations.filter((l) => l.isSharing).length;

    return {
      scopeLabel: todayPickups.length > 0 ? 'Hari Ini' : 'Seluruh Catatan',
      total: activeSet.length,
      completed: completed.length,
      inProgress: inProgress.length,
      failed: failed.length,
      totalKoli,
      successRate,
      liveFleet,
      activeSet,
    };
  }, [todayPickups, pickups, courierLocations]);

  const districtStats = useMemo(() => {
    const districts = Object.keys(SALATIGA_DISTRICTS) as SalatigaDistrict[];
    const maxCount = Math.max(
      1,
      ...districts.map((d) => summary.activeSet.filter((p) => p.district === d).length)
    );
    return districts.map((d) => {
      const list = summary.activeSet.filter((p) => p.district === d);
      const done = list.filter((p) => p.status === 'picked_up').length;
      return {
        district: d,
        total: list.length,
        done,
        pctWidth: Math.round((list.length / maxCount) * 100),
      };
    });
  }, [summary.activeSet]);

  const courierLeaderboard = useMemo(() => {
    return couriers
      .filter((c) => c.role === 'kurir')
      .map((c) => {
        const cId = c.linkedUid || c.id;
        const list = pickups.filter(
          (p) => p.assignedCourierId === cId || p.assignedCourierId === c.id
        );
        const done = list.filter((p) => p.status === 'picked_up');
        const koli = done.reduce((sum, p) => sum + (p.packageCount || 0), 0);
        const active = list.filter(
          (p) => p.status === 'assigned' || p.status === 'on_the_way' || p.status === 'arrived'
        ).length;
        return {
          courier: c,
          total: list.length,
          done: done.length,
          koli,
          active,
        };
      })
      .sort((a, b) => b.done - a.done || b.koli - a.koli);
  }, [couriers, pickups]);

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Pickup ({summary.scopeLabel})
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#0B2265]">
            {summary.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.totalKoli} total koli paket
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Berhasil Dijemput</div>
          <div className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
            {summary.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Tingkat sukses {summary.successRate}% · {summary.failed} gagal
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Sedang Berjalan</div>
          <div className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-amber-700">
            {summary.inProgress}
          </div>
          <div className="mt-1 text-xs text-slate-500">Menunggu / perjalanan kurir</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Armada GPS Aktif</div>
          <div className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-[#E31E24]">
            {summary.liveFleet}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Dari {courierLeaderboard.length} kurir terdaftar
          </div>
        </div>
      </div>

      {/* Live Fleet Map + District Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pantauan Armada & Titik Pickup Salatiga
              </h2>
              <p className="text-xs text-slate-500">
                Klik marker kurir atau paket untuk melihat progres langsung
              </p>
            </div>
          </div>
          <div className="p-3 flex-1">
            <LiveSalatigaMap
              pickups={pickups.slice(0, 80)}
              courierLocations={courierLocations}
              onSelectPickup={onSelectPickup}
              heightClass="h-[360px]"
            />
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Volume per Kecamatan</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sebaran penjemputan di 4 wilayah Salatiga
            </p>

            <div className="mt-5 space-y-4">
              {districtStats.map((d) => (
                <div key={d.district} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">Kec. {d.district}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {d.done}/{d.total} selesai
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2265] transition-all"
                      style={{ width: `${d.pctWidth}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
            Data diperbarui otomatis secara real-time dari aktivitas CS dan kurir di lapangan.
          </div>
        </div>
      </div>

      {/* Per-Courier Monitoring Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">
            Monitoring Pengambilan Barang per Kurir
          </h2>
          <p className="text-xs text-slate-500">
            Peringkat jumlah paket selesai diambil dan beban aktif tiap kurir
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-5">Kurir</th>
                <th className="py-3 px-4 text-right">Tugas Aktif</th>
                <th className="py-3 px-4 text-right">Pickup Selesai</th>
                <th className="py-3 px-4 text-right">Total Koli Terambil</th>
                <th className="py-3 px-5 text-right">Total Penugasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {courierLeaderboard.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Belum ada data kurir terdaftar.
                  </td>
                </tr>
              ) : (
                courierLeaderboard.map((row) => (
                  <tr key={row.courier.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-semibold text-slate-900">
                      {row.courier.displayName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                      {row.active}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {row.done}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0B2265]">
                      {row.koli} koli
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-600">
                      {row.total}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
