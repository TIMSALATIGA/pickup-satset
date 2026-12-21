import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, Upload } from 'lucide-react';
import { ApexSyncSummary, syncUndeliveryApexStatus } from '../../services/firestoreService';
import { UndeliveryItem, UserProfile, detectUndeliveryStatus } from '../../types';
import { parseSyncApexInput } from '../../utils/undeliveryParser';

interface UndeliveryApexTabProps {
  currentUser: UserProfile;
  items: UndeliveryItem[];
  onNotify: (msg: string) => void;
}

export const UndeliveryApexTab: React.FC<UndeliveryApexTabProps> = ({
  currentUser,
  items,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [apexInput, setApexInput] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [summary, setSummary] = useState<ApexSyncSummary | null>(null);
  const [showNotFound, setShowNotFound] = useState(false);

  const itemsById = useMemo(() => {
    const map = new Map<string, UndeliveryItem>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const parsed = useMemo(() => parseSyncApexInput(apexInput), [apexInput]);

  const preview = useMemo(() => {
    let matched = 0;
    let notFound = 0;
    let toDelivered = 0;
    let toReturn = 0;
    let toKendala = 0;

    for (const row of parsed.rows) {
      const ex = itemsById.get(row.docId);
      if (!ex) {
        notFound++;
        continue;
      }
      matched++;
      const nextSt = detectUndeliveryStatus(row.statusApex, ex.statusMonitoring);
      if (nextSt === 'SUKSES TERKIRIM' && ex.statusMonitoring !== 'SUKSES TERKIRIM') {
        toDelivered++;
      } else if (nextSt === 'RETURN' && ex.statusMonitoring !== 'RETURN') {
        toReturn++;
      } else if (nextSt === 'CLOSED - KENDALA' && ex.statusMonitoring !== 'CLOSED - KENDALA') {
        toKendala++;
      }
    }
    return { matched, notFound, toDelivered, toReturn, toKendala };
  }, [parsed.rows, itemsById]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setApexInput(text);
      setSummary(null);
      setErrorMsg('');
      onNotify(`File APEX "${file.name}" dimuat.`);
    } catch {
      setErrorMsg('Gagal membaca file APEX.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSync = async () => {
    if (parsed.rows.length === 0) {
      setErrorMsg('Paste data APEX terlebih dahulu (minimal AWB & Status Terakhir).');
      return;
    }

    setSyncing(true);
    setErrorMsg('');
    setSummary(null);
    setShowNotFound(false);
    try {
      const res = await syncUndeliveryApexStatus(currentUser, parsed.rows, items);
      setSummary(res);
      setApexInput('');
      onNotify(
        `Sync APEX selesai! Terkirim: ${res.delivered} | Return: ${res.returned} | Closed Kendala: ${res.kendala} | Update Berjalan: ${res.updated}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan Sync APEX.';
      setErrorMsg(msg);
      onNotify(msg);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <RefreshCw className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#0A2C37]">Sync Status APEX</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Paste 2 atau 3 kolom dari hasil export APEX. Status monitoring otomatis berubah ke{' '}
              <strong>SUKSES TERKIRIM</strong>, <strong>RETURN</strong>, atau{' '}
              <strong>CLOSED - KENDALA</strong> sesuai aturan sistem.
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0F3D4C]/30 bg-[#0F3D4C]/5 px-4 py-2 text-xs font-bold text-[#0F3D4C] transition hover:bg-[#0F3D4C] hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload File APEX</span>
          </button>
        </div>
      </div>

      <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
        Format: AWB [Tab] STATUS_TERAKHIR [Tab] REMARK_APEX (opsional) — contoh: SUCCESS /
        DELIVERED / ON PROSES RETURN / SHIPMENT BREACH
      </div>

      <textarea
        rows={8}
        value={apexInput}
        onChange={(e) => {
          setApexInput(e.target.value);
          if (errorMsg) setErrorMsg('');
        }}
        placeholder="Paste data status APEX di sini (dipisah Tab atau Koma)..."
        className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-[#0F3D4C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
      />

      {parsed.rows.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
          <span className="font-bold text-[#0A2C37]">
            Pratinjau: {parsed.rows.length} baris APEX
          </span>
          <span className="font-semibold text-[#0F3D4C]">
            Cocok di daftar: {preview.matched}
          </span>
          <span className="font-semibold text-emerald-700">
            → Terkirim: {preview.toDelivered}
          </span>
          <span className="font-semibold text-sky-700">→ Return: {preview.toReturn}</span>
          <span className="font-semibold text-slate-700">
            → Closed Kendala: {preview.toKendala}
          </span>
          <span className="text-slate-500">Tidak di daftar: {preview.notFound}</span>
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing || parsed.rows.length === 0}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0F3D4C] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Menyinkronkan...' : 'Proses Sync APEX'}</span>
        </button>
      </div>

      {errorMsg && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}

      {summary && (
        <div className="mt-4 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
          <div className="flex items-center gap-2 font-extrabold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>
              Selesai! Terkirim: {summary.delivered} | Return: {summary.returned} | Closed
              Kendala: {summary.kendala} | Update Berjalan: {summary.updated} | Tidak di daftar:{' '}
              {summary.notFound}
            </span>
          </div>

          {summary.changedAwbs.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-emerald-200/80 bg-white">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-emerald-50 text-[10px] font-bold uppercase text-emerald-900">
                  <tr>
                    <th className="px-3 py-1.5">AWB</th>
                    <th className="px-3 py-1.5">Status Sebelum</th>
                    <th className="px-3 py-1.5">Status Baru</th>
                    <th className="px-3 py-1.5">Status APEX</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.changedAwbs.map((c) => (
                    <tr key={c.awb}>
                      <td className="px-3 py-1.5 font-mono font-bold text-[#0A2C37]">{c.awb}</td>
                      <td className="px-3 py-1.5 text-slate-500">{c.oldStatus}</td>
                      <td className="px-3 py-1.5 font-bold text-emerald-700">{c.newStatus}</td>
                      <td className="px-3 py-1.5 text-slate-600">{c.rawApex}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {summary.notFound > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowNotFound((v) => !v)}
                className="text-[11px] font-bold text-emerald-800 underline hover:text-emerald-950"
              >
                {showNotFound
                  ? 'Sembunyikan daftar AWB tidak ditemukan'
                  : `Lihat ${summary.notFound} AWB yang tidak ada di daftar monitoring`}
              </button>
              {showNotFound && (
                <div className="mt-2 max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-600">
                  {summary.notFoundAwbs.join(', ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
