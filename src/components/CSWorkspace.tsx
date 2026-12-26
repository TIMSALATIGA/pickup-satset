import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookUser,
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  MapPin,
  MessageSquarePlus,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  buildSavedCustomerDocId,
  createPickupRequest,
} from '../services/firestoreService';
import {
  FIELD_LIMITS,
  PickupRequest,
  PickupStatus,
  ROLE_LABELS,
  SALATIGA_CENTER_COORDS,
  STATUS_META,
  SavedCustomer,
  StaffAccount,
  UserProfile,
  canExecutePickupTasks,
  formatInputOperatorLabel,
} from '../types';
import {
  buildWhatsAppCustomerConfirmation,
  parseWhatsAppPickupText,
} from '../utils/whatsappParser';
import { copyTextToClipboard, formatPickupCopyText } from '../utils/pickupCopy';
import { LazySalatigaMap } from './LazySalatigaMap';
import { PaginationBar } from './PaginationBar';

const PAGE_SIZE = 50;

interface CSPickupRowProps {
  pickup: PickupRequest;
  isCopied: boolean;
  onCopy: (pickup: PickupRequest) => void;
  onEdit: (pickup: PickupRequest) => void;
  onSelect: (pickup: PickupRequest) => void;
}

const CSPickupRow = memo<CSPickupRowProps>(({ pickup: p, isCopied, onCopy, onEdit, onSelect }) => {
  const meta = STATUS_META[p.status];
  const canEdit = p.status !== 'picked_up' && p.status !== 'failed';
  return (
    <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors">
      <button type="button" onClick={() => onSelect(p)} className="text-left flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {p.ticketCode}
          </span>
          {p.district && (
            <>
              <span aria-hidden="true">·</span>
              <span>Kec. {p.district}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
        </div>
        <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
          {p.customerName}
        </div>
        <div className="text-xs text-slate-500 truncate">
          {p.address} · Kurir: {p.assignedCourierName}
        </div>
        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
          Petugas Input:{' '}
          <span className="font-medium text-slate-700">
            {formatInputOperatorLabel(p.inputOperatorName)}
          </span>
        </div>
        {p.areaMismatchNote && (
          <div className="text-xs font-medium text-[#C83232] mt-1">
            Bukan area: {p.areaMismatchNote}
          </div>
        )}
      </button>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onCopy(p)}
          title="Salin info pickup sebagai teks"
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            isCopied
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {isCopied ? 'Tersalin' : 'Salin'}
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={() => onEdit(p)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelect(p)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Detail
        </button>
      </div>
    </div>
  );
});
CSPickupRow.displayName = 'CSPickupRow';

interface CSWorkspaceProps {
  currentUser: UserProfile;
  pickups: PickupRequest[];
  couriers: StaffAccount[];
  savedCustomers?: SavedCustomer[];
  activeTaskCountByCourier: Record<string, number>;
  hasMorePickups?: boolean;
  onLoadMorePickups?: () => void;
  onSelectPickup: (pickup: PickupRequest) => void;
  onRequestEdit: (pickup: PickupRequest) => void;
  onOpenCustomerDirectory?: () => void;
}

export const CSWorkspace: React.FC<CSWorkspaceProps> = ({
  currentUser,
  pickups,
  couriers,
  savedCustomers = [],
  activeTaskCountByCourier,
  hasMorePickups = false,
  onLoadMorePickups,
  onSelectPickup,
  onRequestEdit,
  onOpenCustomerDirectory,
}) => {
  const activeCouriers = useMemo(
    () => couriers.filter((c) => canExecutePickupTasks(c.role) && c.isActive),
    [couriers]
  );
  const isCsRole = currentUser.role === 'cs';

  const [inputOperatorName, setInputOperatorName] = useState('');
  const [rawWhatsappText, setRawWhatsappText] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: SALATIGA_CENTER_COORDS.lat,
    lng: SALATIGA_CENTER_COORDS.lng,
  });
  const [packageCount, setPackageCount] = useState(1);
  const [estimatedWeightKg, setEstimatedWeightKg] = useState(1);
  const [notes, setNotes] = useState('');
  const [selectedCourierId, setSelectedCourierId] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(false);

  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedCustomerHint, setSelectedCustomerHint] = useState<string | null>(null);
  const customerComboboxRef = useRef<HTMLDivElement | null>(null);

  const [pasteNotice, setPasteNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [lastCreatedReply, setLastCreatedReply] = useState<{
    ticketCode: string;
    message: string;
  } | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  const handleCopyTask = useCallback(async (pickup: PickupRequest) => {
    const ok = await copyTextToClipboard(formatPickupCopyText(pickup));
    if (!ok) return;
    setCopiedTaskId(pickup.id);
    window.setTimeout(() => {
      setCopiedTaskId((prev) => (prev === pickup.id ? null : prev));
    }, 2000);
  }, []);

  const [statusFilter, setStatusFilter] = useState<'all' | 'mismatch' | PickupStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 300);
  const [queuePage, setQueuePage] = useState(1);

  useEffect(() => {
    setQueuePage(1);
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        customerComboboxRef.current &&
        !customerComboboxRef.current.contains(event.target as Node)
      ) {
        setShowCustomerDropdown(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const directoryCandidates = useMemo(() => {
    const byId = new Map<string, SavedCustomer>();
    const knownCompositeIds = new Set<string>();

    for (const sc of savedCustomers) {
      byId.set(sc.id, sc);
      knownCompositeIds.add(
        buildSavedCustomerDocId(sc.customerName, sc.customerPhone, sc.address)
      );
    }

    const fallbackMap = new Map<string, SavedCustomer>();
    for (const p of pickups) {
      const name = p.customerName.trim();
      const phone = p.customerPhone.trim();
      const addr = p.address.trim();
      if (name.length < 2 || phone.length < 8 || addr.length < 5) continue;

      const compositeId = buildSavedCustomerDocId(name, phone, addr);
      if (byId.has(compositeId) || knownCompositeIds.has(compositeId)) continue;

      const existing = fallbackMap.get(compositeId);
      if (!existing) {
        fallbackMap.set(compositeId, {
          id: compositeId,
          customerName: name,
          customerPhone: phone,
          address: addr,
          lat: p.lat,
          lng: p.lng,
          notes: p.notes,
          usageCount: 1,
          lastPickupId: p.id,
          lastTicketCode: p.ticketCode,
          lastPickupAt: p.createdAt,
          createdById: p.createdById,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        });
      } else {
        existing.usageCount += 1;
        if (!existing.notes && p.notes) existing.notes = p.notes;
      }
    }

    return [...byId.values(), ...fallbackMap.values()].sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      const bTime = b.lastPickupAt?.getTime() || b.updatedAt?.getTime() || 0;
      const aTime = a.lastPickupAt?.getTime() || a.updatedAt?.getTime() || 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.customerName.localeCompare(b.customerName, 'id');
    });
  }, [savedCustomers, pickups]);

  const customerSuggestions = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    if (!q) {
      return directoryCandidates.slice(0, 8);
    }

    const scored: Array<{ item: SavedCustomer; score: number }> = [];
    for (const item of directoryCandidates) {
      const nameLower = item.customerName.toLowerCase();
      const addrLower = item.address.toLowerCase();
      const phoneNorm = item.customerPhone.toLowerCase();

      let score = 0;
      if (nameLower.startsWith(q)) score = 4;
      else if (nameLower.includes(q)) score = 3;
      else if (addrLower.includes(q)) score = 2;
      else if (phoneNorm.includes(q)) score = 1;

      if (score > 0) {
        scored.push({ item, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.item.usageCount !== a.item.usageCount) {
        return b.item.usageCount - a.item.usageCount;
      }
      const bTime = b.item.lastPickupAt?.getTime() || b.item.updatedAt?.getTime() || 0;
      const aTime = a.item.lastPickupAt?.getTime() || a.item.updatedAt?.getTime() || 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.item.customerName.localeCompare(b.item.customerName, 'id');
    });

    return scored.slice(0, 10).map((s) => s.item);
  }, [directoryCandidates, customerName]);

  const handleSelectCustomerSuggestion = (item: SavedCustomer) => {
    setCustomerName(item.customerName);
    setCustomerPhone(item.customerPhone);
    setAddress(item.address);
    setCoords({ lat: item.lat, lng: item.lng });
    setNotes(item.notes || '');
    setSelectedCustomerHint(item.customerName);
    setShowCustomerDropdown(false);
    setHighlightedIndex(-1);
  };

  const handleClearAutofilledCustomer = () => {
    setCustomerName('');
    setCustomerPhone('');
    setAddress('');
    setCoords({
      lat: SALATIGA_CENTER_COORDS.lat,
      lng: SALATIGA_CENTER_COORDS.lng,
    });
    setNotes('');
    setSelectedCustomerHint(null);
    setHighlightedIndex(-1);
  };

  const suggestCourier = (): string => {
    if (activeCouriers.length === 0) return '';
    const sorted = [...activeCouriers].sort((a, b) => {
      const aCount = activeTaskCountByCourier[a.linkedUid || a.id] || 0;
      const bCount = activeTaskCountByCourier[b.linkedUid || b.id] || 0;
      return aCount - bCount;
    });
    return sorted[0].linkedUid || sorted[0].id;
  };

  const handleParseWhatsApp = (textToParse: string) => {
    setRawWhatsappText(textToParse);
    if (!textToParse.trim()) return;
    setPasteNotice('');
    const parsed = parseWhatsAppPickupText(textToParse);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
    if (parsed.address) setAddress(parsed.address);
    setPackageCount(parsed.packageCount);
    setEstimatedWeightKg(parsed.estimatedWeightKg);
    if (parsed.notes) setNotes(parsed.notes);
  };

  const handlePasteFromClipboard = async () => {
    setPasteNotice('');
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setPasteNotice(
        'Izin clipboard tidak tersedia. Silakan tempel pesan WhatsApp secara manual di kolom di bawah.'
      );
      return;
    }
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText || !clipboardText.trim()) {
        setPasteNotice(
          'Clipboard kosong. Salin pesan WhatsApp terlebih dahulu atau tempel secara manual.'
        );
        return;
      }
      handleParseWhatsApp(clipboardText);
    } catch {
      setPasteNotice(
        'Akses clipboard ditolak browser. Silakan tempel (Paste) manual di kolom pesan WhatsApp.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedOperator = inputOperatorName.trim();
    if (isCsRole) {
      if (!trimmedOperator) {
        setFormError('Nama Petugas Input wajib diisi (tidak boleh kosong atau hanya spasi).');
        return;
      }
      if (trimmedOperator.length < 2) {
        setFormError('Nama Petugas Input minimal 2 karakter.');
        return;
      }
    } else if (inputOperatorName.length > 0 && trimmedOperator.length < 2) {
      setFormError('Nama Petugas Input tidak boleh hanya spasi (minimal 2 karakter).');
      return;
    }

    const chosenCourier = selectedCourierId
      ? activeCouriers.find((c) => (c.linkedUid || c.id) === selectedCourierId)
      : undefined;

    if (selectedCourierId && !chosenCourier) {
      setFormError('Kurir yang dipilih tidak ditemukan atau tidak aktif.');
      return;
    }

    setSubmitting(true);
    try {
      const { ticketCode } = await createPickupRequest(currentUser, {
        customerName,
        customerPhone,
        address,
        lat: coords.lat,
        lng: coords.lng,
        packageCount,
        estimatedWeightKg,
        notes,
        rawWhatsappText,
        assignedCourierId: chosenCourier ? chosenCourier.linkedUid || chosenCourier.id : '',
        assignedCourierName: chosenCourier ? chosenCourier.displayName : 'Belum Ditugaskan',
        inputOperatorName: trimmedOperator,
      });

      const reply = buildWhatsAppCustomerConfirmation({
        ticketCode,
        customerName: customerName.trim(),
        courierName: chosenCourier
          ? chosenCourier.displayName
          : 'Tim Pickup JNE Salatiga (sedang dijadwalkan)',
      });
      setLastCreatedReply({ ticketCode, message: reply });
      setCopiedReply(false);

      // Reset all form fields to initial values
      setInputOperatorName('');
      setRawWhatsappText('');
      setCustomerName('');
      setCustomerPhone('');
      setAddress('');
      setCoords({
        lat: SALATIGA_CENTER_COORDS.lat,
        lng: SALATIGA_CENTER_COORDS.lng,
      });
      setPackageCount(1);
      setEstimatedWeightKg(1);
      setNotes('');
      setSelectedCourierId('');
      setShowMapPicker(false);
      setShowCustomerDropdown(false);
      setHighlightedIndex(-1);
      setSelectedCustomerHint(null);
      setPasteNotice('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat tiket pickup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReply = async () => {
    if (!lastCreatedReply) return;
    await navigator.clipboard.writeText(lastCreatedReply.message).catch(() => undefined);
    setCopiedReply(true);
    setTimeout(() => setCopiedReply(false), 2000);
  };

  const mismatchPickups = useMemo(
    () => pickups.filter((p) => p.status === 'reassigned_needed'),
    [pickups]
  );

  const filteredPickups = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return pickups.filter((p) => {
      if (statusFilter === 'mismatch' && p.status !== 'reassigned_needed') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'mismatch' &&
        p.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.ticketCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.assignedCourierName.toLowerCase().includes(q) ||
        (p.inputOperatorName || '').toLowerCase().includes(q)
      );
    });
  }, [pickups, statusFilter, debouncedSearch]);

  const pagedPickups = useMemo(() => {
    const start = (queuePage - 1) * PAGE_SIZE;
    return filteredPickups.slice(start, start + PAGE_SIZE);
  }, [filteredPickups, queuePage]);

  return (
    <div className="space-y-6">
      {mismatchPickups.length > 0 && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-[#C83232] shrink-0" />
            <div className="text-sm text-orange-950">
              <strong className="tabular-nums">{mismatchPickups.length} tugas pickup</strong>{' '}
              dilaporkan bukan area kurir. Segera lakukan penugasan ulang ke kurir zona sesuai.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('mismatch')}
            className="rounded-lg bg-[#C83232] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#A82424] whitespace-nowrap"
          >
            Tampilkan Tugas Alih Area
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Input Pickup Form + WhatsApp Parser */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <MessageSquarePlus className="w-5 h-5 text-[#0F3D4C] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">
                  Input Pickup Request (WhatsApp)
                </h2>
                <p className="text-xs text-slate-500">
                  Tempel format pesan WA, pilih pelanggan tersimpan, atau isi manual
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenCustomerDirectory && (
                <button
                  type="button"
                  onClick={onOpenCustomerDirectory}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F3D4C] hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <BookUser className="w-3.5 h-3.5" />
                  Buku Pelanggan
                </button>
              )}
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#0F3D4C]" />
                Paste
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Petugas Input{' '}
                {isCsRole ? (
                  <span className="text-[#C83232]">*</span>
                ) : (
                  <span className="text-slate-400 font-normal">
                    (Opsional — default {currentUser.displayName})
                  </span>
                )}
              </label>
              <input
                type="text"
                required={isCsRole}
                maxLength={FIELD_LIMITS.displayNameMax}
                value={inputOperatorName}
                onChange={(e) => setInputOperatorName(e.target.value)}
                placeholder="Masukkan nama lengkap petugas"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
              {isCsRole && (
                <p className="mt-1 text-[11px] text-slate-500">
                  Wajib diisi oleh petugas yang sedang menginput order di akun bersama Pickup Dispatcher.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tempel Pesan Formulir WhatsApp Pelanggan
              </label>
              <textarea
                rows={4}
                maxLength={FIELD_LIMITS.rawWhatsappMax}
                value={rawWhatsappText}
                onChange={(e) => handleParseWhatsApp(e.target.value)}
                placeholder="Tempel chat WhatsApp dari pelanggan di sini — Nama, No WA, Alamat, Koli, dan Catatan akan terisi otomatis..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:border-[#0F3D4C] focus:bg-white focus:outline-none leading-relaxed"
              />
              {pasteNotice && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  {pasteNotice}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div ref={customerComboboxRef} className="relative">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nama Pengirim / Toko
                  </label>
                  {directoryCandidates.length > 0 && (
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {directoryCandidates.length} tersimpan
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showCustomerDropdown && customerSuggestions.length > 0}
                  aria-autocomplete="list"
                  aria-controls="saved-customer-suggestions"
                  maxLength={FIELD_LIMITS.customerNameMax}
                  value={customerName}
                  onFocus={() => {
                    if (directoryCandidates.length > 0) {
                      setShowCustomerDropdown(true);
                    }
                  }}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setSelectedCustomerHint(null);
                    setShowCustomerDropdown(true);
                    setHighlightedIndex(-1);
                  }}
                  onKeyDown={(e) => {
                    if (!showCustomerDropdown || customerSuggestions.length === 0) {
                      if (e.key === 'ArrowDown' && directoryCandidates.length > 0) {
                        setShowCustomerDropdown(true);
                        setHighlightedIndex(0);
                        e.preventDefault();
                      }
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHighlightedIndex((prev) =>
                        prev < customerSuggestions.length - 1 ? prev + 1 : 0
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHighlightedIndex((prev) =>
                        prev > 0 ? prev - 1 : customerSuggestions.length - 1
                      );
                    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
                      const picked = customerSuggestions[highlightedIndex];
                      if (picked) {
                        e.preventDefault();
                        handleSelectCustomerSuggestion(picked);
                      }
                    } else if (e.key === 'Escape') {
                      setShowCustomerDropdown(false);
                      setHighlightedIndex(-1);
                    }
                  }}
                  placeholder="Ketik nama toko / pengirim..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />

                {showCustomerDropdown && customerSuggestions.length > 0 && (
                  <div
                    id="saved-customer-suggestions"
                    role="listbox"
                    className="absolute left-0 right-0 sm:w-[390px] z-30 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {customerName.trim()
                          ? 'Pelanggan cocok dari riwayat & database'
                          : 'Pelanggan langganan tersimpan'}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowCustomerDropdown(false);
                          setHighlightedIndex(-1);
                        }}
                        className="text-slate-400 hover:text-slate-700"
                        aria-label="Tutup daftar saran"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {customerSuggestions.map((item, idx) => {
                        const isHighlighted = idx === highlightedIndex;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectCustomerSuggestion(item);
                            }}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            className={`w-full text-left px-3 py-2.5 transition-colors ${
                              isHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {item.customerName}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                                {item.customerPhone}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                              {item.address}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 truncate">
                              <span className="tabular-nums shrink-0">
                                {item.usageCount}x pickup
                              </span>
                              {item.notes && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate text-slate-500">{item.notes}</span>
                                </>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedCustomerHint && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#0F3D4C]">
                    <span className="truncate">
                      Terisi otomatis dari data <strong>{selectedCustomerHint}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleClearAutofilledCustomer}
                      className="font-semibold text-slate-500 hover:text-[#C83232] whitespace-nowrap shrink-0"
                    >
                      Kosongkan
                    </button>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  No. WhatsApp
                </label>
                <input
                  type="tel"
                  required
                  maxLength={FIELD_LIMITS.phoneMax}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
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
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. / Gang / No. Rumah / Patokan lokasi"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jml Koli
                </label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  value={packageCount}
                  onChange={(e) => setPackageCount(Math.max(1, Number(e.target.value)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Est. Berat (kg)
                </label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  max={50000}
                  value={estimatedWeightKg}
                  onChange={(e) => setEstimatedWeightKg(Math.max(0.5, Number(e.target.value)))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Titik Koordinat Penjemputan
                </label>
                <button
                  type="button"
                  onClick={() => setShowMapPicker((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F3D4C] hover:underline"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {showMapPicker ? 'Tutup Peta' : 'Pilih Titik di Peta'}
                </button>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                Lat: {coords.lat.toFixed(5)} · Lng: {coords.lng.toFixed(5)} (Default pusat Kota Salatiga)
              </div>
              {showMapPicker && (
                <div className="mt-2">
                  <LazySalatigaMap
                    pickerMode
                    pickedCoords={coords}
                    onPickCoords={setCoords}
                    heightClass="h-[240px]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Klik pada peta Salatiga untuk menggeser pin lokasi pickup.
                  </p>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Tugaskan ke Kurir Area (Opsional)
                </label>
                {activeCouriers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCourierId(suggestCourier())}
                    className="text-[11px] font-semibold text-[#0F3D4C] hover:underline"
                  >
                    Pilih Kurir Tersepi
                  </button>
                )}
              </div>
              <select
                value={selectedCourierId}
                onChange={(e) => setSelectedCourierId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              >
                <option value="">-- Masuk ke Pickup List dulu (Belum Ditugaskan) --</option>
                {activeCouriers.map((c) => {
                  const cId = c.linkedUid || c.id;
                  const count = activeTaskCountByCourier[cId] || 0;
                  return (
                    <option key={c.id} value={cId}>
                      {c.displayName} · {ROLE_LABELS[c.role]}
                      {c.vehicleInfo ? ` (${c.vehicleInfo})` : ''} · {count} aktif
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Biarkan kosong jika ingin menampung order di tab <strong>Pickup List</strong> terlebih dahulu.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Tambahan (Opsional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.notesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Jam buka toko, akses gang, atau instruksi khusus"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            {formError && (
              <p className="text-xs font-medium text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#C83232] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A82424] disabled:opacity-60 transition-colors"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Menyimpan Tiket...'
                : selectedCourierId
                  ? 'Buat Tiket & Kirim Notifikasi Kurir'
                  : 'Simpan Tiket ke Pickup List'}
            </button>
          </form>

          {lastCreatedReply && (
            <div className="mx-5 mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900">
                  Tiket {lastCreatedReply.ticketCode} Terkirim ke Kurir
                </span>
                <button
                  type="button"
                  onClick={handleCopyReply}
                  className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  {copiedReply ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedReply ? 'Tersalin' : 'Salin Balasan WA'}
                </button>
              </div>
              <pre className="text-[11px] text-emerald-950 whitespace-pre-wrap font-sans leading-relaxed">
                {lastCreatedReply.message}
              </pre>
            </div>
          )}
        </section>

        {/* Right: Dispatch Queue */}
        <section className="xl:col-span-7 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Antrean Tugas Pickup</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari tiket / pelanggan..."
                    className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none w-48"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'mismatch' | PickupStatus)
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="all">Semua Status</option>
                  <option value="pending">Masuk Pickup List (Pending)</option>
                  <option value="mismatch">Butuh Alih Area ({mismatchPickups.length})</option>
                  <option value="assigned">Ditugaskan</option>
                  <option value="on_the_way">Menuju Lokasi</option>
                  <option value="arrived">Tiba di Lokasi</option>
                  <option value="picked_up">Selesai Pickup</option>
                  <option value="failed">Gagal Pickup</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {filteredPickups.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada data pickup pada filter ini.
                </div>
              ) : (
                pagedPickups.map((p) => (
                  <CSPickupRow
                    key={p.id}
                    pickup={p}
                    isCopied={copiedTaskId === p.id}
                    onCopy={handleCopyTask}
                    onEdit={onRequestEdit}
                    onSelect={onSelectPickup}
                  />
                ))
              )}
            </div>
            <PaginationBar
              currentPage={queuePage}
              pageSize={PAGE_SIZE}
              totalItems={filteredPickups.length}
              onPageChange={setQueuePage}
              hasMoreServer={hasMorePickups}
              onLoadMoreServer={onLoadMorePickups}
              itemLabel="tugas pickup"
            />
          </div>
        </section>
      </div>
    </div>
  );
};
