import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Filter,
  Inbox,
  List,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  assignPickupsBatch,
  getTodayDateKey,
  reassignPickupCourier,
} from '../services/firestoreService';
import {
  PickupRequest,
  ROLE_LABELS,
  SALATIGA_DISTRICTS,
  STATUS_META,
  SalatigaDistrict,
  StaffAccount,
  UserProfile,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';

interface PickupListWorkspaceProps {
  currentUser: UserProfile;
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  onSelectPickup: (pickup: PickupRequest) => void;
  onOpenCreateOrder?: () => void;
}

export const PickupListWorkspace: React.FC<PickupListWorkspaceProps> = ({
  currentUser,
  pickups,
  couriers,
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
  const [leftFilterOpen, setLeftFilterOpen] = useState(false);
  const [leftScope, setLeftScope] = useState<'queue' | 'all'>('all');
  const [leftDistrict, setLeftDistrict] = useState<'all' | SalatigaDistrict>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Right Panel: Courier Active Tasks states
  const [selectedCourierId, setSelectedCourierId] = useState<string>('');
  const [rightSearchInput, setRightSearchInput] = useState('');
  const [rightSearchApplied, setRightSearchApplied] = useState('');
  const [rightFilterOpen, setRightFilterOpen] = useState(false);
  const [rightScope, setRightScope] = useState<'active' | 'all'>('active');

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [bulkAssigning, setBulkAssigning] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const courierSelectRef = useRef<HTMLSelectElement | null>(null);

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

  const leftPickups = useMemo(() => {
    const q = (leftSearchApplied || leftSearchInput).trim().toLowerCase();
    return dateFilteredPickups.filter((p) => {
      if (leftScope === 'queue') {
        if (p.status !== 'pending' && p.status !== 'reassigned_needed') return false;
      }
      if (leftDistrict !== 'all' && p.district !== leftDistrict) return false;
      if (!q) return true;
      return (
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.ticketCode.toLowerCase().includes(q) ||
        p.district.toLowerCase().includes(q) ||
        (p.inputOperatorName || '').toLowerCase().includes(q)
      );
    });
  }, [dateFilteredPickups, leftScope, leftDistrict, leftSearchApplied, leftSearchInput]);

  const courierTasks = useMemo(() => {
    if (!selectedCourier) return [];
    const targetIds = new Set<string>(
      [selectedCourier.linkedUid, selectedCourier.id].filter((v): v is string => Boolean(v))
    );
    const q = (rightSearchApplied || rightSearchInput).trim().toLowerCase();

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
        p.district.toLowerCase().includes(q)
      );
    });
  }, [
    selectedCourier,
    dateFilteredPickups,
    rightScope,
    rightSearchApplied,
    rightSearchInput,
  ]);

  const promptSelectCourier = () => {
    setFeedback({
      kind: 'error',
      text: 'Pilih nama kurir di kolom kanan ("Select a Courier") terlebih dahulu sebelum melakukan assign.',
    });
    courierSelectRef.current?.focus();
  };

  const handleAssignSingle = async (pickup: PickupRequest) => {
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

  const handleAssignSelectedBulk = async () => {
    setActionsOpen(false);
    if (!selectedCourier) {
      promptSelectCourier();
      return;
    }
    const chosenPickups = leftPickups.filter((p) => selectedIds.has(p.id));
    if (chosenPickups.length === 0) {
      setFeedback({
        kind: 'error',
        text: 'Centang minimal 1 task di kolom Pickup list terlebih dahulu.',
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

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllUnassigned = () => {
    const ids = leftPickups
      .filter((p) => p.status === 'pending' || p.status === 'reassigned_needed')
      .map((p) => p.id);
    setSelectedIds(new Set(ids));
    setActionsOpen(false);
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

      {/* Split 2-Column Dispatch Board */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* LEFT COLUMN: Pickup list */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col min-h-[540px]">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#0F3D4C] tabular-nums">
                Pickup list ({leftPickups.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title="Filter antrean pickup"
                  onClick={() => setLeftFilterOpen((v) => !v)}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    leftFilterOpen || leftScope !== 'all' || leftDistrict !== 'all'
                      ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                      : 'border-transparent text-[#0F3D4C] hover:bg-slate-100'
                  }`}
                >
                  <Filter className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Tampilkan hanya yang belum di-assign / semua masuk"
                  onClick={() => setLeftScope((s) => (s === 'all' ? 'queue' : 'all'))}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    leftScope === 'queue'
                      ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                      : 'border-transparent text-[#0F3D4C] hover:bg-slate-100'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {leftFilterOpen && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLeftScope('all')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      leftScope === 'all' ? 'bg-white text-[#0F3D4C] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Semua Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftScope('queue')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      leftScope === 'queue'
                        ? 'bg-white text-[#0F3D4C] shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Belum Di-assign
                  </button>
                </div>

                <select
                  value={leftDistrict}
                  onChange={(e) => setLeftDistrict(e.target.value as 'all' | SalatigaDistrict)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700"
                >
                  <option value="all">Semua Kecamatan</option>
                  {(Object.keys(SALATIGA_DISTRICTS) as SalatigaDistrict[]).map((d) => (
                    <option key={d} value={d}>
                      Kec. {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLeftSearchApplied(leftSearchInput);
              }}
              className="flex items-stretch"
            >
              <input
                type="text"
                value={leftSearchInput}
                onChange={(e) => {
                  setLeftSearchInput(e.target.value);
                  setLeftSearchApplied(e.target.value);
                }}
                placeholder="Cari nama pengirim, alamat, atau tiket..."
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
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {leftPickups.map((p) => {
                  const meta = STATUS_META[p.status];
                  const isAssignable = p.status !== 'picked_up' && p.status !== 'failed';
                  const isChecked = selectedIds.has(p.id);
                  const alreadySameCourier =
                    selectedCourier !== null &&
                    ((Boolean(selectedCourier.linkedUid) &&
                      p.assignedCourierId === selectedCourier.linkedUid) ||
                      p.assignedCourierId === selectedCourier.id);

                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 flex items-start gap-3 transition-colors ${
                        isChecked ? 'bg-[#E2EDF1]/50' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      {isAssignable ? (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelect(p.id)}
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
                          <span className="font-mono font-bold text-[#0F3D4C] tabular-nums">
                            {p.ticketCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{p.packageCount} koli</span>
                        </div>

                        <div className="text-sm font-bold text-slate-900 group-hover:text-[#0F3D4C] group-hover:underline mt-0.5 truncate">
                          {p.customerName}
                        </div>
                        <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                          {p.address} (Kec. {p.district})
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

                      {isAssignable && (
                        <button
                          type="button"
                          disabled={assigningId === p.id || alreadySameCourier}
                          onClick={() => handleAssignSingle(p)}
                          className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                            alreadySameCourier
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                              : selectedCourier
                                ? 'bg-[#C83232] text-white hover:bg-[#A82424]'
                                : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {assigningId === p.id
                            ? 'Menugaskan...'
                            : alreadySameCourier
                              ? 'Sudah di Kurir Ini'
                              : p.assignedCourierId
                                ? 'Alihkan'
                                : 'Assign'}
                        </button>
                      )}
                    </div>
                  );
                })}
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
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title="Filter status tugas kurir"
                  onClick={() => setRightFilterOpen((v) => !v)}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    rightFilterOpen || rightScope !== 'active'
                      ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                      : 'border-transparent text-[#0F3D4C] hover:bg-slate-100'
                  }`}
                >
                  <Filter className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Tampilkan aktif / semua status hari ini"
                  onClick={() => setRightScope((s) => (s === 'active' ? 'all' : 'active'))}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    rightScope === 'all'
                      ? 'border-[#0F3D4C] bg-[#E2EDF1] text-[#0F3D4C]'
                      : 'border-transparent text-[#0F3D4C] hover:bg-slate-100'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {rightFilterOpen && (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px] w-fit">
                <button
                  type="button"
                  onClick={() => setRightScope('active')}
                  className={`px-2.5 py-1 rounded-md font-semibold ${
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
                  className={`px-2.5 py-1 rounded-md font-semibold ${
                    rightScope === 'all'
                      ? 'bg-white text-[#0F3D4C] shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Semua Status
                </button>
              </div>
            )}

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
                  setRightSearchApplied(e.target.value);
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
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {courierTasks.map((p) => {
                  const meta = STATUS_META[p.status];
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectPickup(p)}
                      className="w-full p-3.5 text-left bg-white hover:bg-[#E2EDF1]/35 transition-colors block"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono font-bold text-[#0F3D4C] tabular-nums">
                          {p.ticketCode}
                        </span>
                        <span className={`font-bold ${meta.textClass}`}>{meta.label}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                        {p.customerName}
                      </div>
                      <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                        {p.address} (Kec. {p.district})
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 tabular-nums flex flex-wrap gap-x-2">
                        <span>
                          {p.packageCount} koli · {p.estimatedWeightKg} kg
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Input: {formatInputOperatorLabel(p.inputOperatorName)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
