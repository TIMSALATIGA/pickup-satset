import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  MessageSquareShare,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  UNDELIVERY_CLOSED_STATUSES,
  UndeliveryItem,
  UndeliveryLog,
  UndeliveryStatus,
  UserProfile,
  calculateUndeliveryAging,
  formatJakartaDateTime,
  formatUndeliveryDateDisplay,
  isUndeliveryClosed,
  swapIsoDayMonth,
} from '../../types';
import {
  UNDELIVERY_LOG_SOURCE_LABELS,
  UNDELIVERY_STATUS_STYLE,
  buildSingleAwbWaText,
  copyToClipboard,
} from './undeliveryUi';

interface UndeliveryDetailDrawerProps {
  item: UndeliveryItem | null;
  currentUser: UserProfile;
  logs: UndeliveryLog[];
  loadingLogs: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onSaveFollowUp: (payload: {
    item: UndeliveryItem;
    statusMonitoring: UndeliveryStatus;
    lastUpdateSistem: string;
    catatan: string;
    isQuickClose?: boolean;
  }) => Promise<void>;
  onSaveEntryDetails: (
    item: UndeliveryItem,
    updates: {
      tglEntry: string;
      shipper: string;
      consignee: string;
      dest: string;
      service: string;
      remarkSistem: string;
    }
  ) => Promise<void>;
  onDeleteItem: (item: UndeliveryItem) => Promise<void>;
}

export const UndeliveryDetailDrawer: React.FC<UndeliveryDetailDrawerProps> = ({
  item,
  currentUser,
  logs,
  loadingLogs,
  onClose,
  onNotify,
  onSaveFollowUp,
  onSaveEntryDetails,
  onDeleteItem,
}) => {
  const [statusMon, setStatusMon] = useState<UndeliveryStatus>('OPEN');
  const [updateSistem, setUpdateSistem] = useState('');
  const [catatan, setCatatan] = useState('');
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [formError, setFormError] = useState('');

  // Inline entry details edit (including Tgl Entry AWB so aging recalculates live)
  const [editingDetails, setEditingDetails] = useState(false);
  const [editTglEntry, setEditTglEntry] = useState('');
  const [editShipper, setEditShipper] = useState('');
  const [editConsignee, setEditConsignee] = useState('');
  const [editDest, setEditDest] = useState('');
  const [editService, setEditService] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!item) return;
    setStatusMon(item.statusMonitoring);
    setUpdateSistem(item.lastUpdateSistem || '');
    setCatatan('');
    setFormError('');
    setEditingDetails(false);
    setConfirmDelete(false);
    setEditTglEntry(item.tglEntry || '');
    setEditShipper(item.shipper || '');
    setEditConsignee(item.consignee || '');
    setEditDest(item.dest || '');
    setEditService(item.service || '');
    setEditRemark(item.remarkSistem || '');
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !closing && !savingDetails && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, saving, closing, savingDetails, deleting, onClose]);

  if (!item) return null;

  const aging = calculateUndeliveryAging(item.tglEntry);
  const isActive = !isUndeliveryClosed(item.statusMonitoring);
  const canDelete = currentUser.role === 'superadmin';

  const handleCopyAwb = async () => {
    const ok = await copyToClipboard(item.awb);
    onNotify(ok ? `No. Resi ${item.awb} disalin ke clipboard.` : 'Gagal menyalin No. Resi.');
  };

  const handleCopyWa = async () => {
    const ok = await copyToClipboard(buildSingleAwbWaText(item));
    onNotify(ok ? 'Ringkasan update WA resi disalin.' : 'Gagal menyalin teks WA.');
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catatan.trim() && statusMon === 'OPEN') {
      setFormError('Isi catatan follow up terlebih dahulu.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      await onSaveFollowUp({
        item,
        statusMonitoring: statusMon,
        lastUpdateSistem: updateSistem.trim().toUpperCase(),
        catatan: catatan.trim(),
      });
      setCatatan('');
    } finally {
      setSaving(false);
    }
  };

  const handleDrawerCloseTicket = async () => {
    const targetStatus: UndeliveryStatus = UNDELIVERY_CLOSED_STATUSES.includes(statusMon)
      ? statusMon
      : 'SUKSES TERKIRIM';
    const note = catatan.trim() || `Close tiket (${targetStatus})`;
    setFormError('');
    setClosing(true);
    try {
      await onSaveFollowUp({
        item,
        statusMonitoring: targetStatus,
        lastUpdateSistem: updateSistem.trim().toUpperCase(),
        catatan: note,
        isQuickClose: true,
      });
      setStatusMon(targetStatus);
      setCatatan('');
    } finally {
      setClosing(false);
    }
  };

  const handleSaveDetails = async () => {
    setSavingDetails(true);
    try {
      await onSaveEntryDetails(item, {
        tglEntry: editTglEntry,
        shipper: editShipper,
        consignee: editConsignee,
        dest: editDest,
        service: editService,
        remarkSistem: editRemark,
      });
      setEditingDetails(false);
    } finally {
      setSavingDetails(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await onDeleteItem(item);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[110]" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[3px]"
        onClick={() => {
          if (!saving && !closing && !savingDetails && !deleting) onClose();
        }}
      />
      <aside className="fixed inset-y-0 right-0 flex w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b-4 border-[#C83232] bg-[#0F3D4C] px-6 py-4 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider ${
                  isActive && aging.days >= 4
                    ? 'bg-[#C83232] text-white'
                    : 'bg-white/20 text-white'
                }`}
              >
                AGING: {aging.label}
              </span>
              <span className="text-[11px] text-teal-100/90">
                Masuk Web: {formatUndeliveryDateDisplay(item.tglInputWeb)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h3 className="truncate font-mono text-lg font-extrabold tracking-tight">
                {item.awb}
              </h3>
              <button
                type="button"
                onClick={handleCopyAwb}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/25"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
              <button
                type="button"
                onClick={handleCopyWa}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                title="Salin format update WhatsApp"
              >
                <MessageSquareShare className="h-3 w-3" />
                Salin WA
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            aria-label="Tutup panel detail"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {/* Shipment Detail Card (with Inline Edit for Tgl Entry AWB etc.) */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50 p-4 text-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Informasi Resi
              </span>
              {!editingDetails ? (
                <button
                  type="button"
                  onClick={() => setEditingDetails(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F3D4C] transition hover:border-[#0F3D4C]"
                >
                  <Edit3 className="h-3 w-3" />
                  Koreksi Data
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingDetails(false)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-700"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {!editingDetails ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Shipper
                  </span>
                  <strong className="text-sm text-slate-800">{item.shipper || '-'}</strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Consignee
                  </span>
                  <strong className="text-sm text-slate-800">{item.consignee || '-'}</strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Dest / Service
                  </span>
                  <strong className="text-slate-800">
                    {item.dest || '-'} / {item.service || '-'}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Tgl Entry AWB
                  </span>
                  <strong className="text-slate-800">
                    {item.tglEntry ? formatUndeliveryDateDisplay(item.tglEntry) : 'Belum diketahui (#N/A)'}
                  </strong>
                </div>
                <div className="border-t border-slate-200/70 pt-2.5 sm:col-span-2">
                  <span className="block text-[10px] font-bold uppercase text-slate-400">
                    Remark Bawaan Sistem
                  </span>
                  <span className="font-medium text-slate-700">{item.remarkSistem || '-'}</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Tgl Entry AWB (Aging ikut berubah)
                    </label>
                    <input
                      type="date"
                      value={editTglEntry}
                      onChange={(e) => setEditTglEntry(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                    />
                    {currentUser.role === 'superadmin' && (() => {
                      const swapped = swapIsoDayMonth(editTglEntry);
                      if (!swapped) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => setEditTglEntry(swapped)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 transition hover:bg-amber-100"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          Tukar Tgl ↔ Bln ({formatUndeliveryDateDisplay(swapped)})
                        </button>
                      );
                    })()}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        Dest
                      </label>
                      <input
                        type="text"
                        value={editDest}
                        onChange={(e) => setEditDest(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        Service
                      </label>
                      <input
                        type="text"
                        value={editService}
                        onChange={(e) => setEditService(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Shipper
                    </label>
                    <input
                      type="text"
                      value={editShipper}
                      onChange={(e) => setEditShipper(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      Consignee
                    </label>
                    <input
                      type="text"
                      value={editConsignee}
                      onChange={(e) => setEditConsignee(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Remark Bawaan Sistem
                  </label>
                  <input
                    type="text"
                    value={editRemark}
                    onChange={(e) => setEditRemark(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDetails(false)}
                    disabled={savingDetails}
                    className="rounded-full bg-white border border-slate-200 px-3.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDetails}
                    disabled={savingDetails}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0F3D4C] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
                  >
                    <Save className="h-3 w-3" />
                    {savingDetails ? 'Menyimpan...' : 'Simpan Koreksi'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Follow-up Input Card */}
          <form
            onSubmit={handleFollowUpSubmit}
            className="rounded-2xl border border-[#0F3D4C]/20 bg-[#0F3D4C]/[0.03] p-4"
          >
            <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#0F3D4C]">
              Input Update / Follow Up Hari Ini
            </h4>

            <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Status Monitoring
                </label>
                <select
                  value={statusMon}
                  onChange={(e) => setStatusMon(e.target.value as UndeliveryStatus)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN PROGRESS">IN PROGRESS (Sedang Follow Up)</option>
                  <option value="SUKSES TERKIRIM">CLOSE - SUKSES TERKIRIM</option>
                  <option value="RETURN">CLOSE - RETURN</option>
                  <option value="CLOSED - KENDALA">
                    CLOSE - KENDALA (Damage/Breach/Missing/No Respon)
                  </option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Status Sistem (Opsional)
                </label>
                <input
                  type="text"
                  value={updateSistem}
                  onChange={(e) => setUpdateSistem(e.target.value)}
                  placeholder="Misal: UNDEL / ON DELIVERY / AU"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Catatan Follow Up / Remark Baru
              </label>
              <textarea
                rows={3}
                value={catatan}
                onChange={(e) => {
                  setCatatan(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Ketik hasil koordinasi dengan cnee / shipper / cabang tujuan..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
              {statusMon === 'OPEN' && catatan.trim() !== '' && (
                <p className="mt-1 text-[11px] font-medium text-amber-700">
                  Otomatis berubah ke IN PROGRESS saat catatan disimpan.
                </p>
              )}
            </div>

            {formError && (
              <p className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleDrawerCloseTicket}
                disabled={saving || closing}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{closing ? 'Menutup...' : 'Close Tiket'}</span>
              </button>
              <button
                type="submit"
                disabled={saving || closing}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F3D4C] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Menyimpan...' : 'Simpan & Catat Riwayat'}</span>
              </button>
            </div>
          </form>

          {/* Vertical Timeline */}
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h4 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                Riwayat Follow Up &amp; Perubahan Status
              </h4>
              <span className="text-[11px] font-semibold text-slate-400">
                {logs.length} entri
              </span>
            </div>

            {loadingLogs ? (
              <p className="text-xs text-slate-400">Mengambil riwayat...</p>
            ) : logs.length === 0 ? (
              <p className="text-xs italic text-slate-400">Belum ada riwayat tercatat.</p>
            ) : (
              <div className="ml-2 space-y-3 border-l-2 border-slate-200 pl-4">
                {logs.map((h) => {
                  const st = UNDELIVERY_STATUS_STYLE[h.statusMonitoring];
                  return (
                    <div key={h.id} className="relative">
                      <span
                        className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white"
                        style={{ backgroundColor: st?.accentHex || '#0F3D4C' }}
                      />
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-mono font-medium">
                          {h.timestamp ? formatJakartaDateTime(h.timestamp) : '-'}
                        </span>
                        <span className="font-bold text-[#0F3D4C]">{h.statusMonitoring}</span>
                        <span className="text-slate-400">
                          ({h.lastUpdateSistem || '-'})
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {UNDELIVERY_LOG_SOURCE_LABELS[h.source]}
                        </span>
                      </div>
                      <div className="mt-1 rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-800">
                        <div>{h.catatan}</div>
                        <div className="mt-1 text-[10px] font-medium text-slate-400">
                          Oleh: {h.actorName || '-'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Superadmin-only delete with inline confirmation */}
          {canDelete && (
            <div className="border-t border-slate-200 pt-4">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Resi dari Monitoring
                </button>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
                  <span className="font-semibold text-rose-800">
                    Hapus resi <strong className="font-mono">{item.awb}</strong> permanen?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-600 border border-slate-200"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteConfirm}
                      disabled={deleting}
                      className="rounded-full bg-[#C83232] px-3.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>,
    document.body
  );
};
