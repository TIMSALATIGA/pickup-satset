import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Inbox,
  Plus,
  Search,
  Undo2,
  UserCheck,
} from 'lucide-react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  assignPickupsBatch,
  getTodayDateKey,
  reassignPickupCourier,
  returnPickupToBucket,
} from '../services/firestoreService';
import {
  PickupRequest,
  PickupStatus,
  ROLE_LABELS,
  STATUS_META,
  StaffAccount,
  UserProfile,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';
import {
  copyTextToClipboard,
  formatCourierBatchCopyText,
  formatPickupCopyText,
} from '../utils/pickupCopy';
import { PaginationBar } from './PaginationBar';
import { STATUS_VISUAL } from './StatusBadge';

const PAGE_SIZE = 50;
export const UNASSIGNED_ALERT_MINUTES = 15;
const SUMMARY_STATUS_ORDER: PickupStatus[] = [
  'pending',
  'assigned',
  'on_the_way',
  'arrived',
  'picked_up',
  'failed',
  'reassigned_needed',
];

interface BucketPickupRowProps {
  pickup: PickupRequest;
  isChecked: boolean;
  isCopied: boolean;
  hasSelectedCourier: boolean;
  alreadySameCourier: boolean;
  isAssigning: boolean;
  isReturning: boolean;
  onToggleSelect: (id: string) => void;
  onSelectPickup: (pickup: PickupRequest) => void;
  onCopy: (pickup: PickupRequest) => void;
  onAssign: (pickup: PickupRequest) => void;
  onReturn: (pickup: PickupRequest) => void;
}

const BucketPickupRow = memo<BucketPickupRowProps>(
  ({
    pickup: p,
    isChecked,
    isCopied,
    hasSelectedCourier,
    alreadySameCourier,
    isAssigning,
    isReturning,
    onToggleSelect,
    onSelectPickup,
    onCopy,
    onAssign,
    onReturn,
  }) => {
    const meta = STATUS_META[p.status];
    const isInBucket = p.status === 'pending' || p.status === 'reassigned_needed';
    const isHeldByCourier =
      !isInBucket &&
      p.status !== 'picked_up' &&
      p.status !== 'failed' &&
      Boolean(p.assignedCourierId);

    return (
      <div
        className={`p-3.5 flex items-start gap-3 transition-colors ${
          isChecked ? 'bg-[#E2EDF1]/50' : 'bg-white hover:bg-slate-50'
        }`}
      >
        {isInBucket ? (
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggleSelect(p.id)}
            aria-label={`Pilih ${p.customerName}`}
            className="mt-1 rounded border-slate-300 text-[#0F3D4C]"
          />
        ) : (
          <span className="w-4 shrink-0" />
        )}

        <button
          type="button"
          onClick={() => onSelectPickup(p)}
          className="flex-1 min-w-0 text-left group"
        >
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="font-mono font-bold text-[#0F3D4C] tabular-nums">{p.ticketCode}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{p.packageCount} koli</span>
          </div>

          <div className="text-sm font-bold text-slate-900 group-hover:text-[#0F3D4C] group-hover:underline mt-0.5 truncate">
            {p.customerName}
          </div>
          <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">
            {p.address}
            {p.district ? ` (Kec. ${p.district})` : ''}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap gap-x-2">
            <span>
              Kurir: <strong className="text-slate-700">{p.assignedCourierName}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Petugas Input:{' '}
              <strong className="text-slate-700">
                {formatInputOperatorLabel(p.inputOperatorName)}
              </strong>
            </span>
          </div>
        </button>

        <div className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onCopy(p)}
            title="Salin info pickup sebagai teks"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              isCopied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {isCopied ? 'Tersalin' : 'Salin'}
          </button>

          {isInBucket && (
            <button
              type="button"
              disabled={isAssigning || alreadySameCourier}
              onClick={() => onAssign(p)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                alreadySameCourier
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                  : hasSelectedCourier
                    ? 'bg-[#C83232] text-white hover:bg-[#A82424]'
                    : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {isAssigning
                ? 'Menugaskan...'
                : alreadySameCourier
                  ? 'Sudah di Kurir Ini'
                  : 'Assign'}
            </button>
          )}

          {isHeldByCourier && (
            <button
              type="button"
              disabled={isReturning}
              onClick={() => onReturn(p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5 shrink-0" />
              {isReturning ? 'Mengembalikan...' : 'Kembalikan ke Pickup List'}
            </button>
          )}
        </div>
      </div>
    );
  }
);
BucketPickupRow.displayName = 'BucketPickupRow';

interface CourierTaskRowProps {
  pickup: PickupRequest;
  isCopied: boolean;
  isReturning: boolean;
  onSelectPickup: (pickup: PickupRequest) => void;
  onCopy: (pickup: PickupRequest) => void;
  onReturn: (pickup: PickupRequest) => void;
}

const CourierTaskRow = memo<CourierTaskRowProps>(
  ({ pickup: p, isCopied, isReturning, onSelectPickup, onCopy, onReturn }) => {
    const meta = STATUS_META[p.status];
    const canReturnToBucket =
      p.status !== 'picked_up' && p.status !== 'failed' && Boolean(p.assignedCourierId);
    return (
      <div className="p-3.5 bg-white hover:bg-[#E2EDF1]/25 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onSelectPickup(p)}
          className="flex-1 min-w-0 text-left group"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="font-mono font-bold text-[#0F3D4C] tabular-nums">{p.ticketCode}</span>
            <span className={`font-bold ${meta.textClass}`}>{meta.label}</span>
          </div>
          <div className="text-sm font-bold text-slate-900 group-hover:text-[#0F3D4C] group-hover:underline mt-0.5 truncate">
            {p.customerName}
          </div>
          <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">
            {p.address}
            {p.district ? ` (Kec. ${p.district})` : ''}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums flex flex-wrap gap-x-2">
            <span>
              {p.packageCount} koli · {p.estimatedWeightKg} kg
            </span>
            <span aria-hidden="true">·</span>
            <span>Input: {formatInputOperatorLabel(p.inputOperatorName)}</span>
          </div>
        </button>

        <div className="shrink-0 flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onCopy(p)}
            title="Salin info pickup sebagai teks"
            className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              isCopied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {isCopied ? 'Tersalin' : 'Salin'}
          </button>

          {canReturnToBucket && (
            <button
              type="button"
              disabled={isReturning}
              onClick={() => onReturn(p)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5 shrink-0" />
              {isReturning ? 'Mengembalikan...' : 'Kembalikan ke Pickup List'}
            </button>
          )}
        </div>
      </div>
    );
  }
);
CourierTaskRow.displayName = 'CourierTaskRow';

interface PickupListWorkspaceProps {
  currentUser: UserProfile;
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  hasMorePickups?: boolean;
  onLoadMorePickups?: () => void;
  onSelectPickup: (pickup: PickupRequest) => void;
  onOpenCreateOrder?: () => void;
}

export const PickupListWorkspace: React.FC<PickupListWorkspaceProps> = ({
  currentUser,
  pickups,
  couriers,
  hasMorePickups = false,
  onLoadMorePickups,
  onSelectPickup,
  onOpenCreateOrder,
}) => {
  const todayKey = getTodayDateKey();
  const [dateFrom, setDateFrom] = useState<string>(todayKey);
  const [dateTo, setDateTo] = useState<string>(todayKey);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);

  const [actionsOpen, setActionsOpen] = useState(false);

  // Left Panel: Pickup List states
  const [leftSearchInput, setLeftSearchInput] = useState('');
  const [leftSearchApplied, setLeftSearchApplied] = useState('');
  const debouncedLeftSearch = useDebouncedValue(leftSearchInput, 300);
  const [leftScope, setLeftScope] = useState<'queue' | 'all'>('queue');
  const [leftPage, setLeftPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Right Panel: Courier Active Tasks states
  const [selectedCourierId, setSelectedCourierId] = useState<string>('');
  const [rightSearchInput, setRightSearchInput] = useState('');
  const [rightSearchApplied, setRightSearchApplied] = useState('');
  const debouncedRightSearch = useDebouncedValue(rightSearchInput, 300);
  const [rightScope, setRightScope] = useState<'active' | 'all'>('active');
  const [rightPage, setRightPage] = useState(1);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState(false);

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const courierSelectRef = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setLeftPage(1);
  }, [debouncedLeftSearch, leftSearchApplied, leftScope, dateFrom, dateTo, showAllDates]);

  useEffect(() => {
    setRightPage(1);
  }, [debouncedRightSearch, rightSearchApplied, rightScope, selectedCourierId, dateFrom, dateTo, showAllDates]);

  const availableCouriers = useMemo(
    () => couriers.filter((c) => c.isActive && canExecutePickupTasks(c.role)),
    [couriers]
  );

  const selectedCourier = useMemo(
    () => availableCouriers.find((c) => (c.linkedUid || c.id) === selectedCourierId) || null,
    [availableCouriers, selectedCourierId]
  );

  const dateFilteredPickups = useMemo(() => {
    if (showAllDates) return pickups;
    return pickups.filter((p) => {
      if (dateFrom && p.dateKey < dateFrom) return false;
      if (dateTo && p.dateKey > dateTo) return false;
      return true;
    });
  }, [pickups, showAllDates, dateFrom, dateTo]);

  const summary = useMemo(() => {
    const byStatus: Record<PickupStatus, number> = {
      pending: 0,
      assigned: 0,
      on_the_way: 0,
      arrived: 0,
      picked_up: 0,
      failed: 0,
      reassigned_needed: 0,
    };
    let overdueUnassigned = 0;
    const thresholdMs = UNASSIGNED_ALERT_MINUTES * 60 * 1000;

    for (const p of dateFilteredPickups) {
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
      if (p.status === 'pending' || p.status === 'reassigned_needed') {
        const createdMs = p.createdAt?.getTime();
        if (createdMs && nowMs - createdMs >= thresholdMs) {
          overdueUnassigned += 1;
        }
      }
    }

    const courierLoad = availableCouriers.map((c) => {
      const ids = new Set([c.linkedUid, c.id].filter((v): v is string => Boolean(v)));
      let active = 0;
      let completed = 0;
      for (const p of dateFilteredPickups) {
        if (!ids.has(p.assignedCourierId)) continue;
        if (
          p.status === 'assigned' ||
          p.status === 'on_the_way' ||
          p.status === 'arrived' ||
          p.status === 'pending'
        ) {
          active += 1;
        } else if (p.status === 'picked_up') {
          completed += 1;
        }
      }
      return {
        id: c.linkedUid || c.id,
        name: c.displayName,
        active,
        completed,
      };
    });

    return { byStatus, overdueUnassigned, courierLoad };
  }, [dateFilteredPickups, availableCouriers, nowMs]);

  const leftPickups = useMemo(() => {
    const q = (leftSearchApplied || debouncedLeftSearch).trim().toLowerCase();
    return dateFilteredPickups.filter((p) => {
      if (leftScope === 'queue') {
        if (p.status !== 'pending' && p.status !== 'reassigned_needed') return false;
      }
      if (!q) return true;
      return (
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.ticketCode.toLowerCase().includes(q) ||
        (p.district || '').toLowerCase().includes(q) ||
        (p.inputOperatorName || '').toLowerCase().includes(q)
      );
    });
  }, [dateFilteredPickups, leftScope, leftSearchApplied, debouncedLeftSearch]);

  const pagedLeftPickups = useMemo(() => {
    const start = (leftPage - 1) * PAGE_SIZE;
    return leftPickups.slice(start, start + PAGE_SIZE);
  }, [leftPickups, leftPage]);

  const courierTasks = useMemo(() => {
    if (!selectedCourier) return [];
    const targetIds = new Set<string>(
      [selectedCourier.linkedUid, selectedCourier.id].filter((v): v is string => Boolean(v))
    );
    const q = (rightSearchApplied || debouncedRightSearch).trim().toLowerCase();

    return dateFilteredPickups.filter((p) => {
      if (!targetIds.has(p.assignedCourierId)) return false;
      if (rightScope === 'active') {
        if (
          p.status !== 'pending' &&
          p.status !== 'assigned' &&
          p.status !== 'on_the_way' &&
          p.status !== 'arrived'
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.ticketCode.toLowerCase().includes(q) ||
        (p.district || '').toLowerCase().includes(q)
      );
    });
  }, [
    selectedCourier,
    dateFilteredPickups,
    rightScope,
    rightSearchApplied,
    debouncedRightSearch,
  ]);

  const pagedCourierTasks = useMemo(() => {
    const start = (rightPage - 1) * PAGE_SIZE;
    return courierTasks.slice(start, start + PAGE_SIZE);
  }, [courierTasks, rightPage]);

  const promptSelectCourier = () => {
    setFeedback({
      kind: 'error',
      text: 'Pilih nama kurir di kolom kanan ("Select a Courier") terlebih dahulu sebelum melakukan assign.',
    });
    courierSelectRef.current?.focus();
  };

  const handleAssignSingle = async (pickup: PickupRequest) => {
    if (pickup.status !== 'pending' && pickup.status !== 'reassigned_needed') {
      setFeedback({
        kind: 'error',
        text: 'Kembalikan task ini ke Bucket Pickup List terlebih dahulu sebelum menugaskan ke kurir lain.',
      });
      return;
    }
    if (!selectedCourier) {
      promptSelectCourier();
      return;
    }

    const courierKey = selectedCourier.linkedUid || selectedCourier.id;
    setFeedback(null);
    setAssigningId(pickup.id);
    try {
      await reassignPickupCourier(
        currentUser,
        pickup,
        courierKey,
        selectedCourier.displayName
      );
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(pickup.id);
        return next;
      });
      setFeedback({
        kind: 'success',
        text: `Task ${pickup.customerName} (${pickup.ticketCode}) berhasil di-assign ke ${selectedCourier.displayName}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal melakukan assign ke kurir.',
      });
    } finally {
      setAssigningId(null);
    }
  };

  const handleReturnToBucket = async (pickup: PickupRequest) => {
    setFeedback(null);
    setReturningId(pickup.id);
    try {
      await returnPickupToBucket(currentUser, pickup);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(pickup.id);
        return next;
      });
      setFeedback({
        kind: 'success',
        text: `Task ${pickup.customerName} (${pickup.ticketCode}) dikembalikan ke Bucket Pickup List.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengembalikan task ke Bucket Pickup List.',
      });
    } finally {
      setReturningId(null);
    }
  };

  const handleAssignSelectedBulk = async () => {
    setActionsOpen(false);
    if (!selectedCourier) {
      promptSelectCourier();
      return;
    }
    const chosenPickups = leftPickups.filter(
      (p) =>
        selectedIds.has(p.id) &&
        (p.status === 'pending' || p.status === 'reassigned_needed')
    );
    if (chosenPickups.length === 0) {
      setFeedback({
        kind: 'error',
        text: 'Centang minimal 1 task di antrean Bucket Pickup list terlebih dahulu.',
      });
      return;
    }

    setBulkAssigning(true);
    setFeedback(null);
    try {
      const count = await assignPickupsBatch(
        currentUser,
        chosenPickups,
        selectedCourier.linkedUid || selectedCourier.id,
        selectedCourier.displayName
      );
      setSelectedIds(new Set());
      setFeedback({
        kind: 'success',
        text: `${count} task berhasil di-assign ke ${selectedCourier.displayName}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal assign task terpilih.',
      });
    } finally {
      setBulkAssigning(false);
    }
  };

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllUnassigned = () => {
    const ids = leftPickups
      .filter((p) => p.status === 'pending' || p.status === 'reassigned_needed')
      .map((p) => p.id);
    setSelectedIds(new Set(ids));
    setActionsOpen(false);
  };

  const handleCopySingle = useCallback(async (pickup: PickupRequest) => {
    const ok = await copyTextToClipboard(formatPickupCopyText(pickup));
    if (!ok) return;
    setCopiedTaskId(pickup.id);
    window.setTimeout(() => {
      setCopiedTaskId((prev) => (prev === pickup.id ? null : prev));
    }, 2000);
  }, []);

  const handleCopyCourierBatch = async () => {
    if (!selectedCourier || courierTasks.length === 0) return;
    const dateLabel = showAllDates
      ? 'Semua Tanggal'
      : dateFrom === dateTo
        ? dateFrom
        : `${dateFrom} s/d ${dateTo}`;
    const ok = await copyTextToClipboard(
      formatCourierBatchCopyText(selectedCourier.displayName, courierTasks, dateLabel)
    );
    if (!ok) return;
    setCopiedBatch(true);
    window.setTimeout(() => setCopiedBatch(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Date Range + Actions Dropdown */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Dari Tanggal"
              value={dateFrom}
              disabled={showAllDates}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setShowAllDates(false);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tabular-nums text-slate-800 focus:border-[#0F3D4C] focus:outline-none disabled:opacity-50"
            />
            <span className="text-xs text-slate-400">–</span>
            <input
              type="date"
              aria-label="Sampai Tanggal"
              value={dateTo}
              disabled={showAllDates}
              onChange={(e) => {
                setDateTo(e.target.value);
                setShowAllDates(false);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tabular-nums text-slate-800 focus:border-[#0F3D4C] focus:outline-none disabled:opacity-50"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setDateFrom(todayKey);
              setDateTo(todayKey);
              setShowAllDates(false);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              !showAllDates && dateFrom === todayKey && dateTo === todayKey
                ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={() => setShowAllDates((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              showAllDates
                ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Semua Tanggal
          </button>
        </div>

        <div className="relative">
          <button
            type="button"
            disabled={bulkAssigning}
            onClick={() => setActionsOpen((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] transition-colors whitespace-nowrap"
          >
            <span>{bulkAssigning ? 'Memproses...' : 'Actions'}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {actionsOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-30 text-xs">
              <button
                type="button"
                onClick={handleAssignSelectedBulk}
                className="w-full px-4 py-2 text-left font-semibold text-[#0F3D4C] hover:bg-[#E2EDF1]/60 flex items-center justify-between"
              >
                <span>Assign Terpilih ke Kurir</span>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  {selectedIds.size}
                </span>
              </button>
              <button
                type="button"
                onClick={selectAllUnassigned}
                className="w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50"
              >
                Pilih Semua Belum Di-assign
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set());
                  setActionsOpen(false);
                }}
                className="w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50"
              >
                Bersihkan Pilihan
              </button>
              {onOpenCreateOrder && (
                <div className="border-t border-slate-100 mt-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      onOpenCreateOrder();
                    }}
                    className="w-full px-4 py-2 text-left font-semibold text-[#C83232] hover:bg-red-50 flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Input Order Pickup Baru
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-[#C83232]'
          }`}
        >
          {feedback.kind === 'success' ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Summary Cards (computed from already-loaded dateFilteredPickups) */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <button
            type="button"
            onClick={() => setLeftScope('queue')}
            className={`text-left rounded-xl border px-3 py-2.5 transition-colors col-span-2 sm:col-span-2 xl:col-span-2 ${
              summary.overdueUnassigned > 0
                ? 'border-red-300 bg-red-50 hover:bg-red-100/80'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                summary.overdueUnassigned > 0 ? 'text-red-800' : 'text-slate-600'
              }`}
            >
              <Clock
                className={`w-3.5 h-3.5 shrink-0 ${
                  summary.overdueUnassigned > 0 ? 'text-[#C83232]' : 'text-slate-400'
                }`}
              />
              <span>Belum Di-assign &gt; {UNASSIGNED_ALERT_MINUTES} menit</span>
            </div>
            <div
              className={`mt-1 text-xl font-extrabold font-mono tabular-nums ${
                summary.overdueUnassigned > 0 ? 'text-[#C83232]' : 'text-slate-900'
              }`}
            >
              {summary.overdueUnassigned}
            </div>
          </button>

          {SUMMARY_STATUS_ORDER.map((status) => {
            const meta = STATUS_META[status];
            const visual = STATUS_VISUAL[status];
            const Icon = visual.icon;
            return (
              <div
                key={status}
                className={`rounded-xl border px-3 py-2.5 ${visual.badgeClass}`}
              >
                <div className="flex items-center gap-1 text-[10px] font-semibold leading-tight">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{meta.label}</span>
                </div>
                <div className="mt-1 text-lg font-extrabold font-mono tabular-nums">
                  {summary.byStatus[status]}
                </div>
              </div>
            );
          })}
        </div>

        {summary.courierLoad.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-600 mr-1">
              Beban Task per Kurir:
            </span>
            {summary.courierLoad.map((c) => {
              const isSelected = selectedCourierId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCourierId(c.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition-colors ${
                    isSelected
                      ? 'border-[#0F3D4C] bg-[#0F3D4C] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-semibold truncate max-w-[140px]">{c.name}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      isSelected ? 'text-slate-200' : 'text-slate-500'
                    }`}
                  >
                    {c.active} aktif · {c.completed} selesai
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Split 2-Column Dispatch Board */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* LEFT COLUMN: Pickup list */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col min-h-[540px]">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#0F3D4C] tabular-nums">
                Pickup list ({leftPickups.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setLeftScope('all')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    leftScope === 'all' ? 'bg-white text-[#0F3D4C] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Semua Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setLeftScope('queue')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                    leftScope === 'queue'
                      ? 'bg-white text-[#0F3D4C] shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Belum Di-assign
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLeftSearchApplied(leftSearchInput);
              }}
              className="flex items-stretch"
            >
              <input
                type="text"
                data-shortcut-search="true"
                value={leftSearchInput}
                onChange={(e) => {
                  setLeftSearchInput(e.target.value);
                  if (e.target.value === '') setLeftSearchApplied('');
                }}
                placeholder="Cari nama pengirim, alamat, atau tiket... (/)"
                className="flex-1 min-w-0 rounded-l-lg border border-r-0 border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F3D4C] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-r-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                Search
              </button>
            </form>
          </div>

          <div className="flex-1 mt-3 overflow-y-auto max-h-[540px]">
            {leftPickups.length === 0 ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center text-slate-400 px-6">
                <Inbox className="w-12 h-12 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-500">
                  Belum ada data pickup pada rentang tanggal ini
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="divide-y divide-slate-200">
                  {pagedLeftPickups.map((p) => {
                    const isInBucket = p.status === 'pending' || p.status === 'reassigned_needed';
                    const alreadySameCourier =
                      selectedCourier !== null &&
                      ((Boolean(selectedCourier.linkedUid) &&
                        p.assignedCourierId === selectedCourier.linkedUid) ||
                        p.assignedCourierId === selectedCourier.id);

                    return (
                      <BucketPickupRow
                        key={p.id}
                        pickup={p}
                        isChecked={isInBucket && selectedIds.has(p.id)}
                        isCopied={copiedTaskId === p.id}
                        hasSelectedCourier={selectedCourier !== null}
                        alreadySameCourier={alreadySameCourier}
                        isAssigning={assigningId === p.id}
                        isReturning={returningId === p.id}
                        onToggleSelect={toggleSelect}
                        onSelectPickup={onSelectPickup}
                        onCopy={handleCopySingle}
                        onAssign={handleAssignSingle}
                        onReturn={handleReturnToBucket}
                      />
                    );
                  })}
                </div>
                <PaginationBar
                  currentPage={leftPage}
                  pageSize={PAGE_SIZE}
                  totalItems={leftPickups.length}
                  onPageChange={setLeftPage}
                  hasMoreServer={hasMorePickups}
                  onLoadMoreServer={onLoadMorePickups}
                  itemLabel="task"
                />
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Courier + Active Tasks Today */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col min-h-[540px]">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#0F3D4C] tabular-nums">
                Courier ({courierTasks.length})
              </h2>
              {selectedCourier && courierTasks.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyCourierBatch}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition-colors ${
                    copiedBatch
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {copiedBatch ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedBatch ? 'Daftar Tersalin' : 'Salin Semua'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px] w-fit">
              <button
                type="button"
                onClick={() => setRightScope('active')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  rightScope === 'active'
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Task Aktif
              </button>
              <button
                type="button"
                onClick={() => setRightScope('all')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                  rightScope === 'all'
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Semua Status
              </button>
            </div>

            <select
              ref={courierSelectRef}
              value={selectedCourierId}
              onChange={(e) => {
                setSelectedCourierId(e.target.value);
                if (feedback?.kind === 'error') setFeedback(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
            >
              <option value="">Select a Courier (Pilih Kurir / Rider / Driver)</option>
              {availableCouriers.map((c) => {
                const cId = c.linkedUid || c.id;
                const activeOnDate = dateFilteredPickups.filter(
                  (p) =>
                    (p.assignedCourierId === cId || p.assignedCourierId === c.id) &&
                    (p.status === 'pending' ||
                      p.status === 'assigned' ||
                      p.status === 'on_the_way' ||
                      p.status === 'arrived')
                ).length;
                return (
                  <option key={c.id} value={cId}>
                    {c.displayName} · {ROLE_LABELS[c.role]} ({activeOnDate} task aktif)
                  </option>
                );
              })}
            </select>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setRightSearchApplied(rightSearchInput);
              }}
              className="flex items-stretch"
            >
              <input
                type="text"
                value={rightSearchInput}
                onChange={(e) => {
                  setRightSearchInput(e.target.value);
                  if (e.target.value === '') setRightSearchApplied('');
                }}
                placeholder="Cari tugas kurir terpilih..."
                className="flex-1 min-w-0 rounded-l-lg border border-r-0 border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F3D4C] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-r-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                Search
              </button>
            </form>
          </div>

          <div className="flex-1 mt-3 overflow-y-auto max-h-[540px]">
            {!selectedCourier ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center text-slate-400 px-6">
                <UserCheck className="w-12 h-12 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-500">
                  Pilih nama kurir pada "Select a Courier" untuk melihat daftar task aktif hari ini
                </p>
              </div>
            ) : courierTasks.length === 0 ? (
              <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center text-slate-400 px-6">
                <Inbox className="w-12 h-12 text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-500">
                  Belum ada task aktif untuk {selectedCourier.displayName} pada tanggal ini
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="divide-y divide-slate-200">
                  {pagedCourierTasks.map((p) => (
                    <CourierTaskRow
                      key={p.id}
                      pickup={p}
                      isCopied={copiedTaskId === p.id}
                      isReturning={returningId === p.id}
                      onSelectPickup={onSelectPickup}
                      onCopy={handleCopySingle}
                      onReturn={handleReturnToBucket}
                    />
                  ))}
                </div>
                <PaginationBar
                  currentPage={rightPage}
                  pageSize={PAGE_SIZE}
                  totalItems={courierTasks.length}
                  onPageChange={setRightPage}
                  hasMoreServer={hasMorePickups}
                  onLoadMoreServer={onLoadMorePickups}
                  itemLabel="tugas kurir"
                />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
