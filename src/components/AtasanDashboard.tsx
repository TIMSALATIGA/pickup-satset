import React, { useMemo, useState } from 'react';
import { Calendar, Eye, MapPin, PackageCheck, RotateCcw } from 'lucide-react';
import { getTodayDateKey } from '../services/firestoreService';
import {
  CourierLocation,
  PickupRequest,
  STATUS_META,
  StaffAccount,
} from '../types';
import { LiveSalatigaMap } from './LiveSalatigaMap';

interface AtasanDashboardProps {
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  courierLocations: CourierLocation[];
  onSelectPickup: (pickup: PickupRequest) => void;
}

const CHART_PALETTE = [
  '#3B68B2',
  '#B94A48',
  '#89A54E',
  '#7A5BA6',
  '#3D96AE',
  '#DB843D',
  '#7C9CD2',
  '#C77A78',
  '#A3B86C',
  '#9A85B8',
];

function formatIndoDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

export const AtasanDashboard: React.FC<AtasanDashboardProps> = ({
  pickups,
  couriers,
  courierLocations,
  onSelectPickup,
}) => {
  const todayKey = getTodayDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [hoveredCourierKey, setHoveredCourierKey] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<'orders' | 'map'>('orders');

  const latestAvailableDate = useMemo(() => {
    const keys = pickups
      .map((p) => p.dateKey)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));
    return keys[0] || '';
  }, [pickups]);

  const scopedPickups = useMemo(() => {
    if (showAllDates) return pickups;
    return pickups.filter((p) => p.dateKey === selectedDate);
  }, [pickups, selectedDate, showAllDates]);

  const summary = useMemo(() => {
    const total = scopedPickups.length;
    const pickedUp = scopedPickups.filter((p) => p.status === 'picked_up').length;
    const failed = scopedPickups.filter((p) => p.status === 'failed').length;
    const notPickedUp = scopedPickups.filter(
      (p) =>
        p.status === 'pending' ||
        p.status === 'assigned' ||
        p.status === 'on_the_way' ||
        p.status === 'arrived' ||
        p.status === 'reassigned_needed'
    ).length;
    const achievementPct = total > 0 ? (pickedUp / total) * 100 : 0;
    const totalPackages = scopedPickups.reduce((acc, p) => acc + (p.packageCount || 0), 0);

    return {
      total,
      pickedUp,
      notPickedUp,
      failed,
      achievementPct,
      totalPackages,
    };
  }, [scopedPickups]);

  const courierRecap = useMemo(() => {
    const registeredCouriers = couriers.filter((c) => c.role === 'kurir');
    const knownKeys = new Set<string>();

    const rows = registeredCouriers.map((c, idx) => {
      const cId = c.linkedUid || c.id;
      knownKeys.add(cId);
      knownKeys.add(c.id);

      const list = scopedPickups.filter(
        (p) => p.assignedCourierId === cId || p.assignedCourierId === c.id
      );
      const total = list.length;
      const terambil = list.filter((p) => p.status === 'picked_up').length;
      const gagal = list.filter((p) => p.status === 'failed').length;
      const belum = list.filter(
        (p) =>
          p.status === 'pending' ||
          p.status === 'assigned' ||
          p.status === 'on_the_way' ||
          p.status === 'arrived' ||
          p.status === 'reassigned_needed'
      ).length;
      const achievement = total > 0 ? (terambil / total) * 100 : 0;
      const packages = list.reduce((acc, p) => acc + (p.packageCount || 0), 0);

      return {
        key: c.id,
        name: c.displayName,
        total,
        terambil,
        belum,
        gagal,
        achievement,
        packages,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      };
    });

    // Include any historical courier IDs present on scoped orders if removed from staff list
    const orphanMap = new Map<string, PickupRequest[]>();
    for (const p of scopedPickups) {
      if (!knownKeys.has(p.assignedCourierId)) {
        const arr = orphanMap.get(p.assignedCourierId) || [];
        arr.push(p);
        orphanMap.set(p.assignedCourierId, arr);
      }
    }

    let extraIdx = rows.length;
    orphanMap.forEach((list, id) => {
      const total = list.length;
      const terambil = list.filter((p) => p.status === 'picked_up').length;
      const gagal = list.filter((p) => p.status === 'failed').length;
      const belum = total - terambil - gagal;
      rows.push({
        key: `orphan_${id}`,
        name: list[0]?.assignedCourierName || 'Kurir Lainnya',
        total,
        terambil,
        belum,
        gagal,
        achievement: total > 0 ? (terambil / total) * 100 : 0,
        packages: list.reduce((acc, p) => acc + (p.packageCount || 0), 0),
        color: CHART_PALETTE[extraIdx % CHART_PALETTE.length],
      });
      extraIdx += 1;
    });

    return rows.sort(
      (a, b) =>
        b.total - a.total ||
        b.terambil - a.terambil ||
        a.name.localeCompare(b.name)
    );
  }, [couriers, scopedPickups]);

  // Scale ticks for the horizontal "Order per Kurir" bar chart
  const chartScale = useMemo(() => {
    const rawMax = Math.max(1, ...courierRecap.map((r) => r.total));
    const step = rawMax <= 5 ? 1 : rawMax <= 12 ? 2 : Math.ceil(rawMax / 5);
    const maxTick = Math.ceil(rawMax / step) * step;
    const ticks: number[] = [];
    for (let v = 0; v <= maxTick; v += step) {
      ticks.push(v);
    }
    if (ticks.length < 2) ticks.push(1);
    return { maxTick: ticks[ticks.length - 1], ticks };
  }, [courierRecap]);

  const activeLiveFleet = useMemo(
    () => courierLocations.filter((l) => l.isSharing).length,
    [courierLocations]
  );

  return (
    <div className="space-y-6">
      {/* Main Monitoring Sheet Container */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Top Navy Header Banner (Matching Template) */}
        <div className="bg-[#0B2265] px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-sm sm:text-base font-extrabold tracking-tight">
            Dashboard Monitoring Order Pickup
          </h1>
          <span className="text-xs text-blue-100 font-mono tabular-nums">
            Cabang Salatiga ·{' '}
            {showAllDates ? 'Semua Tanggal' : formatIndoDate(selectedDate)}
          </span>
        </div>

        <div className="p-5 space-y-6">
          {/* Tanggal Monitoring Control Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="dashboard-monitoring-date"
                  className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5"
                >
                  <Calendar className="w-4 h-4 text-[#0B2265]" />
                  Tanggal Monitoring
                </label>
                <input
                  id="dashboard-monitoring-date"
                  type="date"
                  value={selectedDate}
                  disabled={showAllDates}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setShowAllDates(false);
                    }
                  }}
                  className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold font-mono tabular-nums text-slate-900 focus:border-[#0B2265] focus:outline-none disabled:opacity-50"
                />
                {!showAllDates && selectedDate !== todayKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayKey)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Hari Ini
                  </button>
                )}
              </div>
              <p className="text-[11px] italic text-slate-500">
                Ubah tanggal monitoring di atas untuk melihat rekap tanggal lain.
                {!showAllDates &&
                  summary.total === 0 &&
                  latestAvailableDate &&
                  latestAvailableDate !== selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(latestAvailableDate)}
                      className="ml-2 not-italic font-semibold text-[#0B2265] underline hover:text-[#E31E24]"
                    >
                      Lihat data terakhir ({formatIndoDate(latestAvailableDate)})
                    </button>
                  )}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setShowAllDates(false)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  !showAllDates
                    ? 'bg-white text-[#0B2265] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Per Tanggal
              </button>
              <button
                type="button"
                onClick={() => setShowAllDates(true)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  showAllDates
                    ? 'bg-white text-[#0B2265] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Tanggal
              </button>
            </div>
          </div>

          {/* 6 KPI Metric Pairs (2 Rows x 3 Columns matching Template) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* 1. Total Order */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Total Order
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0B2265]">
                {summary.total}
              </div>
            </div>

            {/* 2. Sudah Terambil */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Sudah Terambil
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-emerald-800">
                {summary.pickedUp}
              </div>
            </div>

            {/* 3. Belum Diambil */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Belum Diambil
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-amber-800">
                {summary.notPickedUp}
              </div>
            </div>

            {/* 4. Gagal Pickup */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Gagal Pickup
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#E31E24]">
                {summary.failed}
              </div>
            </div>

            {/* 5. Achievement */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Achievement
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0B2265]">
                {summary.achievementPct.toFixed(1)}%
              </div>
            </div>

            {/* 6. Total Estimasi Paket */}
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-blue-200/80">
              <div className="bg-[#2F5597] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white leading-tight">
                Total Estimasi Paket
              </div>
              <div className="bg-[#DCE6F5] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0B2265]">
                {summary.totalPackages}
              </div>
            </div>
          </div>

          {/* Middle Split: Rekap per Kurir Table (Left) + Order per Kurir Chart (Right) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            {/* Left: REKAP PER KURIR Table */}
            <div className="xl:col-span-7 rounded-lg border border-slate-300 overflow-hidden flex flex-col">
              <div className="bg-[#0B2265] px-4 py-2.5 text-xs font-bold text-white tracking-tight">
                Rekap per Kurir
              </div>
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#4472C4] text-white text-[11px] font-semibold">
                      <th className="py-2.5 px-4">Nama Kurir</th>
                      <th className="py-2.5 px-3 text-right">Total Order</th>
                      <th className="py-2.5 px-3 text-right">Terambil</th>
                      <th className="py-2.5 px-3 text-right">Belum</th>
                      <th className="py-2.5 px-3 text-right">Gagal</th>
                      <th className="py-2.5 px-4 text-right">Achievement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {courierRecap.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Belum ada Express Pickup Rider terdaftar.
                        </td>
                      </tr>
                    ) : (
                      courierRecap.map((row) => {
                        const isHovered = hoveredCourierKey === row.key;
                        return (
                          <tr
                            key={row.key}
                            onMouseEnter={() => setHoveredCourierKey(row.key)}
                            onMouseLeave={() => setHoveredCourierKey(null)}
                            className={`transition-colors ${
                              isHovered
                                ? 'bg-blue-50'
                                : 'odd:bg-white even:bg-[#F3F6FB] hover:bg-blue-50/60'
                            }`}
                          >
                            <td className="py-2.5 px-4 font-semibold text-slate-900">
                              {row.name}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {row.total}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                              {row.terambil}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                              {row.belum}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#E31E24]">
                              {row.gagal}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0B2265]">
                              {row.achievement.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {courierRecap.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#DCE6F5] border-t-2 border-blue-300 text-xs font-extrabold text-[#0B2265]">
                        <td className="py-2.5 px-4">Total</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {summary.total}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                          {summary.pickedUp}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-800">
                          {summary.notPickedUp}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#E31E24]">
                          {summary.failed}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {summary.achievementPct.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Right: Order per Kurir Horizontal Bar Chart */}
            <div className="xl:col-span-5 rounded-xl border border-slate-300 bg-white p-4 flex flex-col justify-between">
              <div>
                <h2 className="text-xs font-extrabold text-slate-900 text-center mb-4">
                  Order per Kurir
                </h2>

                {courierRecap.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Grafik akan tampil setelah rider terdaftar.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-4 items-stretch">
                    {/* Horizontal Bar Plot Area */}
                    <div className="flex-1 min-w-0 flex">
                      {/* Rotated Y-Axis Label */}
                      <div className="flex items-center justify-center pr-1.5">
                        <span className="-rotate-90 whitespace-nowrap text-[10px] font-bold text-slate-700">
                          Jumlah Order
                        </span>
                      </div>

                      {/* Plot Box with Vertical Gridlines */}
                      <div className="flex-1 min-w-0 flex flex-col">
                        <div className="relative flex-1 border-l border-b border-slate-400 py-2">
                          {/* Background Vertical Gridlines */}
                          <div className="absolute inset-0 pointer-events-none">
                            {chartScale.ticks.map((tick) => {
                              const leftPct = (tick / chartScale.maxTick) * 100;
                              return (
                                <div
                                  key={tick}
                                  className="absolute top-0 bottom-0 border-l border-slate-200"
                                  style={{ left: `${leftPct}%` }}
                                />
                              );
                            })}
                          </div>

                          {/* Bars (one row per courier, matching legend order) */}
                          <div className="relative z-10 space-y-2">
                            {courierRecap.map((row) => {
                              const widthPct =
                                row.total > 0
                                  ? Math.max(4, (row.total / chartScale.maxTick) * 100)
                                  : 0;
                              const isHighlighted = hoveredCourierKey === row.key;
                              return (
                                <div
                                  key={row.key}
                                  onMouseEnter={() => setHoveredCourierKey(row.key)}
                                  onMouseLeave={() => setHoveredCourierKey(null)}
                                  title={`${row.name}: ${row.total} order (${row.terambil} terambil, ${row.belum} belum, ${row.gagal} gagal)`}
                                  className="h-5 flex items-center group cursor-default"
                                >
                                  {widthPct > 0 ? (
                                    <div
                                      className={`h-3.5 rounded-r-xs transition-opacity flex items-center justify-end pr-1.5 ${
                                        hoveredCourierKey && !isHighlighted
                                          ? 'opacity-45'
                                          : 'opacity-100'
                                      }`}
                                      style={{
                                        width: `${widthPct}%`,
                                        backgroundColor: row.color,
                                      }}
                                    >
                                      <span className="text-[10px] font-mono font-bold text-white leading-none">
                                        {row.total}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="pl-1.5 text-[10px] font-mono tabular-nums text-slate-300">
                                      0
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* X-Axis Numeric Ticks + Label */}
                        <div className="relative h-5 mt-1 text-[10px] font-mono tabular-nums text-slate-500">
                          {chartScale.ticks.map((tick) => {
                            const leftPct = (tick / chartScale.maxTick) * 100;
                            return (
                              <span
                                key={tick}
                                className="absolute -translate-x-1/2"
                                style={{ left: `${leftPct}%` }}
                              >
                                {tick}
                              </span>
                            );
                          })}
                        </div>
                        <div className="text-center text-[10px] font-bold text-slate-700">
                          Kurir
                        </div>
                      </div>
                    </div>

                    {/* Right-Side Color Legend (Matching Excel Chart) */}
                    <div className="sm:w-36 shrink-0 sm:border-l sm:border-slate-200 sm:pl-3 flex flex-row flex-wrap sm:flex-col justify-start gap-x-3 gap-y-1.5">
                      {courierRecap.map((row) => {
                        const isHighlighted = hoveredCourierKey === row.key;
                        return (
                          <button
                            key={row.key}
                            type="button"
                            onMouseEnter={() => setHoveredCourierKey(row.key)}
                            onMouseLeave={() => setHoveredCourierKey(null)}
                            className={`flex items-center gap-1.5 text-left text-[11px] transition-opacity ${
                              hoveredCourierKey && !isHighlighted
                                ? 'opacity-45'
                                : 'opacity-100 font-medium'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 shrink-0 rounded-xs"
                              style={{ backgroundColor: row.color }}
                            />
                            <span className="truncate text-slate-700">{row.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Armada GPS Aktif: {activeLiveFleet} rider</span>
                <span className="font-mono tabular-nums">
                  {courierRecap.length} rider terdaftar
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Operational Drill-Down Tabs: Daily Orders & Live GPS Fleet Map */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setBottomTab('orders')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                bottomTab === 'orders'
                  ? 'bg-white text-[#0B2265] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              Daftar Order ({scopedPickups.length})
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                bottomTab === 'map'
                  ? 'bg-white text-[#0B2265] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              Peta Armada Live ({activeLiveFleet})
            </button>
          </div>
          <span className="text-xs text-slate-500">
            Klik baris order atau marker peta untuk memeriksa detail & foto bukti pickup
          </span>
        </div>

        {bottomTab === 'orders' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Tiket</th>
                  <th className="py-3 px-4">Pengirim & Alamat</th>
                  <th className="py-3 px-4">Rider</th>
                  <th className="py-3 px-4 text-right">Estimasi Paket</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {scopedPickups.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      Tidak ada order pickup pada tanggal{' '}
                      <span className="font-mono font-semibold">
                        {showAllDates ? 'terpilih' : formatIndoDate(selectedDate)}
                      </span>
                      .
                    </td>
                  </tr>
                ) : (
                  scopedPickups.map((p) => {
                    const meta = STATUS_META[p.status];
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">{p.ticketCode}</div>
                          <div className="text-[11px] text-slate-400">
                            {formatIndoDate(p.dateKey)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{p.customerName}</div>
                          <div className="text-[11px] text-slate-500 max-w-md truncate">
                            {p.address}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {p.assignedCourierName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {p.packageCount} paket
                        </td>
                        <td className="py-3 px-4">
                          <span className={`font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectPickup(p)}
                            className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                          >
                            <Eye className="w-3 h-3" />
                            Detail
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-3">
            <LiveSalatigaMap
              pickups={scopedPickups.slice(0, 80)}
              courierLocations={courierLocations}
              onSelectPickup={onSelectPickup}
              heightClass="h-[380px]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
