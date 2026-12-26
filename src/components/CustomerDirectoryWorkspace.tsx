import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BookUser,
  Edit3,
  Eye,
  EyeOff,
  Filter,
  GitMerge,
  MapPin,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteSavedCustomer,
  mergeSavedCustomers,
  setCustomerDuplicateIgnored,
  updateSavedCustomerDetails,
} from '../services/firestoreService';
import {
  FIELD_LIMITS,
  SALATIGA_CENTER_COORDS,
  SavedCustomer,
  UserProfile,
  canManageCustomerDirectory,
  canMergeCustomerDuplicates,
} from '../types';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { LazySalatigaMap } from './LazySalatigaMap';
import { PaginationBar } from './PaginationBar';

const PAGE_SIZE = 50;

interface CustomerDirectoryWorkspaceProps {
  currentUser: UserProfile;
  savedCustomers: SavedCustomer[];
  hasMoreCustomers?: boolean;
  onLoadMoreCustomers?: () => void;
  onNotify: (message: string) => void;
}

type SortOption =
  | 'most_used'
  | 'least_used'
  | 'newest'
  | 'oldest'
  | 'name_asc'
  | 'name_desc';

type FrequencyFilter = 'all' | 'repeat_5' | 'repeat_3' | 'single';

type DataConditionFilter =
  | 'all'
  | 'possible_duplicates'
  | 'has_notes'
  | 'no_notes'
  | 'default_coords';

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('62')) return digits.slice(2);
  if (digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function normalizeCustomerName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeCustomerAddress(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, ' ');
}

const GENERIC_NAME_STOPWORDS = new Set([
  'toko',
  'warung',
  'kios',
  'depot',
  'lapak',
  'gerai',
  'outlet',
  'shop',
  'store',
  'olshop',
  'ibu',
  'pak',
  'bapak',
  'mas',
  'mbak',
  'kak',
  'om',
  'tante',
  'cv',
  'pt',
  'ud',
  'tb',
  'salatiga',
  'jne',
]);

interface NormalizedCustomerProfile {
  phone: string;
  exactName: string;
  cleanBodyName: string;
  tokens: string[];
  address: string;
  ignoredSet: Set<string>;
}

function buildNormalizedCustomerProfile(c: SavedCustomer): NormalizedCustomerProfile {
  const exactName = normalizeCustomerName(c.customerName);
  const rawWords = exactName
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const distinctiveTokens = rawWords.filter(
    (w) => w.length >= 3 && !GENERIC_NAME_STOPWORDS.has(w)
  );
  const uniqueTokens = Array.from(new Set(distinctiveTokens));
  const cleanBodyName = uniqueTokens.join(' ');

  return {
    phone: normalizePhoneDigits(c.customerPhone),
    exactName,
    cleanBodyName,
    tokens: uniqueTokens,
    address: normalizeCustomerAddress(c.address),
    ignoredSet: new Set(c.ignoredDuplicateIds || []),
  };
}

function detectDuplicateReasons(
  a: NormalizedCustomerProfile,
  b: NormalizedCustomerProfile
): string[] {
  const reasons: string[] = [];

  if (a.phone.length >= 6 && a.phone === b.phone) {
    reasons.push('No. WA sama');
  }

  if (a.exactName.length > 0 && a.exactName === b.exactName) {
    reasons.push('Nama sama');
  } else if (a.cleanBodyName.length >= 4 && b.cleanBodyName.length >= 4) {
    const isSubstring =
      a.cleanBodyName.includes(b.cleanBodyName) || b.cleanBodyName.includes(a.cleanBodyName);
    if (isSubstring) {
      reasons.push('Nama mirip');
    } else if (a.tokens.length > 0 && b.tokens.length > 0) {
      const bTokenSet = new Set(b.tokens);
      const shared = a.tokens.filter((t) => bTokenSet.has(t));
      const minLen = Math.min(a.tokens.length, b.tokens.length);
      const dice = (2 * shared.length) / (a.tokens.length + b.tokens.length);
      const hasStrongSingleMatch =
        shared.length >= 1 &&
        shared.some((t) => t.length >= 4) &&
        minLen <= 2;

      if (shared.length >= 2 || dice >= 0.5 || hasStrongSingleMatch) {
        reasons.push('Nama mirip');
      }
    }
  }

  if (a.address.length >= 12 && a.address === b.address) {
    reasons.push('Alamat sama');
  }

  return reasons;
}

function isDefaultCenterCoords(lat: number, lng: number): boolean {
  return (
    Math.abs(lat - SALATIGA_CENTER_COORDS.lat) < 0.0001 &&
    Math.abs(lng - SALATIGA_CENTER_COORDS.lng) < 0.0001
  );
}

function formatDateTime(d: Date | null): string {
  if (!d) return '—';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface DuplicateSummary {
  hasDuplicatePhone: boolean;
  hasDuplicateName: boolean;
  hasSimilarName: boolean;
  hasDuplicateAddress: boolean;
  isDuplicate: boolean;
}

interface CustomerTableRowProps {
  customer: SavedCustomer;
  dupInfo?: DuplicateSummary;
  onOpenDetail: (customer: SavedCustomer) => void;
  onOpenEdit: (customer: SavedCustomer) => void;
  onRequestDelete: (customer: SavedCustomer) => void;
}

const CustomerTableRow = memo<CustomerTableRowProps>(
  ({ customer: item, dupInfo, onOpenDetail, onOpenEdit, onRequestDelete }) => {
    const duplicateReasons: string[] = [];
    if (dupInfo?.hasDuplicatePhone) duplicateReasons.push('No. WA sama');
    if (dupInfo?.hasDuplicateName) duplicateReasons.push('Nama sama');
    else if (dupInfo?.hasSimilarName) duplicateReasons.push('Nama mirip');
    if (dupInfo?.hasDuplicateAddress) duplicateReasons.push('Alamat sama');

    return (
      <tr className="hover:bg-slate-50/70 align-top">
        <td className="py-3.5 px-4 min-w-[180px]">
          <button
            type="button"
            onClick={() => onOpenDetail(item)}
            className="text-left font-semibold text-[#0F3D4C] hover:underline focus:outline-none"
          >
            {item.customerName}
          </button>
          <div className="font-mono tabular-nums text-slate-600 mt-0.5">
            {item.customerPhone}
          </div>
          {duplicateReasons.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              className="text-left text-[11px] font-medium text-amber-700 hover:underline mt-1 block"
            >
              Indikasi duplikat · {duplicateReasons.join(' · ')}
            </button>
          )}
        </td>
        <td className="py-3.5 px-4 min-w-[260px] max-w-md">
          <div className="text-slate-700 leading-relaxed">{item.address}</div>
          {item.notes && (
            <div className="text-[11px] text-slate-500 mt-1">
              Catatan: {item.notes}
            </div>
          )}
        </td>
        <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
          <div>
            {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
          </div>
          {isDefaultCenterCoords(item.lat, item.lng) && (
            <div className="font-sans text-[11px] text-slate-400 mt-0.5">
              Titik default kota
            </div>
          )}
        </td>
        <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
          <div className="font-semibold text-slate-900 tabular-nums">
            {item.usageCount}x pickup
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {item.lastTicketCode ? (
              <span className="font-mono">{item.lastTicketCode}</span>
            ) : (
              'Manual'
            )}
            <span aria-hidden="true"> · </span>
            <span>{formatDateTime(item.lastPickupAt || item.updatedAt)}</span>
          </div>
        </td>
        <td className="py-3.5 px-4 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F3D4C] hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5" />
              Detail
            </button>
            <button
              type="button"
              onClick={() => onOpenEdit(item)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(item)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#C83232] hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
CustomerTableRow.displayName = 'CustomerTableRow';

export const CustomerDirectoryWorkspace: React.FC<CustomerDirectoryWorkspaceProps> = ({
  currentUser,
  savedCustomers,
  hasMoreCustomers = false,
  onLoadMoreCustomers,
  onNotify,
}) => {
  const isAllowed = canManageCustomerDirectory(currentUser.role);
  const canMerge = canMergeCustomerDuplicates(currentUser.role);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 300);
  const [sortBy, setSortBy] = useState<SortOption>('most_used');
  const [frequencyFilter, setFrequencyFilter] = useState<FrequencyFilter>('all');
  const [conditionFilter, setConditionFilter] = useState<DataConditionFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);

  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const [selectedDuplicateIds, setSelectedDuplicateIds] = useState<string[]>([]);
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  const [showIgnoredList, setShowIgnoredList] = useState(false);
  const [ignoringId, setIgnoringId] = useState<string | null>(null);
  const [adoptPinnedCoords, setAdoptPinnedCoords] = useState(true);
  const [mergeNotesOption, setMergeNotesOption] = useState(true);
  const [confirmMergeStep, setConfirmMergeStep] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState('');

  const [editTarget, setEditTarget] = useState<SavedCustomer | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCoords, setEditCoords] = useState<{ lat: number; lng: number }>({
    lat: SALATIGA_CENTER_COORDS.lat,
    lng: SALATIGA_CENTER_COORDS.lng,
  });
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<SavedCustomer | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const normalizedProfilesById = useMemo(() => {
    const map = new Map<string, NormalizedCustomerProfile>();
    for (const c of savedCustomers) {
      map.set(c.id, buildNormalizedCustomerProfile(c));
    }
    return map;
  }, [savedCustomers]);

  const duplicateAnalysis = useMemo(() => {
    const byId = new Map<
      string,
      {
        hasDuplicatePhone: boolean;
        hasDuplicateName: boolean;
        hasSimilarName: boolean;
        hasDuplicateAddress: boolean;
        isDuplicate: boolean;
      }
    >();

    for (const c of savedCustomers) {
      byId.set(c.id, {
        hasDuplicatePhone: false,
        hasDuplicateName: false,
        hasSimilarName: false,
        hasDuplicateAddress: false,
        isDuplicate: false,
      });
    }

    for (let i = 0; i < savedCustomers.length; i += 1) {
      const a = savedCustomers[i];
      const profA = normalizedProfilesById.get(a.id);
      if (!profA) continue;

      for (let j = i + 1; j < savedCustomers.length; j += 1) {
        const b = savedCustomers[j];
        const profB = normalizedProfilesById.get(b.id);
        if (!profB) continue;

        if (profA.ignoredSet.has(b.id) || profB.ignoredSet.has(a.id)) {
          continue;
        }

        const reasons = detectDuplicateReasons(profA, profB);
        if (reasons.length === 0) continue;

        const entryA = byId.get(a.id)!;
        const entryB = byId.get(b.id)!;

        for (const r of reasons) {
          if (r === 'No. WA sama') {
            entryA.hasDuplicatePhone = true;
            entryB.hasDuplicatePhone = true;
          } else if (r === 'Nama sama') {
            entryA.hasDuplicateName = true;
            entryB.hasDuplicateName = true;
          } else if (r === 'Nama mirip') {
            entryA.hasSimilarName = true;
            entryB.hasSimilarName = true;
          } else if (r === 'Alamat sama') {
            entryA.hasDuplicateAddress = true;
            entryB.hasDuplicateAddress = true;
          }
        }
        entryA.isDuplicate = true;
        entryB.isDuplicate = true;
      }
    }

    let duplicateCount = 0;
    for (const info of byId.values()) {
      if (info.isDuplicate) duplicateCount += 1;
    }

    return { byId, duplicateCount };
  }, [savedCustomers, normalizedProfilesById]);

  const detailTarget = useMemo(
    () => (detailTargetId ? savedCustomers.find((c) => c.id === detailTargetId) || null : null),
    [detailTargetId, savedCustomers]
  );

  const { detailDuplicateCandidates, detailIgnoredCandidates } = useMemo(() => {
    if (!detailTarget) {
      return {
        detailDuplicateCandidates: [] as Array<{ customer: SavedCustomer; reasons: string[] }>,
        detailIgnoredCandidates: [] as Array<{ customer: SavedCustomer; reasons: string[] }>,
      };
    }

    const targetProf = normalizedProfilesById.get(detailTarget.id);
    if (!targetProf) {
      return {
        detailDuplicateCandidates: [] as Array<{ customer: SavedCustomer; reasons: string[] }>,
        detailIgnoredCandidates: [] as Array<{ customer: SavedCustomer; reasons: string[] }>,
      };
    }

    const candidates: Array<{ customer: SavedCustomer; reasons: string[] }> = [];
    const ignored: Array<{ customer: SavedCustomer; reasons: string[] }> = [];

    for (const c of savedCustomers) {
      if (c.id === detailTarget.id) continue;
      const cProf = normalizedProfilesById.get(c.id);
      if (!cProf) continue;

      const reasons = detectDuplicateReasons(targetProf, cProf);
      const isIgnored = targetProf.ignoredSet.has(c.id) || cProf.ignoredSet.has(detailTarget.id);

      if (isIgnored) {
        ignored.push({
          customer: c,
          reasons: reasons.length > 0 ? reasons : ['Ditandai bukan duplikat'],
        });
      } else if (reasons.length > 0) {
        candidates.push({ customer: c, reasons });
      }
    }

    const sortByScore = (
      a: { customer: SavedCustomer; reasons: string[] },
      b: { customer: SavedCustomer; reasons: string[] }
    ) => {
      if (b.reasons.length !== a.reasons.length) return b.reasons.length - a.reasons.length;
      return b.customer.usageCount - a.customer.usageCount;
    };

    return {
      detailDuplicateCandidates: candidates.sort(sortByScore),
      detailIgnoredCandidates: ignored.sort(sortByScore),
    };
  }, [detailTarget, savedCustomers, normalizedProfilesById]);

  const autoCandidateIdSet = useMemo(
    () => new Set(detailDuplicateCandidates.map((item) => item.customer.id)),
    [detailDuplicateCandidates]
  );

  const manualSelectedCustomers = useMemo(() => {
    if (!detailTarget) return [] as SavedCustomer[];
    return savedCustomers.filter(
      (c) =>
        c.id !== detailTarget.id &&
        !autoCandidateIdSet.has(c.id) &&
        selectedDuplicateIds.includes(c.id)
    );
  }, [detailTarget, savedCustomers, autoCandidateIdSet, selectedDuplicateIds]);

  const manualSearchResults = useMemo(() => {
    if (!detailTarget) return [] as SavedCustomer[];
    const q = manualSearchQuery.trim().toLowerCase();
    if (q.length < 2) return [] as SavedCustomer[];

    return savedCustomers
      .filter((c) => {
        if (c.id === detailTarget.id) return false;
        if (autoCandidateIdSet.has(c.id)) return false;
        if (selectedDuplicateIds.includes(c.id)) return false;
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.customerPhone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          (c.notes || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [detailTarget, savedCustomers, autoCandidateIdSet, selectedDuplicateIds, manualSearchQuery]);

  const selectedDuplicates = useMemo(() => {
    if (!detailTarget) return [] as SavedCustomer[];
    return savedCustomers.filter(
      (c) => c.id !== detailTarget.id && selectedDuplicateIds.includes(c.id)
    );
  }, [detailTarget, savedCustomers, selectedDuplicateIds]);

  const addedPickupCount = useMemo(
    () => selectedDuplicates.reduce((sum, c) => sum + Math.max(1, c.usageCount || 1), 0),
    [selectedDuplicates]
  );

  const previewTotalUsage = detailTarget
    ? Math.min(100000, Math.max(1, detailTarget.usageCount || 1) + addedPickupCount)
    : 0;

  const hasPinnedCoordsCandidate = useMemo(() => {
    if (!detailTarget || !isDefaultCenterCoords(detailTarget.lat, detailTarget.lng)) {
      return false;
    }
    return selectedDuplicates.some((c) => !isDefaultCenterCoords(c.lat, c.lng));
  }, [detailTarget, selectedDuplicates]);

  const hasExtraNotesCandidate = useMemo(() => {
    if (!detailTarget) return false;
    const baseNote = (detailTarget.notes || '').trim().toLowerCase();
    return selectedDuplicates.some((c) => {
      const n = (c.notes || '').trim();
      return n.length > 0 && n.toLowerCase() !== baseNote;
    });
  }, [detailTarget, selectedDuplicates]);

  const filteredCustomers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();

    const filtered = savedCustomers.filter((c) => {
      if (q) {
        const matchesSearch =
          c.customerName.toLowerCase().includes(q) ||
          c.customerPhone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          (c.notes || '').toLowerCase().includes(q) ||
          (c.lastTicketCode || '').toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      if (frequencyFilter === 'repeat_5' && c.usageCount < 5) return false;
      if (frequencyFilter === 'repeat_3' && c.usageCount < 3) return false;
      if (frequencyFilter === 'single' && c.usageCount !== 1) return false;

      if (conditionFilter === 'possible_duplicates') {
        if (!duplicateAnalysis.byId.get(c.id)?.isDuplicate) return false;
      } else if (conditionFilter === 'has_notes') {
        if (!(c.notes || '').trim()) return false;
      } else if (conditionFilter === 'no_notes') {
        if ((c.notes || '').trim()) return false;
      } else if (conditionFilter === 'default_coords') {
        if (!isDefaultCenterCoords(c.lat, c.lng)) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const aTime = a.lastPickupAt?.getTime() || a.updatedAt?.getTime() || 0;
      const bTime = b.lastPickupAt?.getTime() || b.updatedAt?.getTime() || 0;

      switch (sortBy) {
        case 'least_used': {
          if (a.usageCount !== b.usageCount) return a.usageCount - b.usageCount;
          if (bTime !== aTime) return bTime - aTime;
          return a.customerName.localeCompare(b.customerName, 'id');
        }
        case 'newest': {
          if (bTime !== aTime) return bTime - aTime;
          if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
          return a.customerName.localeCompare(b.customerName, 'id');
        }
        case 'oldest': {
          if (aTime !== bTime) return aTime - bTime;
          if (a.usageCount !== b.usageCount) return a.usageCount - b.usageCount;
          return a.customerName.localeCompare(b.customerName, 'id');
        }
        case 'name_asc': {
          const cmp = a.customerName.localeCompare(b.customerName, 'id');
          if (cmp !== 0) return cmp;
          return b.usageCount - a.usageCount;
        }
        case 'name_desc': {
          const cmp = b.customerName.localeCompare(a.customerName, 'id');
          if (cmp !== 0) return cmp;
          return b.usageCount - a.usageCount;
        }
        case 'most_used':
        default: {
          if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
          if (bTime !== aTime) return bTime - aTime;
          return a.customerName.localeCompare(b.customerName, 'id');
        }
      }
    });
  }, [savedCustomers, debouncedSearch, frequencyFilter, conditionFilter, sortBy, duplicateAnalysis]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, frequencyFilter, conditionFilter, sortBy]);

  const pagedCustomers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredCustomers.slice(start, start + PAGE_SIZE);
  }, [filteredCustomers, currentPage]);

  const hasActiveControls =
    searchQuery.trim() !== '' ||
    frequencyFilter !== 'all' ||
    conditionFilter !== 'all' ||
    sortBy !== 'most_used';

  const handleResetFilters = () => {
    setSearchQuery('');
    setFrequencyFilter('all');
    setConditionFilter('all');
    setSortBy('most_used');
  };

  if (!isAllowed) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 max-w-lg mx-auto text-center space-y-2">
        <ShieldAlert className="w-7 h-7 text-[#C83232] mx-auto" />
        <h2 className="text-sm font-bold text-slate-900">Akses Terbatas</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Menu pengelolaan Buku Pelanggan (edit &amp; hapus) hanya tersedia untuk akun{' '}
          <strong>Control Tower Lead (Superadmin)</strong> dan <strong>Branch Head</strong>.
        </p>
      </div>
    );
  }

  const openDetailModal = useCallback((customer: SavedCustomer) => {
    setDetailTargetId(customer.id);
    setSelectedDuplicateIds([]);
    setManualSearchQuery('');
    setShowIgnoredList(false);
    setIgnoringId(null);
    setAdoptPinnedCoords(true);
    setMergeNotesOption(true);
    setConfirmMergeStep(false);
    setMergeError('');
  }, []);

  const closeDetailModal = () => {
    if (merging) return;
    setDetailTargetId(null);
    setSelectedDuplicateIds([]);
    setManualSearchQuery('');
    setShowIgnoredList(false);
    setConfirmMergeStep(false);
    setMergeError('');
  };

  const toggleDuplicateSelection = (id: string) => {
    setSelectedDuplicateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleIgnoreDuplicate = async (candidate: SavedCustomer, ignore: boolean) => {
    if (!detailTarget || !canMerge || ignoringId || merging) return;
    setMergeError('');
    setIgnoringId(candidate.id);
    try {
      await setCustomerDuplicateIgnored(currentUser, detailTarget.id, candidate.id, ignore);
      if (ignore) {
        setSelectedDuplicateIds((prev) => prev.filter((id) => id !== candidate.id));
        onNotify(`"${candidate.customerName}" ditandai bukan duplikat dan diabaikan.`);
      } else {
        onNotify(`Pengecualian untuk "${candidate.customerName}" dibatalkan.`);
      }
    } catch (err) {
      setMergeError(
        err instanceof Error ? err.message : 'Gagal memperbarui status pengecualian duplikat.'
      );
    } finally {
      setIgnoringId(null);
    }
  };

  const handleConfirmMerge = async () => {
    if (!detailTarget || !canMerge || selectedDuplicates.length === 0 || merging) return;
    setMergeError('');
    setMerging(true);
    try {
      const result = await mergeSavedCustomers(
        currentUser,
        detailTarget.id,
        selectedDuplicates.map((c) => c.id),
        {
          adoptPinnedCoords,
          mergeNotes: mergeNotesOption,
        }
      );
      onNotify(
        `${result.mergedCount} data duplikat digabungkan ke "${detailTarget.customerName}". Total pickup kini ${result.newUsageCount}x.`
      );
      setDetailTargetId(null);
      setSelectedDuplicateIds([]);
      setManualSearchQuery('');
      setConfirmMergeStep(false);
    } catch (err) {
      setMergeError(
        err instanceof Error ? err.message : 'Gagal menggabungkan data pelanggan.'
      );
    } finally {
      setMerging(false);
    }
  };

  const openEditModal = useCallback((customer: SavedCustomer) => {
    setEditTarget(customer);
    setEditName(customer.customerName);
    setEditPhone(customer.customerPhone);
    setEditAddress(customer.address);
    setEditNotes(customer.notes || '');
    setEditCoords({ lat: customer.lat, lng: customer.lng });
    setShowMapPicker(false);
    setEditError('');
  }, []);

  const handleRequestDelete = useCallback((customer: SavedCustomer) => {
    setDeleteTarget(customer);
    setDeleteError('');
  }, []);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || savingEdit) return;
    setEditError('');
    setSavingEdit(true);
    try {
      await updateSavedCustomerDetails(currentUser, editTarget.id, {
        customerName: editName,
        customerPhone: editPhone,
        address: editAddress,
        lat: editCoords.lat,
        lng: editCoords.lng,
        notes: editNotes,
      });
      onNotify(`Data pelanggan "${editName.trim()}" berhasil diperbarui.`);
      setEditTarget(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui data pelanggan.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteSavedCustomer(currentUser, deleteTarget.id);
      onNotify(`Data pelanggan "${deleteTarget.customerName}" dihapus dari Buku Pelanggan.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus data pelanggan.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <BookUser className="w-5 h-5 text-[#0F3D4C] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">
                  Buku Pelanggan Tersimpan
                </h2>
                <p className="text-xs text-slate-500">
                  Data pengirim tersimpan otomatis saat input pickup · Alamat berbeda disimpan sebagai entri terpisah
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
              <span>
                <strong className="text-slate-900">{filteredCustomers.length}</strong> dari{' '}
                <strong className="text-slate-900">{savedCustomers.length}</strong> entri
              </span>
              {duplicateAnalysis.duplicateCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConditionFilter((prev) =>
                        prev === 'possible_duplicates' ? 'all' : 'possible_duplicates'
                      );
                      setSortBy('name_asc');
                    }}
                    className={`font-semibold hover:underline whitespace-nowrap ${
                      conditionFilter === 'possible_duplicates'
                        ? 'text-[#C83232] underline'
                        : 'text-amber-700'
                    }`}
                  >
                    {duplicateAnalysis.duplicateCount} potensi duplikat
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, WA, alamat, catatan..."
                aria-label="Cari pelanggan tersimpan"
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <label htmlFor="customer-frequency-filter" className="sr-only">
                Filter Frekuensi Pickup
              </label>
              <select
                id="customer-frequency-filter"
                value={frequencyFilter}
                onChange={(e) => setFrequencyFilter(e.target.value as FrequencyFilter)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none pr-1"
              >
                <option value="all">Semua Frekuensi</option>
                <option value="repeat_5">Prioritas (≥ 5x pickup)</option>
                <option value="repeat_3">Langganan (≥ 3x pickup)</option>
                <option value="single">Baru 1x Pickup</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <label htmlFor="customer-condition-filter" className="sr-only">
                Filter Kondisi Data
              </label>
              <select
                id="customer-condition-filter"
                value={conditionFilter}
                onChange={(e) => setConditionFilter(e.target.value as DataConditionFilter)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none pr-1"
              >
                <option value="all">Semua Kondisi Data</option>
                <option value="possible_duplicates">
                  Potensi Duplikat ({duplicateAnalysis.duplicateCount})
                </option>
                <option value="has_notes">Ada Catatan Khusus</option>
                <option value="no_notes">Tanpa Catatan</option>
                <option value="default_coords">Koordinat Belum Di-pin</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <label htmlFor="customer-sort-select" className="sr-only">
                Urutkan Daftar Pelanggan
              </label>
              <select
                id="customer-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none pr-1"
              >
                <option value="most_used">Urutkan: Terbanyak Pickup</option>
                <option value="least_used">Urutkan: Paling Jarang Pickup</option>
                <option value="newest">Urutkan: Aktivitas Terbaru</option>
                <option value="oldest">Urutkan: Aktivitas Terlama</option>
                <option value="name_asc">Urutkan: Nama A–Z</option>
                <option value="name_desc">Urutkan: Nama Z–A</option>
              </select>
            </div>

            {hasActiveControls && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              {savedCustomers.length === 0
                ? 'Belum ada data pelanggan di Buku Pelanggan'
                : 'Tidak ada pelanggan yang cocok dengan filter atau pencarian'}
            </p>
            <p className="text-xs text-slate-500">
              {savedCustomers.length === 0
                ? 'Setiap kali petugas membuat tiket di menu Input Pickup, data nama, no. WA, alamat, koordinat, dan catatan akan tersimpan otomatis di sini.'
                : 'Coba ubah kata kunci pencarian atau reset filter untuk melihat seluruh data.'}
            </p>
            {savedCustomers.length > 0 && hasActiveControls && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 mt-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filter &amp; Pencarian
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 px-4">Nama Pengirim &amp; WA</th>
                  <th className="py-3 px-4">Alamat &amp; Catatan</th>
                  <th className="py-3 px-4">Koordinat</th>
                  <th className="py-3 px-4">Riwayat</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedCustomers.map((item) => (
                  <CustomerTableRow
                    key={item.id}
                    customer={item}
                    dupInfo={duplicateAnalysis.byId.get(item.id)}
                    onOpenDetail={openDetailModal}
                    onOpenEdit={openEditModal}
                    onRequestDelete={handleRequestDelete}
                  />
                ))}
              </tbody>
            </table>
            <PaginationBar
              currentPage={currentPage}
              pageSize={PAGE_SIZE}
              totalItems={filteredCustomers.length}
              onPageChange={setCurrentPage}
              hasMoreServer={hasMoreCustomers}
              onLoadMoreServer={onLoadMoreCustomers}
              itemLabel="pelanggan"
            />
          </div>
        )}
      </div>

      {/* Edit Saved Customer Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Edit Data Pelanggan Tersimpan
                </h3>
                <p className="text-[11px] text-slate-500">
                  Perubahan berlaku langsung pada daftar saran input pickup
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-800"
                aria-label="Tutup modal edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Pengirim / Toko
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.customerNameMax}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    No. WhatsApp
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={FIELD_LIMITS.phoneMax}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alamat Lengkap Penjemputan
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={FIELD_LIMITS.addressMax}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.notesMax}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Jam buka toko, akses gang, atau instruksi khusus"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Titik Koordinat Lokasi
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowMapPicker((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {showMapPicker ? 'Sembunyikan Peta' : 'Ubah Titik di Peta'}
                  </button>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  Lat: {editCoords.lat.toFixed(5)} · Lng: {editCoords.lng.toFixed(5)}
                </div>
                {showMapPicker && (
                  <div className="mt-2">
                    <LazySalatigaMap
                      pickerMode
                      pickedCoords={editCoords}
                      onPickCoords={setEditCoords}
                      heightClass="h-[230px]"
                    />
                  </div>
                )}
              </div>

              {editError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {editError}
                </p>
              )}

              <div className="pt-2 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditTarget(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-red-50/70 flex items-center gap-2.5">
              <Trash2 className="w-4 h-4 text-[#C83232] shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Hapus Pelanggan dari Buku Pelanggan
                </h3>
                <p className="text-[11px] text-slate-600">
                  Tiket pickup historis tidak ikut terhapus
                </p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Anda yakin ingin menghapus entri saran untuk pelanggan berikut?
              </p>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-1">
                <div className="font-semibold text-slate-900">{deleteTarget.customerName}</div>
                <div className="font-mono tabular-nums text-slate-600">
                  {deleteTarget.customerPhone}
                </div>
                <div className="text-slate-600">{deleteTarget.address}</div>
              </div>
              {deleteError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {deleteError}
                </p>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Pelanggan & Indikasi Duplikat Modal */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmMergeStep
                    ? 'Peringatan Penggabungan & Penghapusan Duplikat'
                    : 'Detail Data Lengkap Pelanggan'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {confirmMergeStep
                    ? 'Tinjau kembali data yang dipertahankan dan data yang akan dihapus permanen'
                    : `Terdaftar ${formatDateTime(detailTarget.createdAt)} · Diperbarui ${formatDateTime(
                        detailTarget.updatedAt
                      )}`}
                </p>
              </div>
              <button
                type="button"
                disabled={merging}
                onClick={closeDetailModal}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-60"
                aria-label="Tutup modal detail pelanggan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto">
              {!confirmMergeStep ? (
                <>
                  {/* Data Lengkap Pelanggan Utama */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#0F3D4C]">
                          Data Utama yang Dipilih
                        </div>
                        <h4 className="text-base font-bold text-slate-900 mt-0.5">
                          {detailTarget.customerName}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditModal(detailTarget)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Data Ini
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1 border-t border-slate-200/80">
                      <div>
                        <div className="text-[11px] text-slate-500">No. WhatsApp</div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {detailTarget.customerPhone}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Total Riwayat Pickup</div>
                        <div className="font-semibold tabular-nums text-slate-900 mt-0.5">
                          {detailTarget.usageCount}x pickup
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <div className="text-[11px] text-slate-500">Alamat Lengkap</div>
                        <div className="text-slate-800 leading-relaxed mt-0.5">
                          {detailTarget.address}
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <div className="text-[11px] text-slate-500">Catatan Khusus</div>
                        <div className="text-slate-700 mt-0.5">
                          {detailTarget.notes?.trim() ? detailTarget.notes : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Titik Koordinat</div>
                        <div className="font-mono tabular-nums text-slate-700 mt-0.5">
                          {detailTarget.lat.toFixed(5)}, {detailTarget.lng.toFixed(5)}
                          <span className="font-sans text-[11px] text-slate-500 ml-1.5">
                            {isDefaultCenterCoords(detailTarget.lat, detailTarget.lng)
                              ? '(Titik default kota)'
                              : '(Sudah di-pin presisi)'}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Pickup Terakhir</div>
                        <div className="text-slate-700 mt-0.5">
                          {detailTarget.lastTicketCode ? (
                            <span className="font-mono">{detailTarget.lastTicketCode}</span>
                          ) : (
                            'Manual'
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>
                            {formatDateTime(detailTarget.lastPickupAt || detailTarget.updatedAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Daftar Data Indikasi Duplikat */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                          Data Indikasi Duplikat ({detailDuplicateCandidates.length})
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          {canMerge
                            ? 'Deteksi otomatis dari No. WA, kemiripan nama, atau alamat · Ceklis untuk gabung & hapus, atau Abaikan jika berbeda'
                            : 'Menampilkan entri lain dengan No. WA, nama mirip, atau alamat yang sama'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {canMerge && detailIgnoredCandidates.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowIgnoredList((v) => !v)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0"
                          >
                            {showIgnoredList
                              ? 'Sembunyikan Diabaikan'
                              : `Diabaikan (${detailIgnoredCandidates.length})`}
                          </button>
                        )}
                        {canMerge && detailDuplicateCandidates.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const autoIds = detailDuplicateCandidates.map((item) => item.customer.id);
                              const allAutoSelected = autoIds.every((id) =>
                                selectedDuplicateIds.includes(id)
                              );
                              if (allAutoSelected) {
                                setSelectedDuplicateIds((prev) =>
                                  prev.filter((id) => !autoIds.includes(id))
                                );
                              } else {
                                setSelectedDuplicateIds((prev) =>
                                  Array.from(new Set([...prev, ...autoIds]))
                                );
                              }
                            }}
                            className="text-xs font-semibold text-[#0F3D4C] hover:underline whitespace-nowrap shrink-0"
                          >
                            {detailDuplicateCandidates.every((item) =>
                              selectedDuplicateIds.includes(item.customer.id)
                            )
                              ? 'Batal Pilih Otomatis'
                              : 'Pilih Semua Terdeteksi'}
                          </button>
                        )}
                      </div>
                    </div>

                    {detailDuplicateCandidates.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
                        Tidak ada indikasi duplikat otomatis (No. WA, nama mirip, atau alamat sama).
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {detailDuplicateCandidates.map(({ customer: cand, reasons }) => {
                          const isChecked = selectedDuplicateIds.includes(cand.id);
                          const isBusyIgnore = ignoringId === cand.id;
                          return (
                            <div
                              key={cand.id}
                              className={`rounded-xl border p-3.5 transition-colors ${
                                isChecked
                                  ? 'border-[#C83232] bg-red-50/40'
                                  : 'border-slate-200 bg-white hover:bg-slate-50/70'
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                {canMerge && (
                                  <input
                                    id={`dup-check-${cand.id}`}
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={merging || isBusyIgnore}
                                    onChange={() => toggleDuplicateSelection(cand.id)}
                                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#C83232] focus:ring-[#C83232] cursor-pointer"
                                  />
                                )}
                                <div className="flex-1 min-w-0 space-y-1 text-xs">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <label
                                      htmlFor={canMerge ? `dup-check-${cand.id}` : undefined}
                                      className={`font-semibold text-slate-900 ${
                                        canMerge ? 'cursor-pointer' : ''
                                      }`}
                                    >
                                      {cand.customerName}
                                      <span aria-hidden="true" className="text-slate-300 mx-1.5">
                                        ·
                                      </span>
                                      <span className="font-mono tabular-nums font-normal text-slate-600">
                                        {cand.customerPhone}
                                      </span>
                                    </label>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                                        {cand.usageCount}x pickup
                                      </span>
                                      {canMerge && (
                                        <button
                                          type="button"
                                          disabled={merging || isBusyIgnore}
                                          onClick={() => handleToggleIgnoreDuplicate(cand, true)}
                                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap shrink-0"
                                        >
                                          <EyeOff className="w-3 h-3" />
                                          {isBusyIgnore ? 'Menyimpan...' : 'Abaikan'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <div className="text-slate-700 leading-relaxed">
                                    {cand.address}
                                  </div>
                                  {cand.notes && (
                                    <div className="text-[11px] text-slate-500">
                                      Catatan: {cand.notes}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 pt-0.5">
                                    <span className="font-medium text-amber-700">
                                      Indikasi: {reasons.join(' · ')}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      {cand.lat.toFixed(5)}, {cand.lng.toFixed(5)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {cand.lastTicketCode || 'Manual'} (
                                      {formatDateTime(cand.lastPickupAt || cand.updatedAt)})
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Daftar pasangan yang sebelumnya diabaikan (opsional toggle) */}
                    {canMerge && showIgnoredList && detailIgnoredCandidates.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                        <div className="text-[11px] font-semibold text-slate-700">
                          Data yang Ditandai Bukan Duplikat / Diabaikan ({detailIgnoredCandidates.length})
                        </div>
                        <div className="space-y-2">
                          {detailIgnoredCandidates.map(({ customer: ign }) => {
                            const isBusyUnignore = ignoringId === ign.id;
                            return (
                              <div
                                key={ign.id}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-800 truncate">
                                    {ign.customerName}{' '}
                                    <span className="font-mono tabular-nums font-normal text-slate-500">
                                      · {ign.customerPhone}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {ign.address}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusyUnignore || merging}
                                  onClick={() => handleToggleIgnoreDuplicate(ign, false)}
                                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F3D4C] hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                                >
                                  {isBusyUnignore ? 'Memproses...' : 'Batalkan Abaikan'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Pilih Manual Data Pelanggan Lain (jika tidak terdeteksi otomatis) */}
                    {canMerge && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                        <div>
                          <h5 className="text-xs font-bold text-slate-800">
                            Duplikasi Tidak Terdeteksi Sistem? Pilih Manual
                          </h5>
                          <p className="text-[11px] text-slate-500">
                            Cari pelanggan lain jika ada salah ketik nama, nomor WA berbeda, atau alamat berbeda yang ingin digabung ke data utama ini
                          </p>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={manualSearchQuery}
                            onChange={(e) => setManualSearchQuery(e.target.value)}
                            placeholder="Ketik minimal 2 huruf (nama, No. WA, atau alamat)..."
                            aria-label="Cari manual pelanggan duplikat"
                            className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                          />
                          {manualSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setManualSearchQuery('')}
                              aria-label="Bersihkan pencarian manual"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {manualSelectedCustomers.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-[11px] font-semibold text-[#0F3D4C]">
                              Dipilih Manual untuk Digabung ({manualSelectedCustomers.length})
                            </div>
                            {manualSelectedCustomers.map((cand) => (
                              <label
                                key={cand.id}
                                className="flex items-start gap-3 rounded-lg border border-[#C83232] bg-red-50/40 p-3 cursor-pointer text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked
                                  disabled={merging}
                                  onChange={() => toggleDuplicateSelection(cand.id)}
                                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#C83232] focus:ring-[#C83232]"
                                />
                                <div className="flex-1 min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-900">
                                      {cand.customerName}{' '}
                                      <span className="font-mono tabular-nums font-normal text-slate-600">
                                        · {cand.customerPhone}
                                      </span>
                                    </span>
                                    <span className="font-semibold tabular-nums text-slate-900">
                                      {cand.usageCount}x pickup
                                    </span>
                                  </div>
                                  <div className="text-slate-700">{cand.address}</div>
                                </div>
                              </label>
                            ))}
                          </div>
                        )}

                        {manualSearchQuery.trim().length >= 2 && (
                          manualSearchResults.length === 0 ? (
                            <p className="text-[11px] text-slate-500">
                              Tidak ada data pelanggan lain yang cocok dengan &ldquo;{manualSearchQuery.trim()}&rdquo;.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                              {manualSearchResults.map((cand) => (
                                <label
                                  key={cand.id}
                                  className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 hover:bg-slate-50 cursor-pointer text-xs"
                                >
                                  <input
                                    type="checkbox"
                                    checked={selectedDuplicateIds.includes(cand.id)}
                                    disabled={merging}
                                    onChange={() => toggleDuplicateSelection(cand.id)}
                                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#C83232] focus:ring-[#C83232]"
                                  />
                                  <div className="flex-1 min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-900">
                                        {cand.customerName}{' '}
                                        <span className="font-mono tabular-nums font-normal text-slate-600">
                                          · {cand.customerPhone}
                                        </span>
                                      </span>
                                      <span className="font-semibold tabular-nums text-slate-900">
                                        {cand.usageCount}x pickup
                                      </span>
                                    </div>
                                    <div className="text-slate-600">{cand.address}</div>
                                  </div>
                                </label>
                              ))}
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {!canMerge && detailDuplicateCandidates.length > 0 && (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                        Opsi ceklis penggabungan, abaikan duplikasi, dan pemilihan manual hanya tersedia untuk akun{' '}
                        <strong>Control Tower Lead (Superadmin)</strong>.
                      </p>
                    )}

                    {canMerge && selectedDuplicates.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">
                            Pratinjau Akumulasi Pickup Setelah Digabung ({selectedDuplicates.length} terpilih)
                          </span>
                          <span className="font-bold tabular-nums text-[#0F3D4C]">
                            {detailTarget.usageCount}x + {addedPickupCount}x = {previewTotalUsage}x pickup
                          </span>
                        </div>

                        {hasPinnedCoordsCandidate && (
                          <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={adoptPinnedCoords}
                              onChange={(e) => setAdoptPinnedCoords(e.target.checked)}
                              className="h-4 w-4 rounded border-slate-300 text-[#0F3D4C] focus:ring-[#0F3D4C]"
                            />
                            <span>
                              Ambil titik koordinat yang sudah di-pin dari data duplikat ke data utama
                            </span>
                          </label>
                        )}

                        {hasExtraNotesCandidate && (
                          <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mergeNotesOption}
                              onChange={(e) => setMergeNotesOption(e.target.checked)}
                              className="h-4 w-4 rounded border-slate-300 text-[#0F3D4C] focus:ring-[#0F3D4C]"
                            />
                            <span>
                              Gabungkan catatan tambahan dari data duplikat ke data utama
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Langkah Peringatan Konfirmasi Sebelum Submit */
                <div className="space-y-4 text-xs">
                  <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-[#C83232] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900">
                        Data yang dipilih akan dihapus permanen setelah digabungkan
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        Pastikan Anda sudah memeriksa data mana yang dipertahankan dan data mana yang dihapus.
                        Jumlah pickup dari data yang dihapus akan diakumulasikan ke data utama. Tiket pickup historis tidak ikut terhapus.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#0F3D4C]">
                      Akan Dipertahankan &amp; Diperbarui (Data Utama)
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{detailTarget.customerName}</span>
                        <span className="font-bold tabular-nums text-[#0F3D4C]">
                          {detailTarget.usageCount}x → {previewTotalUsage}x pickup
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-slate-600">
                        {detailTarget.customerPhone}
                      </div>
                      <div className="text-slate-700">{detailTarget.address}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#C83232]">
                      Akan Dihapus Permanen ({selectedDuplicates.length} Data Pelanggan)
                    </div>
                    <div className="rounded-xl border border-red-200 bg-white divide-y divide-red-100">
                      {selectedDuplicates.map((dup) => (
                        <div key={dup.id} className="p-3.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {dup.customerName}
                              {!autoCandidateIdSet.has(dup.id) && (
                                <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                                  (Dipilih manual)
                                </span>
                              )}
                            </span>
                            <span className="font-semibold tabular-nums text-[#C83232]">
                              +{dup.usageCount}x pickup (akan dihapus)
                            </span>
                          </div>
                          <div className="font-mono tabular-nums text-slate-600">
                            {dup.customerPhone}
                          </div>
                          <div className="text-slate-600">{dup.address}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {mergeError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {mergeError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              {!confirmMergeStep ? (
                <>
                  <button
                    type="button"
                    onClick={closeDetailModal}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                  >
                    Tutup
                  </button>
                  {canMerge && (detailDuplicateCandidates.length > 0 || selectedDuplicates.length > 0) && (
                    <button
                      type="button"
                      disabled={selectedDuplicates.length === 0}
                      onClick={() => {
                        setMergeError('');
                        setConfirmMergeStep(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      Gabungkan &amp; Hapus Terpilih ({selectedDuplicates.length})
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={merging}
                    onClick={() => {
                      setConfirmMergeStep(false);
                      setMergeError('');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    disabled={merging}
                    onClick={handleConfirmMerge}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {merging
                      ? 'Menggabungkan...'
                      : `Ya, Gabungkan & Hapus (${selectedDuplicates.length})`}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
