import React, { useMemo, useState } from 'react';
import { Calendar, Copy, FileDown } from 'lucide-react';
import {
  UndeliveryItem,
  UserProfile,
  calculateUndeliveryAging,
  formatUndeliveryDateDisplay,
  getJakartaParts,
  isUndeliveryClosed,
} from '../../types';
import { downloadExcelXlsx } from '../../utils/excelExport';
import { copyToClipboard } from './undeliveryUi';

interface UndeliveryReportTabProps {
  currentUser: UserProfile;
  items: UndeliveryItem[];
  onNotify: (msg: string) => void;
}

function getMonthRangeJakarta(): { start: string; end: string } {
  const p = getJakartaParts(new Date());
  const start = `${p.year}-${String(p.month).padStart(2, '0')}-01`;
  const end = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  return { start, end };
}

export const UndeliveryReportTab: React.FC<UndeliveryReportTabProps> = ({
  currentUser,
  items,
  onNotify,
}) => {
  const initialRange = useMemo(() => getMonthRangeJakarta(), []);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [reporterName, setReporterName] = useState(currentUser.displayName || '');
  const [exporting, setExporting] = useState(false);

  const inRangeRows = useMemo(() => {
    const startNum = startDate ? Number(startDate.replace(/-/g, '')) : 0;
    const endNum = endDate ? Number(endDate.replace(/-/g, '')) : 99999999;
    return items.filter((r) => {
      const key = r.tglInputWeb || r.tglEntry;
      if (!key) return true;
      const n = Number(key.replace(/-/g, ''));
      if (!n) return true;
      return n >= startNum && n <= endNum;
    });
  }, [items, startDate, endDate]);

  const counts = useMemo(() => {
    let open = 0;
    let prog = 0;
    let deliv = 0;
    let ret = 0;
    let kendala = 0;
    for (const r of inRangeRows) {
      if (r.statusMonitoring === 'OPEN') open++;
      else if (r.statusMonitoring === 'IN PROGRESS') prog++;
      else if (r.statusMonitoring === 'SUKSES TERKIRIM') deliv++;
      else if (r.statusMonitoring === 'RETURN') ret++;
      else if (r.statusMonitoring === 'CLOSED - KENDALA') kendala++;
    }
    return { total: inRangeRows.length, open, prog, deliv, ret, kendala };
  }, [inRangeRows]);

  const reportRows = useMemo(() => {
    return inRangeRows.filter((r) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'ACTIVE') return !isUndeliveryClosed(r.statusMonitoring);
      if (statusFilter === 'ALL_CLOSED') return isUndeliveryClosed(r.statusMonitoring);
      return r.statusMonitoring === statusFilter;
    });
  }, [inRangeRows, statusFilter]);

  const handleSetThisMonth = () => {
    const r = getMonthRangeJakarta();
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const handleClearDates = () => {
    setStartDate('');
    setEndDate('');
  };

  const handleCopyWa = async () => {
    const startLabel = startDate || 'Semua';
    const endLabel = endDate || 'Sekarang';
    const reporter = reporterName.trim() || currentUser.displayName || 'Tim Operasional';
    const text = [
      '*LAPORAN MONITORING UNDELIVERY JNE SALATIGA*',
      `Periode Monitoring: ${startLabel} s/d ${endLabel}`,
      '------------------------------------',
      `• Total Resi Ditangani : ${counts.total}`,
      `• Sukses Terkirim      : ${counts.deliv}`,
      `• Return               : ${counts.ret}`,
      `• Closed - Kendala     : ${counts.kendala}`,
      `• In Progress (FU)     : ${counts.prog}`,
      `• Open (Belum FU)      : ${counts.open}`,
      '------------------------------------',
      `Reported by: ${reporter}`,
    ].join('\n');

    const ok = await copyToClipboard(text);
    onNotify(ok ? 'Ringkasan laporan WA berhasil disalin.' : 'Gagal menyalin laporan WA.');
  };

  const handleExportExcel = async () => {
    if (reportRows.length === 0) {
      onNotify('Tidak ada data untuk di-download pada rentang tanggal ini.');
      return;
    }

    setExporting(true);
    try {
      const startLabel = startDate || 'All';
      const endLabel = endDate || 'All';
      await downloadExcelXlsx({
        filename: `Laporan_Undelivery_JNE_Salatiga_${startLabel}_sd_${endLabel}.xlsx`,
        sheetName: 'Laporan Undelivery',
        headers: [
          'No',
          'AWB',
          'Tgl Masuk Monitoring',
          'Tgl Entry AWB',
          'Shipper',
          'Consignee',
          'Dest',
          'Service',
          'Aging',
          'Status Monitoring',
          'Status Sistem',
          'Remark Sistem',
          'Follow Up Terakhir',
          'Waktu Update Terakhir',
        ],
        rows: reportRows.map((r, i) => {
          const aging = calculateUndeliveryAging(r.tglEntry);
          return [
            i + 1,
            String(r.awb || ''),
            formatUndeliveryDateDisplay(r.tglInputWeb),
            r.tglEntry ? formatUndeliveryDateDisplay(r.tglEntry) : '',
            r.shipper || '',
            r.consignee || '',
            r.dest || '',
            r.service || '',
            aging.label,
            r.statusMonitoring,
            r.lastUpdateSistem || '',
            r.remarkSistem || '',
            r.lastFollowUp || '',
            r.tglFollowUpText || '',
          ];
        }),
      });
      onNotify(`File Excel (${reportRows.length} resi) berhasil diunduh.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat file Excel.';
      onNotify(msg);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-5 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h3 className="text-sm font-extrabold text-[#0A2C37]">
            Laporan Monitoring Undelivery
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Filter berdasarkan tanggal masuk monitoring, salin ringkasan WA, atau unduh file
            Excel (.xlsx) asli dengan angka nol di depan resi tetap utuh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyWa}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-600 hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy Ringkasan WA</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting || reportRows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-50"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{exporting ? 'Menyiapkan...' : 'Download Excel (.xlsx)'}</span>
          </button>
        </div>
      </div>

      {/* Filter Row */}
      <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Dari Tgl Masuk Web
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Sampai Tgl Masuk Web
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Filter Kategori Laporan
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Hanya Aktif (Open + In Progress)</option>
            <option value="ALL_CLOSED">Semua Closed</option>
            <option value="SUKSES TERKIRIM">Sukses Terkirim</option>
            <option value="RETURN">Return</option>
            <option value="CLOSED - KENDALA">Closed - Kendala</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
            Nama Pelapor (WA)
          </label>
          <input
            type="text"
            value={reporterName}
            onChange={(e) => setReporterName(e.target.value)}
            placeholder="Nama petugas"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0F3D4C] focus:outline-none"
          />
        </div>
        <div className="flex items-end gap-1.5">
          <button
            type="button"
            onClick={handleSetThisMonth}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Bulan Ini</span>
          </button>
          <button
            type="button"
            onClick={handleClearDates}
            className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
          >
            Semua
          </button>
        </div>
      </div>

      {/* 6 Summary Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#0F3D4C]/20 bg-[#0F3D4C]/5 p-3.5">
          <div className="text-[10px] font-bold uppercase text-[#0F3D4C]">Total Ditangani</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-[#0A2C37]">
            {counts.total}
          </div>
        </div>
        <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-rose-700">Open</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-rose-700">
            {counts.open}
          </div>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-amber-700">In Progress</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-amber-700">
            {counts.prog}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-emerald-700">Terkirim</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-emerald-700">
            {counts.deliv}
          </div>
        </div>
        <div className="rounded-xl border border-sky-100 bg-sky-50/70 p-3.5">
          <div className="text-[10px] font-bold uppercase text-sky-700">Return</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-sky-700">
            {counts.ret}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-100/80 p-3.5">
          <div className="text-[10px] font-bold uppercase text-slate-600">Closed Kendala</div>
          <div className="mt-0.5 text-xl font-extrabold tabular-nums text-slate-700">
            {counts.kendala}
          </div>
        </div>
      </div>

      {/* Preview Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/90">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-3 py-3">No</th>
              <th className="px-3 py-3">AWB</th>
              <th className="px-3 py-3">Tgl Masuk Web</th>
              <th className="px-3 py-3">Tgl Entry AWB</th>
              <th className="px-3 py-3">Shipper</th>
              <th className="px-3 py-3">Consignee</th>
              <th className="px-3 py-3">Dest</th>
              <th className="px-3 py-3">Aging</th>
              <th className="px-3 py-3">Status Monitoring</th>
              <th className="px-3 py-3">Follow Up Terakhir</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {reportRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                  Tidak ada data resi pada rentang tanggal masuk web ini.
                </td>
              </tr>
            ) : (
              reportRows.slice(0, 250).map((r, idx) => {
                const aging = calculateUndeliveryAging(r.tglEntry);
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-[#0A2C37]">{r.awb}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#0F3D4C]">
                      {formatUndeliveryDateDisplay(r.tglInputWeb)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {r.tglEntry ? formatUndeliveryDateDisplay(r.tglEntry) : '-'}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-slate-800">
                      {r.shipper || '-'}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-slate-600">
                      {r.consignee || '-'}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-800">{r.dest || '-'}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-700">
                      {aging.label}
                    </td>
                    <td className="px-3 py-2.5 font-bold text-slate-800">
                      {r.statusMonitoring}
                    </td>
                    <td className="max-w-[240px] truncate px-3 py-2.5 text-slate-600">
                      {r.lastFollowUp || '-'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {reportRows.length > 250 && (
        <p className="mt-2.5 text-right text-[11px] font-medium text-slate-500">
          Preview menampilkan 250 dari {reportRows.length} resi. Unduh Excel (.xlsx) untuk data
          lengkap seluruhnya.
        </p>
      )}
    </div>
  );
};
