import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  Clock,
  Copy,
  FilePlus2,
  ListFilter,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  deleteUndeliveryItem,
  fetchUndeliveryLogs,
  saveUndeliveryFollowUp,
  updateUndeliveryEntryDetails,
} from '../services/firestoreService';
import {
  UNDELIVERY_ALL_STATUSES,
  UndeliveryItem,
  UndeliveryLog,
  UndeliveryStatus,
  UserProfile,
  calculateUndeliveryAging,
  formatUndeliveryDateDisplay,
  getJakartaTodayMidday,
  isUndeliveryClosed,
} from '../types';
import { UndeliveryApexTab } from './undelivery/UndeliveryApexTab';
import { UndeliveryCloseModal } from './undelivery/UndeliveryCloseModal';
import { UndeliveryDetailDrawer } from './undelivery/UndeliveryDetailDrawer';
import { UndeliveryImportTab } from './undelivery/UndeliveryImportTab';
import { UndeliveryReportTab } from './undelivery/UndeliveryReportTab';
import { UNDELIVERY_STATUS_STYLE, copyToClipboard } from './undelivery/undeliveryUi';

type UndeliveryTab = 'monitoring' | 'import' | 'apex' | 'report';

interface ComplaintsWorkspaceProps {
  currentUser: UserProfile;
  items: UndeliveryItem[];
  onRefresh?: () => void;
  onNotify: (msg: string) => void;
}

const INITIAL_TABLE_LIMIT = 100;

export const ComplaintsWorkspace: React.FC<ComplaintsWorkspaceProps> = ({
  currentUser,
  items,
  onRefresh,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<UndeliveryTab>('monitoring');

  // Monitoring filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [dateFilter, setDateFilter] = useState('');
  const [agingFilter, setAgingFilter] = useState<'ALL' | '0_1' | '2_3' | '4_PLUS' | '7_PLUS'>(
    'ALL'
  );
  const [fuFilter, setFuFilter] = useState<'ALL' | 'BELUM' | 'SUDAH'>('ALL');
  const [sortFilter, setSortFilter] = useState<
    'AGING_DESC' | 'DEFAULT' | 'AGING_ASC' | 'DATE_DESC'
  >('AGING_DESC');
  const [showAllRows, setShowAllRows] = useState(false);

  // Selected item for Drawer & Quick Close Modal
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [drawerLogs, setDrawerLogs] = useState<UndeliveryLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [closeTargetId, setCloseTargetId] = useState<string | null>(null);
  const [closingQuick, setClosingQuick] = useState(false);

  const itemsById = useMemo(() => {
    const map = new Map<string, UndeliveryItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const selectedItem = selectedItemId ? itemsById.get(selectedItemId) || null : null;
  const closeTarget = closeTargetId ? itemsById.get(closeTargetId) || null : null;

  const todayMidday = useMemo(() => getJakartaTodayMidday(), []);

  // KPI stats across all records
  const stats = useMemo(() => {
    const counts: Record<UndeliveryStatus, number> = {
      OPEN: 0,
      'IN PROGRESS': 0,
      'SUKSES TERKIRIM': 0,
      RETURN: 0,
      'CLOSED - KENDALA': 0,
    };
    for (const it of items) {
      counts[it.statusMonitoring] = (counts[it.statusMonitoring] || 0) + 1;
    }
    const total = items.length;
    const pct = (val: number) => (total > 0 ? `${Math.round((val / total) * 100)}%` : '0%');
    return { counts, total, pct };
  }, [items]);

  // Filtered & sorted rows
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const matched = items.filter((r) => {
      let matchStatus = false;
      if (statusFilter === 'ALL') matchStatus = true;
      else if (statusFilter === 'ACTIVE') matchStatus = !isUndeliveryClosed(r.statusMonitoring);
      else if (statusFilter === 'ALL_CLOSED') matchStatus = isUndeliveryClosed(r.statusMonitoring);
      else matchStatus = r.statusMonitoring === statusFilter;

      if (!matchStatus) return false;

      if (q) {
        const hit =
          r.awb.toLowerCase().includes(q) ||
          r.shipper.toLowerCase().includes(q) ||
          r.consignee.toLowerCase().includes(q) ||
          r.dest.toLowerCase().includes(q) ||
          r.lastUpdateSistem.toLowerCase().includes(q) ||
          r.lastFollowUp.toLowerCase().includes(q) ||
          r.remarkSistem.toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (dateFilter && r.tglEntry !== dateFilter) return false;

      if (agingFilter !== 'ALL') {
        const { days } = calculateUndeliveryAging(r.tglEntry, todayMidday);
        if (agingFilter === '0_1' && !(days >= 0 && days <= 1)) return false;
        if (agingFilter === '2_3' && !(days >= 2 && days <= 3)) return false;
        if (agingFilter === '4_PLUS' && days < 4) return false;
        if (agingFilter === '7_PLUS' && days < 7) return false;
      }

      if (fuFilter !== 'ALL') {
        const hasFu = r.lastFollowUp.trim() !== '';
        if (fuFilter === 'BELUM' && hasFu) return false;
        if (fuFilter === 'SUDAH' && !hasFu) return false;
      }

      return true;
    });

    const prio = (st: UndeliveryStatus) => {
      if (st === 'OPEN') return 0;
      if (st === 'IN PROGRESS') return 1;
      return 2;
    };

    matched.sort((a, b) => {
      const pDiff = prio(a.statusMonitoring) - prio(b.statusMonitoring);
      if (pDiff !== 0) return pDiff;

      if (sortFilter === 'AGING_DESC') {
        const agA = calculateUndeliveryAging(a.tglEntry, todayMidday).days;
        const agB = calculateUndeliveryAging(b.tglEntry, todayMidday).days;
        return agB - agA;
      }
      if (sortFilter === 'AGING_ASC') {
        const agA = calculateUndeliveryAging(a.tglEntry, todayMidday).days;
        const agB = calculateUndeliveryAging(b.tglEntry, todayMidday).days;
        return agA - agB;
      }
      if (sortFilter === 'DATE_DESC') {
        const dA = a.tglEntry ? Number(a.tglEntry.replace(/-/g, '')) : 0;
        const dB = b.tglEntry ? Number(b.tglEntry.replace(/-/g, '')) : 0;
        return dB - dA;
      }
      return 0;
    });

    return matched;
  }, [items, searchQuery, statusFilter, dateFilter, agingFilter, fuFilter, sortFilter, todayMidday]);

  const visibleItems = showAllRows ? filteredItems : filteredItems.slice(0, INITIAL_TABLE_LIMIT);

  const loadLogsForItem = useCallback(
    async (awbId: string) => {
      setLoadingLogs(true);
      try {
        const logs = await fetchUndeliveryLogs(awbId);
        setDrawerLogs(logs);
      } catch (err) {
        setDrawerLogs([]);
        onNotify(err instanceof Error ? err.message : 'Gagal memuat riwayat resi.');
      } finally {
        setLoadingLogs(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (selectedItemId) {
      loadLogsForItem(selectedItemId);
    } else {
      setDrawerLogs([]);
    }
  }, [selectedItemId, loadLogsForItem]);

  const handleQuickFilterKpi = (status: UndeliveryStatus) => {
    setActiveTab('monitoring');
    setStatusFilter((prev) => (prev === status ? 'ACTIVE' : status));
    setShowAllRows(false);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ACTIVE');
    setDateFilter('');
    setAgingFilter('ALL');
    setFuFilter('ALL');
    setSortFilter('AGING_DESC');
    setShowAllRows(false);
  };

  const handleCopyAwb = async (awb: string) => {
    const ok = await copyToClipboard(awb);
    onNotify(ok ? `No. Resi ${awb} disalin ke clipboard.` : 'Gagal menyalin No. Resi.');
  };

  const handleQuickCloseConfirm = async (payload: {
    statusMonitoring: UndeliveryStatus;
    lastUpdateSistem: string;
    catatan: string;
  }) => {
    if (!closeTarget) return;
    setClosingQuick(true);
    try {
      await saveUndeliveryFollowUp(currentUser, {
        item: closeTarget,
        statusMonitoring: payload.statusMonitoring,
        lastUpdateSistem: payload.lastUpdateSistem,
        catatan: payload.catatan,
        source: 'quick_close',
      });
      onNotify(`Tiket ${closeTarget.awb} berhasil ditutup (${payload.statusMonitoring}).`);
      const wasSelected = selectedItemId === closeTarget.id;
      setCloseTargetId(null);
      if (wasSelected) {
        await loadLogsForItem(closeTarget.id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menutup tiket.');
    } finally {
      setClosingQuick(false);
    }
  };

  const handleDrawerSaveFollowUp = async (payload: {
    item: UndeliveryItem;
    statusMonitoring: UndeliveryStatus;
    lastUpdateSistem: string;
    catatan: string;
    isQuickClose?: boolean;
  }) => {
    try {
      const nextStatus = await saveUndeliveryFollowUp(currentUser, {
        item: payload.item,
        statusMonitoring: payload.statusMonitoring,
        lastUpdateSistem: payload.lastUpdateSistem,
        catatan: payload.catatan,
        source: payload.isQuickClose ? 'quick_close' : 'manual',
      });
      onNotify(
        payload.isQuickClose
          ? `Tiket ${payload.item.awb} berhasil ditutup (${nextStatus}).`
          : `Update untuk ${payload.item.awb} berhasil disimpan (${nextStatus}).`
      );
      await loadLogsForItem(payload.item.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan update follow up.');
    }
  };

  const handleDrawerSaveDetails = async (
    item: UndeliveryItem,
    updates: {
      tglEntry: string;
      shipper: string;
      consignee: string;
      dest: string;
      service: string;
      remarkSistem: string;
    }
  ) => {
    try {
      await updateUndeliveryEntryDetails(currentUser, item, updates);
      onNotify(`Koreksi data ${item.awb} disimpan. Aging diperbarui otomatis.`);
      await loadLogsForItem(item.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan koreksi data.');
    }
  };

  const handleDeleteItem = async (item: UndeliveryItem) => {
    try {
      await deleteUndeliveryItem(currentUser, item.id);
      onNotify(`Resi ${item.awb} berhasil dihapus dari monitoring.`);
      setSelectedItemId(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus resi.');
    }
  };

  const tabs: Array<{ id: UndeliveryTab; label: string; icon: typeof ListFilter }> = [
    { id: 'monitoring', label: 'Monitoring', icon: ListFilter },
    { id: 'import', label: 'Input & Import', icon: FilePlus2 },
    { id: 'apex', label: 'Sync APEX', icon: RefreshCw },
    { id: 'report', label: 'Laporan', icon: BarChart3 },
  ];

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-[#0A2C37] sm:text-xl">
            Complain &amp; Undelivery Control
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Monitoring resi kendala, import Excel/CSV, sync APEX &amp; riwayat follow up • JNE
            Salatiga
          </p>
        </div>

        <nav className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:pb-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  isActive
                    ? 'bg-[#0F3D4C] text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#0A2C37]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 5 Interactive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {UNDELIVERY_ALL_STATUSES.map((st) => {
          const meta = UNDELIVERY_STATUS_STYLE[st];
          const count = stats.counts[st] || 0;
          const isSelected = activeTab === 'monitoring' && statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => handleQuickFilterKpi(st)}
              className={`group relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 ${
                isSelected
                  ? 'border-[#0F3D4C] bg-[#0F3D4C] text-white shadow-md -translate-y-0.5'
                  : 'border-slate-200 bg-white text-slate-800 shadow-xs hover:-translate-y-0.5 hover:border-[#0F3D4C]/40 hover:shadow-md'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider ${
                    isSelected ? 'text-teal-100' : 'text-slate-500'
                  }`}
                >
                  {meta.shortLabel}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {stats.pct(count)}
                </span>
              </div>

              <div className="mt-3 flex items-end justify-between gap-2">
                <span className="text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">
                  {count}
                </span>
                <svg
                  viewBox="0 0 76 22"
                  className="h-5 w-16 shrink-0 opacity-85"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d={meta.sparkPath}
                    stroke={isSelected ? '#5EEAD4' : meta.sparkColor}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MONITORING */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          {/* Filter Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowAllRows(false);
                  }}
                  placeholder="Cari AWB, Shipper, Consignee, Dest, Status Sistem, atau catatan follow up..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 pl-10 pr-9 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0F3D4C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    aria-label="Hapus pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setShowAllRows(false);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="ACTIVE">Antrean Aktif (Open + In Progress)</option>
                  <option value="ALL">Semua Status</option>
                  <option value="OPEN">OPEN (Baru)</option>
                  <option value="IN PROGRESS">IN PROGRESS</option>
                  <option value="ALL_CLOSED">Semua Closed</option>
                  <option value="SUKSES TERKIRIM">SUKSES TERKIRIM</option>
                  <option value="RETURN">RETURN</option>
                  <option value="CLOSED - KENDALA">CLOSED - KENDALA</option>
                </select>

                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh</span>
                  </button>
                )}
              </div>
            </div>

            {/* Secondary Filters */}
            <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-3 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Tgl Entry AWB
                </label>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value);
                    setShowAllRows(false);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Filter Aging
                </label>
                <select
                  value={agingFilter}
                  onChange={(e) => {
                    setAgingFilter(
                      e.target.value as 'ALL' | '0_1' | '2_3' | '4_PLUS' | '7_PLUS'
                    );
                    setShowAllRows(false);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="ALL">Semua Aging</option>
                  <option value="0_1">H+00 s/d H+01</option>
                  <option value="2_3">H+02 s/d H+03</option>
                  <option value="4_PLUS">≥ H+04 (Prioritas)</option>
                  <option value="7_PLUS">≥ H+07 (Kritis)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Progres Follow Up
                </label>
                <select
                  value={fuFilter}
                  onChange={(e) => {
                    setFuFilter(e.target.value as 'ALL' | 'BELUM' | 'SUDAH');
                    setShowAllRows(false);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="ALL">Semua Progres</option>
                  <option value="BELUM">Belum Follow Up</option>
                  <option value="SUDAH">Sudah Follow Up</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Urutkan Data
                </label>
                <select
                  value={sortFilter}
                  onChange={(e) =>
                    setSortFilter(
                      e.target.value as 'AGING_DESC' | 'DEFAULT' | 'AGING_ASC' | 'DATE_DESC'
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="AGING_DESC">Aging Tertinggi</option>
                  <option value="DEFAULT">Urutan Default</option>
                  <option value="AGING_ASC">Aging Terendah</option>
                  <option value="DATE_DESC">Tgl Entry Terbaru</option>
                </select>
              </div>

              <div className="flex items-end col-span-2 sm:col-span-1">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Filter</span>
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Menampilkan <strong className="text-[#0A2C37]">{filteredItems.length}</strong> dari
                total <strong className="text-[#0A2C37]">{items.length}</strong> resi
              </span>
              {filteredItems.length > INITIAL_TABLE_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  className="font-bold text-[#0F3D4C] underline hover:text-[#0A2C37]"
                >
                  {showAllRows
                    ? `Batasi ke ${INITIAL_TABLE_LIMIT} baris pertama`
                    : `Tampilkan semua ${filteredItems.length} baris`}
                </button>
              )}
            </div>
          </div>

          {/* Table Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">AWB &amp; Tgl Entry</th>
                    <th className="px-4 py-3.5">Shipper / Consignee</th>
                    <th className="px-4 py-3.5">Dest / Svc</th>
                    <th className="px-4 py-3.5">Aging</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Follow Up Terakhir</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-14 text-center">
                        <div className="mx-auto max-w-md space-y-2.5">
                          <p className="text-sm font-bold text-[#0A2C37]">
                            Belum ada data resi Undelivery di database.
                          </p>
                          <p className="text-xs text-slate-500">
                            Anda dapat langsung menambahkan resi manual, paste dari Excel, atau
                            upload file CSV{' '}
                            <span className="font-mono text-slate-700">Monitoring_Undelivery</span>{' '}
                            melalui tab Input &amp; Import.
                          </p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveTab('import')}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#0F3D4C] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37]"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              <span>Buka Input &amp; Import</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-xs text-slate-400">
                        Tidak ada data resi yang sesuai dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    visibleItems.map((r) => {
                      const st = UNDELIVERY_STATUS_STYLE[r.statusMonitoring];
                      const aging = calculateUndeliveryAging(r.tglEntry, todayMidday);
                      const isActive = !isUndeliveryClosed(r.statusMonitoring);
                      const isOverdue = isActive && aging.days >= 4;

                      return (
                        <tr
                          key={r.id}
                          className="transition hover:bg-slate-50/90"
                        >
                          <td className="px-5 py-3.5 align-middle">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold tracking-tight text-[#0A2C37]">
                                {r.awb}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyAwb(r.awb)}
                                className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#0F3D4C]"
                                title="Copy Resi"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Clock className="h-3 w-3" />
                              <span>
                                Entry: {r.tglEntry ? formatUndeliveryDateDisplay(r.tglEntry) : '-'}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <div
                              className="max-w-[210px] truncate text-xs font-extrabold uppercase text-slate-800"
                              title={r.shipper}
                            >
                              {r.shipper || '-'}
                            </div>
                            <div
                              className="mt-0.5 max-w-[210px] truncate text-[11px] text-slate-500"
                              title={r.consignee}
                            >
                              Ke: {r.consignee || '-'}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <span className="text-xs font-extrabold text-slate-900">
                              {r.dest || '-'}
                            </span>
                            {r.service && (
                              <span className="mt-0.5 block text-[11px] font-medium text-slate-400">
                                {r.service}
                              </span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <span
                              className={`inline-block rounded-full px-2.5 py-1 font-mono text-[11px] tabular-nums ${
                                isOverdue
                                  ? 'bg-rose-100 font-extrabold text-rose-700'
                                  : 'bg-slate-100 font-bold text-slate-700'
                              }`}
                            >
                              {aging.label}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${st.badgeClass}`}
                            >
                              {r.statusMonitoring}
                            </span>
                            <div className="mt-1 text-[11px] font-bold uppercase text-[#0F3D4C]">
                              {r.lastUpdateSistem || '-'}
                            </div>
                          </td>

                          <td className="max-w-[250px] px-4 py-3.5 align-middle">
                            <div className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {r.lastFollowUp ? (
                                r.lastFollowUp
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                  <Clock className="h-3 w-3" />
                                  Belum ada catatan follow up
                                </span>
                              )}
                            </div>
                            {r.tglFollowUpText && (
                              <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                                {r.tglFollowUpText}
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-5 py-3.5 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => setCloseTargetId(r.id)}
                                  className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:border-emerald-600 hover:bg-emerald-600 hover:text-white"
                                  title="Close Tiket"
                                >
                                  Close Tiket
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedItemId(r.id)}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-800 transition hover:border-[#0F3D4C] hover:bg-[#0F3D4C] hover:text-white"
                              >
                                <span>Detail / Update</span>
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INPUT & IMPORT */}
      {activeTab === 'import' && (
        <UndeliveryImportTab
          currentUser={currentUser}
          itemsById={itemsById}
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: SYNC APEX */}
      {activeTab === 'apex' && (
        <UndeliveryApexTab currentUser={currentUser} items={items} onNotify={onNotify} />
      )}

      {/* TAB 4: LAPORAN */}
      {activeTab === 'report' && (
        <UndeliveryReportTab currentUser={currentUser} items={items} onNotify={onNotify} />
      )}

      {/* Portaled Modals */}
      <UndeliveryCloseModal
        item={closeTarget}
        submitting={closingQuick}
        onClose={() => setCloseTargetId(null)}
        onConfirm={handleQuickCloseConfirm}
      />

      <UndeliveryDetailDrawer
        item={selectedItem}
        currentUser={currentUser}
        logs={drawerLogs}
        loadingLogs={loadingLogs}
        onClose={() => setSelectedItemId(null)}
        onNotify={onNotify}
        onSaveFollowUp={handleDrawerSaveFollowUp}
        onSaveEntryDetails={handleDrawerSaveDetails}
        onDeleteItem={handleDeleteItem}
      />
    </div>
  );
};
