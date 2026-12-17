import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardPaste,
  Database,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  PackageMinus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { downloadExcelXlsx } from '../utils/excelExport';
import {
  ResiDbMatchInfo,
  checkResiDuplicateInDb,
  checkResiDuplicatesBatchInDb,
  deleteReturItem,
  fetchReturItemsByDateRange,
  getReturItemsByBatchId,
  getTodayDateKey,
  saveReturBatch,
  saveReturMasterOption,
  searchReturItemsInServer,
  updateReturItem,
} from '../services/firestoreService';
import {
  DEFAULT_RETUR_REASONS,
  RETUR_LIMITS,
  ReturDraftRow,
  ReturItem,
  ReturMasterOption,
  UserProfile,
  canManageReturAdmin,
  formatReturDateIndonesian,
  normalizeResi,
} from '../types';

interface ReturWorkspaceProps {
  currentUser: UserProfile;
  returSellers: ReturMasterOption[];
  returReasons: ReturMasterOption[];
  onNotify: (msg: string) => void;
}

type ReturSubTab = 'input' | 'database' | 'settings';

const DRAFT_STORAGE_KEY = 'jne_salatiga_retur_draft_v1';
const ANTI_DOUBLE_SOUND_KEY = 'jne_salatiga_retur_antidouble_sound_v1';

interface DuplicateAlertInfo {
  rawResi: string;
  resiNorm: string;
  tanggalMasuk: string;
  seller: string;
  alasan: string;
  tableRowNumber: number | null;
  tableSeller?: string;
  dbMatchTanggal?: string | null;
  dbSeller?: string;
  dbPetugasName?: string;
}

interface BulkDuplicateItem {
  rawResi: string;
  resiNorm: string;
  remark: string;
  inPasteFirstLine: number | null;
  tableRowNumber: number | null;
  tableSeller?: string;
  dbMatchTanggal?: string | null;
  dbSeller?: string;
  dbPetugasName?: string;
}

interface BulkDuplicateAlertInfo {
  tanggalMasuk: string;
  seller: string;
  alasan: string;
  addedCount: number;
  items: BulkDuplicateItem[];
}

interface PrintReportSnapshot {
  batchCode: string;
  petugasName: string;
  printDateFormatted: string;
  isReprint: boolean;
  rows: Array<{
    key: string;
    tanggalMasuk: string;
    seller: string;
    resi: string;
    remark: string;
    alasan: string;
  }>;
}

interface ParsedBulkEntry {
  rawResi: string;
  remark: string;
}

interface ParsedBulkClipboardResult {
  entries: ParsedBulkEntry[];
  hasTabColumns: boolean;
  skippedHeader: boolean;
}

// Parse Excel/Google Sheets TSV clipboard text respecting quoted cells and embedded newlines.
function parseTsvMatrix(rawText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let cellStarted = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];

    if (inQuotes) {
      if (ch === '"') {
        if (rawText[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else if (ch === '\r') {
        if (rawText[i + 1] === '\n') i += 1;
        currentCell += ' ';
      } else if (ch === '\n') {
        currentCell += ' ';
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (!cellStarted && currentCell === '' && ch === '"') {
      inQuotes = true;
      cellStarted = true;
      continue;
    }

    cellStarted = true;

    if (ch === '\t') {
      currentRow.push(currentCell);
      currentCell = '';
      cellStarted = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && rawText[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      cellStarted = false;
    } else {
      currentCell += ch;
    }
  }

  if (cellStarted || currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  // Trim trailing completely empty rows (Excel appends a final newline)
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === '')
  ) {
    rows.pop();
  }

  return rows;
}

function isResiHeaderLabel(text: string): boolean {
  return /^(awb|no\.?\s*resi|resi)$/i.test(text.trim());
}

function isRemarkHeaderLabel(text: string): boolean {
  return /^(remark|catatan|keterangan)$/i.test(text.trim());
}

function parseBulkClipboard(rawText: string): ParsedBulkClipboardResult {
  const matrix = parseTsvMatrix(rawText);
  if (matrix.length === 0) {
    return { entries: [], hasTabColumns: false, skippedHeader: false };
  }

  const hasTabColumns = matrix.some((cols) => cols.length >= 2);
  let skippedHeader = false;

  if (hasTabColumns) {
    const entries: ParsedBulkEntry[] = [];
    matrix.forEach((cols, idx) => {
      const colA = (cols[0] ?? '').trim();
      const colB = (cols[1] ?? '').trim().slice(0, RETUR_LIMITS.remarkMax);
      if (idx === 0 && isResiHeaderLabel(colA) && (colB === '' || isRemarkHeaderLabel(colB))) {
        skippedHeader = true;
        return;
      }
      if (colA !== '' || colB !== '') {
        entries.push({ rawResi: colA, remark: colB });
      }
    });
    return { entries, hasTabColumns: true, skippedHeader };
  }

  // 1-column list: support newline, comma, or semicolon separation
  const rawTokens = rawText
    .split(/[\r\n,;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (rawTokens.length >= 2 && isResiHeaderLabel(rawTokens[0])) {
    rawTokens.shift();
    skippedHeader = true;
  }

  return {
    entries: rawTokens.map((token) => ({ rawResi: token, remark: '' })),
    hasTabColumns: false,
    skippedHeader,
  };
}

function parseRemarkColumnPaste(rawText: string): {
  isMultiRow: boolean;
  values: string[];
  skippedHeader: boolean;
} {
  const matrix = parseTsvMatrix(rawText);
  if (matrix.length <= 1) {
    return { isMultiRow: false, values: [], skippedHeader: false };
  }

  let skippedHeader = false;
  const values: string[] = [];
  matrix.forEach((cols, idx) => {
    const cellVal = (cols[0] ?? '').trim().slice(0, RETUR_LIMITS.remarkMax);
    if (idx === 0 && isRemarkHeaderLabel(cellVal)) {
      skippedHeader = true;
      return;
    }
    values.push(cellVal);
  });

  return { isMultiRow: true, values, skippedHeader };
}

function playDuplicateWarningBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(540, now, 0.11);
    playTone(380, now + 0.13, 0.16);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 500);
  } catch {
    // Ignore audio context restrictions gracefully
  }
}

function playSuccessEntryBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(1046.5, now, 0.065);
    playTone(1318.5, now + 0.07, 0.09);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 350);
  } catch {
    // Ignore audio context restrictions gracefully
  }
}

interface StoredDraftPayload {
  petugasName: string;
  tanggalMasuk: string;
  seller: string;
  alasan: string;
  rows: ReturDraftRow[];
}

function makeLocalRowId(): string {
  return `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function sanitizeCsvTextIdentifierCell(value: unknown): string {
  const raw = String(value ?? '').trim();
  // Preserve leading zeros and prevent Excel from converting long numeric tracking IDs
  // or E-like codes into truncated scientific notation (e.g., 6.71403E+14).
  if (/^\d+$/.test(raw) || /^\d+[eE][+-]?\d+$/.test(raw)) {
    return `"=""${raw}"""`;
  }
  return sanitizeCsvCell(value);
}

function formatDateTimeId(d: Date | null): string {
  if (!d) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateKey;
  }
  const [y, m, d] = parts;
  return formatUtcDateKey(new Date(Date.UTC(y, m - 1, d + deltaDays)));
}

function getDateKeyDaysAgo(daysAgo: number): string {
  return shiftDateKey(getTodayDateKey(), -Math.max(0, daysAgo));
}

function getCurrentMonthRange(): { start: string; end: string } {
  const today = getTodayDateKey();
  return {
    start: `${today.slice(0, 7)}-01`,
    end: today,
  };
}

function getPreviousMonthRange(): { start: string; end: string } {
  const today = getTodayDateKey();
  const [y, m] = today.split('-').map((n) => Number(n));
  const start = formatUtcDateKey(new Date(Date.UTC(y, m - 2, 1)));
  const end = formatUtcDateKey(new Date(Date.UTC(y, m - 1, 0)));
  return { start, end };
}

function loadDraftFromStorage(): StoredDraftPayload {
  const today = getTodayDateKey();
  const fallback: StoredDraftPayload = {
    petugasName: '',
    tanggalMasuk: today,
    seller: '',
    alasan: RETUR_LIMITS.defaultAlasan,
    rows: [],
  };
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredDraftPayload>;
    const rows: ReturDraftRow[] = Array.isArray(parsed.rows)
      ? parsed.rows
          .filter((r): r is ReturDraftRow => Boolean(r && typeof r.resi === 'string'))
          .map((r) => ({
            localId: typeof r.localId === 'string' && r.localId ? r.localId : makeLocalRowId(),
            tanggalMasuk:
              typeof r.tanggalMasuk === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(r.tanggalMasuk)
                ? r.tanggalMasuk
                : today,
            seller: String(r.seller || ''),
            resi: String(r.resi || ''),
            resiNorm: normalizeResi(String(r.resiNorm || r.resi || '')),
            remark: String(r.remark || ''),
            alasan: String(r.alasan || RETUR_LIMITS.defaultAlasan),
            dbMatchTanggal:
              typeof r.dbMatchTanggal === 'string' ? r.dbMatchTanggal : r.dbMatchTanggal ?? null,
          }))
      : [];
    return {
      petugasName: typeof parsed.petugasName === 'string' ? parsed.petugasName : '',
      tanggalMasuk:
        typeof parsed.tanggalMasuk === 'string' &&
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(parsed.tanggalMasuk)
          ? parsed.tanggalMasuk
          : today,
      seller: typeof parsed.seller === 'string' ? parsed.seller : '',
      alasan:
        typeof parsed.alasan === 'string' && parsed.alasan.trim()
          ? parsed.alasan
          : RETUR_LIMITS.defaultAlasan,
      rows,
    };
  } catch {
    return fallback;
  }
}

function isMotionReduced(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.classList.contains('reduce-motion')) return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export const ReturWorkspace: React.FC<ReturWorkspaceProps> = ({
  currentUser,
  returSellers,
  returReasons,
  onNotify,
}) => {
  const isAdmin = canManageReturAdmin(currentUser.role);
  const [subTab, setSubTab] = useState<ReturSubTab>('input');

  // --- Sub-Tab 2: Lazy-Loaded Database State (7 days default) ---
  const defaultDbEnd = useMemo(() => getTodayDateKey(), []);
  const defaultDbStart = useMemo(() => getDateKeyDaysAgo(7), []);
  const [dbItems, setDbItems] = useState<ReturItem[]>([]);
  const [dbSearch, setDbSearch] = useState('');
  const [dbStartDate, setDbStartDate] = useState(defaultDbStart);
  const [dbEndDate, setDbEndDate] = useState(defaultDbEnd);
  const [loadedRange, setLoadedRange] = useState<{ start: string; end: string }>({
    start: defaultDbStart,
    end: defaultDbEnd,
  });
  const [dbLoading, setDbLoading] = useState(false);
  const [dbLoadedOnce, setDbLoadedOnce] = useState(false);
  const [dbTruncated, setDbTruncated] = useState(false);
  const [dbIsServerSearchResult, setDbIsServerSearchResult] = useState(false);
  const [dbServerSearchLabel, setDbServerSearchLabel] = useState('');
  const [dbSearchingServer, setDbSearchingServer] = useState(false);

  // --- Sub-Tab 1: Input Harian State (auto-persisted in localStorage) ---
  const initialDraft = useMemo(() => loadDraftFromStorage(), []);
  const [petugasName, setPetugasName] = useState(initialDraft.petugasName);
  const [tanggalMasuk, setTanggalMasuk] = useState(initialDraft.tanggalMasuk);
  const [seller, setSeller] = useState(initialDraft.seller);
  const [alasan, setAlasan] = useState(initialDraft.alasan);
  const [draftRows, setDraftRows] = useState<ReturDraftRow[]>(initialDraft.rows);

  const [showSellerDropdown, setShowSellerDropdown] = useState(false);

  const [resiInput, setResiInput] = useState('');
  const [submittingResi, setSubmittingResi] = useState(false);
  const [processingBulk, setProcessingBulk] = useState(false);
  const [checkingResiCount, setCheckingResiCount] = useState(0);
  const [antiDoubleSound, setAntiDoubleSound] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(ANTI_DOUBLE_SOUND_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [liveDbProbe, setLiveDbProbe] = useState<{
    resiNorm: string;
    exists: boolean;
    tanggalMasuk?: string;
    seller?: string;
    petugasName?: string;
  } | null>(null);
  const [duplicateAlert, setDuplicateAlert] = useState<DuplicateAlertInfo | null>(null);
  const [bulkDuplicateAlert, setBulkDuplicateAlert] = useState<BulkDuplicateAlertInfo | null>(
    null
  );
  const [bulkPasteOpen, setBulkPasteOpen] = useState(false);
  const [bulkPasteText, setBulkPasteText] = useState('');
  const [inputError, setInputError] = useState('');
  const [inputSuccess, setInputSuccess] = useState('');

  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmClearDraftOpen, setConfirmClearDraftOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);

  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<PrintReportSnapshot | null>(null);
  const [reprintPreviewSnapshot, setReprintPreviewSnapshot] =
    useState<PrintReportSnapshot | null>(null);
  const [activePrintSnapshot, setActivePrintSnapshot] = useState<PrintReportSnapshot | null>(
    null
  );
  const [printRequestNonce, setPrintRequestNonce] = useState(0);

  const [animatedTotalCount, setAnimatedTotalCount] = useState<number>(initialDraft.rows.length);
  const [enteringRowDelays, setEnteringRowDelays] = useState<Record<string, number>>({});
  const [exitingRowIds, setExitingRowIds] = useState<Record<string, boolean>>({});
  const [inlineEditableResiIds, setInlineEditableResiIds] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const r of initialDraft.rows) {
      if (!r.resi.trim()) map[r.localId] = true;
    }
    return map;
  });
  const [scanFlashKind, setScanFlashKind] = useState<'success' | 'duplicate' | null>(null);

  const resiInputRef = useRef<HTMLInputElement | null>(null);
  const bulkPasteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sellerDropdownRef = useRef<HTMLDivElement | null>(null);
  const prevTotalCountRef = useRef<number>(initialDraft.rows.length);
  const scanFlashTimerRef = useRef<number | null>(null);
  const enterClearTimerRef = useRef<number | null>(null);

  // Smooth rAF count-up for "Total paket: N resi"
  useEffect(() => {
    const target = draftRows.length;
    const startVal = prevTotalCountRef.current;
    prevTotalCountRef.current = target;

    if (startVal === target || isMotionReduced()) {
      setAnimatedTotalCount(target);
      return;
    }

    const duration = 240;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedTotalCount(Math.round(startVal + (target - startVal) * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setAnimatedTotalCount(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [draftRows.length]);

  useEffect(() => {
    return () => {
      if (scanFlashTimerRef.current) window.clearTimeout(scanFlashTimerRef.current);
      if (enterClearTimerRef.current) window.clearTimeout(enterClearTimerRef.current);
    };
  }, []);

  const triggerScanFlash = (kind: 'success' | 'duplicate') => {
    if (isMotionReduced()) return;
    if (scanFlashTimerRef.current) window.clearTimeout(scanFlashTimerRef.current);
    setScanFlashKind(null);
    window.requestAnimationFrame(() => {
      setScanFlashKind(kind);
      scanFlashTimerRef.current = window.setTimeout(() => {
        setScanFlashKind(null);
      }, 380);
    });
  };

  const markEnteringRows = (localIds: string[]) => {
    if (localIds.length === 0 || isMotionReduced()) return;
    if (enterClearTimerRef.current) window.clearTimeout(enterClearTimerRef.current);
    const delayMap: Record<string, number> = {};
    localIds.forEach((id, i) => {
      delayMap[id] = Math.min(i * 26, 220);
    });
    setEnteringRowDelays(delayMap);
    enterClearTimerRef.current = window.setTimeout(() => {
      setEnteringRowDelays({});
    }, 520);
  };

  // Persist draft automatically to localStorage
  useEffect(() => {
    try {
      const payload: StoredDraftPayload = {
        petugasName,
        tanggalMasuk,
        seller,
        alasan,
        rows: draftRows,
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [petugasName, tanggalMasuk, seller, alasan, draftRows]);

  // Close autocomplete dropdowns on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sellerDropdownRef.current && !sellerDropdownRef.current.contains(target)) {
        setShowSellerDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Ensure settings tab isn't stuck open if role changes dynamically
  useEffect(() => {
    if (subTab === 'settings' && !isAdmin) {
      setSubTab('input');
    }
  }, [subTab, isAdmin]);

  // Cleanup print body class on unmount
  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-retur-report');
    };
  }, []);

  const activeSellerNames = useMemo(
    () =>
      returSellers
        .filter((s) => s.aktif)
        .map((s) => s.nama)
        .sort((a, b) => a.localeCompare(b, 'id')),
    [returSellers]
  );

  const activeReasonNames = useMemo(() => {
    const result: string[] = [...DEFAULT_RETUR_REASONS];
    const seenLower = new Set<string>(result.map((r) => r.toLowerCase()));
    const extras: string[] = [];
    for (const r of returReasons) {
      const clean = r.nama.trim();
      if (r.aktif && clean && !seenLower.has(clean.toLowerCase())) {
        seenLower.add(clean.toLowerCase());
        extras.push(clean);
      }
    }
    extras.sort((a, b) => a.localeCompare(b, 'id'));
    return [...result, ...extras];
  }, [returReasons]);

  const filteredSellerSuggestions = useMemo(() => {
    const q = seller.trim().toLowerCase();
    if (!q) return activeSellerNames.slice(0, 12);
    return activeSellerNames.filter((n) => n.toLowerCase().includes(q)).slice(0, 12);
  }, [activeSellerNames, seller]);

  const trimmedPetugas = petugasName.trim();
  const isPetugasValid =
    trimmedPetugas.length >= RETUR_LIMITS.petugasMin &&
    trimmedPetugas.length <= RETUR_LIMITS.petugasMax;

  const petugasInvalidReason = useMemo(() => {
    if (!trimmedPetugas) return 'Isi Nama Petugas terlebih dahulu (minimal 2 karakter).';
    if (trimmedPetugas.length < RETUR_LIMITS.petugasMin) {
      return `Nama Petugas minimal ${RETUR_LIMITS.petugasMin} karakter (saat ini ${trimmedPetugas.length} karakter).`;
    }
    if (trimmedPetugas.length > RETUR_LIMITS.petugasMax) {
      return `Nama Petugas maksimal ${RETUR_LIMITS.petugasMax} karakter.`;
    }
    return '';
  }, [trimmedPetugas]);

  // Persist warning sound preference
  useEffect(() => {
    try {
      window.localStorage.setItem(ANTI_DOUBLE_SOUND_KEY, String(antiDoubleSound));
    } catch {
      // Ignore storage quota errors
    }
  }, [antiDoubleSound]);

  const parsedBulkPreview = useMemo(
    () => parseBulkClipboard(bulkPasteText),
    [bulkPasteText]
  );

  const parsedBulkMissingResiCount = useMemo(
    () =>
      parsedBulkPreview.entries.filter(
        (entry) => entry.rawResi.trim() === '' && entry.remark.trim() !== ''
      ).length,
    [parsedBulkPreview.entries]
  );

  // Instant in-memory + debounced Firestore lookup while typing or scanning resi
  const typedResiNorm = useMemo(() => normalizeResi(resiInput), [resiInput]);

  const liveTableMatch = useMemo(() => {
    if (typedResiNorm.length < RETUR_LIMITS.resiMin) return null;
    const idx = draftRows.findIndex(
      (r) => (r.resiNorm || normalizeResi(r.resi)) === typedResiNorm
    );
    if (idx === -1) return null;
    return { rowNumber: idx + 1, row: draftRows[idx] };
  }, [draftRows, typedResiNorm]);

  const liveMemoryDbMatch = useMemo(() => {
    if (typedResiNorm.length < RETUR_LIMITS.resiMin) return null;
    return (
      dbItems.find(
        (item) => (item.resiNorm || normalizeResi(item.resi)) === typedResiNorm
      ) || null
    );
  }, [dbItems, typedResiNorm]);

  useEffect(() => {
    if (!isPetugasValid || typedResiNorm.length < 4 || liveMemoryDbMatch) {
      setLiveDbProbe(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkResiDuplicateInDb(typedResiNorm)
        .then((res) => {
          if (!cancelled) {
            setLiveDbProbe({
              resiNorm: typedResiNorm,
              exists: res.exists,
              tanggalMasuk: res.tanggalMasuk,
              seller: res.seller,
              petugasName: res.petugasName,
            });
          }
        })
        .catch(() => {
          // Non-fatal during typing probe; handleAddResi will report explicitly if needed
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isPetugasValid, typedResiNorm, liveMemoryDbMatch]);

  const effectiveLiveDbMatch = useMemo(() => {
    if (liveMemoryDbMatch) {
      return {
        tanggalMasuk: liveMemoryDbMatch.tanggalMasuk,
        seller: liveMemoryDbMatch.seller,
        petugasName: liveMemoryDbMatch.petugasName,
      };
    }
    if (liveDbProbe && liveDbProbe.resiNorm === typedResiNorm && liveDbProbe.exists) {
      return {
        tanggalMasuk: liveDbProbe.tanggalMasuk || '',
        seller: liveDbProbe.seller || '',
        petugasName: liveDbProbe.petugasName || '',
      };
    }
    return null;
  }, [liveMemoryDbMatch, liveDbProbe, typedResiNorm]);

  const tableResiCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of draftRows) {
      const key = row.resiNorm || normalizeResi(row.resi);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [draftRows]);

  const dbDuplicateCount = useMemo(
    () => draftRows.filter((r) => r.dbMatchTanggal !== null && r.dbMatchTanggal !== undefined).length,
    [draftRows]
  );

  const tableDuplicateCount = useMemo(
    () => draftRows.filter((r) => (tableResiCounts[r.resiNorm] || 0) > 1).length,
    [draftRows, tableResiCounts]
  );

  const missingResiCount = useMemo(
    () =>
      draftRows.filter(
        (r) => !r.resi.trim() || (r.resiNorm || '').length < RETUR_LIMITS.resiMin
      ).length,
    [draftRows]
  );

  const actionDisabledReason = useMemo(() => {
    if (!isPetugasValid) return petugasInvalidReason;
    if (draftRows.length === 0) return 'Belum ada no. resi di tabel laporan.';
    if (missingResiCount > 0) {
      return `Masih ada ${missingResiCount} baris dengan No. Resi kosong — harap cek dan lengkapi di tabel.`;
    }
    if (draftRows.length > RETUR_LIMITS.maxBatchItems) {
      return `Jumlah resi (${draftRows.length}) melebihi batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan.`;
    }
    return '';
  }, [isPetugasValid, petugasInvalidReason, draftRows.length, missingResiCount]);

  const validateBeforeAddResi = (): string => {
    if (!isPetugasValid) return petugasInvalidReason;
    if (!tanggalMasuk.trim() || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(tanggalMasuk.trim())) {
      return 'Tanggal masuk wajib diisi dengan format yang valid.';
    }
    if (!seller.trim()) return 'Nama seller wajib diisi sebelum menambahkan resi.';
    if (seller.trim().length > RETUR_LIMITS.sellerMax) {
      return `Nama seller maksimal ${RETUR_LIMITS.sellerMax} karakter.`;
    }
    if (alasan.trim().length < 2) {
      return 'Alasan pengembalian wajib diisi minimal 2 karakter sebelum menambahkan resi.';
    }
    if (alasan.trim().length > RETUR_LIMITS.alasanMax) {
      return `Alasan pengembalian maksimal ${RETUR_LIMITS.alasanMax} karakter.`;
    }
    if (draftRows.length >= RETUR_LIMITS.maxBatchItems) {
      return `Batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan telah tercapai. Simpan ke database atau hapus baris terlebih dahulu.`;
    }
    return '';
  };

  const commitDraftRow = (params: {
    tanggal: string;
    sellerName: string;
    rawResi: string;
    resiNorm: string;
    alasanName: string;
    dbMatchTanggal: string | null;
  }) => {
    const localId = makeLocalRowId();
    const newRow: ReturDraftRow = {
      localId,
      tanggalMasuk: params.tanggal,
      seller: params.sellerName,
      resi: params.rawResi,
      resiNorm: params.resiNorm,
      remark: '',
      alasan: params.alasanName,
      dbMatchTanggal: params.dbMatchTanggal,
    };

    setDraftRows((prev) => [...prev, newRow]);
    markEnteringRows([localId]);
    if (antiDoubleSound) {
      playSuccessEntryBeep();
    }
    triggerScanFlash('success');
    setResiInput('');
    window.requestAnimationFrame(() => {
      resiInputRef.current?.focus();
    });
  };

  const handleAddResi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submittingResi || processingBulk) return;

    setInputError('');
    setInputSuccess('');
    setDuplicateAlert(null);
    setBulkDuplicateAlert(null);

    const setupErr = validateBeforeAddResi();
    if (setupErr) {
      setInputError(setupErr);
      return;
    }

    const rawResi = resiInput.trim();
    const resiNorm = normalizeResi(rawResi);
    if (resiNorm.length < RETUR_LIMITS.resiMin) {
      setInputError(`No. Resi minimal ${RETUR_LIMITS.resiMin} karakter.`);
      resiInputRef.current?.focus();
      return;
    }
    if (rawResi.length > RETUR_LIMITS.resiMax || resiNorm.length > RETUR_LIMITS.resiMax) {
      setInputError(`No. Resi maksimal ${RETUR_LIMITS.resiMax} karakter.`);
      resiInputRef.current?.focus();
      return;
    }

    const activeTanggal = tanggalMasuk.trim();
    const activeSeller = seller.trim();
    const activeAlasan = alasan.trim();

    // 1. Check duplicate in current table (instant)
    const tableIdx = draftRows.findIndex(
      (r) => (r.resiNorm || normalizeResi(r.resi)) === resiNorm
    );
    const tableRowNumber = tableIdx >= 0 ? tableIdx + 1 : null;
    const tableSeller = tableIdx >= 0 ? draftRows[tableIdx].seller : undefined;

    // 2. Check duplicate in loaded memory cache (if Database tab was opened) & live Firestore query on resiNorm
    const memMatch = dbItems.find(
      (item) => (item.resiNorm || normalizeResi(item.resi)) === resiNorm
    );

    let dbMatchTanggal: string | null = memMatch ? memMatch.tanggalMasuk || '' : null;
    let dbSeller = memMatch?.seller;
    let dbPetugasName = memMatch?.petugasName;

    if (dbMatchTanggal === null) {
      setSubmittingResi(true);
      setCheckingResiCount((c) => c + 1);
      try {
        const res = await checkResiDuplicateInDb(resiNorm);
        if (res.exists) {
          dbMatchTanggal = res.tanggalMasuk || '';
          dbSeller = res.seller || '';
          dbPetugasName = res.petugasName || '';
        }
      } catch (err) {
        setInputError(
          err instanceof Error
            ? `Peringatan pengecekan resi dobel (${resiNorm}): ${err.message}`
            : `Gagal memeriksa resi dobel (${resiNorm}).`
        );
      } finally {
        setCheckingResiCount((c) => Math.max(0, c - 1));
        setSubmittingResi(false);
      }
    }

    const hasTableDup = tableRowNumber !== null;
    const hasDbDup = dbMatchTanggal !== null;

    if (hasTableDup || hasDbDup) {
      if (antiDoubleSound) {
        playDuplicateWarningBeep();
      }
      triggerScanFlash('duplicate');
      setDuplicateAlert({
        rawResi,
        resiNorm,
        tanggalMasuk: activeTanggal,
        seller: activeSeller,
        alasan: activeAlasan,
        tableRowNumber,
        tableSeller,
        dbMatchTanggal,
        dbSeller,
        dbPetugasName,
      });
      setResiInput('');
      window.requestAnimationFrame(() => {
        resiInputRef.current?.focus();
      });
      return;
    }

    commitDraftRow({
      tanggal: activeTanggal,
      sellerName: activeSeller,
      rawResi,
      resiNorm,
      alasanName: activeAlasan,
      dbMatchTanggal,
    });
  };

  const handleBulkProcessResis = async (
    rawEntries: ParsedBulkEntry[],
    closeBulkPanelOnDone = false
  ) => {
    if (processingBulk || submittingResi) return;

    setInputError('');
    setInputSuccess('');
    setDuplicateAlert(null);
    setBulkDuplicateAlert(null);

    const setupErr = validateBeforeAddResi();
    if (setupErr) {
      setInputError(setupErr);
      return;
    }

    const cleanedEntries = rawEntries
      .map((entry) => ({
        rawResi: entry.rawResi.trim(),
        remark: entry.remark.trim().slice(0, RETUR_LIMITS.remarkMax),
      }))
      .filter((entry) => entry.rawResi.length > 0 || entry.remark.length > 0);

    if (cleanedEntries.length === 0) {
      setInputError('Tidak ada data No. Resi atau Remark yang ditemukan untuk dimasukkan.');
      return;
    }

    type ValidBulkToken =
      | { kind: 'missing_resi'; remark: string; pasteLine: number }
      | { kind: 'resi'; rawResi: string; resiNorm: string; remark: string; pasteLine: number };

    const validTokens: ValidBulkToken[] = [];
    let invalidCount = 0;

    cleanedEntries.forEach((entry, idx) => {
      if (entry.rawResi === '') {
        validTokens.push({
          kind: 'missing_resi',
          remark: entry.remark,
          pasteLine: idx + 1,
        });
        return;
      }

      const resiNorm = normalizeResi(entry.rawResi);
      if (
        resiNorm.length < RETUR_LIMITS.resiMin ||
        entry.rawResi.length > RETUR_LIMITS.resiMax ||
        resiNorm.length > RETUR_LIMITS.resiMax
      ) {
        invalidCount += 1;
        return;
      }
      validTokens.push({
        kind: 'resi',
        rawResi: entry.rawResi,
        resiNorm,
        remark: entry.remark,
        pasteLine: idx + 1,
      });
    });

    if (validTokens.length === 0) {
      setInputError(
        `Tidak ada baris yang valid (panjang resi harus ${RETUR_LIMITS.resiMin}-${RETUR_LIMITS.resiMax} karakter).`
      );
      return;
    }

    const activeTanggal = tanggalMasuk.trim();
    const activeSeller = seller.trim();
    const activeAlasan = alasan.trim();

    // Build instant lookup maps for active table and synced memory items
    const tableMap = new Map<string, { rowNumber: number; seller: string }>();
    draftRows.forEach((row, idx) => {
      const norm = row.resiNorm || normalizeResi(row.resi);
      if (norm && !tableMap.has(norm)) {
        tableMap.set(norm, { rowNumber: idx + 1, seller: row.seller });
      }
    });

    const memDbMap = new Map<string, ResiDbMatchInfo>();
    dbItems.forEach((item) => {
      const norm = item.resiNorm || normalizeResi(item.resi);
      if (norm && !memDbMap.has(norm)) {
        memDbMap.set(norm, {
          tanggalMasuk: item.tanggalMasuk || '',
          seller: item.seller || '',
          petugasName: item.petugasName || '',
        });
      }
    });

    const missingDbNorms = Array.from(
      new Set(
        validTokens
          .filter((t): t is Extract<ValidBulkToken, { kind: 'resi' }> => t.kind === 'resi')
          .map((t) => t.resiNorm)
          .filter((norm) => !memDbMap.has(norm))
      )
    );

    setProcessingBulk(true);
    setCheckingResiCount((c) => c + 1);
    let remoteDbMap: Record<string, ResiDbMatchInfo> = {};
    let dbCheckWarning = '';
    try {
      if (missingDbNorms.length > 0) {
        remoteDbMap = await checkResiDuplicatesBatchInDb(missingDbNorms);
      }
    } catch (err) {
      dbCheckWarning =
        err instanceof Error
          ? `Peringatan pengecekan database massal: ${err.message}`
          : 'Sebagian resi gagal diperiksa ke database.';
    } finally {
      setCheckingResiCount((c) => Math.max(0, c - 1));
      setProcessingBulk(false);
    }

    const seenInPaste = new Map<string, number>();
    const cleanCandidates: Array<{
      rawResi: string;
      resiNorm: string;
      remark: string;
      isMissingResi: boolean;
    }> = [];
    const duplicateItems: BulkDuplicateItem[] = [];

    for (const token of validTokens) {
      if (token.kind === 'missing_resi') {
        cleanCandidates.push({
          rawResi: '',
          resiNorm: '',
          remark: token.remark,
          isMissingResi: true,
        });
        continue;
      }

      const inPasteFirstLine = seenInPaste.get(token.resiNorm) ?? null;
      const tableMatch = tableMap.get(token.resiNorm) ?? null;
      const dbMatch = memDbMap.get(token.resiNorm) ?? remoteDbMap[token.resiNorm] ?? null;

      if (inPasteFirstLine === null) {
        seenInPaste.set(token.resiNorm, token.pasteLine);
      }

      if (inPasteFirstLine !== null || tableMatch !== null || dbMatch !== null) {
        duplicateItems.push({
          rawResi: token.rawResi,
          resiNorm: token.resiNorm,
          remark: token.remark,
          inPasteFirstLine,
          tableRowNumber: tableMatch ? tableMatch.rowNumber : null,
          tableSeller: tableMatch?.seller,
          dbMatchTanggal: dbMatch ? dbMatch.tanggalMasuk : null,
          dbSeller: dbMatch?.seller,
          dbPetugasName: dbMatch?.petugasName,
        });
      } else {
        cleanCandidates.push({
          rawResi: token.rawResi,
          resiNorm: token.resiNorm,
          remark: token.remark,
          isMissingResi: false,
        });
      }
    }

    const remainingSlots = Math.max(0, RETUR_LIMITS.maxBatchItems - draftRows.length);
    const itemsToInsert = cleanCandidates.slice(0, remainingSlots);
    const skippedDueToCap = cleanCandidates.length - itemsToInsert.length;

    let insertedNormalCount = 0;
    let insertedMissingResiCount = 0;
    let insertedWithRemarkCount = 0;

    if (itemsToInsert.length > 0) {
      const newMissingEditableIds: Record<string, boolean> = {};
      const newRows: ReturDraftRow[] = itemsToInsert.map((item) => {
        const localId = makeLocalRowId();
        if (item.isMissingResi) {
          insertedMissingResiCount += 1;
          newMissingEditableIds[localId] = true;
        } else {
          insertedNormalCount += 1;
        }
        if (item.remark) {
          insertedWithRemarkCount += 1;
        }
        return {
          localId,
          tanggalMasuk: activeTanggal,
          seller: activeSeller,
          resi: item.rawResi,
          resiNorm: item.resiNorm,
          remark: item.remark,
          alasan: activeAlasan,
          dbMatchTanggal: null,
        };
      });

      if (Object.keys(newMissingEditableIds).length > 0) {
        setInlineEditableResiIds((prev) => ({ ...prev, ...newMissingEditableIds }));
      }
      setDraftRows((prev) => [...prev, ...newRows]);
      markEnteringRows(newRows.map((r) => r.localId));
    }

    const errorNotes: string[] = [];
    if (dbCheckWarning) errorNotes.push(dbCheckWarning);
    if (insertedMissingResiCount > 0) {
      errorNotes.push(
        `Perhatian: ${insertedMissingResiCount} baris memiliki Remark tanpa No. Resi (kemungkinan lupa diisi di Excel). Baris tetap dimasukkan dengan No. Resi kosong — harap cek dan lengkapi di tabel.`
      );
    }
    if (invalidCount > 0) {
      errorNotes.push(`${invalidCount} baris dilewati karena panjang resi tidak valid.`);
    }
    if (skippedDueToCap > 0) {
      errorNotes.push(
        `${skippedDueToCap} baris tidak ditambahkan karena batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan.`
      );
    }
    if (errorNotes.length > 0) {
      setInputError(errorNotes.join(' '));
    }

    if (insertedNormalCount > 0) {
      setInputSuccess(
        insertedWithRemarkCount > 0
          ? `${insertedNormalCount} resi + Remark untuk seller "${activeSeller}" berhasil ditambahkan ke tabel.`
          : `${insertedNormalCount} resi untuk seller "${activeSeller}" berhasil ditambahkan ke tabel.`
      );
    } else if (insertedMissingResiCount > 0 && errorNotes.length === 0) {
      setInputSuccess(
        `${insertedMissingResiCount} baris dengan Remark tanpa No. Resi dimasukkan ke tabel untuk dicek.`
      );
    }

    if (duplicateItems.length > 0 || insertedMissingResiCount > 0) {
      if (antiDoubleSound) {
        playDuplicateWarningBeep();
      }
      triggerScanFlash('duplicate');
    } else if (insertedNormalCount > 0) {
      if (antiDoubleSound) {
        playSuccessEntryBeep();
      }
      triggerScanFlash('success');
    }

    if (duplicateItems.length > 0) {
      setBulkDuplicateAlert({
        tanggalMasuk: activeTanggal,
        seller: activeSeller,
        alasan: activeAlasan,
        addedCount: itemsToInsert.length,
        items: duplicateItems,
      });
    }

    setResiInput('');
    if (closeBulkPanelOnDone) {
      setBulkPasteOpen(false);
      setBulkPasteText('');
    }
    window.requestAnimationFrame(() => {
      if (insertedMissingResiCount === 0) {
        resiInputRef.current?.focus();
      }
    });
  };

  const handleResiPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (!pastedText) return;
    const parsed = parseBulkClipboard(pastedText);
    if (parsed.entries.length >= 2 || (parsed.entries.length === 1 && parsed.hasTabColumns)) {
      e.preventDefault();
      void handleBulkProcessResis(parsed.entries, false);
    }
  };

  const handleForceAddDuplicate = () => {
    if (!duplicateAlert) return;
    if (draftRows.length >= RETUR_LIMITS.maxBatchItems) {
      setInputError(
        `Batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan telah tercapai.`
      );
      setDuplicateAlert(null);
      return;
    }
    commitDraftRow({
      tanggal: duplicateAlert.tanggalMasuk,
      sellerName: duplicateAlert.seller,
      rawResi: duplicateAlert.rawResi,
      resiNorm: duplicateAlert.resiNorm,
      alasanName: duplicateAlert.alasan,
      dbMatchTanggal: duplicateAlert.dbMatchTanggal ?? null,
    });
    setDuplicateAlert(null);
  };

  const handleForceAddBulkDuplicates = () => {
    if (!bulkDuplicateAlert) return;
    const remainingSlots = Math.max(0, RETUR_LIMITS.maxBatchItems - draftRows.length);
    if (remainingSlots <= 0) {
      setInputError(
        `Batas maksimal ${RETUR_LIMITS.maxBatchItems} resi per sesi simpan telah tercapai.`
      );
      setBulkDuplicateAlert(null);
      return;
    }

    const toInsert = bulkDuplicateAlert.items.slice(0, remainingSlots);
    const skipped = bulkDuplicateAlert.items.length - toInsert.length;

    const newRows: ReturDraftRow[] = toInsert.map((item) => ({
      localId: makeLocalRowId(),
      tanggalMasuk: bulkDuplicateAlert.tanggalMasuk,
      seller: bulkDuplicateAlert.seller,
      resi: item.rawResi,
      resiNorm: item.resiNorm,
      remark: item.remark,
      alasan: bulkDuplicateAlert.alasan,
      dbMatchTanggal: item.dbMatchTanggal ?? null,
    }));

    setDraftRows((prev) => [...prev, ...newRows]);
    markEnteringRows(newRows.map((r) => r.localId));
    if (toInsert.length > 0) {
      if (antiDoubleSound) {
        playSuccessEntryBeep();
      }
      triggerScanFlash('success');
    }
    setInputSuccess(`${toInsert.length} resi duplikat tetap ditambahkan ke tabel.`);
    if (skipped > 0) {
      setInputError(
        `${skipped} resi lainnya dilewati karena batas maksimal ${RETUR_LIMITS.maxBatchItems} resi tercapai.`
      );
    }
    setBulkDuplicateAlert(null);
    window.requestAnimationFrame(() => {
      resiInputRef.current?.focus();
    });
  };

  const handleUpdateDraftRemark = (localId: string, value: string) => {
    const sliced = value.slice(0, RETUR_LIMITS.remarkMax);
    setDraftRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, remark: sliced } : row))
    );
  };

  const handleRemarkCellPaste = (
    startIndex: number,
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    const pastedText = e.clipboardData.getData('text');
    if (!pastedText) return;
    const parsed = parseRemarkColumnPaste(pastedText);
    if (!parsed.isMultiRow || parsed.values.length === 0) return;

    e.preventDefault();
    setInputError('');
    setInputSuccess('');

    const availableRows = Math.max(0, draftRows.length - startIndex);
    const applyCount = Math.min(parsed.values.length, availableRows);
    const overflowCount = parsed.values.length - applyCount;

    setDraftRows((prev) =>
      prev.map((row, idx) => {
        if (idx < startIndex || idx >= startIndex + applyCount) return row;
        return {
          ...row,
          remark: parsed.values[idx - startIndex],
        };
      })
    );

    if (overflowCount > 0) {
      setInputError(
        `${applyCount} remark berhasil ditempel mulai Baris #${startIndex + 1}, namun ${overflowCount} baris remark lainnya tidak tertempel karena melebihi sisa baris di tabel.`
      );
    } else {
      setInputSuccess(
        `${applyCount} remark berhasil ditempel berurutan mulai Baris #${startIndex + 1}.`
      );
    }
  };

  const handleUpdateDraftResi = (localId: string, value: string) => {
    const sliced = value.slice(0, RETUR_LIMITS.resiMax);
    const resiNorm = normalizeResi(sliced);
    const memMatch =
      resiNorm.length >= RETUR_LIMITS.resiMin
        ? dbItems.find((item) => (item.resiNorm || normalizeResi(item.resi)) === resiNorm)
        : undefined;

    setDraftRows((prev) =>
      prev.map((row) =>
        row.localId === localId
          ? {
              ...row,
              resi: sliced,
              resiNorm,
              dbMatchTanggal: memMatch ? memMatch.tanggalMasuk || '' : null,
            }
          : row
      )
    );
  };

  const handleVerifyDraftResiBlur = async (localId: string) => {
    const target = draftRows.find((r) => r.localId === localId);
    if (!target) return;

    const cleanResi = target.resi.trim();
    const resiNorm = normalizeResi(cleanResi);
    if (!cleanResi || resiNorm.length < RETUR_LIMITS.resiMin) {
      return;
    }

    const otherTableDup = draftRows.some(
      (r) =>
        r.localId !== localId &&
        (r.resiNorm || normalizeResi(r.resi)) === resiNorm
    );

    let dbMatchTanggal = target.dbMatchTanggal ?? null;
    if (dbMatchTanggal === null) {
      const memMatch = dbItems.find(
        (item) => (item.resiNorm || normalizeResi(item.resi)) === resiNorm
      );
      if (memMatch) {
        dbMatchTanggal = memMatch.tanggalMasuk || '';
      } else {
        try {
          const res = await checkResiDuplicateInDb(resiNorm);
          if (res.exists) {
            dbMatchTanggal = res.tanggalMasuk || '';
          }
        } catch {
          // Non-fatal; save check will re-verify
        }
      }
    }

    setDraftRows((prev) =>
      prev.map((row) =>
        row.localId === localId
          ? { ...row, resi: cleanResi, resiNorm, dbMatchTanggal }
          : row
      )
    );
    setInlineEditableResiIds((prev) => {
      if (!prev[localId]) return prev;
      const next = { ...prev };
      delete next[localId];
      return next;
    });

    if (otherTableDup || dbMatchTanggal !== null) {
      if (antiDoubleSound) {
        playDuplicateWarningBeep();
      }
      triggerScanFlash('duplicate');
      onNotify(
        `Perhatian: No. Resi ${cleanResi} terdeteksi dobel (${
          otherTableDup ? 'ada di tabel ini' : 'sudah ada di database'
        }).`
      );
    }
  };

  const handleRemoveDraftRow = (localId: string) => {
    if (exitingRowIds[localId]) return;
    setInputError('');
    const clearInlineFlag = () => {
      setInlineEditableResiIds((prev) => {
        if (!prev[localId]) return prev;
        const next = { ...prev };
        delete next[localId];
        return next;
      });
    };
    if (isMotionReduced()) {
      clearInlineFlag();
      setDraftRows((prev) => prev.filter((row) => row.localId !== localId));
      return;
    }
    setExitingRowIds((prev) => ({ ...prev, [localId]: true }));
    window.setTimeout(() => {
      clearInlineFlag();
      setDraftRows((prev) => prev.filter((row) => row.localId !== localId));
      setExitingRowIds((prev) => {
        const next = { ...prev };
        delete next[localId];
        return next;
      });
    }, 160);
  };

  const validateAllRowsForAction = (): string => {
    if (!isPetugasValid) return petugasInvalidReason;
    if (draftRows.length === 0) return 'Belum ada resi di tabel laporan.';
    if (draftRows.length > RETUR_LIMITS.maxBatchItems) {
      return `Jumlah paket (${draftRows.length} resi) melebihi batas maksimal ${RETUR_LIMITS.maxBatchItems} resi dalam satu sesi simpan. Hapus sebagian baris agar maksimal ${RETUR_LIMITS.maxBatchItems} resi.`;
    }
    for (let i = 0; i < draftRows.length; i++) {
      const r = draftRows[i];
      if (!r.resi.trim() || !r.resiNorm || r.resiNorm.length < RETUR_LIMITS.resiMin) {
        return `Baris #${i + 1}: No. Resi masih kosong / tidak valid${
          r.remark.trim() ? ` (Remark: ${r.remark.trim()})` : ''
        }. Lengkapi No. Resi atau hapus baris tersebut.`;
      }
      if (!r.seller.trim()) {
        return `Baris #${i + 1} (${r.resi}): Nama seller tidak boleh kosong.`;
      }
      if (!r.alasan.trim() || r.alasan.trim().length < 2) {
        return `Baris #${i + 1} (${r.resi}): Alasan pengembalian tidak boleh kosong.`;
      }
    }
    return '';
  };

  const handleConfirmClearDraft = () => {
    const clearedCount = draftRows.length;
    setDraftRows([]);
    setInlineEditableResiIds({});
    setDuplicateAlert(null);
    setBulkDuplicateAlert(null);
    setInputError('');
    setConfirmClearDraftOpen(false);
    setPrintPreviewOpen(false);
    setInputSuccess(`Daftar sementara (${clearedCount} resi) telah dihapus.`);
    window.requestAnimationFrame(() => {
      resiInputRef.current?.focus();
    });
  };

  // Trigger window.print() reliably right after activePrintSnapshot commits to DOM
  useEffect(() => {
    if (printRequestNonce === 0 || !activePrintSnapshot) return;
    document.body.classList.add('printing-retur-report');
    const cleanup = () => {
      document.body.classList.remove('printing-retur-report');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    const raf = window.requestAnimationFrame(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    });

    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [printRequestNonce, activePrintSnapshot]);

  const triggerSnapshotPrint = (snapshot: PrintReportSnapshot) => {
    setActivePrintSnapshot(snapshot);
    setPrintRequestNonce((n) => n + 1);
  };

  const handleOpenPrintPreview = () => {
    setInputError('');
    setInputSuccess('');
    const err = validateAllRowsForAction();
    if (err) {
      setInputError(err);
      return;
    }
    setPrintPreviewOpen(true);
  };

  const handleOpenSaveConfirm = () => {
    setInputError('');
    setInputSuccess('');
    const err = validateAllRowsForAction();
    if (err) {
      setInputError(err);
      return;
    }
    setConfirmSaveOpen(true);
  };

  const handleConfirmSaveBatch = async () => {
    if (savingBatch) return;
    setInputError('');
    const err = validateAllRowsForAction();
    if (err) {
      setConfirmSaveOpen(false);
      setInputError(err);
      return;
    }

    const petugasSnapshot = trimmedPetugas;
    const printDateSnapshot = formatReturDateIndonesian(getTodayDateKey());
    const rowsSnapshot = draftRows.map((r) => ({
      key: r.localId,
      tanggalMasuk: r.tanggalMasuk,
      seller: r.seller,
      resi: r.resi,
      remark: r.remark,
      alasan: r.alasan,
    }));

    setSavingBatch(true);
    try {
      const result = await saveReturBatch(currentUser, {
        petugasName: petugasSnapshot,
        batchTanggal: tanggalMasuk.trim() || getTodayDateKey(),
        rows: draftRows.map((r) => ({
          tanggalMasuk: r.tanggalMasuk,
          seller: r.seller,
          resi: r.resi,
          remark: r.remark,
          alasan: r.alasan,
        })),
      });

      const savedSnapshot: PrintReportSnapshot = {
        batchCode: result.batchId,
        petugasName: petugasSnapshot,
        printDateFormatted: printDateSnapshot,
        isReprint: false,
        rows: rowsSnapshot,
      };

      // Reset table & clear Petugas Name after successful save
      setDraftRows([]);
      setPetugasName('');
      setResiInput('');
      setConfirmSaveOpen(false);
      setPrintPreviewOpen(false);
      setLastSavedSnapshot(savedSnapshot);
      setDbLoadedOnce(false);

      const msg = `${result.count} resi serah terima return berhasil disimpan dengan No. Laporan ${result.batchId}.`;
      setInputSuccess(msg);
      onNotify(msg);

      // Immediately print the saved batch with its unique batch marker stamped
      triggerSnapshotPrint(savedSnapshot);
    } catch (saveErr) {
      setConfirmSaveOpen(false);
      setInputError(
        saveErr instanceof Error
          ? saveErr.message
          : 'Gagal menyimpan ke database. Draft tabel Anda tetap tersimpan.'
      );
    } finally {
      setSavingBatch(false);
    }
  };

  // --- Sub-Tab 2: Database View & Actions ---
  const [dbViewMode, setDbViewMode] = useState<'items' | 'batches'>('items');
  const [loadingReprintBatchId, setLoadingReprintBatchId] = useState<string | null>(null);
  const [downloadingExcelBatchId, setDownloadingExcelBatchId] = useState<string | null>(null);

  const [editItem, setEditItem] = useState<ReturItem | null>(null);
  const [editTanggal, setEditTanggal] = useState('');
  const [editSeller, setEditSeller] = useState('');
  const [editResi, setEditResi] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [editAlasan, setEditAlasan] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<ReturItem | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [dbActionError, setDbActionError] = useState('');

  const loadDatabaseRange = async (start: string, end: string) => {
    const cleanStart = start.trim();
    const cleanEnd = end.trim();
    if (!cleanStart || !cleanEnd) {
      setDbActionError('Isi Dari Tanggal dan Sampai Tanggal terlebih dahulu.');
      return;
    }
    if (cleanStart > cleanEnd) {
      setDbActionError('Dari Tanggal tidak boleh melebihi Sampai Tanggal.');
      return;
    }
    setDbActionError('');
    setDbLoading(true);
    try {
      const result = await fetchReturItemsByDateRange({
        startDate: cleanStart,
        endDate: cleanEnd,
        maxLimit: 2500,
      });
      setDbItems(result.items);
      setDbTruncated(result.truncated);
      setDbStartDate(cleanStart);
      setDbEndDate(cleanEnd);
      setLoadedRange({ start: cleanStart, end: cleanEnd });
      setDbIsServerSearchResult(false);
      setDbServerSearchLabel('');
      setDbLoadedOnce(true);
    } catch (err) {
      setDbActionError(
        err instanceof Error ? err.message : 'Gagal memuat data serah terima return dari server.'
      );
      setDbLoadedOnce(true);
    } finally {
      setDbLoading(false);
    }
  };

  const handleServerSearch = async (rawQuery = dbSearch) => {
    const clean = rawQuery.trim();
    if (clean.length < 2) {
      setDbActionError('Masukkan minimal 2 karakter No. Resi atau No. Laporan (RTR-...) untuk mencari di server.');
      return;
    }
    setDbActionError('');
    setDbSearchingServer(true);
    try {
      const results = await searchReturItemsInServer(clean);
      setDbItems(results);
      setDbTruncated(false);
      setDbIsServerSearchResult(true);
      setDbServerSearchLabel(clean);
      setDbLoadedOnce(true);
    } catch (err) {
      setDbActionError(
        err instanceof Error ? err.message : `Gagal mencari "${clean}" di server.`
      );
    } finally {
      setDbSearchingServer(false);
    }
  };

  useEffect(() => {
    if (subTab === 'database' && !dbLoadedOnce && !dbLoading) {
      void loadDatabaseRange(dbStartDate || defaultDbStart, dbEndDate || defaultDbEnd);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, dbLoadedOnce]);

  const filteredDatabaseItems = useMemo(() => {
    const q = dbSearch.trim().toLowerCase();
    return dbItems.filter((item) => {
      if (!dbIsServerSearchResult) {
        if (dbStartDate && item.tanggalMasuk < dbStartDate) return false;
        if (dbEndDate && item.tanggalMasuk > dbEndDate) return false;
      }
      if (!q) return true;
      if (
        dbIsServerSearchResult &&
        q === dbServerSearchLabel.trim().toLowerCase()
      ) {
        return true;
      }
      const formattedDate = formatReturDateIndonesian(item.tanggalMasuk).toLowerCase();
      return (
        item.batchId.toLowerCase().includes(q) ||
        item.resi.toLowerCase().includes(q) ||
        item.resiNorm.toLowerCase().includes(q) ||
        item.seller.toLowerCase().includes(q) ||
        item.petugasName.toLowerCase().includes(q) ||
        item.tanggalMasuk.toLowerCase().includes(q) ||
        formattedDate.includes(q) ||
        item.remark.toLowerCase().includes(q) ||
        item.alasan.toLowerCase().includes(q)
      );
    });
  }, [
    dbItems,
    dbSearch,
    dbStartDate,
    dbEndDate,
    dbIsServerSearchResult,
    dbServerSearchLabel,
  ]);

  const groupedDatabaseBatches = useMemo(() => {
    const map = new Map<
      string,
      {
        batchId: string;
        petugasName: string;
        savedByName: string;
        savedAt: Date | null;
        sellers: string[];
        count: number;
      }
    >();
    for (const item of filteredDatabaseItems) {
      const key = item.batchId || `item_${item.id}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          batchId: key,
          petugasName: item.petugasName,
          savedByName: item.savedByName,
          savedAt: item.savedAt,
          sellers: item.seller ? [item.seller] : [],
          count: 1,
        });
      } else {
        existing.count += 1;
        if (item.seller && !existing.sellers.includes(item.seller)) {
          existing.sellers.push(item.seller);
        }
        if (item.savedAt && (!existing.savedAt || item.savedAt > existing.savedAt)) {
          existing.savedAt = item.savedAt;
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0)
    );
  }, [filteredDatabaseItems]);

  const handleOpenReprintBatch = async (batchId: string) => {
    const cleanId = batchId.trim();
    if (!cleanId) return;
    setDbActionError('');
    setLoadingReprintBatchId(cleanId);
    try {
      let items = await getReturItemsByBatchId(cleanId);
      if (items.length === 0) {
        items = dbItems.filter((item) => item.batchId === cleanId);
      }
      if (items.length === 0) {
        setDbActionError(
          `Tidak ditemukan data resi untuk No. Laporan "${cleanId}". Pastikan nomor penanda benar.`
        );
        return;
      }
      const first = items[0];
      setReprintPreviewSnapshot({
        batchCode: cleanId,
        petugasName: first.petugasName || '-',
        printDateFormatted: formatReturDateIndonesian(getTodayDateKey()),
        isReprint: true,
        rows: items.map((item) => ({
          key: item.id,
          tanggalMasuk: item.tanggalMasuk,
          seller: item.seller,
          resi: item.resi,
          remark: item.remark,
          alasan: item.alasan,
        })),
      });
    } catch (err) {
      setDbActionError(
        err instanceof Error
          ? err.message
          : `Gagal memuat ulang laporan ${cleanId} untuk dicetak.`
      );
    } finally {
      setLoadingReprintBatchId(null);
    }
  };

  const handleDownloadBatchExcel = async (batchId: string) => {
    const cleanId = batchId.trim();
    if (!cleanId) return;
    setDbActionError('');
    setDownloadingExcelBatchId(cleanId);
    try {
      let items = await getReturItemsByBatchId(cleanId);
      if (items.length === 0) {
        items = dbItems.filter((item) => item.batchId === cleanId);
      }
      if (items.length === 0) {
        setDbActionError(
          `Tidak ditemukan data resi untuk No. Laporan "${cleanId}". Pastikan nomor penanda benar.`
        );
        return;
      }

      await downloadExcelXlsx({
        filename: `laporan-return-${cleanId}.xlsx`,
        sheetName: cleanId,
        headers: [
          'No',
          'No. Laporan',
          'Tanggal Masuk',
          'Nama Seller',
          'No. Resi',
          'Remark',
          'Alasan Pengembalian',
          'Nama Petugas',
          'Disimpan Oleh',
          'Waktu Simpan',
        ],
        rows: items.map((item, idx) => [
          idx + 1,
          item.batchId,
          formatReturDateIndonesian(item.tanggalMasuk),
          item.seller,
          item.resi,
          item.remark,
          item.alasan,
          item.petugasName,
          item.savedByName,
          formatDateTimeId(item.savedAt),
        ]),
      });
      onNotify(`File Excel untuk laporan ${cleanId} (${items.length} resi) berhasil diunduh.`);
    } catch (err) {
      setDbActionError(
        err instanceof Error
          ? err.message
          : `Gagal mengunduh Excel untuk laporan ${cleanId}.`
      );
    } finally {
      setDownloadingExcelBatchId(null);
    }
  };

  const handleDownloadBatchesExcel = async () => {
    if (filteredDatabaseItems.length === 0) return;
    setDbActionError('');
    try {
      const sorted = [...filteredDatabaseItems].sort((a, b) => {
        const timeDiff = (b.savedAt?.getTime() || 0) - (a.savedAt?.getTime() || 0);
        if (timeDiff !== 0) return timeDiff;
        return a.batchId.localeCompare(b.batchId);
      });
      await downloadExcelXlsx({
        filename: `rekap-laporan-return-${getTodayDateKey()}.xlsx`,
        sheetName: 'Rekap Per No Laporan',
        headers: [
          'No',
          'No. Laporan',
          'Tanggal Masuk',
          'Nama Seller',
          'No. Resi',
          'Remark',
          'Alasan Pengembalian',
          'Nama Petugas',
          'Disimpan Oleh',
          'Waktu Simpan',
        ],
        rows: sorted.map((item, idx) => [
          idx + 1,
          item.batchId,
          formatReturDateIndonesian(item.tanggalMasuk),
          item.seller,
          item.resi,
          item.remark,
          item.alasan,
          item.petugasName,
          item.savedByName,
          formatDateTimeId(item.savedAt),
        ]),
      });
      onNotify(
        `File Excel (${groupedDatabaseBatches.length} laporan / ${sorted.length} resi) berhasil diunduh.`
      );
    } catch (err) {
      setDbActionError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunduh rekap file Excel.'
      );
    }
  };

  const handleDownloadCsv = () => {
    if (filteredDatabaseItems.length === 0) return;
    const headers = [
      'Tanggal Masuk',
      'Nama Seller',
      'No. Resi',
      'Remark',
      'Alasan Pengembalian',
      'Nama Petugas',
      'Disimpan Oleh',
      'Waktu Simpan',
      'No. Laporan',
    ];
    const lines = [
      headers.map((h) => sanitizeCsvCell(h)).join(','),
      ...filteredDatabaseItems.map((item) =>
        [
          sanitizeCsvCell(formatReturDateIndonesian(item.tanggalMasuk)),
          sanitizeCsvCell(item.seller),
          sanitizeCsvTextIdentifierCell(item.resi),
          sanitizeCsvTextIdentifierCell(item.remark),
          sanitizeCsvCell(item.alasan),
          sanitizeCsvCell(item.petugasName),
          sanitizeCsvCell(item.savedByName),
          sanitizeCsvCell(formatDateTimeId(item.savedAt)),
          sanitizeCsvTextIdentifierCell(item.batchId),
        ].join(',')
      ),
    ];
    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `serah-terima-return-${getTodayDateKey()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const openEditModal = (item: ReturItem) => {
    setEditError('');
    setDbActionError('');
    setEditItem(item);
    setEditTanggal(item.tanggalMasuk);
    setEditSeller(item.seller);
    setEditResi(item.resi);
    setEditRemark(item.remark);
    setEditAlasan(item.alasan);
  };

  const handleSaveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem || savingEdit) return;
    setEditError('');
    setSavingEdit(true);
    try {
      await updateReturItem(currentUser, editItem, {
        tanggalMasuk: editTanggal,
        seller: editSeller,
        resi: editResi,
        remark: editRemark,
        alasan: editAlasan,
      });
      const updatedId = editItem.id;
      const nextTanggal = editTanggal.trim();
      const nextSeller = editSeller.trim().slice(0, RETUR_LIMITS.sellerMax);
      const nextResi = editResi.trim().slice(0, RETUR_LIMITS.resiMax);
      const nextResiNorm = normalizeResi(nextResi).slice(0, RETUR_LIMITS.resiMax);
      const nextRemark = editRemark.trim().slice(0, RETUR_LIMITS.remarkMax);
      const nextAlasan = editAlasan.trim().slice(0, RETUR_LIMITS.alasanMax);
      setDbItems((prev) =>
        prev.map((row) =>
          row.id === updatedId
            ? {
                ...row,
                tanggalMasuk: nextTanggal,
                seller: nextSeller,
                resi: nextResi,
                resiNorm: nextResiNorm,
                remark: nextRemark,
                alasan: nextAlasan,
                updatedBy: currentUser.uid,
                updatedAt: new Date(),
              }
            : row
        )
      );
      setEditItem(null);
      onNotify(`Data resi ${nextResi} berhasil diperbarui.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui data return.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!deleteTarget || deletingItem) return;
    setDbActionError('');
    setDeletingItem(true);
    try {
      const removedId = deleteTarget.id;
      const removedResi = deleteTarget.resi;
      await deleteReturItem(currentUser, removedId);
      setDbItems((prev) => prev.filter((row) => row.id !== removedId));
      setDeleteTarget(null);
      onNotify(`Resi ${removedResi} berhasil dihapus dari database return.`);
    } catch (err) {
      setDeleteTarget(null);
      setDbActionError(err instanceof Error ? err.message : 'Gagal menghapus data return.');
    } finally {
      setDeletingItem(false);
    }
  };

  // --- Sub-Tab 3: Pengaturan State (Admin Only) ---
  const [newSellerName, setNewSellerName] = useState('');
  const [newReasonName, setNewReasonName] = useState('');
  const [editingMasterId, setEditingMasterId] = useState<string | null>(null);
  const [editingMasterType, setEditingMasterType] = useState<'retur_sellers' | 'retur_reasons' | null>(null);
  const [editingMasterName, setEditingMasterName] = useState('');
  const [savingMaster, setSavingMaster] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [settingsSuccess, setSettingsSuccess] = useState('');

  const handleCreateMasterOption = async (
    collectionName: 'retur_sellers' | 'retur_reasons',
    rawName: string,
    clearInput: () => void
  ) => {
    if (savingMaster) return;
    setSettingsError('');
    setSettingsSuccess('');
    const clean = rawName.trim();
    if (clean.length < 2) {
      setSettingsError('Nama minimal 2 karakter.');
      return;
    }
    const existingList = collectionName === 'retur_sellers' ? returSellers : returReasons;
    if (existingList.some((x) => x.nama.trim().toLowerCase() === clean.toLowerCase())) {
      setSettingsError(`"${clean}" sudah ada di daftar.`);
      return;
    }

    setSavingMaster(true);
    try {
      await saveReturMasterOption(currentUser, collectionName, {
        nama: clean,
        aktif: true,
      });
      clearInput();
      const label = collectionName === 'retur_sellers' ? 'Seller' : 'Alasan pengembalian';
      setSettingsSuccess(`${label} "${clean}" berhasil ditambahkan.`);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingMaster(false);
    }
  };

  const handleSaveMasterRename = async (option: ReturMasterOption, collectionName: 'retur_sellers' | 'retur_reasons') => {
    if (savingMaster) return;
    setSettingsError('');
    setSettingsSuccess('');
    const clean = editingMasterName.trim();
    if (clean.length < 2) {
      setSettingsError('Nama minimal 2 karakter.');
      return;
    }
    setSavingMaster(true);
    try {
      await saveReturMasterOption(currentUser, collectionName, {
        id: option.id,
        nama: clean,
        aktif: option.aktif,
      });
      setEditingMasterId(null);
      setEditingMasterType(null);
      setEditingMasterName('');
      setSettingsSuccess(`Data "${clean}" berhasil diperbarui.`);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Gagal mengubah data.');
    } finally {
      setSavingMaster(false);
    }
  };

  const handleToggleMasterActive = async (
    option: ReturMasterOption,
    collectionName: 'retur_sellers' | 'retur_reasons'
  ) => {
    if (savingMaster) return;
    setSettingsError('');
    setSettingsSuccess('');
    setSavingMaster(true);
    try {
      await saveReturMasterOption(currentUser, collectionName, {
        id: option.id,
        nama: option.nama,
        aktif: !option.aktif,
      });
      setSettingsSuccess(
        `"${option.nama}" sekarang ${!option.aktif ? 'Aktif' : 'Nonaktif'}.`
      );
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Gagal mengubah status aktif.');
    } finally {
      setSavingMaster(false);
    }
  };

  const printTodayFormatted = formatReturDateIndonesian(getTodayDateKey());

  const draftPreviewSnapshot: PrintReportSnapshot = {
    batchCode: '',
    petugasName: trimmedPetugas || '-',
    printDateFormatted: printTodayFormatted,
    isReprint: false,
    rows: draftRows.map((row) => ({
      key: row.localId,
      tanggalMasuk: row.tanggalMasuk,
      seller: row.seller,
      resi: row.resi,
      remark: row.remark,
      alasan: row.alasan,
    })),
  };

  const renderPrintSheetDocument = (snapshot: PrintReportSnapshot) => (
    <>
      <div className="border-b-2 border-black pb-2 mb-2.5">
        <div className="text-center text-black">
          <div className="text-[11px] font-bold tracking-[0.18em] uppercase">
            JNE Salatiga
          </div>
          <h1 className="text-base font-bold tracking-wide uppercase mt-0.5">
            LAPORAN SERAH TERIMA PENGEMBALIAN PAKET
          </h1>
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-black">
          <div className="space-y-0.5">
            <div>
              <strong>No. Laporan:</strong>{' '}
              <span className="font-mono font-bold">
                {snapshot.batchCode || '(Dibuat otomatis saat Simpan & Cetak)'}
              </span>
              {snapshot.isReprint ? ' (Cetak Ulang)' : ''}
            </div>
            <div>
              <strong>Petugas:</strong> {snapshot.petugasName || '-'}
            </div>
          </div>
          <div className="text-right space-y-0.5">
            <div>
              <strong>Tanggal cetak:</strong> {snapshot.printDateFormatted}
            </div>
            <div className="tabular-nums">
              <strong>Total paket:</strong> {snapshot.rows.length} resi
            </div>
          </div>
        </div>
      </div>

      <div className="retur-print-signature-block mb-3 text-black">
        <p className="text-[11px] mb-2">
          Telah dilakukan serah terima paket return sebanyak{' '}
          <strong className="tabular-nums">{snapshot.rows.length} resi</strong> sesuai rincian daftar terlampir di bawah ini:
        </p>
        <div className="grid grid-cols-2 gap-6 text-xs text-center">
          <div className="border border-black px-3 py-2">
            <div>Diserahkan oleh,</div>
            <div className="h-12" />
            <div>( .................... )</div>
            <div className="mt-0.5 font-semibold">Kurir / Admin Gudang — JNE Salatiga</div>
          </div>
          <div className="border border-black px-3 py-2">
            <div>Diterima oleh,</div>
            <div className="h-12" />
            <div>( .................... )</div>
            <div className="mt-0.5 font-semibold">Pihak Seller</div>
          </div>
        </div>
      </div>

      <table className="w-full border-collapse text-[11px] text-black">
        <thead>
          <tr>
            <th className="border border-black px-2 py-1.5 text-center w-8">No</th>
            <th className="border border-black px-2 py-1.5 text-left">Tanggal Masuk</th>
            <th className="border border-black px-2 py-1.5 text-left">Nama Seller</th>
            <th className="border border-black px-2 py-1.5 text-left">No. Resi</th>
            <th className="border border-black px-2 py-1.5 text-left">Remark</th>
            <th className="border border-black px-2 py-1.5 text-left">Alasan Pengembalian</th>
          </tr>
        </thead>
        <tbody>
          {snapshot.rows.map((row, idx) => (
            <tr key={row.key}>
              <td className="border border-black px-2 py-1.5 text-center tabular-nums">
                {idx + 1}
              </td>
              <td className="border border-black px-2 py-1.5 whitespace-nowrap">
                {formatReturDateIndonesian(row.tanggalMasuk)}
              </td>
              <td className="border border-black px-2 py-1.5">{row.seller}</td>
              <td className="border border-black px-2 py-1.5 font-mono">{row.resi}</td>
              <td className="border border-black px-2 py-1.5">{row.remark || '-'}</td>
              <td className="border border-black px-2 py-1.5">{row.alasan}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2.5 text-[11px] font-semibold text-right text-black tabular-nums">
        — Akhir Daftar • Total paket: {snapshot.rows.length} resi —
      </div>
    </>
  );

  return (
    <div className="space-y-5">
      {/* Screen-Only Workspace UI (automatically hidden ONLY when printing Retur report) */}
      <div className="retur-screen-only space-y-5">
        {/* Header & Sub-Tabs */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0F3D4C] text-white flex items-center justify-center shrink-0">
                <PackageMinus className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-[#0F3D4C]">
                  Serah Terima Paket Return
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  Catat paket return untuk diserahkan ke seller, cetak berita acara A4, dan arsipkan ke database cabang.
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setSubTab('input')}
                className={`ui-btn-interactive inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'input'
                    ? 'bg-[#0F3D4C] text-white shadow-xs'
                    : 'text-slate-700 hover:text-[#0F3D4C]'
                }`}
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Input Harian
              </button>
              <button
                type="button"
                onClick={() => setSubTab('database')}
                className={`ui-btn-interactive inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  subTab === 'database'
                    ? 'bg-[#0F3D4C] text-white shadow-xs'
                    : 'text-slate-700 hover:text-[#0F3D4C]'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                Database{dbLoadedOnce ? ` (${dbItems.length})` : ''}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setSubTab('settings')}
                  className={`ui-btn-interactive inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'settings'
                      ? 'bg-[#0F3D4C] text-white shadow-xs'
                      : 'text-slate-700 hover:text-[#0F3D4C]'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  Pengaturan
                </button>
              )}
            </div>
          </div>
        </section>

        {/* SUB-TAB 1: INPUT HARIAN */}
        {subTab === 'input' && (
          <div key="retur-tab-input" className="ui-tab-enter space-y-5">
            {inputSuccess && (
              <div
                role="status"
                className="ui-alert-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div>{inputSuccess}</div>
                    {lastSavedSnapshot && (
                      <div className="text-[11px] text-emerald-800">
                        Nomor penanda laporan:{' '}
                        <strong className="font-mono">{lastSavedSnapshot.batchCode}</strong> — simpan atau catat nomor ini jika ingin mencetak ulang di tab Database.
                      </div>
                    )}
                  </div>
                </div>
                {lastSavedSnapshot && (
                  <button
                    type="button"
                    onClick={() => setReprintPreviewSnapshot(lastSavedSnapshot)}
                    className="ui-btn-interactive inline-flex items-center gap-1.5 self-start sm:self-center rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Ulang Laporan Ini
                  </button>
                )}
              </div>
            )}

            {inputError && (
              <div
                role="alert"
                className="ui-alert-enter flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#C83232]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{inputError}</span>
              </div>
            )}

            {/* Setup Card */}
            <section className="ui-card-lift rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-[#0F3D4C]">
                    Pengaturan Sesi Input
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Isi Nama Petugas secara manual di setiap sesi serah terima (tidak diisi otomatis dari akun login).
                  </p>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Draft tersimpan otomatis di perangkat ini
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Nama Petugas (WAJIB) */}
                <div>
                  <label
                    htmlFor="retur-petugas-input"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Nama Petugas <span className="text-[#C83232]">* (Wajib)</span>
                  </label>
                  <input
                    id="retur-petugas-input"
                    type="text"
                    value={petugasName}
                    maxLength={RETUR_LIMITS.petugasMax}
                    onChange={(e) => {
                      setPetugasName(e.target.value);
                      if (inputError) setInputError('');
                    }}
                    placeholder="Ketik nama petugas..."
                    className={`ui-field-focus w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                      isPetugasValid
                        ? 'border-slate-300 focus:border-[#0F3D4C] focus:ring-[#0F3D4C]/20'
                        : 'border-amber-400 bg-amber-50/40 focus:border-[#C83232] focus:ring-[#C83232]/20'
                    }`}
                  />
                  <p
                    className={`mt-1 text-[11px] font-medium ${
                      isPetugasValid ? 'text-emerald-700' : 'text-[#C83232]'
                    }`}
                  >
                    {isPetugasValid
                      ? `Petugas aktif: ${trimmedPetugas}`
                      : petugasInvalidReason}
                  </p>
                </div>

                {/* Tanggal Masuk */}
                <div>
                  <label
                    htmlFor="retur-tanggal-input"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Tanggal Masuk
                  </label>
                  <input
                    id="retur-tanggal-input"
                    type="date"
                    value={tanggalMasuk}
                    onChange={(e) => setTanggalMasuk(e.target.value)}
                    className="ui-field-focus w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/20"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Format laporan: {formatReturDateIndonesian(tanggalMasuk)}
                  </p>
                </div>

                {/* Nama Seller (Autocomplete) */}
                <div ref={sellerDropdownRef} className="relative">
                  <label
                    htmlFor="retur-seller-input"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Nama Seller <span className="text-[#C83232]">*</span>
                  </label>
                  <input
                    id="retur-seller-input"
                    type="text"
                    value={seller}
                    maxLength={RETUR_LIMITS.sellerMax}
                    onFocus={() => setShowSellerDropdown(true)}
                    onChange={(e) => {
                      setSeller(e.target.value);
                      setShowSellerDropdown(true);
                      if (inputError) setInputError('');
                    }}
                    placeholder="Pilih / ketik nama seller..."
                    autoComplete="off"
                    className="ui-field-focus w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/20"
                  />
                  {showSellerDropdown && filteredSellerSuggestions.length > 0 && (
                    <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                      {filteredSellerSuggestions.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSeller(name);
                            setShowSellerDropdown(false);
                          }}
                          className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 border-b border-slate-100 last:border-b-0"
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-1 text-[11px] text-slate-500">
                    {activeSellerNames.length > 0
                      ? `${activeSellerNames.length} seller terdaftar`
                      : 'Ketik manual atau tambah daftar seller di Pengaturan (Admin)'}
                  </p>
                </div>

                {/* Alasan Pengembalian (Dropdown) */}
                <div>
                  <label
                    htmlFor="retur-alasan-select"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Alasan Pengembalian <span className="text-[#C83232]">*</span>
                  </label>
                  <select
                    id="retur-alasan-select"
                    value={alasan}
                    onChange={(e) => {
                      setAlasan(e.target.value);
                      if (inputError) setInputError('');
                    }}
                    className="ui-field-focus w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/20"
                  >
                    {!activeReasonNames.some(
                      (r) => r.toLowerCase() === alasan.trim().toLowerCase()
                    ) &&
                      alasan.trim() && (
                        <option value={alasan}>{alasan}</option>
                      )}
                    {activeReasonNames.map((reasonName) => (
                      <option key={reasonName} value={reasonName}>
                        {reasonName}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pilihan: Return, Barang Double, Cancel Marketplace, Lain-lain
                  </p>
                </div>
              </div>
            </section>

            {/* Large Barcode / Resi Input + Excel Paste */}
            <section
              className={`ui-card-lift rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3 ${
                scanFlashKind === 'success'
                  ? 'ui-flash-success'
                  : scanFlashKind === 'duplicate'
                    ? 'ui-flash-error'
                    : ''
              }`}
            >
              <form onSubmit={(e) => void handleAddResi(e)} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="retur-resi-input"
                      className="text-sm font-bold text-[#0F3D4C]"
                    >
                      Scan / Ketik No. Resi
                    </label>
                    {checkingResiCount > 0 && (
                      <span className="text-[11px] font-medium text-[#0F3D4C]">
                        Memeriksa resi...
                      </span>
                    )}
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-600 self-start sm:self-auto">
                    <input
                      type="checkbox"
                      checked={antiDoubleSound}
                      onChange={(e) => setAntiDoubleSound(e.target.checked)}
                      className="sr-only peer"
                    />
                    {antiDoubleSound ? (
                      <Volume2 className="w-4 h-4 text-[#0F3D4C] transition-transform duration-150 scale-100" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-400 transition-transform duration-150 scale-95" />
                    )}
                    <span className={antiDoubleSound ? 'text-slate-700' : 'text-slate-400'}>
                      Bunyi scan &amp; peringatan
                    </span>
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0F3D4C]/30 ${
                        antiDoubleSound ? 'bg-[#0F3D4C]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform duration-200 ${
                          antiDoubleSound ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    ref={resiInputRef}
                    id="retur-resi-input"
                    type="text"
                    disabled={!isPetugasValid}
                    readOnly={submittingResi || processingBulk}
                    value={resiInput}
                    maxLength={RETUR_LIMITS.resiMax}
                    onPaste={handleResiPaste}
                    onChange={(e) => {
                      setResiInput(e.target.value);
                      if (duplicateAlert) setDuplicateAlert(null);
                    }}
                    placeholder={
                      !isPetugasValid
                        ? 'Isi Nama Petugas terlebih dahulu'
                        : 'Scan, ketik, atau paste resi / 2 kolom Excel (AWB + Remark)...'
                    }
                    className={`ui-field-focus flex-1 rounded-xl border px-4 py-3.5 text-base sm:text-lg font-mono tracking-wide focus:outline-none focus:ring-2 ${
                      !isPetugasValid
                        ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                        : liveTableMatch || effectiveLiveDbMatch
                          ? 'border-[#C83232] bg-red-50/40 text-slate-900 focus:border-[#C83232] focus:ring-[#C83232]/20'
                          : 'border-slate-300 bg-white text-slate-900 focus:border-[#0F3D4C] focus:ring-[#0F3D4C]/20'
                    }`}
                  />
                  <div className="flex items-stretch gap-2">
                    <button
                      type="submit"
                      disabled={!isPetugasValid || submittingResi || processingBulk}
                      className="ui-btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F3D4C] px-5 py-3.5 text-sm font-bold text-white hover:bg-[#0A2C37] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      {submittingResi ? 'Memeriksa...' : 'Tambah Resi'}
                    </button>
                    <button
                      type="button"
                      disabled={!isPetugasValid || submittingResi || processingBulk}
                      onClick={() => {
                        setBulkPasteOpen((prev) => {
                          const next = !prev;
                          if (next) {
                            window.setTimeout(() => bulkPasteTextareaRef.current?.focus(), 20);
                          }
                          return next;
                        });
                      }}
                      className="ui-btn-interactive inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-xs font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                    >
                      <ClipboardPaste className="w-4 h-4" />
                      Tempel Banyak Resi
                    </button>
                  </div>
                </div>

                {/* Live detection feedback while typing/scanning */}
                {isPetugasValid && (liveTableMatch || effectiveLiveDbMatch) ? (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-[#C83232]"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {liveTableMatch && (
                        <div>
                          No. Resi <span className="font-mono">{typedResiNorm}</span> sudah ada di tabel ini (Baris #{liveTableMatch.rowNumber} · Seller: {liveTableMatch.row.seller}).
                        </div>
                      )}
                      {effectiveLiveDbMatch && (
                        <div>
                          No. Resi <span className="font-mono">{typedResiNorm}</span> sudah tercatat di database ({effectiveLiveDbMatch.tanggalMasuk ? formatReturDateIndonesian(effectiveLiveDbMatch.tanggalMasuk) : 'tanggal tersimpan'}{effectiveLiveDbMatch.seller ? ` · Seller: ${effectiveLiveDbMatch.seller}` : ''}).
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p
                    className={`text-xs font-medium ${
                      !isPetugasValid ? 'text-[#C83232]' : 'text-slate-500'
                    }`}
                  >
                    {!isPetugasValid
                      ? 'Isi Nama Petugas terlebih dahulu agar kolom No. Resi aktif.'
                      : isPetugasValid && typedResiNorm.length >= RETUR_LIMITS.resiMin
                        ? 'Siap ditambahkan — tekan Enter untuk memasukkan ke tabel.'
                        : 'Tekan Enter setelah scan/ketik resi, atau paste daftar 1 kolom (AWB) / 2 kolom (AWB + Remark) langsung dari Excel.'}
                  </p>
                )}
              </form>

              {/* Bulk Paste Drawer / Panel (1-column AWB or 2-column AWB + Remark from Excel) */}
              {bulkPasteOpen && isPetugasValid && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <div>
                      <h3 className="text-xs font-bold text-[#0F3D4C]">
                        Tempel Daftar Resi dari Excel (1 Kolom Resi atau 2 Kolom AWB + Remark)
                      </h3>
                      <p className="text-[11px] text-slate-600">
                        Menggunakan Seller: <strong>{seller.trim() || '-'}</strong> · Alasan:{' '}
                        <strong>{alasan.trim() || '-'}</strong> · Tanggal:{' '}
                        <strong>{formatReturDateIndonesian(tanggalMasuk)}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
                      <span className="text-[#0F3D4C]">
                        {parsedBulkPreview.entries.length} baris terbaca
                        {parsedBulkPreview.hasTabColumns ? ' (AWB + Remark)' : ''}
                      </span>
                      {parsedBulkMissingResiCount > 0 && (
                        <span className="text-amber-700">
                          · {parsedBulkMissingResiCount} tanpa No. Resi
                        </span>
                      )}
                    </div>
                  </div>

                  <textarea
                    ref={bulkPasteTextareaRef}
                    rows={5}
                    value={bulkPasteText}
                    onChange={(e) => setBulkPasteText(e.target.value)}
                    placeholder={
                      'Tempel 1 kolom resi atau copy langsung 2 kolom (AWB & Remark) dari Excel...\nContoh:\nSRGEC21239802026\t11217000\nCM08907787107\t80514305'
                    }
                    className="ui-field-focus w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/20"
                  />

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={processingBulk}
                      onClick={() => {
                        setBulkPasteOpen(false);
                        setBulkPasteText('');
                      }}
                      className="ui-btn-interactive rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={processingBulk || parsedBulkPreview.entries.length === 0}
                      onClick={() => void handleBulkProcessResis(parsedBulkPreview.entries, true)}
                      className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {processingBulk
                        ? 'Memeriksa & Memasukkan...'
                        : `Masukkan ${parsedBulkPreview.entries.length} Baris ke Tabel`}
                    </button>
                  </div>
                </div>
              )}

              {/* Duplicate Alert Modal Popup on Single Blocked Scan/Enter */}
              {duplicateAlert && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 retur-screen-only animate-fade-in">
                  <div
                    role="alert"
                    className="w-full max-w-lg rounded-2xl border border-[#C83232] bg-white p-6 shadow-2xl space-y-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-red-100 text-[#C83232] flex items-center justify-center shrink-0">
                        <ShieldAlert className="w-5 h-5" />
                      </div>
                      <div className="space-y-1.5 text-xs text-red-950 flex-1 min-w-0">
                        <div className="text-sm font-bold text-[#C83232]">
                          RESI DOBEL TERDETEKSI — TIDAK MASUK TABEL
                        </div>
                        <div>
                          No. Resi <strong className="font-mono text-sm">{duplicateAlert.rawResi}</strong> terdeteksi ganda:
                        </div>
                        {duplicateAlert.tableRowNumber !== null && (
                          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-slate-800">
                            • Sudah ada di <strong>tabel ini pada Baris #{duplicateAlert.tableRowNumber}</strong> (Seller: {duplicateAlert.tableSeller || '-'}).
                          </div>
                        )}
                        {duplicateAlert.dbMatchTanggal !== null &&
                          duplicateAlert.dbMatchTanggal !== undefined && (
                            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-slate-800 space-y-0.5">
                              <div>
                                • Sudah ada di <strong>database</strong> tanggal{' '}
                                <strong>
                                  {duplicateAlert.dbMatchTanggal
                                    ? formatReturDateIndonesian(duplicateAlert.dbMatchTanggal)
                                    : 'tersimpan'}
                                </strong>
                              </div>
                              {duplicateAlert.dbSeller && (
                                <div>Seller: {duplicateAlert.dbSeller}</div>
                              )}
                              {duplicateAlert.dbPetugasName && (
                                <div>Petugas Input: {duplicateAlert.dbPetugasName}</div>
                              )}
                            </div>
                          )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setDuplicateAlert(null);
                          window.requestAnimationFrame(() => resiInputRef.current?.focus());
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Abaikan &amp; Scan Resi Lain
                      </button>
                      <button
                        type="button"
                        onClick={handleForceAddDuplicate}
                        className="rounded-xl bg-[#C83232] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A82424]"
                      >
                        Tetap Tambahkan ke Tabel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Bulk Duplicate Summary Modal Popup */}
              {bulkDuplicateAlert && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 retur-screen-only animate-fade-in">
                  <div
                    role="alert"
                    className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[#C83232] bg-white shadow-2xl overflow-hidden"
                  >
                    <div className="px-6 py-4 border-b border-slate-200 bg-red-50 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ShieldAlert className="w-5 h-5 text-[#C83232] shrink-0" />
                        <h3 className="text-sm font-bold text-[#C83232]">
                          {bulkDuplicateAlert.items.length} Resi Dobel Ditahan Saat Paste Massal
                        </h3>
                      </div>
                    </div>

                    <div className="p-6 overflow-y-auto space-y-3 text-xs text-slate-800">
                      <p>
                        {bulkDuplicateAlert.addedCount > 0
                          ? `${bulkDuplicateAlert.addedCount} resi unik sudah berhasil masuk ke tabel. `
                          : ''}
                        Daftar resi di bawah ini terdeteksi ganda sehingga tidak otomatis dimasukkan:
                      </p>
                      <div className="max-h-60 overflow-y-auto rounded-xl border border-red-200 bg-slate-50 divide-y divide-red-100">
                        {bulkDuplicateAlert.items.map((item, idx) => {
                          const reasons: string[] = [];
                          if (item.inPasteFirstLine !== null) {
                            reasons.push(`Dobel di daftar tempel (baris #${item.inPasteFirstLine})`);
                          }
                          if (item.tableRowNumber !== null) {
                            reasons.push(`Sudah di tabel Baris #${item.tableRowNumber}`);
                          }
                          if (item.dbMatchTanggal !== null && item.dbMatchTanggal !== undefined) {
                            const tgl = item.dbMatchTanggal
                              ? formatReturDateIndonesian(item.dbMatchTanggal)
                              : 'tanggal tersimpan';
                            reasons.push(
                              `Sudah di database (${tgl}${item.dbSeller ? ` · ${item.dbSeller}` : ''})`
                            );
                          }
                          return (
                            <div
                              key={`${item.resiNorm}_${idx}`}
                              className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs bg-white"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-slate-900">
                                  {item.rawResi}
                                </span>
                                {item.remark && (
                                  <span className="text-slate-500">
                                    (Remark: {item.remark})
                                  </span>
                                )}
                              </div>
                              <span className="text-[#C83232] font-semibold">
                                {reasons.join(' · ')}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBulkDuplicateAlert(null);
                          window.requestAnimationFrame(() => resiInputRef.current?.focus());
                        }}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        Abaikan Semua yang Dobel
                      </button>
                      <button
                        type="button"
                        onClick={handleForceAddBulkDuplicates}
                        className="rounded-xl bg-[#C83232] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A82424]"
                      >
                        Tetap Tambahkan ({bulkDuplicateAlert.items.length} Resi) ke Tabel
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Draft Table + Total + Print/Save Controls */}
            <section className="ui-card-lift rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <div className="text-base font-bold text-[#0F3D4C] tabular-nums">
                    Total paket: {animatedTotalCount} resi
                  </div>
                  {(tableDuplicateCount > 0 || dbDuplicateCount > 0) && (
                    <p className="text-xs font-semibold text-[#C83232] mt-0.5">
                      Peringatan dobel: {tableDuplicateCount} resi dobel di tabel ini · {dbDuplicateCount} resi sudah pernah ada di database.
                    </p>
                  )}
                  {missingResiCount > 0 && (
                    <p className="text-xs font-semibold text-amber-700 mt-0.5">
                      Peringatan: {missingResiCount} baris belum ada No. Resi — harap cek dan lengkapi sebelum Simpan &amp; Cetak.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={draftRows.length === 0 || savingBatch}
                    onClick={() => setConfirmClearDraftOpen(true)}
                    title={
                      draftRows.length === 0
                        ? 'Daftar sementara masih kosong'
                        : 'Kosongkan semua resi di daftar sementara sebelum simpan & cetak'
                    }
                    className="ui-btn-interactive inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2.5 text-xs font-bold text-[#C83232] hover:bg-red-50 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Daftar
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(actionDisabledReason) || savingBatch}
                    onClick={handleOpenPrintPreview}
                    title={actionDisabledReason || 'Lihat tampilan A4 sebelum simpan & cetak'}
                    className="ui-btn-interactive inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-4 h-4" />
                    Preview Cetak
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(actionDisabledReason) || savingBatch}
                    onClick={handleOpenSaveConfirm}
                    title={
                      actionDisabledReason ||
                      'Simpan semua baris ke database sekaligus mencetak berita acara A4'
                    }
                    className="ui-btn-interactive inline-flex items-center justify-center gap-2 rounded-xl bg-[#C83232] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#A82424] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-4 h-4" />
                    {savingBatch ? 'Menyimpan & Mencetak...' : 'Simpan & Cetak'}
                  </button>
                </div>
              </div>

              {actionDisabledReason && (
                <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  Tombol Preview Cetak &amp; Simpan &amp; Cetak nonaktif:{' '}
                  <strong className="text-slate-900">{actionDisabledReason}</strong>
                </div>
              )}

              {draftRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada resi yang ditambahkan pada sesi ini. Lengkapi pengaturan di atas lalu scan/ketik No. Resi.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        <th className="px-3.5 py-3 w-12">No</th>
                        <th className="px-3.5 py-3">Tanggal Masuk</th>
                        <th className="px-3.5 py-3">Nama Seller</th>
                        <th className="px-3.5 py-3">No. Resi</th>
                        <th className="px-3.5 py-3 min-w-[200px]">
                          Remark{' '}
                          <span className="font-normal normal-case text-slate-400">
                            (bisa paste banyak)
                          </span>
                        </th>
                        <th className="px-3.5 py-3">Alasan Pengembalian</th>
                        <th className="px-3.5 py-3">Status</th>
                        <th className="px-3.5 py-3 text-right w-24">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {draftRows.map((row, idx) => {
                        const isMissingResi =
                          !row.resi.trim() || (row.resiNorm || '').length < RETUR_LIMITS.resiMin;
                        const isInlineEditableResi =
                          isMissingResi || Boolean(inlineEditableResiIds[row.localId]);
                        const isTableDup =
                          !isMissingResi && (tableResiCounts[row.resiNorm] || 0) > 1;
                        const isDbDup =
                          !isMissingResi &&
                          row.dbMatchTanggal !== null &&
                          row.dbMatchTanggal !== undefined;
                        const isDup = isTableDup || isDbDup;
                        const dbDateText = row.dbMatchTanggal
                          ? formatReturDateIndonesian(row.dbMatchTanggal)
                          : 'tanggal tersimpan';
                        const statusParts: string[] = [];
                        if (isMissingResi) statusParts.push('No. Resi kosong — cek & lengkapi');
                        if (isTableDup) statusParts.push('Dobel di tabel ini');
                        if (isDbDup) statusParts.push(`Sudah ada di database (${dbDateText})`);
                        const statusText =
                          statusParts.length > 0 ? statusParts.join(' · ') : 'Siap simpan';

                        const enterDelay = enteringRowDelays[row.localId];
                        const isEntering = enterDelay !== undefined;
                        const isExiting = Boolean(exitingRowIds[row.localId]);

                        return (
                          <tr
                            key={row.localId}
                            style={
                              isEntering
                                ? ({ '--row-delay': `${enterDelay}ms` } as React.CSSProperties)
                                : undefined
                            }
                            className={`${
                              isMissingResi
                                ? 'bg-amber-50 text-amber-950'
                                : isDup
                                  ? 'bg-red-50 text-red-950'
                                  : 'bg-white hover:bg-slate-50/70'
                            } ${isExiting ? 'ui-row-exit' : isEntering ? 'ui-row-enter' : ''}`}
                          >
                            <td className="px-3.5 py-2.5 font-semibold tabular-nums text-slate-700">
                              {idx + 1}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-800">
                              {formatReturDateIndonesian(row.tanggalMasuk)}
                            </td>
                            <td className="px-3.5 py-2.5 font-medium text-slate-900">
                              {row.seller}
                            </td>
                            <td className="px-3.5 py-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {isInlineEditableResi ? (
                                <input
                                  type="text"
                                  value={row.resi}
                                  maxLength={RETUR_LIMITS.resiMax}
                                  onChange={(e) =>
                                    handleUpdateDraftResi(row.localId, e.target.value)
                                  }
                                  onBlur={() => void handleVerifyDraftResiBlur(row.localId)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  placeholder="Isi / scan no. resi..."
                                  aria-label={`No. Resi baris ${idx + 1}`}
                                  className={`ui-field-focus w-44 rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 ${
                                    isMissingResi
                                      ? 'border-amber-400 focus:border-amber-600 focus:ring-amber-400/25'
                                      : 'border-slate-300 focus:border-[#0F3D4C] focus:ring-[#0F3D4C]/15'
                                  }`}
                                />
                              ) : (
                                row.resi
                              )}
                            </td>
                            <td className="px-3.5 py-2">
                              <input
                                type="text"
                                value={row.remark}
                                maxLength={RETUR_LIMITS.remarkMax}
                                onPaste={(e) => handleRemarkCellPaste(idx, e)}
                                onChange={(e) =>
                                  handleUpdateDraftRemark(row.localId, e.target.value)
                                }
                                placeholder="Catatan / paste banyak..."
                                aria-label={`Remark untuk resi ${row.resi || `baris ${idx + 1}`}`}
                                className="ui-field-focus w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                              />
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-800">
                              {row.alasan}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className={
                                  isMissingResi
                                    ? 'font-bold text-amber-800'
                                    : isDup
                                      ? 'font-bold text-[#C83232]'
                                      : 'font-medium text-emerald-700'
                                }
                              >
                                {statusText}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftRow(row.localId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#C83232] hover:bg-red-100 transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Hapus
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SUB-TAB 2: DATABASE */}
        {subTab === 'database' && (
          <div key="retur-tab-database" className="ui-tab-enter space-y-4">
            {dbActionError && (
              <div
                role="alert"
                className="ui-alert-enter flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#C83232]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{dbActionError}</span>
              </div>
            )}

            {/* Search & Date Filter Bar */}
            <section className="ui-card-lift rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
              {/* Quick Preset Period Bar */}
              {(() => {
                const currentMonth = getCurrentMonthRange();
                const prevMonth = getPreviousMonthRange();
                const isLast7Active =
                  !dbIsServerSearchResult &&
                  loadedRange.start === defaultDbStart &&
                  loadedRange.end === defaultDbEnd;
                const isCurrentMonthActive =
                  !dbIsServerSearchResult &&
                  loadedRange.start === currentMonth.start &&
                  loadedRange.end === currentMonth.end;
                const isPrevMonthActive =
                  !dbIsServerSearchResult &&
                  loadedRange.start === prevMonth.start &&
                  loadedRange.end === prevMonth.end;

                return (
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 mr-1">
                        <Calendar className="w-3.5 h-3.5 text-[#0F3D4C]" />
                        Periode Muat:
                      </span>
                      <button
                        type="button"
                        disabled={dbLoading || dbSearchingServer}
                        onClick={() => {
                          setDbSearch('');
                          void loadDatabaseRange(defaultDbStart, defaultDbEnd);
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isLast7Active
                            ? 'bg-[#0F3D4C] text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        7 Hari Terakhir
                      </button>
                      <button
                        type="button"
                        disabled={dbLoading || dbSearchingServer}
                        onClick={() => {
                          setDbSearch('');
                          void loadDatabaseRange(currentMonth.start, currentMonth.end);
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isCurrentMonthActive
                            ? 'bg-[#0F3D4C] text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Bulan Ini
                      </button>
                      <button
                        type="button"
                        disabled={dbLoading || dbSearchingServer}
                        onClick={() => {
                          setDbSearch('');
                          void loadDatabaseRange(prevMonth.start, prevMonth.end);
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isPrevMonthActive
                            ? 'bg-[#0F3D4C] text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Bulan Lalu
                      </button>
                    </div>

                    <div className="text-[11px] font-medium text-slate-600">
                      {dbLoading || dbSearchingServer ? (
                        <span className="text-[#0F3D4C] font-semibold">
                          Memuat data dari server...
                        </span>
                      ) : dbIsServerSearchResult ? (
                        <span>
                          Hasil pencarian server untuk{' '}
                          <strong className="font-mono text-[#0F3D4C]">
                            "{dbServerSearchLabel}"
                          </strong>{' '}
                          ({dbItems.length} resi)
                        </span>
                      ) : (
                        <span>
                          Menampilkan{' '}
                          <strong>{formatReturDateIndonesian(loadedRange.start)}</strong> s/d{' '}
                          <strong>{formatReturDateIndonesian(loadedRange.end)}</strong> (
                          {dbItems.length} resi)
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label
                    htmlFor="retur-db-search"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Cari No. Laporan / Resi / Seller / Petugas
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="retur-db-search"
                      type="text"
                      value={dbSearch}
                      onChange={(e) => setDbSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          dbSearch.trim().length >= 2 &&
                          filteredDatabaseItems.length === 0
                        ) {
                          e.preventDefault();
                          void handleServerSearch(dbSearch);
                        }
                      }}
                      placeholder="Ketik no. laporan (RTR-...), no. resi, seller..."
                      className="ui-field-focus w-full rounded-xl border border-slate-300 pl-9 pr-3.5 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="retur-db-start"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Dari Tanggal
                  </label>
                  <input
                    id="retur-db-start"
                    type="date"
                    value={dbStartDate}
                    onChange={(e) => setDbStartDate(e.target.value)}
                    className="ui-field-focus w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                  />
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="retur-db-end"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Sampai Tanggal
                  </label>
                  <input
                    id="retur-db-end"
                    type="date"
                    value={dbEndDate}
                    onChange={(e) => setDbEndDate(e.target.value)}
                    className="ui-field-focus w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                  />
                </div>

                <div className="md:col-span-4 flex flex-wrap gap-2 md:justify-end">
                  <button
                    type="button"
                    disabled={dbLoading || dbSearchingServer || !dbStartDate || !dbEndDate}
                    onClick={() => void loadDatabaseRange(dbStartDate, dbEndDate)}
                    className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-xl border border-[#0F3D4C] bg-white px-3 py-2 text-xs font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${dbLoading ? 'animate-spin' : ''}`} />
                    Muat Rentang
                  </button>
                  <button
                    type="button"
                    disabled={dbLoading || dbSearchingServer || dbSearch.trim().length < 2}
                    onClick={() => void handleServerSearch(dbSearch)}
                    title="Cari langsung ke seluruh riwayat server berdasarkan No. Resi atau No. Laporan (RTR-...)"
                    className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Cari di Server
                  </button>
                  {(dbSearch ||
                    dbIsServerSearchResult ||
                    dbStartDate !== defaultDbStart ||
                    dbEndDate !== defaultDbEnd) && (
                    <button
                      type="button"
                      disabled={dbLoading || dbSearchingServer}
                      onClick={() => {
                        setDbSearch('');
                        void loadDatabaseRange(defaultDbStart, defaultDbEnd);
                      }}
                      className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={filteredDatabaseItems.length === 0}
                    onClick={handleDownloadCsv}
                    className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh CSV ({filteredDatabaseItems.length})
                  </button>
                </div>
              </div>

              {dbTruncated && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  Data pada rentang ini melebihi 2.500 resi sehingga hanya 2.500 data terbaru yang ditampilkan. Persempit rentang tanggal atau gunakan <strong>Cari di Server</strong> untuk resi/laporan tertentu.
                </div>
              )}

              {dbIsServerSearchResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                  <span>
                    Menampilkan hasil pencarian langsung dari seluruh riwayat server untuk{' '}
                    <strong className="font-mono text-[#0F3D4C]">"{dbServerSearchLabel}"</strong>.
                  </span>
                  <button
                    type="button"
                    disabled={dbLoading}
                    onClick={() => {
                      setDbSearch('');
                      void loadDatabaseRange(defaultDbStart, defaultDbEnd);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-[#0F3D4C] hover:bg-slate-100"
                  >
                    Kembali ke 7 Hari Terakhir
                  </button>
                </div>
              )}

              {!dbIsServerSearchResult &&
                dbStartDate &&
                dbEndDate &&
                dbStartDate <= dbEndDate &&
                (dbStartDate < loadedRange.start || dbEndDate > loadedRange.end) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
                    <span>
                      Rentang tanggal melewati data yang dimuat saat ini. Klik{' '}
                      <strong>Muat Rentang</strong> untuk mengambil data{' '}
                      {formatReturDateIndonesian(dbStartDate)} s/d{' '}
                      {formatReturDateIndonesian(dbEndDate)} dari server.
                    </span>
                    <button
                      type="button"
                      disabled={dbLoading}
                      onClick={() => void loadDatabaseRange(dbStartDate, dbEndDate)}
                      className="rounded-lg bg-[#0F3D4C] px-3 py-1 text-xs font-bold text-white hover:bg-[#0A2C37]"
                    >
                      Muat Rentang Baru
                    </button>
                  </div>
                )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setDbViewMode('items')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      dbViewMode === 'items'
                        ? 'bg-[#0F3D4C] text-white shadow-xs'
                        : 'text-slate-700 hover:text-[#0F3D4C]'
                    }`}
                  >
                    Daftar Resi ({filteredDatabaseItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDbViewMode('batches')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      dbViewMode === 'batches'
                        ? 'bg-[#0F3D4C] text-white shadow-xs'
                        : 'text-slate-700 hover:text-[#0F3D4C]'
                    }`}
                  >
                    Per No. Laporan / Cetak Ulang ({groupedDatabaseBatches.length})
                  </button>
                </div>

                {dbSearch.trim().length >= 2 && filteredDatabaseItems.length === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={dbSearchingServer || dbLoading}
                      onClick={() => void handleServerSearch(dbSearch)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Search className="w-3.5 h-3.5" />
                      {dbSearchingServer
                        ? 'Mencari di server...'
                        : `Cari "${dbSearch.trim()}" di Seluruh Server`}
                    </button>
                    <button
                      type="button"
                      disabled={loadingReprintBatchId !== null}
                      onClick={() => void handleOpenReprintBatch(dbSearch.trim())}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F3D4C] bg-white px-3 py-1.5 text-xs font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {loadingReprintBatchId
                        ? 'Memuat laporan...'
                        : `Cetak Ulang No. Laporan "${dbSearch.trim()}"`}
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Database Table / Batch List */}
            <section className="ui-card-lift rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              {dbLoading || dbSearchingServer ? (
                <div className="p-4 sm:p-5 space-y-3" aria-busy="true" aria-label="Memuat data serah terima return">
                  <div className="text-xs font-medium text-slate-600">
                    Memuat data serah terima return dari server...
                  </div>
                  <div className="space-y-2.5">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-3 items-center py-2 border-b border-slate-100 last:border-b-0"
                      >
                        <div className="ui-skeleton col-span-3 h-3.5 rounded-md" />
                        <div className="ui-skeleton col-span-2 h-3.5 rounded-md" />
                        <div className="ui-skeleton col-span-3 h-3.5 rounded-md" />
                        <div className="ui-skeleton col-span-2 h-3.5 rounded-md" />
                        <div className="ui-skeleton col-span-2 h-3.5 rounded-md" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : filteredDatabaseItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                  <div>
                    {dbIsServerSearchResult
                      ? `Tidak ditemukan resi atau No. Laporan "${dbServerSearchLabel}" di seluruh riwayat server.`
                      : 'Tidak ada data serah terima return yang cocok dengan periode/filter saat ini.'}
                  </div>
                  {!dbIsServerSearchResult && dbSearch.trim().length >= 2 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => void handleServerSearch(dbSearch)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A2C37]"
                      >
                        <Search className="w-3.5 h-3.5" />
                        Cari "{dbSearch.trim()}" di Seluruh Server
                      </button>
                    </div>
                  )}
                </div>
              ) : dbViewMode === 'batches' ? (
                <div>
                  <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      Menampilkan <strong className="text-[#0F3D4C]">{groupedDatabaseBatches.length}</strong> nomor laporan ({filteredDatabaseItems.length} resi)
                    </span>
                    <button
                      type="button"
                      disabled={filteredDatabaseItems.length === 0}
                      onClick={() => void handleDownloadBatchesExcel()}
                      className="ui-btn-interactive inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Download Excel ({groupedDatabaseBatches.length} Laporan)
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[820px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                          <th className="px-3.5 py-3">No. Laporan</th>
                          <th className="px-3.5 py-3">Waktu Simpan</th>
                          <th className="px-3.5 py-3">Nama Petugas</th>
                          <th className="px-3.5 py-3">Seller</th>
                          <th className="px-3.5 py-3">Total Paket</th>
                          <th className="px-3.5 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {groupedDatabaseBatches.map((batch) => {
                          const sellerSummary =
                            batch.sellers.length <= 1
                              ? batch.sellers[0] || '-'
                              : `${batch.sellers[0]} (+${batch.sellers.length - 1} lainnya)`;
                          const isLoadingThis = loadingReprintBatchId === batch.batchId;
                          const isDownloadingThis = downloadingExcelBatchId === batch.batchId;
                          return (
                            <tr key={batch.batchId} className="hover:bg-slate-50/70">
                              <td className="px-3.5 py-3 font-mono font-bold text-[#0F3D4C] whitespace-nowrap">
                                {batch.batchId}
                              </td>
                              <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap">
                                <div className="font-medium text-slate-800">{batch.savedByName}</div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {formatDateTimeId(batch.savedAt)}
                                </div>
                              </td>
                              <td className="px-3.5 py-3 font-medium text-slate-900">
                                {batch.petugasName}
                              </td>
                              <td className="px-3.5 py-3 text-slate-800">{sellerSummary}</td>
                              <td className="px-3.5 py-3 font-bold text-[#0F3D4C] tabular-nums whitespace-nowrap">
                                {batch.count} resi
                              </td>
                              <td className="px-3.5 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={downloadingExcelBatchId !== null}
                                    onClick={() => void handleDownloadBatchExcel(batch.batchId)}
                                    title={`Unduh file Excel (.xlsx) laporan ${batch.batchId}`}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                    {isDownloadingThis ? 'Mengunduh...' : 'Download Excel'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={loadingReprintBatchId !== null}
                                    onClick={() => void handleOpenReprintBatch(batch.batchId)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F3D4C] bg-white px-3 py-1.5 text-[11px] font-bold text-[#0F3D4C] hover:bg-slate-50 disabled:opacity-60"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    {isLoadingThis ? 'Memuat...' : 'Cetak Ulang'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1040px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                        <th className="px-3.5 py-3">No. Laporan</th>
                        <th className="px-3.5 py-3">Tanggal Masuk</th>
                        <th className="px-3.5 py-3">Nama Seller</th>
                        <th className="px-3.5 py-3">No. Resi</th>
                        <th className="px-3.5 py-3">Remark</th>
                        <th className="px-3.5 py-3">Alasan Pengembalian</th>
                        <th className="px-3.5 py-3">Nama Petugas</th>
                        <th className="px-3.5 py-3">Disimpan Oleh / Waktu</th>
                        <th className="px-3.5 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {filteredDatabaseItems.map((item) => {
                        const isLoadingThis = loadingReprintBatchId === item.batchId;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="px-3.5 py-3 font-mono text-[11px] font-semibold text-[#0F3D4C] whitespace-nowrap">
                              {item.batchId}
                            </td>
                            <td className="px-3.5 py-3 whitespace-nowrap text-slate-800">
                              {formatReturDateIndonesian(item.tanggalMasuk)}
                            </td>
                            <td className="px-3.5 py-3 font-medium text-slate-900">
                              {item.seller}
                            </td>
                            <td className="px-3.5 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {item.resi}
                            </td>
                            <td className="px-3.5 py-3 text-slate-700 max-w-[220px]">
                              {item.remark || '-'}
                            </td>
                            <td className="px-3.5 py-3 text-slate-800">{item.alasan}</td>
                            <td className="px-3.5 py-3 font-medium text-slate-900">
                              {item.petugasName}
                            </td>
                            <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap">
                              <div className="font-medium text-slate-800">{item.savedByName}</div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {formatDateTimeId(item.savedAt)}
                                {item.updatedAt ? ' (diedit)' : ''}
                              </div>
                            </td>
                            <td className="px-3.5 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={loadingReprintBatchId !== null}
                                  onClick={() => void handleOpenReprintBatch(item.batchId)}
                                  title={`Cetak ulang laporan ${item.batchId}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F3D4C] hover:bg-slate-50 disabled:opacity-60"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  {isLoadingThis ? 'Memuat...' : 'Cetak Ulang'}
                                </button>
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(item)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F3D4C] hover:bg-slate-50"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDbActionError('');
                                        setDeleteTarget(item);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#C83232] hover:bg-red-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Hapus
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SUB-TAB 3: PENGATURAN (ADMIN ONLY) */}
        {subTab === 'settings' && isAdmin && (
          <div key="retur-tab-settings" className="ui-tab-enter space-y-4">
            {settingsSuccess && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{settingsSuccess}</span>
              </div>
            )}

            {settingsError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#C83232]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{settingsError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Seller Master List */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0F3D4C]">
                    Daftar Seller Return
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Muncul sebagai saran autocomplete pada kolom Nama Seller di Input Harian.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateMasterOption('retur_sellers', newSellerName, () =>
                      setNewSellerName('')
                    );
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newSellerName}
                    maxLength={RETUR_LIMITS.sellerMax}
                    onChange={(e) => setNewSellerName(e.target.value)}
                    placeholder="Tambah nama seller baru..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingMaster}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D4C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </form>

                {returSellers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                    Belum ada seller terdaftar.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {returSellers.map((opt) => {
                      const isEditing =
                        editingMasterId === opt.id && editingMasterType === 'retur_sellers';
                      return (
                        <div
                          key={opt.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
                        >
                          {isEditing ? (
                            <div className="flex-1 flex items-center gap-2">
                              <input
                                type="text"
                                value={editingMasterName}
                                maxLength={RETUR_LIMITS.sellerMax}
                                onChange={(e) => setEditingMasterName(e.target.value)}
                                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingMaster}
                                onClick={() => void handleSaveMasterRename(opt, 'retur_sellers')}
                                className="rounded-lg bg-[#0F3D4C] px-2.5 py-1.5 text-[11px] font-bold text-white"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMasterId(null);
                                  setEditingMasterType(null);
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <div
                                  className={`text-xs font-semibold truncate ${
                                    opt.aktif ? 'text-slate-900' : 'text-slate-400 line-through'
                                  }`}
                                >
                                  {opt.nama}
                                </div>
                                <div
                                  className={`text-[11px] font-medium ${
                                    opt.aktif ? 'text-emerald-700' : 'text-slate-500'
                                  }`}
                                >
                                  {opt.aktif ? 'Aktif' : 'Nonaktif'}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={savingMaster}
                                  onClick={() => {
                                    setEditingMasterId(opt.id);
                                    setEditingMasterType('retur_sellers');
                                    setEditingMasterName(opt.nama);
                                  }}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  disabled={savingMaster}
                                  onClick={() =>
                                    void handleToggleMasterActive(opt, 'retur_sellers')
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                    opt.aktif
                                      ? 'border-red-200 text-[#C83232] hover:bg-red-50'
                                      : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  }`}
                                >
                                  {opt.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Return Reason Master List */}
              <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[#0F3D4C]">
                    Daftar Alasan Pengembalian Tambahan
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Dropdown sudah selalu menyediakan: Return, Barang Double, Cancel Marketplace, dan Lain-lain. Tambahkan opsi tambahan di bawah ini bila diperlukan.
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateMasterOption('retur_reasons', newReasonName, () =>
                      setNewReasonName('')
                    );
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newReasonName}
                    maxLength={RETUR_LIMITS.alasanMax}
                    onChange={(e) => setNewReasonName(e.target.value)}
                    placeholder="Tambah alasan pengembalian baru..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingMaster}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F3D4C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                </form>

                {returReasons.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                    Belum ada alasan kustom tersimpan di database.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {returReasons.map((opt) => {
                      const isEditing =
                        editingMasterId === opt.id && editingMasterType === 'retur_reasons';
                      return (
                        <div
                          key={opt.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
                        >
                          {isEditing ? (
                            <div className="flex-1 flex items-center gap-2">
                              <input
                                type="text"
                                value={editingMasterName}
                                maxLength={RETUR_LIMITS.alasanMax}
                                onChange={(e) => setEditingMasterName(e.target.value)}
                                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={savingMaster}
                                onClick={() => void handleSaveMasterRename(opt, 'retur_reasons')}
                                className="rounded-lg bg-[#0F3D4C] px-2.5 py-1.5 text-[11px] font-bold text-white"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMasterId(null);
                                  setEditingMasterType(null);
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <div
                                  className={`text-xs font-semibold truncate ${
                                    opt.aktif ? 'text-slate-900' : 'text-slate-400 line-through'
                                  }`}
                                >
                                  {opt.nama}
                                </div>
                                <div
                                  className={`text-[11px] font-medium ${
                                    opt.aktif ? 'text-emerald-700' : 'text-slate-500'
                                  }`}
                                >
                                  {opt.aktif ? 'Aktif' : 'Nonaktif'}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={savingMaster}
                                  onClick={() => {
                                    setEditingMasterId(opt.id);
                                    setEditingMasterType('retur_reasons');
                                    setEditingMasterName(opt.nama);
                                  }}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  disabled={savingMaster}
                                  onClick={() =>
                                    void handleToggleMasterActive(opt, 'retur_reasons')
                                  }
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                    opt.aktif
                                      ? 'border-red-200 text-[#C83232] hover:bg-red-50'
                                      : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  }`}
                                >
                                  {opt.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>

      {/* PRINT-ONLY A4 PORTRAIT REPORT SHEET */}
      <section id="retur-print-sheet" className="retur-print-only">
        {activePrintSnapshot ? renderPrintSheetDocument(activePrintSnapshot) : null}
      </section>

      {/* IN-PAGE MODAL: PRE-SAVE PRINT PREVIEW (A4 PORTRAIT) */}
      {printPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6 retur-screen-only">
          <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F3D4C]">
                  Preview Laporan Sebelum Simpan &amp; Cetak (A4 Portrait)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Periksa nama petugas, no. resi, remark, dan total paket. Nomor penanda laporan otomatis dibuat saat Anda menekan Simpan &amp; Cetak.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup preview cetak"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mx-auto max-w-[794px] bg-white border border-slate-300 shadow-md p-6 sm:p-10 rounded-sm">
                {renderPrintSheetDocument(draftPreviewSnapshot)}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                Total siap simpan &amp; cetak:{' '}
                <strong className="text-[#0F3D4C]">{draftRows.length} resi</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Tutup Preview
                </button>
                <button
                  type="button"
                  disabled={savingBatch}
                  onClick={() => {
                    setPrintPreviewOpen(false);
                    handleOpenSaveConfirm();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Simpan &amp; Cetak Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-PAGE MODAL: REPRINT PREVIEW BY BATCH CODE */}
      {reprintPreviewSnapshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6 retur-screen-only">
          <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F3D4C]">
                  Cetak Ulang Laporan —{' '}
                  <span className="font-mono">{reprintPreviewSnapshot.batchCode}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Dokumen resmi serah terima return dengan nomor penanda tersimpan di database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReprintPreviewSnapshot(null)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup cetak ulang"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mx-auto max-w-[794px] bg-white border border-slate-300 shadow-md p-6 sm:p-10 rounded-sm">
                {renderPrintSheetDocument(reprintPreviewSnapshot)}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">
                No. Laporan:{' '}
                <strong className="font-mono text-[#0F3D4C]">
                  {reprintPreviewSnapshot.batchCode}
                </strong>{' '}
                · Total: <strong>{reprintPreviewSnapshot.rows.length} resi</strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReprintPreviewSnapshot(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={downloadingExcelBatchId !== null}
                  onClick={() => void handleDownloadBatchExcel(reprintPreviewSnapshot.batchCode)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {downloadingExcelBatchId === reprintPreviewSnapshot.batchCode
                    ? 'Mengunduh...'
                    : 'Download Excel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const snapshotToPrint = reprintPreviewSnapshot;
                    setReprintPreviewSnapshot(null);
                    triggerSnapshotPrint(snapshotToPrint);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Ulang Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-PAGE CONFIRMATION MODAL: CLEAR ALL DRAFT LIST */}
      {confirmClearDraftOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 retur-screen-only">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#C83232]">
                Hapus Semua Daftar Sementara
              </h3>
              <button
                type="button"
                onClick={() => setConfirmClearDraftOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup konfirmasi hapus daftar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
              <p className="text-sm font-semibold text-slate-900">
                Hapus semua {draftRows.length} resi dari daftar sementara?
              </p>
              <p className="text-slate-600">
                Gunakan opsi ini jika ada kesalahan input atau salah pilih seller/alasan sebelum disimpan &amp; dicetak. Data yang sudah tersimpan di database tidak akan terpengaruh.
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearDraftOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmClearDraft}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Ya, Hapus Semua ({draftRows.length} Resi)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-PAGE CONFIRMATION MODAL: SAVE & PRINT BATCH */}
      {confirmSaveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 retur-screen-only">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F3D4C]">
                Konfirmasi Simpan &amp; Cetak Laporan
              </h3>
              <button
                type="button"
                disabled={savingBatch}
                onClick={() => setConfirmSaveOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup konfirmasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              <p className="text-sm font-semibold text-slate-900">
                Simpan &amp; cetak {draftRows.length} resi sekarang?
              </p>
              <p className="text-slate-600">
                Sistem akan menyimpan seluruh data dengan <strong>Nomor Penanda Laporan (RTR-...)</strong> agar bisa dicetak ulang di tab Database, membuka jendela cetak A4, lalu mengosongkan tabel input.
              </p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 space-y-1">
                <div>
                  <strong>Petugas:</strong> {trimmedPetugas}
                </div>
                <div>
                  <strong>Total paket:</strong> {draftRows.length} resi
                </div>
              </div>
              {dbDuplicateCount > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[#C83232] font-medium">
                  Catatan: Terdapat <strong>{dbDuplicateCount} resi</strong> yang sudah ada di database sebelumnya (tetap akan ikut disimpan dalam laporan ini).
                </div>
              )}
              {tableDuplicateCount > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-900 font-medium">
                  Catatan: Terdapat <strong>{tableDuplicateCount} baris</strong> dengan no. resi ganda di tabel ini.
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingBatch}
                onClick={() => setConfirmSaveOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingBatch}
                onClick={() => void handleConfirmSaveBatch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
              >
                <Printer className="w-3.5 h-3.5" />
                {savingBatch ? 'Menyimpan & Mencetak...' : `Ya, Simpan & Cetak (${draftRows.length} Resi)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-PAGE MODAL: EDIT RETUR ITEM (ADMIN ONLY) */}
      {editItem && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 retur-screen-only">
          <form
            onSubmit={handleSaveEditItem}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F3D4C]">
                Edit Data Serah Terima Return
              </h3>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditItem(null)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {editError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[#C83232] font-medium">
                  {editError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Masuk</label>
                <input
                  type="date"
                  value={editTanggal}
                  onChange={(e) => setEditTanggal(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Seller</label>
                <input
                  type="text"
                  list="retur-edit-sellers"
                  value={editSeller}
                  maxLength={RETUR_LIMITS.sellerMax}
                  onChange={(e) => setEditSeller(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
                <datalist id="retur-edit-sellers">
                  {activeSellerNames.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Resi</label>
                <input
                  type="text"
                  value={editResi}
                  maxLength={RETUR_LIMITS.resiMax}
                  onChange={(e) => setEditResi(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remark</label>
                <input
                  type="text"
                  value={editRemark}
                  maxLength={RETUR_LIMITS.remarkMax}
                  onChange={(e) => setEditRemark(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Alasan Pengembalian
                </label>
                <select
                  value={editAlasan}
                  onChange={(e) => setEditAlasan(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  {!activeReasonNames.some(
                    (r) => r.toLowerCase() === editAlasan.trim().toLowerCase()
                  ) &&
                    editAlasan.trim() && (
                      <option value={editAlasan}>{editAlasan}</option>
                    )}
                  {activeReasonNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditItem(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* IN-PAGE CONFIRMATION MODAL: DELETE RETUR ITEM (ADMIN ONLY) */}
      {deleteTarget && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 retur-screen-only">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#C83232]">
                Hapus Data Resi Return
              </h3>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup hapus"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs text-slate-700">
              <p>
                Yakin ingin menghapus data serah terima untuk resi{' '}
                <strong className="font-mono text-slate-900">{deleteTarget.resi}</strong> (Seller:{' '}
                <strong className="text-slate-900">{deleteTarget.seller}</strong>)?
              </p>
              <p className="text-[11px] text-slate-500">
                Tindakan ini permanen dan hanya dapat dilakukan oleh level Admin / Superadmin.
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteItem()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C83232] px-4 py-2 text-xs font-bold text-white hover:bg-[#A82424] disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingItem ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
