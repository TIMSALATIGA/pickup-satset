import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCopy,
  Clock3,
  History,
  MessageSquarePlus,
  MessageSquareWarning,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  addComplaintFollowUp,
  createComplaintTicket,
  deleteComplaintTicket,
  getTodayDateKey,
  mapComplaintFollowUp,
  reopenComplaintTicket,
} from '../services/firestoreService';
import {
  COMPLAINT_CATEGORY_LABELS,
  COMPLAINT_CHANNEL_LABELS,
  COMPLAINT_PRIORITY_META,
  COMPLAINT_STATUS_META,
  ComplaintCategory,
  ComplaintChannel,
  ComplaintFollowUp,
  ComplaintFollowUpChannel,
  ComplaintPriority,
  ComplaintStatus,
  ComplaintTicket,
  FIELD_LIMITS,
  FOLLOWUP_ACTION_LABELS,
  FOLLOWUP_CHANNEL_LABELS,
  FOLLOWUP_QUICK_TEMPLATES,
  ROLE_LABELS,
  SavedCustomer,
  StaffAccount,
  UserProfile,
  canDeleteComplaints,
  canReopenClosedComplaints,
  isFieldAgentRole,
} from '../types';

interface ComplaintsWorkspaceProps {
  currentUser: UserProfile;
  complaints: ComplaintTicket[];
  staffAccounts: StaffAccount[];
  savedCustomers: SavedCustomer[];
  onNotify: (msg: string) => void;
}

type ComplaintStatusFilter = 'all' | 'active' | 'due_today_or_overdue' | ComplaintStatus;
type ComplaintDueFilter = 'all' | 'overdue' | 'due_today' | 'due_or_overdue' | 'unscheduled';
type ComplaintSortOption = 'urgency_due' | 'newest' | 'oldest' | 'priority_desc' | 'followups_desc';

function formatDateTime(d: Date | null): string {
  if (!d) return 'Baru saja';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDueStatusInfo(
  nextFollowUpDate: string | undefined,
  status: ComplaintStatus,
  todayKey: string
): { state: 'none' | 'overdue' | 'today' | 'upcoming'; label: string; textClass: string } {
  if (status === 'resolved' || status === 'closed') {
    return { state: 'none', label: 'Selesai', textClass: 'text-slate-400' };
  }
  const clean = (nextFollowUpDate || '').trim();
  if (!clean) {
    return { state: 'none', label: 'Belum dijadwalkan', textClass: 'text-slate-400' };
  }
  if (clean < todayKey) {
    const todayMs = new Date(`${todayKey}T00:00:00`).getTime();
    const dueMs = new Date(`${clean}T00:00:00`).getTime();
    const diffDays = Math.max(1, Math.round((todayMs - dueMs) / (1000 * 60 * 60 * 24)));
    return {
      state: 'overdue',
      label: `Terlambat ${diffDays} hari (${clean})`,
      textClass: 'text-[#C83232] font-bold',
    };
  }
  if (clean === todayKey) {
    return {
      state: 'today',
      label: `Jadwal Hari Ini (${clean})`,
      textClass: 'text-amber-700 font-bold',
    };
  }
  return {
    state: 'upcoming',
    label: clean,
    textClass: 'text-slate-700 font-medium',
  };
}

function buildWhatsappFollowUpTemplate(complaint: ComplaintTicket): string {
  const statusLabel = COMPLAINT_STATUS_META[complaint.status].label;
  const lines = [
    `*Update Penanganan Komplain JNE Salatiga*`,
    `No. Tiket: *${complaint.ticketCode}*`,
    `Pelanggan: ${complaint.customerName} (${complaint.customerPhone})`,
    ...(complaint.awbNumber ? [`No. Resi: *${complaint.awbNumber}*`] : []),
    ...(complaint.relatedPickupCode ? [`Ref. Pickup: ${complaint.relatedPickupCode}`] : []),
    `Kategori: ${COMPLAINT_CATEGORY_LABELS[complaint.category]}`,
    `Status Saat Ini: *${statusLabel}*`,
    `Ringkasan: ${complaint.summary}`,
  ];

  if (complaint.resolutionNote && (complaint.status === 'resolved' || complaint.status === 'closed')) {
    lines.push(`Hasil Penyelesaian: ${complaint.resolutionNote}`);
  } else if (complaint.lastFollowUpNote) {
    lines.push(`Update Terakhir: ${complaint.lastFollowUpNote}`);
  }

  if (
    complaint.nextFollowUpDate &&
    complaint.status !== 'resolved' &&
    complaint.status !== 'closed'
  ) {
    lines.push(`Target Follow Up Berikutnya: ${complaint.nextFollowUpDate}`);
  }

  lines.push('', 'Terima kasih telah menghubungi Layanan Pelanggan JNE Cabang Salatiga.');
  return lines.join('\n');
}

export const ComplaintsWorkspace: React.FC<ComplaintsWorkspaceProps> = ({
  currentUser,
  complaints,
  staffAccounts,
  savedCustomers,
  onNotify,
}) => {
  const todayKey = getTodayDateKey();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ComplaintStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ComplaintCategory>('all');
  const [dueFilter, setDueFilter] = useState<ComplaintDueFilter>('all');
  const [sortBy, setSortBy] = useState<ComplaintSortOption>('urgency_due');

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);
  const [awbNumber, setAwbNumber] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('paket_terlambat');
  const [priority, setPriority] = useState<ComplaintPriority>('normal');
  const [sourceChannel, setSourceChannel] = useState<ComplaintChannel>('whatsapp');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [picUid, setPicUid] = useState(currentUser.uid);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Detail & Follow-up Modal state
  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [followups, setFollowups] = useState<ComplaintFollowUp[]>([]);
  const [loadingFollowups, setLoadingFollowups] = useState(false);

  const [fuStatus, setFuStatus] = useState<ComplaintStatus>('in_progress');
  const [fuPriority, setFuPriority] = useState<ComplaintPriority>('normal');
  const [fuChannel, setFuChannel] = useState<ComplaintFollowUpChannel>('whatsapp');
  const [fuNote, setFuNote] = useState('');
  const [fuNextDate, setFuNextDate] = useState(todayKey);
  const [fuPicUid, setFuPicUid] = useState('');
  const [fuAwbNumber, setFuAwbNumber] = useState('');
  const [fuPickupCode, setFuPickupCode] = useState('');
  const [fuResolutionNote, setFuResolutionNote] = useState('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState('');

  // Reopen & Delete states inside Detail Modal
  const [reopenReason, setReopenReason] = useState('');
  const [reopeningTicket, setReopeningTicket] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingTicket, setDeletingTicket] = useState(false);

  const officeStaffOptions = useMemo(() => {
    const map = new Map<string, { uid: string; label: string }>();
    map.set(currentUser.uid, {
      uid: currentUser.uid,
      label: `${currentUser.displayName} (${ROLE_LABELS[currentUser.role]})`,
    });
    for (const s of staffAccounts) {
      if (!s.isActive || isFieldAgentRole(s.role)) continue;
      const targetUid = (s.linkedUid || s.id).trim();
      if (!targetUid) continue;
      if (!map.has(targetUid)) {
        map.set(targetUid, {
          uid: targetUid,
          label: `${s.displayName} (${ROLE_LABELS[s.role]})`,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [currentUser, staffAccounts]);

  const activeDetail = useMemo(() => {
    if (!detailTargetId) return null;
    return complaints.find((c) => c.id === detailTargetId) ?? null;
  }, [detailTargetId, complaints]);

  // Real-time follow-up chronology listener for the active detail modal
  useEffect(() => {
    if (!detailTargetId) {
      setFollowups([]);
      return;
    }

    setLoadingFollowups(true);
    const q = query(
      collection(db, 'complaints', detailTargetId, 'followups'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setFollowups(snap.docs.map((d) => mapComplaintFollowUp(d.id, d.data())));
        setLoadingFollowups(false);
      },
      (err) => {
        setLoadingFollowups(false);
        handleFirestoreError(err, OperationType.LIST, `complaints/${detailTargetId}/followups`);
      }
    );
    return unsub;
  }, [detailTargetId]);

  // Sync follow-up form defaults whenever switching to a different complaint
  useEffect(() => {
    if (!activeDetail) return;
    setFuStatus(activeDetail.status === 'open' ? 'in_progress' : activeDetail.status);
    setFuPriority(activeDetail.priority);
    setFuChannel('whatsapp');
    setFuNote('');
    setFuNextDate(activeDetail.nextFollowUpDate || todayKey);
    setFuPicUid(activeDetail.picUid || currentUser.uid);
    setFuAwbNumber(activeDetail.awbNumber || '');
    setFuPickupCode(activeDetail.relatedPickupCode || '');
    setFuResolutionNote(activeDetail.resolutionNote || '');
    setFollowUpError('');
    setReopenReason('');
    setConfirmDeleteOpen(false);
  }, [activeDetail?.id, currentUser.uid, todayKey]);

  const kpiStats = useMemo(() => {
    let activeCount = 0;
    let dueCount = 0;
    let overdueCount = 0;
    let escalatedOrUrgentCount = 0;
    let doneCount = 0;

    for (const c of complaints) {
      const isDone = c.status === 'resolved' || c.status === 'closed';
      if (isDone) {
        doneCount++;
        continue;
      }
      activeCount++;
      if (c.nextFollowUpDate && c.nextFollowUpDate <= todayKey) {
        dueCount++;
        if (c.nextFollowUpDate < todayKey) {
          overdueCount++;
        }
      }
      if (c.status === 'escalated' || c.priority === 'urgent') {
        escalatedOrUrgentCount++;
      }
    }

    return {
      activeCount,
      dueCount,
      overdueCount,
      escalatedOrUrgentCount,
      doneCount,
    };
  }, [complaints, todayKey]);

  const customerSuggestions = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return savedCustomers
      .filter(
        (c) =>
          c.customerName.toLowerCase().includes(q) ||
          c.customerPhone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [customerName, savedCustomers]);

  const filteredComplaints = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const priorityRank: Record<ComplaintPriority, number> = {
      urgent: 3,
      high: 2,
      normal: 1,
    };

    const list = complaints.filter((c) => {
      const isDone = c.status === 'resolved' || c.status === 'closed';

      if (statusFilter === 'active' && isDone) return false;
      if (
        statusFilter === 'due_today_or_overdue' &&
        (isDone || !c.nextFollowUpDate || c.nextFollowUpDate > todayKey)
      ) {
        return false;
      }
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'active' &&
        statusFilter !== 'due_today_or_overdue' &&
        c.status !== statusFilter
      ) {
        return false;
      }

      if (categoryFilter !== 'all' && c.category !== categoryFilter) {
        return false;
      }

      if (dueFilter === 'overdue') {
        if (isDone || !c.nextFollowUpDate || c.nextFollowUpDate >= todayKey) return false;
      } else if (dueFilter === 'due_today') {
        if (isDone || c.nextFollowUpDate !== todayKey) return false;
      } else if (dueFilter === 'due_or_overdue') {
        if (isDone || !c.nextFollowUpDate || c.nextFollowUpDate > todayKey) return false;
      } else if (dueFilter === 'unscheduled') {
        if (isDone || Boolean(c.nextFollowUpDate)) return false;
      }

      if (q) {
        const hay = [
          c.ticketCode,
          c.customerName,
          c.customerPhone,
          c.awbNumber || '',
          c.relatedPickupCode || '',
          c.summary,
          c.picName || '',
          c.lastFollowUpNote || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'newest') {
        return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
      }
      if (sortBy === 'oldest') {
        return (a.createdAt?.getTime() || 0) - (b.createdAt?.getTime() || 0);
      }
      if (sortBy === 'priority_desc') {
        const diff = priorityRank[b.priority] - priorityRank[a.priority];
        if (diff !== 0) return diff;
        return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
      }
      if (sortBy === 'followups_desc') {
        if (b.followUpCount !== a.followUpCount) return b.followUpCount - a.followUpCount;
        return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
      }

      // Default: urgency_due (active before done -> overdue/today first -> higher priority -> updated desc)
      const aDone = a.status === 'resolved' || a.status === 'closed';
      const bDone = b.status === 'resolved' || b.status === 'closed';
      if (aDone !== bDone) return aDone ? 1 : -1;

      const aDueScore = !a.nextFollowUpDate
        ? 3
        : a.nextFollowUpDate < todayKey
          ? 0
          : a.nextFollowUpDate === todayKey
            ? 1
            : 2;
      const bDueScore = !b.nextFollowUpDate
        ? 3
        : b.nextFollowUpDate < todayKey
          ? 0
          : b.nextFollowUpDate === todayKey
            ? 1
            : 2;
      if (aDueScore !== bDueScore) return aDueScore - bDueScore;

      const pDiff = priorityRank[b.priority] - priorityRank[a.priority];
      if (pDiff !== 0) return pDiff;

      return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
    });

    return sorted;
  }, [complaints, searchTerm, statusFilter, categoryFilter, dueFilter, sortBy, todayKey]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    dueFilter !== 'all' ||
    sortBy !== 'urgency_due';

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setDueFilter('all');
    setSortBy('urgency_due');
  };

  const resetCreateForm = () => {
    setCustomerName('');
    setCustomerPhone('');
    setAwbNumber('');
    setCategory('paket_terlambat');
    setPriority('normal');
    setSourceChannel('whatsapp');
    setSummary('');
    setDescription('');
    setPicUid(currentUser.uid);
    setCreateError('');
    setShowCustomerSuggestions(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateError('');
    setCreating(true);

    const selectedPic = officeStaffOptions.find((o) => o.uid === picUid);
    const picNameOnly = selectedPic ? selectedPic.label.replace(/\s*\([^)]+\)\s*$/, '') : '';

    try {
      const res = await createComplaintTicket(currentUser, {
        customerName,
        customerPhone,
        awbNumber,
        category,
        priority,
        sourceChannel,
        summary,
        description,
        picUid,
        picName: picNameOnly,
      });
      setCreateOpen(false);
      resetCreateForm();
      setDetailTargetId(res.complaintId);
      onNotify(`Tiket komplain ${res.ticketCode} berhasil dibuat.`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Gagal membuat tiket komplain.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyWhatsapp = async (complaint: ComplaintTicket) => {
    const text = buildWhatsappFollowUpTemplate(complaint);
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Format update WhatsApp untuk ${complaint.ticketCode} disalin ke clipboard.`);
    } catch {
      onNotify('Tidak dapat mengakses clipboard browser. Silakan salin manual.');
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail || savingFollowUp) return;
    setFollowUpError('');
    setSavingFollowUp(true);

    const selectedPic = officeStaffOptions.find((o) => o.uid === fuPicUid);
    const picNameOnly = selectedPic ? selectedPic.label.replace(/\s*\([^)]+\)\s*$/, '') : '';

    try {
      await addComplaintFollowUp(currentUser, activeDetail, {
        status: fuStatus,
        priority: fuPriority,
        channel: fuChannel,
        note: fuNote,
        nextFollowUpDate: fuNextDate,
        picUid: fuPicUid,
        picName: picNameOnly,
        awbNumber: fuAwbNumber,
        relatedPickupCode: fuPickupCode,
        resolutionNote: fuResolutionNote,
      });
      setFuNote('');
      onNotify(
        `Follow up untuk ${activeDetail.ticketCode} tersimpan (${COMPLAINT_STATUS_META[fuStatus].label}).`
      );
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Gagal menyimpan follow up.');
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleReopenTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail || reopeningTicket) return;
    setFollowUpError('');
    setReopeningTicket(true);

    try {
      await reopenComplaintTicket(currentUser, activeDetail, reopenReason);
      setReopenReason('');
      onNotify(`Tiket ${activeDetail.ticketCode} dibuka ulang untuk follow up lanjutan.`);
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Gagal membuka ulang tiket.');
    } finally {
      setReopeningTicket(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeDetail || deletingTicket) return;
    setFollowUpError('');
    setDeletingTicket(true);
    const code = activeDetail.ticketCode;

    try {
      await deleteComplaintTicket(currentUser, activeDetail.id);
      setDetailTargetId(null);
      setConfirmDeleteOpen(false);
      onNotify(`Tiket komplain ${code} berhasil dihapus.`);
    } catch (err) {
      setFollowUpError(err instanceof Error ? err.message : 'Gagal menghapus tiket komplain.');
    } finally {
      setDeletingTicket(false);
    }
  };

  const isTerminalActive =
    activeDetail?.status === 'resolved' || activeDetail?.status === 'closed';
  const isClosedActive = activeDetail?.status === 'closed';
  const canReopen = canReopenClosedComplaints(currentUser.role);
  const canDelete = canDeleteComplaints(currentUser.role);

  return (
    <div className="space-y-6">
      {/* Header & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#0F3D4C] tracking-tight">
            Tiket Komplain &amp; Follow Up CS
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Kelola aduan pelanggan, jadwal follow up harian, PIC penanganan, dan kronologi penyelesaian.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCreateForm();
            setCreateOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C83232] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A82424] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Buat Tiket Komplain
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#0F3D4C]/40 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span>Kasus Aktif</span>
            <MessageSquareWarning className="w-4 h-4 text-[#0F3D4C]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#0F3D4C] tabular-nums">
            {kpiStats.activeCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Terbuka, diproses, atau menunggu info
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setDueFilter('due_or_overdue');
          }}
          className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span>Jatuh Tempo Follow Up</span>
            <CalendarClock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-700 tabular-nums">
            {kpiStats.dueCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {kpiStats.overdueCount > 0 ? (
              <span className="text-[#C83232] font-semibold">
                {kpiStats.overdueCount} lewat jadwal
              </span>
            ) : (
              'Jadwal hari ini & tertunda'
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('escalated')}
          className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-[#C83232]/40 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span>Eskalasi / Urgent</span>
            <Clock3 className="w-4 h-4 text-[#C83232]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-[#C83232] tabular-nums">
            {kpiStats.escalatedOrUrgentCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Butuh atensi hub / prioritas kritis
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('resolved')}
          className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-emerald-400 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
            <span>Selesai / Ditutup</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {kpiStats.doneCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Sudah terselesaikan dengan catatan solusi
          </div>
        </button>
      </div>

      {/* Filter & Search Bar + Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/70">
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari no. tiket (CMP-...), nama/WA pelanggan, no. resi, atau PIC..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ComplaintStatusFilter)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="all">Semua Status ({complaints.length})</option>
                <option value="active">Hanya Kasus Aktif ({kpiStats.activeCount})</option>
                <option value="open">Tiket Baru</option>
                <option value="in_progress">Diproses / Cek Tim</option>
                <option value="waiting_customer">Menunggu Info Pelanggan</option>
                <option value="escalated">Eskalasi Hub / Pusat</option>
                <option value="resolved">Selesai (Perlu Konfirmasi)</option>
                <option value="closed">Ditutup</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'all' | ComplaintCategory)
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="all">Semua Kategori</option>
                {(Object.keys(COMPLAINT_CATEGORY_LABELS) as ComplaintCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {COMPLAINT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>

              <select
                value={dueFilter}
                onChange={(e) => setDueFilter(e.target.value as ComplaintDueFilter)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="all">Semua Jadwal Follow Up</option>
                <option value="due_or_overdue">Hari Ini &amp; Lewat Jadwal</option>
                <option value="overdue">Lewat Jadwal (Overdue)</option>
                <option value="due_today">Jadwal Hari Ini</option>
                <option value="unscheduled">Belum Dijadwalkan</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ComplaintSortOption)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="urgency_due">Urutkan: Prioritas &amp; Jadwal</option>
                <option value="newest">Terbaru Dibuat</option>
                <option value="oldest">Terlama Dibuat</option>
                <option value="priority_desc">Tingkat Urgensi</option>
                <option value="followups_desc">Follow Up Terbanyak</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
            <span>
              Menampilkan <strong className="text-slate-800">{filteredComplaints.length}</strong> dari{' '}
              {complaints.length} tiket komplain
            </span>
            <span>Klik baris atau tombol Follow Up untuk melihat kronologi &amp; mencatat progres</span>
          </div>
        </div>

        {filteredComplaints.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              {complaints.length === 0
                ? 'Belum ada tiket komplain yang tercatat'
                : 'Tidak ada tiket komplain yang cocok dengan filter'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {complaints.length === 0
                ? 'Klik tombol Buat Tiket Komplain untuk mulai mencatat aduan pelanggan, menghubungkan no. resi, dan menjadwalkan follow up.'
                : 'Coba ubah filter status, jadwal follow up, atau kata kunci pencarian.'}
            </p>
            {complaints.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  resetCreateForm();
                  setCreateOpen(true);
                }}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A2C37]"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat Tiket Pertama
              </button>
            ) : (
              hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Filter
                </button>
              )
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Tiket &amp; Masalah</th>
                  <th className="py-3 px-4">Pelanggan &amp; Resi</th>
                  <th className="py-3 px-4">Status &amp; Prioritas</th>
                  <th className="py-3 px-4">Jadwal Follow Up &amp; PIC</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredComplaints.map((item) => {
                  const statusMeta = COMPLAINT_STATUS_META[item.status];
                  const prioMeta = COMPLAINT_PRIORITY_META[item.priority];
                  const dueInfo = getDueStatusInfo(item.nextFollowUpDate, item.status, todayKey);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setDetailTargetId(item.id)}
                      className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#0F3D4C] tabular-nums">
                          <span>{item.ticketCode}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-sans font-medium text-slate-500">
                            {COMPLAINT_CHANNEL_LABELS[item.sourceChannel]}
                          </span>
                        </div>
                        <div className="mt-1 font-bold text-slate-900 line-clamp-2">
                          {item.summary}
                        </div>
                        {item.lastFollowUpNote ? (
                          <div className="mt-1 text-[11px] text-slate-500 line-clamp-1">
                            Update: {item.lastFollowUpNote}
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-slate-400 line-clamp-1">
                            {item.description}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className="font-semibold text-slate-900">{item.customerName}</div>
                        <div className="text-[11px] font-mono text-slate-600 tabular-nums mt-0.5">
                          {item.customerPhone}
                        </div>
                        {(item.awbNumber || item.relatedPickupCode) && (
                          <div className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums space-y-0.5">
                            {item.awbNumber && <div>Resi: {item.awbNumber}</div>}
                            {item.relatedPickupCode && (
                              <div>Pickup: {item.relatedPickupCode}</div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className={`font-bold ${statusMeta.textClass}`}>{statusMeta.label}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                          <span className={`font-semibold ${prioMeta.textClass}`}>
                            {prioMeta.label}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600">
                            {COMPLAINT_CATEGORY_LABELS[item.category]}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                          {item.followUpCount} kali follow up
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top">
                        <div className={`text-[11px] tabular-nums ${dueInfo.textClass}`}>
                          {dueInfo.label}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          PIC: <strong className="text-slate-800">{item.picName || 'Belum ditentukan'}</strong>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          Update: {formatDateTime(item.updatedAt)}
                        </div>
                      </td>

                      <td
                        className="py-3.5 px-4 align-top text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyWhatsapp(item)}
                            title="Salin format WA Follow Up"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            WA
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailTargetId(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F3D4C] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A2C37] whitespace-nowrap shrink-0"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" />
                            Follow Up
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Complaint Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-[#0F3D4C] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-extrabold">Buat Tiket Komplain Pelanggan</h2>
                <p className="text-[11px] text-slate-200 mt-0.5">
                  Catat aduan baru, tautkan nomor resi bila ada, dan tentukan PIC penanganan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Pelanggan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.customerNameMax}
                    value={customerName}
                    onFocus={() => setShowCustomerSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowCustomerSuggestions(false), 180)}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setShowCustomerSuggestions(true);
                    }}
                    placeholder="Ketik nama untuk cari di Buku Pelanggan..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                  {showCustomerSuggestions && customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {customerSuggestions.map((cust) => (
                        <button
                          key={cust.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setCustomerName(cust.customerName);
                            setCustomerPhone(cust.customerPhone);
                            setShowCustomerSuggestions(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 text-xs"
                        >
                          <div className="font-bold text-slate-900">{cust.customerName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {cust.customerPhone} · {cust.usageCount}x pickup
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    No. WhatsApp / HP Pelanggan *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.phoneMax}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0812xxxxxxxx"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor Resi / AWB JNE (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.awbMax}
                  value={awbNumber}
                  onChange={(e) => setAwbNumber(e.target.value)}
                  placeholder="Contoh: 012345678912345"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori Keluhan *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  >
                    {(Object.keys(COMPLAINT_CATEGORY_LABELS) as ComplaintCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {COMPLAINT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Prioritas *
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  >
                    {(Object.keys(COMPLAINT_PRIORITY_META) as ComplaintPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {COMPLAINT_PRIORITY_META[p].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sumber Aduan *
                  </label>
                  <select
                    value={sourceChannel}
                    onChange={(e) => setSourceChannel(e.target.value as ComplaintChannel)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  >
                    {(Object.keys(COMPLAINT_CHANNEL_LABELS) as ComplaintChannel[]).map((ch) => (
                      <option key={ch} value={ch}>
                        {COMPLAINT_CHANNEL_LABELS[ch]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul / Ringkasan Singkat Keluhan *
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.complaintSummaryMax}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Misal: Paket belum bergerak di gateway tujuan sejak 3 hari lalu"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kronologi &amp; Detail Keluhan *
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={FIELD_LIMITS.complaintDescMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tuliskan keluhan lengkap pelanggan, isi paket/nilai bila relevan, dan permintaan tindak lanjut..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIC Penanganan
                </label>
                <select
                  value={picUid}
                  onChange={(e) => setPicUid(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="">Belum Ditentukan</option>
                  {officeStaffOptions.map((opt) => (
                    <option key={opt.uid} value={opt.uid}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {createError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {createError}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {creating ? 'Menyimpan...' : 'Simpan Tiket Komplain'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail & Follow Up Ticketing Modal */}
      {activeDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-5">
          <div className="w-full max-w-4xl max-h-[94vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 bg-[#0F3D4C] text-white flex flex-wrap items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-slate-200 tabular-nums">
                  <span>{activeDetail.ticketCode}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans font-semibold text-white">
                    {COMPLAINT_CATEGORY_LABELS[activeDetail.category]}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans font-normal text-slate-200">
                    {COMPLAINT_CHANNEL_LABELS[activeDetail.sourceChannel]}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-extrabold text-white leading-snug">
                  {activeDetail.summary}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyWhatsapp(activeDetail)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white text-[#0F3D4C] px-3 py-1.5 text-xs font-bold hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  Salin Format WA
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen((v) => !v)}
                    title="Hapus tiket komplain"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-[#C83232] text-white transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailTargetId(null)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {confirmDeleteOpen && canDelete && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="text-xs text-red-900">
                    <strong>Hapus permanen tiket {activeDetail.ticketCode}?</strong>
                    <div className="text-[11px] text-red-700 mt-0.5">
                      Tindakan ini hanya tersedia untuk Control Tower Lead dan tidak dapat dibatalkan.
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={deletingTicket}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={deletingTicket}
                      onClick={handleConfirmDelete}
                      className="rounded-lg bg-[#C83232] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
                    >
                      {deletingTicket ? 'Menghapus...' : 'Ya, Hapus Tiket'}
                    </button>
                  </div>
                </div>
              )}

              {/* Customer & Ticket Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Pelanggan &amp; Referensi
                  </div>
                  <div className="font-bold text-slate-900">{activeDetail.customerName}</div>
                  <div className="font-mono text-slate-700 tabular-nums">
                    {activeDetail.customerPhone}
                  </div>
                  <div className="pt-1 text-[11px] font-mono text-slate-600 tabular-nums space-y-0.5">
                    <div>
                      No. Resi:{' '}
                      <strong className="text-slate-900">
                        {activeDetail.awbNumber || 'Belum diisi'}
                      </strong>
                    </div>
                    {activeDetail.relatedPickupCode && (
                      <div>
                        Tiket Pickup:{' '}
                        <strong className="text-slate-900">{activeDetail.relatedPickupCode}</strong>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Status &amp; Target Follow Up
                  </div>
                  <div className={`text-sm font-extrabold ${COMPLAINT_STATUS_META[activeDetail.status].textClass}`}>
                    {COMPLAINT_STATUS_META[activeDetail.status].label}
                  </div>
                  <div className="text-[11px]">
                    Prioritas:{' '}
                    <strong className={COMPLAINT_PRIORITY_META[activeDetail.priority].textClass}>
                      {COMPLAINT_PRIORITY_META[activeDetail.priority].label}
                    </strong>
                  </div>
                  <div
                    className={`text-[11px] pt-1 tabular-nums ${
                      getDueStatusInfo(activeDetail.nextFollowUpDate, activeDetail.status, todayKey)
                        .textClass
                    }`}
                  >
                    Jadwal Follow Up:{' '}
                    {
                      getDueStatusInfo(activeDetail.nextFollowUpDate, activeDetail.status, todayKey)
                        .label
                    }
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    PIC &amp; Pencatatan
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <UserCheck className="w-3.5 h-3.5 text-[#0F3D4C]" />
                    <span>{activeDetail.picName || 'Belum ditentukan'}</span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Dibuat oleh: {activeDetail.createdByName}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    Dibuat: {formatDateTime(activeDetail.createdAt)}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    Total follow up: {activeDetail.followUpCount} kali
                  </div>
                </div>
              </div>

              {/* Initial Chronology & Resolution */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Kronologi Awal Keluhan
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {activeDetail.description}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isTerminalActive ? 'Ringkasan Solusi / Penyelesaian' : 'Update Follow Up Terakhir'}
                  </div>
                  {isTerminalActive && activeDetail.resolutionNote ? (
                    <>
                      <p className="text-xs font-medium text-emerald-900 leading-relaxed whitespace-pre-wrap">
                        {activeDetail.resolutionNote}
                      </p>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        Diselesaikan: {formatDateTime(activeDetail.resolvedAt)}
                      </div>
                    </>
                  ) : activeDetail.lastFollowUpNote ? (
                    <>
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {activeDetail.lastFollowUpNote}
                      </p>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        Terakhir update: {formatDateTime(activeDetail.lastFollowUpAt)}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      Belum ada catatan follow up lanjutan. Gunakan form di bawah untuk mencatat progres.
                    </p>
                  )}
                </div>
              </div>

              {/* Reopen Panel for Terminal Tickets */}
              {isTerminalActive && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-amber-950">
                        Tiket berstatus {COMPLAINT_STATUS_META[activeDetail.status].label}
                      </div>
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        {isClosedActive
                          ? 'Tiket yang sudah ditutup hanya dapat dibuka ulang oleh Branch Head, Hub & Traffic Admin, atau Control Tower Lead.'
                          : 'CS masih dapat memfinalkan status menjadi Ditutup, atau atasan/admin dapat membuka ulang jika keluhan muncul kembali.'}
                      </p>
                    </div>
                  </div>

                  {canReopen && (
                    <form onSubmit={handleReopenTicket} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.complaintFollowUpMax}
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Tuliskan alasan membuka ulang tiket (misal: pelanggan konfirmasi paket belum tiba)..."
                        className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={reopeningTicket}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {reopeningTicket ? 'Membuka Ulang...' : 'Buka Ulang Tiket'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Add Follow Up Form (hidden when closed) */}
              {!isClosedActive && (
                <form
                  onSubmit={handleSaveFollowUp}
                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold text-[#0F3D4C] uppercase tracking-wider">
                        Tambah Follow Up &amp; Update Progres
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Setiap tindak lanjut tercatat permanen pada kronologi tiket di bawah.
                      </p>
                    </div>
                  </div>

                  {/* Quick-fill templates */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Isi Cepat Catatan Follow Up:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {FOLLOWUP_QUICK_TEMPLATES.map((tpl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setFuNote(tpl)}
                          className="text-left rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0F3D4C] hover:text-[#0F3D4C] transition-colors"
                        >
                          {tpl.length > 52 ? `${tpl.slice(0, 52)}...` : tpl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Status Baru *
                      </label>
                      <select
                        value={fuStatus}
                        onChange={(e) => setFuStatus(e.target.value as ComplaintStatus)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      >
                        {(Object.keys(COMPLAINT_STATUS_META) as ComplaintStatus[])
                          .filter((st) => {
                            if (activeDetail.status === 'resolved' && !canReopen) {
                              return st === 'resolved' || st === 'closed';
                            }
                            return true;
                          })
                          .map((st) => (
                            <option key={st} value={st}>
                              {COMPLAINT_STATUS_META[st].label}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Prioritas
                      </label>
                      <select
                        value={fuPriority}
                        onChange={(e) => setFuPriority(e.target.value as ComplaintPriority)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      >
                        {(Object.keys(COMPLAINT_PRIORITY_META) as ComplaintPriority[]).map((p) => (
                          <option key={p} value={p}>
                            {COMPLAINT_PRIORITY_META[p].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Kanal Follow Up *
                      </label>
                      <select
                        value={fuChannel}
                        onChange={(e) => setFuChannel(e.target.value as ComplaintFollowUpChannel)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      >
                        {(Object.keys(FOLLOWUP_CHANNEL_LABELS) as ComplaintFollowUpChannel[]).map(
                          (ch) => (
                            <option key={ch} value={ch}>
                              {FOLLOWUP_CHANNEL_LABELS[ch]}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Target Follow Up Berikutnya
                      </label>
                      <input
                        type="date"
                        disabled={fuStatus === 'resolved' || fuStatus === 'closed'}
                        value={fuStatus === 'resolved' || fuStatus === 'closed' ? '' : fuNextDate}
                        onChange={(e) => setFuNextDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 focus:border-[#0F3D4C] focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        PIC Penanganan
                      </label>
                      <select
                        value={fuPicUid}
                        onChange={(e) => setFuPicUid(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      >
                        <option value="">Belum Ditentukan</option>
                        {officeStaffOptions.map((opt) => (
                          <option key={opt.uid} value={opt.uid}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        No. Resi / AWB
                      </label>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.awbMax}
                        value={fuAwbNumber}
                        onChange={(e) => setFuAwbNumber(e.target.value)}
                        placeholder="Lengkapi resi bila ada"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Ref. Tiket Pickup
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={fuPickupCode}
                        onChange={(e) => setFuPickupCode(e.target.value)}
                        placeholder="SLG-..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Catatan Follow Up / Hasil Koordinasi *
                    </label>
                    <textarea
                      rows={2}
                      required
                      maxLength={FIELD_LIMITS.complaintFollowUpMax}
                      value={fuNote}
                      onChange={(e) => setFuNote(e.target.value)}
                      placeholder="Tuliskan hasil kontak pelanggan, jawaban kurir/hub, atau langkah lanjutan..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                    />
                  </div>

                  {(fuStatus === 'resolved' || fuStatus === 'closed') && (
                    <div>
                      <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                        Ringkasan Solusi / Penyelesaian Akhir *
                      </label>
                      <textarea
                        rows={2}
                        required
                        maxLength={FIELD_LIMITS.complaintResolutionMax}
                        value={fuResolutionNote}
                        onChange={(e) => setFuResolutionNote(e.target.value)}
                        placeholder="Jelaskan kesepakatan solusi akhir (misal: paket sudah diterima penerima, klaim disetujui, dll)..."
                        className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  )}

                  {followUpError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                      {followUpError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingFollowUp}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      {savingFollowUp ? 'Menyimpan Follow Up...' : 'Simpan Follow Up'}
                    </button>
                  </div>
                </form>
              )}

              {followUpError && isClosedActive && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {followUpError}
                </p>
              )}

              {/* Chronology / Follow Up Timeline */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F3D4C] uppercase tracking-wider">
                  <History className="w-4 h-4" />
                  <span>Kronologi &amp; Riwayat Follow Up ({followups.length})</span>
                </div>

                {loadingFollowups ? (
                  <p className="text-xs text-slate-500">Memuat riwayat follow up...</p>
                ) : followups.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada riwayat follow up tercatat.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                    {followups.map((log) => (
                      <div key={log.id} className="p-3.5 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#0F3D4C]">
                              {FOLLOWUP_ACTION_LABELS[log.action]}
                            </span>
                            {log.channel && (
                              <>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-slate-600">
                                  {FOLLOWUP_CHANNEL_LABELS[log.channel]}
                                </span>
                              </>
                            )}
                            {log.fromStatus && log.toStatus && log.fromStatus !== log.toStatus && (
                              <>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[11px] font-semibold text-slate-700">
                                  {COMPLAINT_STATUS_META[log.fromStatus].label} →{' '}
                                  <span className={COMPLAINT_STATUS_META[log.toStatus].textClass}>
                                    {COMPLAINT_STATUS_META[log.toStatus].label}
                                  </span>
                                </span>
                              </>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {formatDateTime(log.timestamp)}
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {log.note}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>
                            Oleh <strong className="text-slate-700">{log.actorName}</strong> (
                            {ROLE_LABELS[log.actorRole]})
                          </span>
                          {log.nextFollowUpDate && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="tabular-nums text-amber-700 font-medium">
                                Target berikutnya: {log.nextFollowUpDate}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
