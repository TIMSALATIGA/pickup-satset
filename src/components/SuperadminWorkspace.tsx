import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  createStaffAccount,
  removeStaffAccount,
  seedInitialSalatigaTeam,
  updateStaffAccount,
} from '../services/firestoreService';
import {
  FIELD_LIMITS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  StaffAccount,
  UserProfile,
  UserRole,
} from '../types';

interface SuperadminWorkspaceProps {
  currentUser: UserProfile;
  staffAccounts: StaffAccount[];
}

const ALL_ROLES: UserRole[] = ['kurir', 'cs', 'admin', 'atasan', 'superadmin'];

export const SuperadminWorkspace: React.FC<SuperadminWorkspaceProps> = ({
  currentUser,
  staffAccounts,
}) => {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('kurir');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [seeding, setSeeding] = useState(false);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffAccounts.filter((s) => {
      if (roleFilter !== 'all' && s.role !== roleFilter) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, roleFilter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await createStaffAccount(currentUser.uid, {
        email,
        displayName,
        phone,
        role,
        vehicleInfo,
      });
      setSuccessMsg(
        `Akun ${displayName} (${ROLE_LABELS[role]}) berhasil dibuat. Staf dapat langsung login dengan email ${email.toLowerCase()}.`
      );
      setEmail('');
      setDisplayName('');
      setPhone('');
      setVehicleInfo('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat akun staf.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeedStarterTeam = async () => {
    setSeeding(true);
    setSuccessMsg('');
    setFormError('');
    try {
      const added = await seedInitialSalatigaTeam(currentUser);
      if (added > 0) {
        setSuccessMsg(`Berhasil menambahkan ${added} akun awal tim JNE Salatiga.`);
      } else {
        setSuccessMsg('Tim awal sudah tersedia pada daftar akun.');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memuat tim awal.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSubmitting(true);
    try {
      await updateStaffAccount(editing, {
        displayName: editing.displayName,
        phone: editing.phone,
        role: editing.role,
        vehicleInfo: editing.vehicleInfo,
        isActive: editing.isActive,
      });
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (account: StaffAccount) => {
    if (account.email === currentUser.email) return;
    await removeStaffAccount(account);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Create Account Form */}
        <section className="xl:col-span-4 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-5 h-5 text-[#0B2265]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Buat Akun User</h2>
                <p className="text-xs text-slate-500">
                  Daftarkan email Google & tentukan peran akses
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleCreate} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Google Staf
              </label>
              <input
                type="email"
                required
                maxLength={FIELD_LIMITS.emailMax}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama.staf@gmail.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B2265] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Contoh: Andi Pratama"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B2265] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor HP / WhatsApp
              </label>
              <input
                type="tel"
                required
                maxLength={FIELD_LIMITS.phoneMax}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0B2265] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-[#0B2265] focus:outline-none"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-slate-500 leading-snug">
                {ROLE_DESCRIPTIONS[role]}
              </p>
            </div>

            {role === 'kurir' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kendaraan & Plat Nomor (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.vehicleInfoMax}
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="Contoh: Motor Box · H 4120 SA"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0B2265] focus:outline-none"
                />
              </div>
            )}

            {formError && (
              <p className="text-xs font-medium text-[#E31E24] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}
            {successMsg && (
              <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                {successMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B2265] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#071747] disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Menyimpan...' : 'Buat Akun User'}
            </button>
          </form>

          {staffAccounts.length < 4 && (
            <div className="px-5 pb-5 pt-1 border-t border-slate-100">
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedStarterTeam}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Users className="w-4 h-4 text-[#E31E24]" />
                {seeding ? 'Menyiapkan...' : 'Isi Contoh Tim JNE Salatiga (7 Akun)'}
              </button>
            </div>
          )}
        </section>

        {/* Right: Staff Directory Table */}
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0B2265]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daftar Akun & Hak Akses ({filteredStaff.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Staf dapat login menggunakan akun Google yang terdaftar di bawah ini
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama atau email..."
                  className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-48 focus:border-[#0B2265] focus:outline-none"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="all">Semua Peran</option>
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Nama & Email</th>
                  <th className="py-3 px-4">Peran</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Kelola</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Belum ada akun yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{s.displayName}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.email} · <span className="font-mono tabular-nums">{s.phone}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#0B2265]">
                        {ROLE_LABELS[s.role]}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            s.isActive ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {s.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <div className="text-[11px] text-slate-400">
                          {s.linkedUid ? 'Sudah pernah login' : 'Menunggu login'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditing(s)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title="Ubah Akun"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {s.email !== currentUser.email && (
                            <button
                              type="button"
                              onClick={() => handleDelete(s)}
                              className="p-1.5 rounded-md border border-slate-200 text-[#E31E24] hover:bg-red-50"
                              title="Hapus Akun"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Edit Staff Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">Edit Akun · {editing.email}</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editing.displayName}
                  onChange={(e) => setEditing({ ...editing, displayName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP</label>
                <input
                  type="tel"
                  required
                  value={editing.phone}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                <select
                  value={editing.role}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value as UserRole })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500 leading-snug">
                  {ROLE_DESCRIPTIONS[editing.role]}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={editing.isActive}
                  onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                  className="rounded border-slate-300"
                />
                Akun Aktif (dapat mengakses sistem)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B2265] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Check className="w-3.5 h-3.5" />
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
