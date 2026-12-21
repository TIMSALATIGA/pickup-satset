import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X } from 'lucide-react';
import { UndeliveryItem, UndeliveryStatus } from '../../types';

interface UndeliveryCloseModalProps {
  item: UndeliveryItem | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    statusMonitoring: UndeliveryStatus;
    lastUpdateSistem: string;
    catatan: string;
  }) => Promise<void>;
}

export const UndeliveryCloseModal: React.FC<UndeliveryCloseModalProps> = ({
  item,
  submitting,
  onClose,
  onConfirm,
}) => {
  const [statusMonitoring, setStatusMonitoring] =
    useState<UndeliveryStatus>('SUKSES TERKIRIM');
  const [lastUpdateSistem, setLastUpdateSistem] = useState('');
  const [catatan, setCatatan] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (item) {
      setStatusMonitoring('SUKSES TERKIRIM');
      setLastUpdateSistem(item.lastUpdateSistem || '');
      setCatatan('');
      setErrorMsg('');
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, submitting, onClose]);

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = catatan.trim();
    if (!trimmed) {
      setErrorMsg('Isi catatan atau alasan close tiket terlebih dahulu.');
      return;
    }
    setErrorMsg('');
    await onConfirm({
      statusMonitoring,
      lastUpdateSistem: lastUpdateSistem.trim().toUpperCase(),
      catatan: trimmed,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-close-awb-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[3px]"
        onClick={() => {
          if (!submitting) onClose();
        }}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b-4 border-emerald-500 bg-[#0F3D4C] px-5 py-4 text-white">
          <div>
            <span className="inline-block rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0A2C37]">
              Close Tiket
            </span>
            <h3
              id="quick-close-awb-title"
              className="mt-1.5 font-mono text-base font-extrabold tracking-tight"
            >
              {item.awb}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-50"
            aria-label="Tutup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              Kategori Penutupan Tiket
            </label>
            <select
              value={statusMonitoring}
              onChange={(e) => setStatusMonitoring(e.target.value as UndeliveryStatus)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
            >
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
              value={lastUpdateSistem}
              onChange={(e) => setLastUpdateSistem(e.target.value)}
              placeholder="Misal: DELIVERED / POD / RETURN / BREACH"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-600">
              Catatan / Alasan Close Tiket *
            </label>
            <textarea
              rows={3}
              value={catatan}
              onChange={(e) => {
                setCatatan(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Contoh: Sudah diterima penerima / Konfirmasi return ke shipper / Kendala selesai..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700 border border-rose-200">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-full bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{submitting ? 'Menutup...' : 'Konfirmasi Close Tiket'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
