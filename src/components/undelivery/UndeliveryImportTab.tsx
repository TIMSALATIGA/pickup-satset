import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  PlusCircle,
  Upload,
} from 'lucide-react';
import {
  BulkImportSummary,
  LogHistoryImportSummary,
  bulkImportUndeliveryItems,
  bulkImportUndeliveryLogs,
  createSingleUndeliveryItem,
} from '../../services/firestoreService';
import {
  UndeliveryDateOrder,
  UndeliveryItem,
  UserProfile,
  getJakartaTodayIso,
} from '../../types';
import {
  parseBulkUndeliveryInput,
  parseLogHistoryInput,
} from '../../utils/undeliveryParser';
import { UndeliveryDateFixCard } from './UndeliveryDateFixCard';

interface UndeliveryImportTabProps {
  currentUser: UserProfile;
  itemsById: Map<string, UndeliveryItem>;
  hasMoreItems?: boolean;
  onNotify: (msg: string) => void;
}

export const UndeliveryImportTab: React.FC<UndeliveryImportTabProps> = ({
  currentUser,
  itemsById,
  hasMoreItems = false,
  onNotify,
}) => {
  const todayIso = useMemo(() => getJakartaTodayIso(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logFileInputRef = useRef<HTMLInputElement | null>(null);

  // Single entry form
  const [singleAwb, setSingleAwb] = useState('');
  const [singleTglEntry, setSingleTglEntry] = useState(todayIso);
  const [singleDest, setSingleDest] = useState('');
  const [singleService, setSingleService] = useState('');
  const [singleShipper, setSingleShipper] = useState('');
  const [singleConsignee, setSingleConsignee] = useState('');
  const [singleStatus, setSingleStatus] = useState('UNDEL');
  const [singleRemark, setSingleRemark] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);
  const [singleFeedback, setSingleFeedback] = useState<{
    kind: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);

  // Bulk import form
  const [defaultEntryDate, setDefaultEntryDate] = useState(todayIso);
  const [bulkDateOrder, setBulkDateOrder] = useState<UndeliveryDateOrder>('DMY');
  const [bulkInput, setBulkInput] = useState('');
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [importingBulk, setImportingBulk] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [bulkSummary, setBulkSummary] = useState<BulkImportSummary | null>(null);
  const [bulkError, setBulkError] = useState('');

  // Log_History import form
  const [logInput, setLogInput] = useState('');
  const [logFileName, setLogFileName] = useState('');
  const [importingLogs, setImportingLogs] = useState(false);
  const [logProgress, setLogProgress] = useState<{ done: number; total: number } | null>(null);
  const [logSummary, setLogSummary] = useState<LogHistoryImportSummary | null>(null);
  const [logError, setLogError] = useState('');

  const isSuperadmin = currentUser.role === 'superadmin';

  const parsedBulk = useMemo(
    () =>
      parseBulkUndeliveryInput(
        bulkInput,
        defaultEntryDate,
        isSuperadmin ? bulkDateOrder : 'DMY'
      ),
    [bulkInput, defaultEntryDate, bulkDateOrder, isSuperadmin]
  );

  const previewCounts = useMemo(() => {
    let newCount = 0;
    let existingCount = 0;
    for (const r of parsedBulk.rows) {
      if (itemsById.has(r.docId)) existingCount++;
      else newCount++;
    }
    return { newCount, existingCount };
  }, [parsedBulk.rows, itemsById]);

  const parsedLogs = useMemo(() => parseLogHistoryInput(logInput), [logInput]);

  const logPreviewCounts = useMemo(() => {
    let matchedCount = 0;
    let missingAwbCount = 0;
    for (const r of parsedLogs.rows) {
      if (itemsById.has(r.docId)) matchedCount++;
      else missingAwbCount++;
    }
    return { matchedCount, missingAwbCount };
  }, [parsedLogs.rows, itemsById]);

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const awb = singleAwb.trim().toUpperCase();
    if (!awb) {
      setSingleFeedback({ kind: 'error', text: 'Nomor Resi (AWB) wajib diisi.' });
      return;
    }

    setSavingSingle(true);
    setSingleFeedback(null);
    try {
      const res = await createSingleUndeliveryItem(currentUser, {
        awb,
        tglEntry: singleTglEntry,
        shipper: singleShipper,
        consignee: singleConsignee,
        dest: singleDest,
        service: singleService,
        lastUpdateSistem: singleStatus || 'UNDEL',
        remarkSistem: singleRemark,
      });

      if (res.status === 'added') {
        setSingleFeedback({ kind: 'success', text: `Resi ${res.awb} berhasil ditambahkan.` });
        onNotify(`Resi ${res.awb} berhasil ditambahkan.`);
        setSingleAwb('');
        setSingleShipper('');
        setSingleConsignee('');
        setSingleDest('');
        setSingleService('');
        setSingleRemark('');
      } else {
        setSingleFeedback({
          kind: 'warn',
          text: `Resi ${res.awb} sudah ada di database (dilewati).`,
        });
        onNotify(`Resi ${res.awb} sudah ada di database.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan resi.';
      setSingleFeedback({ kind: 'error', text: msg });
      onNotify(msg);
    } finally {
      setSavingSingle(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setBulkInput(text);
      setUploadedFileName(file.name);
      setBulkSummary(null);
      setBulkError('');
      onNotify(`File "${file.name}" dimuat. Cek ringkasan sebelum menyimpan.`);
    } catch {
      setBulkError('Gagal membaca file. Pastikan berformat CSV, TSV, atau TXT.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleBulkImport = async () => {
    if (parsedBulk.rows.length === 0) {
      setBulkError('Paste data dari Excel atau upload file CSV terlebih dahulu.');
      return;
    }

    setImportingBulk(true);
    setBulkError('');
    setBulkSummary(null);
    try {
      const res = await bulkImportUndeliveryItems(currentUser, parsedBulk.rows, itemsById, {
        overwriteExisting,
      });
      setBulkSummary(res);
      setBulkInput('');
      setUploadedFileName('');
      const msg = `Import selesai: ${res.added} baru${
        res.overwritten > 0 ? `, ${res.overwritten} diperbarui` : ''
      } (${res.skipped} duplikat dilewati)${
        res.serverDuplicates > 0
          ? ` • ${res.serverDuplicates} resi lama terdeteksi sudah ada di database`
          : ''
      }.`;
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan import massal.';
      setBulkError(msg);
      onNotify(msg);
    } finally {
      setImportingBulk(false);
    }
  };

  const handleLogFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setLogInput(text);
      setLogFileName(file.name);
      setLogSummary(null);
      setLogError('');
      onNotify(`File riwayat "${file.name}" dimuat. Cek kecocokan AWB sebelum import.`);
    } catch {
      setLogError('Gagal membaca file riwayat. Pastikan berformat CSV, TSV, atau TXT.');
    } finally {
      if (logFileInputRef.current) logFileInputRef.current.value = '';
    }
  };

  const handleLogBulkImport = async () => {
    if (parsedLogs.rows.length === 0) {
      setLogError('Paste isi sheet Log_History atau upload file CSV terlebih dahulu.');
      return;
    }
    if (logPreviewCounts.matchedCount === 0) {
      setLogError(
        'Tidak ada AWB yang cocok dengan data Master. Import data Master resi terlebih dahulu.'
      );
      return;
    }

    setImportingLogs(true);
    setLogProgress({ done: 0, total: logPreviewCounts.matchedCount });
    setLogError('');
    setLogSummary(null);
    try {
      const res = await bulkImportUndeliveryLogs(currentUser, parsedLogs.rows, itemsById, {
        onProgress: (done, total) => setLogProgress({ done, total }),
      });
      setLogSummary(res);
      setLogInput('');
      setLogFileName('');
      const msg = `Riwayat diimport: ${res.added} log ditambahkan${
        res.skippedNoAwb > 0 ? ` (${res.skippedNoAwb} dilewati karena AWB belum ada di Master)` : ''
      }.`;
      onNotify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengimport riwayat follow up.';
      setLogError(msg);
      onNotify(msg);
    } finally {
      setImportingLogs(false);
      setLogProgress(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Single manual input */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F3D4C]/10 text-[#0F3D4C]">
            <PlusCircle className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#0A2C37]">
              Tambah 1 Resi Baru (Input Manual)
            </h3>
            <p className="text-xs text-slate-500">
              Cocok untuk input cepat 1 nomor resi tanpa copy-paste Excel.
            </p>
          </div>
        </div>

        <form onSubmit={handleSingleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Nomor Resi (AWB) *
              </label>
              <input
                type="text"
                value={singleAwb}
                onChange={(e) => setSingleAwb(e.target.value)}
                placeholder="Contoh: 060010066195426"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Tgl Entry AWB *
              </label>
              <input
                type="date"
                value={singleTglEntry}
                onChange={(e) => setSingleTglEntry(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Dest</label>
              <input
                type="text"
                value={singleDest}
                onChange={(e) => setSingleDest(e.target.value)}
                placeholder="Contoh: CGK / SRG"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Service</label>
              <input
                type="text"
                value={singleService}
                onChange={(e) => setSingleService(e.target.value)}
                placeholder="Contoh: REG23 / YES*"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Shipper</label>
              <input
                type="text"
                value={singleShipper}
                onChange={(e) => setSingleShipper(e.target.value)}
                placeholder="Nama pengirim"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Consignee</label>
              <input
                type="text"
                value={singleConsignee}
                onChange={(e) => setSingleConsignee(e.target.value)}
                placeholder="Nama penerima"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Status Awal Sistem
              </label>
              <input
                type="text"
                value={singleStatus}
                onChange={(e) => setSingleStatus(e.target.value)}
                placeholder="UNDEL"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Remark Sistem
              </label>
              <input
                type="text"
                value={singleRemark}
                onChange={(e) => setSingleRemark(e.target.value)}
                placeholder="Keterangan awal kendala"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="min-h-[20px] text-xs font-semibold">
              {singleFeedback && (
                <span
                  className={
                    singleFeedback.kind === 'success'
                      ? 'text-emerald-700'
                      : singleFeedback.kind === 'warn'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }
                >
                  {singleFeedback.text}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={savingSingle}
              className="rounded-full bg-[#0F3D4C] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-60"
            >
              {savingSingle ? 'Menyimpan...' : 'Simpan 1 Resi'}
            </button>
          </div>
        </form>
      </div>

      {/* Bulk import Excel TSV / CSV upload */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#0A2C37]">
                Import Massal Resi (Copy-Paste Excel / Upload CSV)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Mendukung format TSV Excel (7–8 kolom) dan file ekspor penuh CSV{' '}
                <span className="font-mono text-[11px] text-slate-700">
                  Monitoring_Undelivery
                </span>{' '}
                (12 kolom, termasuk perbaikan otomatis tanggal yang bergeser).
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-end gap-2">
            {isSuperadmin && (
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Format Tanggal
                </label>
                <select
                  value={bulkDateOrder}
                  onChange={(e) => setBulkDateOrder(e.target.value as UndeliveryDateOrder)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
                >
                  <option value="DMY">DD/MM (Indonesia)</option>
                  <option value="MDY">MM/DD (US / Sheets)</option>
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                Tgl Entry Default
              </label>
              <input
                type="date"
                value={defaultEntryDate}
                onChange={(e) => setDefaultEntryDate(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>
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
              <span>Upload CSV / TSV</span>
            </button>
          </div>
        </div>

        <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
          Format TSV: AWB [Tab] TGL_ENTRY(ops) [Tab] SHIPPER [Tab] CONSIGNEE [Tab] DEST [Tab]
          SERVICE [Tab] LAST_UPDATE [Tab] REMARK_SISTEM
        </div>

        {uploadedFileName && (
          <div className="mb-2 flex items-center justify-between rounded-lg bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-sky-800 border border-sky-200">
            <span>File dimuat: {uploadedFileName}</span>
            <button
              type="button"
              onClick={() => {
                setBulkInput('');
                setUploadedFileName('');
              }}
              className="text-sky-700 underline hover:text-sky-900"
            >
              Bersihkan
            </button>
          </div>
        )}

        <textarea
          rows={8}
          value={bulkInput}
          onChange={(e) => {
            setBulkInput(e.target.value);
            if (bulkError) setBulkError('');
          }}
          placeholder="Paste baris dari Excel di sini, atau klik tombol Upload CSV / TSV di kanan atas..."
          className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-[#0F3D4C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
        />

        {/* Live parse preview */}
        {parsedBulk.rows.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="font-bold text-[#0A2C37]">
              Terdeteksi: {parsedBulk.rows.length} resi (
              {parsedBulk.detectedFormat === 'full_export'
                ? 'Format CSV Lengkap 12 Kolom'
                : 'Format TSV Excel'}
              )
            </span>
            <span className="font-semibold text-emerald-700">
              Baru: {previewCounts.newCount}
            </span>
            <span className="font-semibold text-amber-700">
              Sudah ada: {previewCounts.existingCount}
            </span>
            {parsedBulk.internalDuplicates > 0 && (
              <span className="text-slate-500">
                Duplikat internal: {parsedBulk.internalDuplicates}
              </span>
            )}
            {parsedBulk.shiftedFixedCount > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                {parsedBulk.shiftedFixedCount} baris kolom tanggal bergeser diperbaiki otomatis
              </span>
            )}
            {parsedBulk.invalidRows > 0 && (
              <span className="text-rose-600">Tidak valid: {parsedBulk.invalidRows}</span>
            )}
            {hasMoreItems && previewCounts.newCount > 0 && (
              <span className="w-full text-[11px] font-normal text-slate-500">
                Data lama di luar daftar yang sedang dimuat akan dicek otomatis ke database saat
                tombol Simpan diklik.
              </span>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
            <input
              type="checkbox"
              checked={overwriteExisting}
              onChange={(e) => setOverwriteExisting(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#0F3D4C] focus:ring-[#0F3D4C]"
            />
            <span>Perbarui data resi yang sudah ada (default: lewati duplikat)</span>
          </label>

          <button
            type="button"
            onClick={handleBulkImport}
            disabled={importingBulk || parsedBulk.rows.length === 0}
            className="rounded-full bg-[#0F3D4C] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-50"
          >
            {importingBulk
              ? 'Memproses Import...'
              : parsedBulk.rows.length > 0
                ? `Simpan ${
                    overwriteExisting ? parsedBulk.rows.length : previewCounts.newCount
                  } Resi ke Database`
                : 'Simpan Massal ke Database'}
          </button>
        </div>

        {bulkError && (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
            {bulkError}
          </p>
        )}

        {bulkSummary && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Berhasil menambah {bulkSummary.added} resi baru
              {bulkSummary.overwritten > 0 ? `, memperbarui ${bulkSummary.overwritten} resi` : ''}{' '}
              ({bulkSummary.skipped} duplikat dilewati)
              {bulkSummary.serverDuplicates > 0
                ? ` • ${bulkSummary.serverDuplicates} resi lama terdeteksi sudah ada di database`
                : ''}
              .
            </span>
          </div>
        )}
      </div>

      {/* Bulk import Log_History (multi-row follow-up history) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <History className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#0A2C37]">
                Import Riwayat Follow Up (Sheet Log_History)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                File lampiran{' '}
                <span className="font-mono text-[11px] text-slate-700">
                  Monitoring_Undelivery
                </span>{' '}
                hanya memuat 1 follow-up terakhir per resi (ikut tersimpan otomatis saat import
                Master di atas). Untuk seluruh riwayat lama, ekspor tab{' '}
                <span className="font-mono text-[11px] text-slate-700">Log_History</span> dari
                Google Sheets sebagai CSV lalu upload atau paste di sini.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-end gap-2">
            <input
              ref={logFileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/plain"
              onChange={handleLogFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => logFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F3D4C]/30 bg-[#0F3D4C]/5 px-4 py-2 text-xs font-bold text-[#0F3D4C] transition hover:bg-[#0F3D4C] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload CSV Log_History</span>
            </button>
          </div>
        </div>

        <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
          Format: TIMESTAMP [Tab/Koma] AWB [Tab/Koma] STATUS_MONITORING [Tab/Koma]
          LAST_UPDATE_SISTEM [Tab/Koma] CATATAN_FOLLOW_UP
        </div>

        {logFileName && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-sky-800">
            <span>File riwayat dimuat: {logFileName}</span>
            <button
              type="button"
              onClick={() => {
                setLogInput('');
                setLogFileName('');
              }}
              className="text-sky-700 underline hover:text-sky-900"
            >
              Bersihkan
            </button>
          </div>
        )}

        <textarea
          rows={6}
          value={logInput}
          onChange={(e) => {
            setLogInput(e.target.value);
            if (logError) setLogError('');
          }}
          placeholder="Paste baris dari tab Log_History Google Sheets di sini, atau klik Upload CSV Log_History..."
          className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-[#0F3D4C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F3D4C]/15"
        />

        {parsedLogs.rows.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="font-bold text-[#0A2C37]">
              Terdeteksi: {parsedLogs.rows.length} baris log
            </span>
            <span className="font-semibold text-emerald-700">
              Cocok AWB Master: {logPreviewCounts.matchedCount}
            </span>
            {logPreviewCounts.missingAwbCount > 0 && (
              <span className="font-semibold text-amber-700">
                AWB belum ada di Master: {logPreviewCounts.missingAwbCount} (akan dilewati)
              </span>
            )}
            {parsedLogs.invalidRows > 0 && (
              <span className="text-rose-600">Tidak valid: {parsedLogs.invalidRows}</span>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <p className="text-[11px] text-slate-500">
            Catatan: Import Master terlebih dahulu agar AWB cocok. Tanggal asli log otomatis
            disimpan di awal teks catatan (mis. <span className="font-mono">[16/12/2026 19:20]</span>).
            Hindari import file log yang sama dua kali.
          </p>

          <button
            type="button"
            onClick={handleLogBulkImport}
            disabled={importingLogs || logPreviewCounts.matchedCount === 0}
            className="shrink-0 rounded-full bg-[#0F3D4C] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-50"
          >
            {importingLogs
              ? logProgress
                ? `Mengimport ${logProgress.done} / ${logProgress.total}...`
                : 'Mengimport Riwayat...'
              : logPreviewCounts.matchedCount > 0
                ? `Import ${logPreviewCounts.matchedCount} Riwayat Follow Up`
                : 'Import Riwayat Follow Up'}
          </button>
        </div>

        {logError && (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
            {logError}
          </p>
        )}

        {logSummary && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Berhasil mengimport {logSummary.added} riwayat follow up
              {logSummary.skippedNoAwb > 0
                ? ` (${logSummary.skippedNoAwb} dilewati karena AWB belum ada di Master)`
                : ''}
              .
            </span>
          </div>
        )}
      </div>

      {/* Bulk swapped DD/MM <-> MM/DD date fixer (Superadmin only) */}
      {isSuperadmin && (
        <UndeliveryDateFixCard
          currentUser={currentUser}
          itemsById={itemsById}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
