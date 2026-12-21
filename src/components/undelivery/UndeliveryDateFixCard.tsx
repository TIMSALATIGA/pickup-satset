import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, CalendarClock } from 'lucide-react';
import { batchSwapUndeliveryEntryDates } from '../../services/firestoreService';
import {
  UndeliveryItem,
  UserProfile,
  calculateUndeliveryAging,
  formatUndeliveryDateDisplay,
  getJakartaTodayIso,
  swapIsoDayMonth,
} from '../../types';

interface UndeliveryDateFixCardProps {
  currentUser: UserProfile;
  itemsById: Map<string, UndeliveryItem>;
  onNotify: (msg: string) => void;
}

interface SwapCandidate {
  item: UndeliveryItem;
  currentIso: string;
  swappedIso: string;
  oldDays: number;
  oldLabel: string;
  newDays: number;
  newLabel: string;
  likelySwapped: boolean;
  hint: string;
}

export const UndeliveryDateFixCard: React.FC<UndeliveryDateFixCardProps> = ({
  currentUser,
  itemsById,
  onNotify,
}) => {
  const todayIso = useMemo(() => getJakartaTodayIso(), []);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hasInitializedSelection, setHasInitializedSelection] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<number | null>(null);
  const [showAllCandidates, setShowAllCandidates] = useState(false);

  const candidates = useMemo<SwapCandidate[]>(() => {
    const out: SwapCandidate[] = [];
    for (const item of itemsById.values()) {
      if (!item.tglEntry) continue;
      const swappedIso = swapIsoDayMonth(item.tglEntry);
      if (!swappedIso) continue;
      // Never swap into a future date
      if (swappedIso > todayIso) continue;

      const oldAging = calculateUndeliveryAging(item.tglEntry);
      const newAging = calculateUndeliveryAging(swappedIso);
      if (newAging.days >= oldAging.days) continue;

      const swappedMonthText = formatUndeliveryDateDisplay(swappedIso);
      const hasOldHistoryCue =
        Boolean(item.tglFollowUpText && item.tglFollowUpText.startsWith('05/12/2026')) ||
        /\b(0[1-9]|1[0-9]|2[0-9]|3[01])\/(0[8-9]|10)\b/.test(item.remarkSistem || '');

      const likelySwapped =
        !hasOldHistoryCue &&
        ((oldAging.days >= 45 && newAging.days <= 30) ||
          (item.tglEntry.slice(8, 10) === '12' && newAging.days <= 25));

      let hint = '';
      if (hasOldHistoryCue) {
        hint = 'Cek dulu (ada riwayat/remark lama)';
      } else if (likelySwapped) {
        hint = `Kemungkinan MM/DD (${swappedMonthText})`;
      } else {
        hint = 'Opsional';
      }

      out.push({
        item,
        currentIso: item.tglEntry,
        swappedIso,
        oldDays: oldAging.days,
        oldLabel: oldAging.label,
        newDays: newAging.days,
        newLabel: newAging.label,
        likelySwapped,
        hint,
      });
    }

    return out.sort((a, b) => {
      if (a.likelySwapped !== b.likelySwapped) return a.likelySwapped ? -1 : 1;
      return b.oldDays - a.oldDays;
    });
  }, [itemsById, todayIso]);

  const likelyCandidates = useMemo(
    () => candidates.filter((c) => c.likelySwapped),
    [candidates]
  );

  // Pre-select only likely-swapped items once after data loads
  useEffect(() => {
    if (hasInitializedSelection || candidates.length === 0) return;
    setSelectedIds(new Set(likelyCandidates.map((c) => c.item.id)));
    setHasInitializedSelection(true);
  }, [candidates, likelyCandidates, hasInitializedSelection]);

  // Prune IDs that are no longer valid candidates
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const validSet = new Set(candidates.map((c) => c.item.id));
    let changed = false;
    const next = new Set<string>();
    for (const id of selectedIds) {
      if (validSet.has(id)) next.add(id);
      else changed = true;
    }
    if (changed) setSelectedIds(next);
  }, [candidates, selectedIds]);

  const displayedCandidates = useMemo(
    () => (showAllCandidates ? candidates : likelyCandidates.length > 0 ? likelyCandidates : candidates.slice(0, 15)),
    [showAllCandidates, candidates, likelyCandidates]
  );

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApplyFix = async () => {
    const chosen = candidates.filter((c) => selectedIds.has(c.item.id));
    if (chosen.length === 0) return;

    setFixing(true);
    setError('');
    setSummary(null);
    setProgress({ done: 0, total: chosen.length });
    try {
      const res = await batchSwapUndeliveryEntryDates(
        currentUser,
        chosen.map((c) => ({ item: c.item, newTglEntryIso: c.swappedIso })),
        {
          onProgress: (done, total) => setProgress({ done, total }),
        }
      );
      setSummary(res.updated);
      setSelectedIds(new Set());
      onNotify(`Berhasil memperbaiki ${res.updated} tanggal entry resi.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memperbaiki tanggal resi.';
      setError(msg);
      onNotify(msg);
    } finally {
      setFixing(false);
      setProgress(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <CalendarClock className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#0A2C37]">
              Koreksi Tanggal Terbalik (Tukar Hari ↔ Bulan)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Mendeteksi resi dengan format US <span className="font-mono text-[11px] text-slate-700">MM/DD</span> yang
              terbaca sebagai <span className="font-mono text-[11px] text-slate-700">DD/MM</span> sehingga aging membengkak.
              Centang hanya resi yang benar-benar terbalik (resi lama asli ditandai otomatis agar tidak ikut berubah).
            </p>
          </div>
        </div>

        {candidates.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(likelyCandidates.map((c) => c.item.id)))}
              className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-bold text-amber-800 transition hover:bg-amber-100"
            >
              Pilih Terindikasi ({likelyCandidates.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(candidates.map((c) => c.item.id)))}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-bold text-slate-600 transition hover:bg-slate-50"
            >
              Pilih Semua
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 font-bold text-slate-500 transition hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        )}
      </div>

      {candidates.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">
          Tidak ditemukan resi dengan tanggal yang berpotensi terbalik (hari &amp; bulan ≤ 12).
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-10 px-3 py-2.5 text-center">Pilih</th>
                  <th className="px-3 py-2.5">AWB</th>
                  <th className="px-3 py-2.5">Shipper</th>
                  <th className="px-3 py-2.5">Saat Ini</th>
                  <th className="px-3 py-2.5">Setelah Ditukar</th>
                  <th className="px-3 py-2.5">Status / FU Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedCandidates.map((c) => {
                  const checked = selectedIds.has(c.item.id);
                  return (
                    <tr
                      key={c.item.id}
                      onClick={() => toggleOne(c.item.id)}
                      className={`cursor-pointer transition ${
                        checked ? 'bg-amber-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(c.item.id)}
                          className="h-4 w-4 rounded border-slate-300 text-[#0F3D4C] focus:ring-[#0F3D4C]"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-[#0A2C37]">{c.item.awb}</td>
                      <td className="max-w-[160px] truncate px-3 py-2 text-slate-700">
                        {c.item.shipper || '-'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-semibold text-rose-700">
                          {formatUndeliveryDateDisplay(c.currentIso)}
                        </span>{' '}
                        <span className="font-mono text-[10px] font-bold text-rose-600">
                          ({c.oldLabel})
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <ArrowLeftRight className="h-3 w-3 text-slate-400" />
                          {formatUndeliveryDateDisplay(c.swappedIso)}
                        </span>{' '}
                        <span className="font-mono text-[10px] font-bold text-emerald-700">
                          ({c.newLabel})
                        </span>
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-2 text-[11px] text-slate-500">
                        {c.likelySwapped ? (
                          <span className="font-bold text-amber-800">{c.hint}</span>
                        ) : (
                          <span>
                            {c.hint}
                            {c.item.tglFollowUpText ? ` · FU: ${c.item.tglFollowUpText}` : ''}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
              <span>
                Terpilih: <strong className="text-[#0A2C37]">{selectedIds.size}</strong> dari{' '}
                {candidates.length} kandidat
              </span>
              {candidates.length > displayedCandidates.length || (showAllCandidates && likelyCandidates.length > 0 && likelyCandidates.length < candidates.length) ? (
                <button
                  type="button"
                  onClick={() => setShowAllCandidates((v) => !v)}
                  className="font-bold text-[#0F3D4C] underline hover:text-[#0A2C37]"
                >
                  {showAllCandidates
                    ? `Tampilkan terindikasi saja (${likelyCandidates.length})`
                    : `Tampilkan semua kandidat (${candidates.length})`}
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleApplyFix}
              disabled={fixing || selectedIds.size === 0}
              className="shrink-0 rounded-full bg-[#0F3D4C] px-6 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A2C37] disabled:opacity-50"
            >
              {fixing
                ? progress
                  ? `Memperbaiki ${progress.done} / ${progress.total}...`
                  : 'Memperbaiki...'
                : selectedIds.size > 0
                  ? `Perbaiki ${selectedIds.size} Tanggal Terpilih`
                  : 'Perbaiki Tanggal Terpilih'}
            </button>
          </div>
        </>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
          {error}
        </p>
      )}

      {summary !== null && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Berhasil memperbaiki {summary} tanggal entry resi. Aging otomatis dihitung ulang.
          </span>
        </div>
      )}
    </div>
  );
};
