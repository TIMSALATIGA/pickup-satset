import React, { useMemo, useState } from 'react';
import {
  BookUser,
  Edit3,
  MapPin,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteSavedCustomer,
  updateSavedCustomerDetails,
} from '../services/firestoreService';
import {
  FIELD_LIMITS,
  SALATIGA_CENTER_COORDS,
  SavedCustomer,
  UserProfile,
  canManageCustomerDirectory,
} from '../types';
import { LiveSalatigaMap } from './LiveSalatigaMap';

interface CustomerDirectoryWorkspaceProps {
  currentUser: UserProfile;
  savedCustomers: SavedCustomer[];
  onNotify: (message: string) => void;
}

function formatDateTime(d: Date | null): string {
  if (!d) return '—';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const CustomerDirectoryWorkspace: React.FC<CustomerDirectoryWorkspaceProps> = ({
  currentUser,
  savedCustomers,
  onNotify,
}) => {
  const isAllowed = canManageCustomerDirectory(currentUser.role);
  const [searchQuery, setSearchQuery] = useState('');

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

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? savedCustomers.filter(
          (c) =>
            c.customerName.toLowerCase().includes(q) ||
            c.customerPhone.toLowerCase().includes(q) ||
            c.address.toLowerCase().includes(q) ||
            (c.notes || '').toLowerCase().includes(q) ||
            (c.lastTicketCode || '').toLowerCase().includes(q)
        )
      : savedCustomers;

    return [...list].sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      const bTime = b.updatedAt?.getTime() || b.lastPickupAt?.getTime() || 0;
      const aTime = a.updatedAt?.getTime() || a.lastPickupAt?.getTime() || 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.customerName.localeCompare(b.customerName, 'id');
    });
  }, [savedCustomers, searchQuery]);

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

  const openEditModal = (customer: SavedCustomer) => {
    setEditTarget(customer);
    setEditName(customer.customerName);
    setEditPhone(customer.customerPhone);
    setEditAddress(customer.address);
    setEditNotes(customer.notes || '');
    setEditCoords({ lat: customer.lat, lng: customer.lng });
    setShowMapPicker(false);
    setEditError('');
  };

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
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4">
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

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              <strong className="text-slate-900">{filteredCustomers.length}</strong> dari{' '}
              <strong className="text-slate-900">{savedCustomers.length}</strong> entri
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, WA, alamat, catatan..."
                className="rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#0F3D4C] focus:outline-none w-60 sm:w-72"
              />
            </div>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-700">
              {savedCustomers.length === 0
                ? 'Belum ada data pelanggan di Buku Pelanggan'
                : 'Tidak ada pelanggan yang cocok dengan pencarian'}
            </p>
            <p className="text-xs text-slate-500">
              {savedCustomers.length === 0
                ? 'Setiap kali petugas membuat tiket di menu Pickup Dispatcher, data nama, no. WA, alamat, koordinat, dan catatan akan tersimpan otomatis di sini.'
                : 'Coba ubah kata kunci pencarian nama, nomor WhatsApp, atau alamat.'}
            </p>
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
                {filteredCustomers.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3.5 px-4 min-w-[180px]">
                      <div className="font-semibold text-slate-900">{item.customerName}</div>
                      <div className="font-mono tabular-nums text-slate-600 mt-0.5">
                        {item.customerPhone}
                      </div>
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
                      {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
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
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(item);
                            setDeleteError('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#C83232] hover:bg-red-50 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
                    <LiveSalatigaMap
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
    </div>
  );
};
