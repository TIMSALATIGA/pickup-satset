import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  MapPin,
  Navigation,
  Plus,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { getTodayDateKey } from '../services/firestoreService';
import {
  CourierLocation,
  PickupRequest,
  ROLE_LABELS,
  STATUS_META,
  StaffAccount,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';
import { copyTextToClipboard, formatPickupCopyText } from '../utils/pickupCopy';
import { LazySalatigaMap } from './LazySalatigaMap';
import { PaginationBar } from './PaginationBar';

const PAGE_SIZE = 50;

interface AtasanDashboardProps {
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  courierLocations: CourierLocation[];
  hasMorePickups?: boolean;
  onLoadMorePickups?: () => void;
  onSelectPickup: (pickup: PickupRequest) => void;
  onRequestEdit?: (pickup: PickupRequest) => void;
  onRequestReopen?: (pickup: PickupRequest) => void;
  onOpenCreateOrder?: () => void;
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

function escapeCsvCell(val: unknown): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

interface DashboardOrderRowProps {
  pickup: PickupRequest;
  isCopied: boolean;
  onCopy: (pickup: PickupRequest) => void;
  onSelect: (pickup: PickupRequest) => void;
  onEdit?: (pickup: PickupRequest) => void;
  onReopen?: (pickup: PickupRequest) => void;
}

const DashboardOrderRow = memo<DashboardOrderRowProps>(
  ({ pickup: p, isCopied, onCopy, onSelect, onEdit, onReopen }) => {
    const meta = STATUS_META[p.status];
    return (
      <tr className="hover:bg-slate-50/70">
        <td className="py-3 px-4 font-mono tabular-nums">
          <div className="font-semibold text-slate-900">{p.ticketCode}</div>
          <div className="text-[11px] text-slate-400">{formatIndoDate(p.dateKey)}</div>
        </td>
        <td className="py-3 px-4">
          <div className="font-semibold text-slate-900">{p.customerName}</div>
          <div className="text-[11px] text-slate-500 max-w-md truncate">{p.address}</div>
        </td>
        <td className="py-3 px-4 text-slate-700">
          {formatInputOperatorLabel(p.inputOperatorName)}
        </td>
        <td className="py-3 px-4 font-medium text-slate-800">{p.assignedCourierName}</td>
        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
          {p.packageCount} paket
        </td>
        <td className="py-3 px-4">
          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
        </td>
        <td className="py-3 px-4 text-right print:hidden">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCopy(p)}
              title="Salin info pickup sebagai teks"
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                isCopied
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {isCopied ? 'Tersalin' : 'Salin'}
            </button>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(p)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Edit3 className="w-3 h-3" />
                Edit
              </button>
            )}
            {onReopen && p.status === 'failed' && (
              <button
                type="button"
                onClick={() => onReopen(p)}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Re-open
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelect(p)}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Eye className="w-3 h-3" />
              Detail
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
DashboardOrderRow.displayName = 'DashboardOrderRow';

export const AtasanDashboard: React.FC<AtasanDashboardProps> = ({
  pickups,
  couriers,
  courierLocations,
  hasMorePickups = false,
  onLoadMorePickups,
  onSelectPickup,
  onRequestEdit,
  onRequestReopen,
  onOpenCreateOrder,
}) => {
  const todayKey = getTodayDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [orderPage, setOrderPage] = useState(1);
  const [hoveredCourierKey, setHoveredCourierKey] = useState<string | null>(null);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  useEffect(() => {
    setOrderPage(1);
  }, [selectedDate, showAllDates]);

  const handleCopyTask = useCallback(async (pickup: PickupRequest) => {
    const ok = await copyTextToClipboard(formatPickupCopyText(pickup));
    if (!ok) return;
    setCopiedTaskId(pickup.id);
    window.setTimeout(() => {
      setCopiedTaskId((prev) => (prev === pickup.id ? null : prev));
    }, 2000);
  }, []);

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

  const pagedPickups = useMemo(() => {
    const start = (orderPage - 1) * PAGE_SIZE;
    return scopedPickups.slice(start, start + PAGE_SIZE);
  }, [scopedPickups, orderPage]);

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
    const registeredFieldAgents = couriers.filter((c) => canExecutePickupTasks(c.role));
    const knownKeys = new Set<string>();

    const rows = registeredFieldAgents.map((c, idx) => {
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
      const loc = courierLocations.find(
        (l) => l.courierId === cId || l.courierName === c.displayName
      );
      const activeTask = list.find(
        (p) =>
          p.status === 'assigned' || p.status === 'on_the_way' || p.status === 'arrived'
      );

      return {
        key: c.id,
        name: c.displayName,
        roleLabel: ROLE_LABELS[c.role],
        vehicleInfo: c.vehicleInfo,
        total,
        terambil,
        belum,
        gagal,
        achievement,
        packages,
        gpsLive: Boolean(loc?.isSharing),
        location: loc,
        activeTask,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      };
    });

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
        roleLabel: 'Armada',
        vehicleInfo: undefined,
        total,
        terambil,
        belum,
        gagal,
        achievement: total > 0 ? (terambil / total) * 100 : 0,
        packages: list.reduce((acc, p) => acc + (p.packageCount || 0), 0),
        gpsLive: false,
        location: undefined,
        activeTask: undefined,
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
  }, [couriers, scopedPickups, courierLocations]);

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

  const activeLiveLocations = useMemo(
    () => courierLocations.filter((l) => l.isSharing),
    [courierLocations]
  );

  const handleDownloadDashboardReport = () => {
    const scopeText = showAllDates ? 'Semua Tanggal' : formatIndoDate(selectedDate);
    const lines: string[] = [];

    lines.push(['DASHBOARD MONITORING ORDER PICKUP - JNE EXPRESS CABANG SALATIGA'].map(escapeCsvCell).join(','));
    lines.push(['Tanggal Monitoring', scopeText].map(escapeCsvCell).join(','));
    lines.push('');

    lines.push(['RINGKASAN MONITORING'].map(escapeCsvCell).join(','));
    lines.push(
      [
        'Total Order',
        'Sudah Terambil',
        'Belum Diambil',
        'Gagal Pickup',
        'Achievement (%)',
        'Total Estimasi Paket',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    lines.push(
      [
        summary.total,
        summary.pickedUp,
        summary.notPickedUp,
        summary.failed,
        `${summary.achievementPct.toFixed(1)}%`,
        summary.totalPackages,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    lines.push('');

    lines.push(['REKAP PER KURIR / DRIVER'].map(escapeCsvCell).join(','));
    lines.push(
      ['Nama Kurir / Driver', 'Peran', 'Total Order', 'Terambil', 'Belum', 'Gagal', 'Achievement']
        .map(escapeCsvCell)
        .join(',')
    );
    for (const row of courierRecap) {
      lines.push(
        [
          row.name,
          row.roleLabel,
          row.total,
          row.terambil,
          row.belum,
          row.gagal,
          `${row.achievement.toFixed(1)}%`,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    lines.push(
      [
        'TOTAL',
        '',
        summary.total,
        summary.pickedUp,
        summary.notPickedUp,
        summary.failed,
        `${summary.achievementPct.toFixed(1)}%`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    lines.push('');

    lines.push(['RINCIAN DATA ORDER PICKUP'].map(escapeCsvCell).join(','));
    lines.push(
      [
        'Tanggal',
        'Kode Tiket',
        'Pengirim / Toko',
        'No WhatsApp',
        'Kecamatan',
        'Alamat',
        'Nama Petugas Input',
        'Rider / Driver',
        'Estimasi Paket',
        'Berat (kg)',
        'Status',
        'Alasan Gagal',
        'Catatan',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    for (const p of scopedPickups) {
      lines.push(
        [
          formatIndoDate(p.dateKey),
          p.ticketCode,
          p.customerName,
          p.customerPhone,
          p.district || '',
          p.address,
          formatInputOperatorLabel(p.inputOperatorName),
          p.assignedCourierName,
          p.packageCount,
          p.estimatedWeightKg,
          STATUS_META[p.status].label,
          p.failureReason || '',
          p.notes || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-dashboard-pickup-${showAllDates ? 'semua-tanggal' : selectedDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Main Monitoring Sheet Container */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Top Corporate Letterhead Header (Brushed Glacier surface for crisp transparent logo visibility) */}
        <div className="bg-gradient-to-r from-[#E5ECF1] to-[#EEF3F6] px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0F3D4C]">
          <div className="flex items-center gap-4 sm:gap-5">
            <img
              src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
              alt="JNE Express Salatiga"
              className="h-14 sm:h-16 lg:h-20 w-auto object-contain shrink-0"
            />
            <div className="space-y-0.5">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F3D4C]">
                Dashboard Monitoring Order Pickup
              </h1>
              <span className="text-xs text-[#345463] font-mono tabular-nums">
                Cabang Salatiga ·{' '}
                {showAllDates ? 'Semua Tanggal' : formatIndoDate(selectedDate)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {onOpenCreateOrder && (
              <button
                type="button"
                onClick={onOpenCreateOrder}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-3 py-2 text-xs font-bold text-white hover:bg-[#A82424] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat Order Baru
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadDashboardReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-3 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Laporan CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B8C7D2] bg-white px-3 py-2 text-xs font-semibold text-[#0F2936] hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
          </div>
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
                  <Calendar className="w-4 h-4 text-[#0F3D4C]" />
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
                  className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none disabled:opacity-50"
                />
                {!showAllDates && selectedDate !== todayKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayKey)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 print:hidden"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Hari Ini
                  </button>
                )}
              </div>
              <p className="text-[11px] italic text-slate-500">
                Ubah tanggal monitoring di atas untuk melihat rekap dan menarik laporan tanggal lain.
                {!showAllDates &&
                  summary.total === 0 &&
                  latestAvailableDate &&
                  latestAvailableDate !== selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(latestAvailableDate)}
                      className="ml-2 not-italic font-semibold text-[#0F3D4C] underline hover:text-[#C83232] print:hidden"
                    >
                      Lihat data terakhir ({formatIndoDate(latestAvailableDate)})
                    </button>
                  )}
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg print:hidden">
              <button
                type="button"
                onClick={() => setShowAllDates(false)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  !showAllDates
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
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
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Tanggal
              </button>
            </div>
          </div>

          {/* 6 KPI Metric Pairs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Total Order
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0F3D4C]">
                {summary.total}
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Sudah Terambil
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-emerald-800">
                {summary.pickedUp}
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Belum Diambil
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-amber-800">
                {summary.notPickedUp}
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Gagal Pickup
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#C83232]">
                {summary.failed}
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white">
                Achievement
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0F3D4C]">
                {summary.achievementPct.toFixed(1)}%
              </div>
            </div>

            <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-[#C3D5DC]">
              <div className="bg-[#1D5668] px-3.5 py-3 flex items-center justify-center text-center text-xs font-bold text-white leading-tight">
                Total Estimasi Paket
              </div>
              <div className="bg-[#E2EDF1] px-3.5 py-3 flex items-center justify-center text-xl font-extrabold font-mono tabular-nums text-[#0F3D4C]">
                {summary.totalPackages}
              </div>
            </div>
          </div>

          {/* Middle Split: Rekap per Kurir Table + Order per Kurir Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <div className="xl:col-span-7 rounded-lg border border-slate-300 overflow-hidden flex flex-col">
              <div className="bg-[#0F3D4C] px-4 py-2.5 text-xs font-bold text-white tracking-tight">
                Rekap per Kurir / Driver
              </div>
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#2E6F83] text-white text-[11px] font-semibold">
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
                          Belum ada Express Pickup Rider atau Driver terdaftar.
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
                                ? 'bg-[#E2EDF1]/70'
                                : 'odd:bg-white even:bg-[#F2F7F9] hover:bg-[#E2EDF1]/50'
                            }`}
                          >
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-slate-900">{row.name}</div>
                              <div className="text-[10px] text-slate-500">{row.roleLabel}</div>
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
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#C83232]">
                              {row.gagal}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0F3D4C]">
                              {row.achievement.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {courierRecap.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#E2EDF1] border-t-2 border-[#A4C1CC] text-xs font-extrabold text-[#0F3D4C]">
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
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#C83232]">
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
                    Grafik akan tampil setelah rider/driver terdaftar.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-4 items-stretch">
                    <div className="flex-1 min-w-0 flex">
                      <div className="flex items-center justify-center pr-1.5">
                        <span className="-rotate-90 whitespace-nowrap text-[10px] font-bold text-slate-700">
                          Jumlah Order
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col">
                        <div className="relative flex-1 border-l border-b border-slate-400 py-2">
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
                <span>Armada GPS Aktif: {activeLiveLocations.length}</span>
                <span className="font-mono tabular-nums">
                  {courierRecap.length} armada terdaftar
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Tracking Armada Section (Always Visible on Dashboard) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden print:hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Navigation className="w-4 h-4 text-[#C83232]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Live Tracking Armada & Titik Pickup
              </h2>
              <p className="text-xs text-slate-500">
                Pantau posisi real-time Express Pickup Rider & Driver yang sudah menekan Start
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold tabular-nums text-[#0F3D4C]">
            {activeLiveLocations.length} Armada Live Aktif
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 p-4 items-stretch">
          <div className="xl:col-span-8">
            <LazySalatigaMap
              pickups={scopedPickups.slice(0, 80)}
              courierLocations={courierLocations}
              onSelectPickup={onSelectPickup}
              heightClass="h-[360px]"
            />
          </div>

          <div className="xl:col-span-4 rounded-xl border border-slate-200 bg-slate-50/60 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 bg-white text-xs font-bold text-slate-900 flex items-center justify-between">
              <span>Status Live Rider & Driver</span>
              <MapPin className="w-3.5 h-3.5 text-[#0F3D4C]" />
            </div>
            <div className="divide-y divide-slate-200 overflow-y-auto max-h-[312px]">
              {courierRecap.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Belum ada Rider atau Driver terdaftar.
                </div>
              ) : (
                courierRecap.map((row) => (
                  <div key={row.key} className="px-4 py-3 bg-white/70 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 truncate">{row.name}</span>
                      <span
                        className={`font-semibold shrink-0 ${
                          row.gpsLive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {row.gpsLive ? 'Start · GPS Live' : 'Offline'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {row.roleLabel}
                      {row.vehicleInfo ? ` · ${row.vehicleInfo}` : ''}
                    </div>
                    {row.location && row.gpsLive && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-600">
                        {row.location.lat.toFixed(5)}, {row.location.lng.toFixed(5)}
                        {row.location.updatedAt
                          ? ` · ${row.location.updatedAt.toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''}
                      </div>
                    )}
                    {row.activeTask && (
                      <button
                        type="button"
                        onClick={() => onSelectPickup(row.activeTask!)}
                        className="text-[11px] font-semibold text-[#0F3D4C] hover:underline text-left"
                      >
                        Tugas aktif: {row.activeTask.ticketCode} ({row.activeTask.customerName})
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Order List Table for Selected Date */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Daftar Order Pickup ({scopedPickups.length})
            </h2>
            <p className="text-xs text-slate-500">
              Klik Edit untuk mengubah rincian order atau Detail untuk melihat foto bukti & riwayat
            </p>
          </div>
          {onOpenCreateOrder && (
            <button
              type="button"
              onClick={onOpenCreateOrder}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F3D4C] hover:bg-slate-50 print:hidden"
            >
              <Plus className="w-3.5 h-3.5" />
              Input Order Baru
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Tiket</th>
                <th className="py-3 px-4">Pengirim & Alamat</th>
                <th className="py-3 px-4">Petugas Input</th>
                <th className="py-3 px-4">Rider / Driver</th>
                <th className="py-3 px-4 text-right">Estimasi Paket</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right print:hidden">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedPickups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Tidak ada order pickup pada tanggal{' '}
                    <span className="font-mono font-semibold">
                      {showAllDates ? 'terpilih' : formatIndoDate(selectedDate)}
                    </span>
                    .
                  </td>
                </tr>
              ) : (
                pagedPickups.map((p) => (
                  <DashboardOrderRow
                    key={p.id}
                    pickup={p}
                    isCopied={copiedTaskId === p.id}
                    onCopy={handleCopyTask}
                    onSelect={onSelectPickup}
                    onEdit={onRequestEdit}
                    onReopen={onRequestReopen}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          currentPage={orderPage}
          pageSize={PAGE_SIZE}
          totalItems={scopedPickups.length}
          onPageChange={setOrderPage}
          hasMoreServer={hasMorePickups}
          onLoadMoreServer={onLoadMorePickups}
          itemLabel="order pickup"
        />
      </div>
    </div>
  );
};
