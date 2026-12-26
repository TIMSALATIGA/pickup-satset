import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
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
import { PaginationBar } from './PaginationBar';

const PAGE_SIZE = 50;

interface HistoryPickupRowProps {
  pickup: PickupRequest;
  isCopied: boolean;
  onCopy: (pickup: PickupRequest) => void;
  onEdit: (pickup: PickupRequest) => void;
  onSelect: (pickup: PickupRequest) => void;
  onReopen?: (pickup: PickupRequest) => void;
}

const HistoryPickupRow = memo<HistoryPickupRowProps>(
  ({ pickup: p, isCopied, onCopy, onEdit, onSelect, onReopen }) => {
    const meta = STATUS_META[p.status];
    return (
      <tr className="hover:bg-slate-50/70">
        <td className="py-3 px-4 font-mono tabular-nums">
          <div className="font-semibold text-slate-900">{p.ticketCode}</div>
          <div className="text-[11px] text-slate-400">{p.dateKey}</div>
        </td>
        <td className="py-3 px-4">
          <div className="font-semibold text-slate-900">{p.customerName}</div>
          <div className="text-[11px] text-slate-500 max-w-xs truncate">{p.address}</div>
        </td>
        <td className="py-3 px-4 text-slate-700">
          {p.district ? `Kec. ${p.district}` : '-'}
        </td>
        <td className="py-3 px-4 text-slate-700">
          {formatInputOperatorLabel(p.inputOperatorName)}
        </td>
        <td className="py-3 px-4 text-slate-800">{p.assignedCourierName}</td>
        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
          {p.packageCount} / {p.estimatedWeightKg} kg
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
            <button
              type="button"
              onClick={() => onEdit(p)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Edit3 className="w-3 h-3" />
              Edit
            </button>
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
              className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              Detail
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
HistoryPickupRow.displayName = 'HistoryPickupRow';

interface AdminMonitorWorkspaceProps {
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  courierLocations: CourierLocation[];
  hasMorePickups?: boolean;
  onLoadMorePickups?: () => void;
  onSelectPickup: (pickup: PickupRequest) => void;
  onRequestEdit: (pickup: PickupRequest) => void;
  onRequestReopen?: (pickup: PickupRequest) => void;
  onViewModeChange?: (mode: 'performance' | 'history' | 'proofs') => void;
}

export const AdminMonitorWorkspace: React.FC<AdminMonitorWorkspaceProps> = ({
  pickups,
  couriers,
  courierLocations,
  hasMorePickups = false,
  onLoadMorePickups,
  onSelectPickup,
  onRequestEdit,
  onRequestReopen,
  onViewModeChange,
}) => {
  const [viewMode, setViewMode] = useState<'performance' | 'history' | 'proofs'>('performance');

  useEffect(() => {
    onViewModeChange?.(viewMode);
  }, [viewMode, onViewModeChange]);
  const [dateFilter, setDateFilter] = useState<string>(getTodayDateKey());
  const [showAllDates, setShowAllDates] = useState(true);
  const [courierFilter, setCourierFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [historyPage, setHistoryPage] = useState(1);
  const [proofsPage, setProofsPage] = useState(1);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  useEffect(() => {
    setHistoryPage(1);
    setProofsPage(1);
  }, [debouncedSearch, dateFilter, showAllDates, courierFilter]);

  const handleCopyTask = useCallback(async (pickup: PickupRequest) => {
    const ok = await copyTextToClipboard(formatPickupCopyText(pickup));
    if (!ok) return;
    setCopiedTaskId(pickup.id);
    window.setTimeout(() => {
      setCopiedTaskId((prev) => (prev === pickup.id ? null : prev));
    }, 2000);
  }, []);

  const filteredPickups = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return pickups.filter((p) => {
      if (!showAllDates && dateFilter && p.dateKey !== dateFilter) return false;
      if (courierFilter !== 'all' && p.assignedCourierId !== courierFilter) return false;
      if (!q) return true;
      return (
        p.ticketCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.assignedCourierName.toLowerCase().includes(q) ||
        (p.inputOperatorName || '').toLowerCase().includes(q)
      );
    });
  }, [pickups, showAllDates, dateFilter, courierFilter, debouncedSearch]);

  const courierMetrics = useMemo(() => {
    const activeCourierList = couriers.filter((c) => canExecutePickupTasks(c.role));
    return activeCourierList.map((c) => {
      const cId = c.linkedUid || c.id;
      const tasks = filteredPickups.filter(
        (p) => p.assignedCourierId === cId || p.assignedCourierId === c.id
      );
      const completed = tasks.filter((t) => t.status === 'picked_up');
      const failed = tasks.filter((t) => t.status === 'failed');
      const mismatch = tasks.filter((t) => t.status === 'reassigned_needed');
      const active = tasks.filter(
        (t) =>
          t.status === 'assigned' ||
          t.status === 'on_the_way' ||
          t.status === 'arrived' ||
          t.status === 'pending'
      );

      let avgMinutes = 0;
      const durations = completed
        .map((t) => {
          const start = t.assignedAt || t.createdAt;
          const end = t.pickedUpAt;
          if (!start || !end) return null;
          return Math.max(1, Math.round((end.getTime() - start.getTime()) / 60000));
        })
        .filter((v): v is number => v !== null);

      if (durations.length > 0) {
        avgMinutes = Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
      }

      const terminalTotal = completed.length + failed.length;
      const successRate =
        terminalTotal > 0 ? Math.round((completed.length / terminalTotal) * 100) : 0;

      const loc = courierLocations.find(
        (l) => l.courierId === cId || l.courierName === c.displayName
      );

      return {
        courier: c,
        cId,
        total: tasks.length,
        active: active.length,
        completed: completed.length,
        failed: failed.length,
        mismatch: mismatch.length,
        successRate,
        avgMinutes,
        gpsLive: Boolean(loc?.isSharing),
      };
    });
  }, [couriers, filteredPickups, courierLocations]);

  const proofPickups = useMemo(
    () => filteredPickups.filter((p) => Boolean(p.proofPhotoUrl)),
    [filteredPickups]
  );

  const pagedHistoryPickups = useMemo(() => {
    const start = (historyPage - 1) * PAGE_SIZE;
    return filteredPickups.slice(start, start + PAGE_SIZE);
  }, [filteredPickups, historyPage]);

  const pagedProofPickups = useMemo(() => {
    const start = (proofsPage - 1) * PAGE_SIZE;
    return proofPickups.slice(start, start + PAGE_SIZE);
  }, [proofPickups, proofsPage]);

  const handleExportCsv = () => {
    const headers = [
      'Tanggal',
      'Kode Tiket',
      'Pelanggan',
      'No WA',
      'Kecamatan',
      'Alamat',
      'Nama Petugas Input',
      'Koli',
      'Berat (kg)',
      'Status',
      'Kurir',
      'Alih Area',
      'Alasan Gagal',
      'Bukti Foto',
    ];
    const rows = filteredPickups.map((p) => [
      p.dateKey,
      p.ticketCode,
      p.customerName,
      p.customerPhone,
      p.district || '',
      p.address,
      formatInputOperatorLabel(p.inputOperatorName),
      String(p.packageCount),
      String(p.estimatedWeightKg),
      STATUS_META[p.status].label,
      p.assignedCourierName,
      String(p.reassignmentCount),
      p.failureReason || '',
      p.proofPhotoUrl
        ? p.proofPhotoUrl.startsWith('fsproof://')
          ? 'Tersedia di Aplikasi'
          : p.proofPhotoUrl
        : '',
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-pickup-jne-salatiga-${showAllDates ? 'semua' : dateFilter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar & Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'performance', label: 'Kinerja Kurir' },
              { id: 'history', label: `Laporan Harian (${filteredPickups.length})` },
              { id: 'proofs', label: `Galeri Bukti Foto (${proofPickups.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === tab.id
                  ? 'bg-white text-[#0F3D4C] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2">
            <input
              type="checkbox"
              checked={showAllDates}
              onChange={(e) => setShowAllDates(e.target.checked)}
              className="rounded border-slate-300"
            />
            Semua Tanggal
          </label>
          {!showAllDates && (
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono tabular-nums"
            />
          )}
          <select
            value={courierFilter}
            onChange={(e) => setCourierFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
          >
            <option value="all">Semua Rider / Driver</option>
            {couriers
              .filter((c) => canExecutePickupTasks(c.role))
              .map((c) => (
                <option key={c.id} value={c.linkedUid || c.id}>
                  {c.displayName} ({ROLE_LABELS[c.role]})
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A2C37] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak
          </button>
        </div>
      </div>

      {/* VIEW 1: Courier Performance */}
      {viewMode === 'performance' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Monitoring Kinerja Komprehensif Kurir Salatiga
              </h2>
              <p className="text-xs text-slate-500">
                Rasio penyelesaian, kecepatan SLA, gagal pickup, dan status siaran GPS
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Nama Kurir</th>
                  <th className="py-3 px-4 text-right">Total Tugas</th>
                  <th className="py-3 px-4 text-right">Aktif</th>
                  <th className="py-3 px-4 text-right">Selesai</th>
                  <th className="py-3 px-4 text-right">Gagal</th>
                  <th className="py-3 px-4 text-right">Alih Area</th>
                  <th className="py-3 px-4 text-right">Sukses %</th>
                  <th className="py-3 px-4 text-right">Rata-rata SLA</th>
                  <th className="py-3 px-4">Status GPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {courierMetrics.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      Belum ada kurir terdaftar di sistem.
                    </td>
                  </tr>
                ) : (
                  courierMetrics.map((m) => (
                    <tr key={m.courier.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        <div>{m.courier.displayName}</div>
                        <div className="text-[11px] font-normal text-slate-400">
                          {m.courier.vehicleInfo || m.courier.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {m.total}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                        {m.active}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {m.completed}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700">
                        {m.failed}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-orange-700">
                        {m.mismatch}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {m.successRate}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {m.avgMinutes > 0 ? `${m.avgMinutes} mnt` : '-'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            m.gpsLive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {m.gpsLive ? 'Live Aktif' : 'Offline'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: Daily History & Report */}
      {viewMode === 'history' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0F3D4C]" />
              <h2 className="text-sm font-bold text-slate-900">
                Histori Penjemputan & Laporan Harian
              </h2>
            </div>
            <div className="relative print:hidden">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-shortcut-search="true"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode tiket atau pelanggan... (/)"
                className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-64 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Tiket & Tanggal</th>
                  <th className="py-3 px-4">Pelanggan</th>
                  <th className="py-3 px-4">Area</th>
                  <th className="py-3 px-4">Petugas Input</th>
                  <th className="py-3 px-4">Kurir</th>
                  <th className="py-3 px-4 text-right">Koli / Kg</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right print:hidden">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredPickups.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Tidak ada catatan penjemputan sesuai filter.
                    </td>
                  </tr>
                ) : (
                  pagedHistoryPickups.map((p) => (
                    <HistoryPickupRow
                      key={p.id}
                      pickup={p}
                      isCopied={copiedTaskId === p.id}
                      onCopy={handleCopyTask}
                      onEdit={onRequestEdit}
                      onSelect={onSelectPickup}
                      onReopen={onRequestReopen}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            currentPage={historyPage}
            pageSize={PAGE_SIZE}
            totalItems={filteredPickups.length}
            onPageChange={setHistoryPage}
            hasMoreServer={hasMorePickups}
            onLoadMoreServer={onLoadMorePickups}
            itemLabel="order pickup"
          />
        </div>
      )}

      {/* VIEW 3: Photo Proof Audit Gallery (metadata only — full image loads when detail modal opens) */}
      {viewMode === 'proofs' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {proofPickups.length === 0 ? (
              <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-10 text-center">
                <Camera className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada foto bukti pickup yang diunggah
                </p>
              </div>
            ) : (
              pagedProofPickups.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPickup(p)}
                  className="text-left rounded-xl border border-slate-200 bg-white overflow-hidden hover:border-[#0F3D4C] transition-colors"
                >
                  <div className="h-28 bg-slate-50 border-b border-slate-100 flex flex-col items-center justify-center gap-1.5 text-slate-500">
                    <Camera className="w-6 h-6 text-[#0F3D4C]" />
                    <span className="text-[11px] font-semibold text-[#0F3D4C]">
                      Foto bukti tersedia
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Ketuk untuk muat foto di detail task
                    </span>
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {p.ticketCode}
                      </span>
                      <span className={`font-semibold ${STATUS_META[p.status].textClass}`}>
                        {STATUS_META[p.status].label}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 truncate">{p.customerName}</div>
                    <div className="text-xs text-slate-500">
                      Kurir: {p.assignedCourierName}
                      {p.district ? ` · Kec. ${p.district}` : ''}
                    </div>
                    {p.failureReason && (
                      <div className="text-xs text-[#C83232] font-medium truncate">
                        {p.failureReason}
                      </div>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
          {proofPickups.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <PaginationBar
                currentPage={proofsPage}
                pageSize={PAGE_SIZE}
                totalItems={proofPickups.length}
                onPageChange={setProofsPage}
                hasMoreServer={hasMorePickups}
                onLoadMoreServer={onLoadMorePickups}
                itemLabel="foto bukti"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
