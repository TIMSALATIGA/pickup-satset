import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { provisionPasswordAccount } from '../firebase';
import {
  createStaffAccount,
  removeStaffAccount,
  seedInitialSalatigaTeam,
  updateStaffAccount,
} from '../services/firestoreService';
import {
  FIELD_LIMITS,
  FIELD_PATTERNS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  StaffAccount,
  UserProfile,
  UserRole,
  formatAccountIdentifier,
  canExecutePickupTasks,
  usernameToDispatcherEmail,
} from '../types';

interface SuperadminWorkspaceProps {
  currentUser: UserProfile;
  staffAccounts: StaffAccount[];
}

const ALL_ROLES: UserRole[] = ['kurir', 'driver', 'cs', 'admin', 'atasan', 'superadmin'];

export const SuperadminWorkspace: React.FC<SuperadminWorkspaceProps> = ({
  currentUser,
  staffAccounts,
}) => {
  const [role, setRole] = useState<UserRole>('kurir');
  const [csAuthMode, setCsAuthMode] = useState<'password' | 'google'>('password');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [seeding, setSeeding] = useState(false);

  const isPasswordMode = role === 'cs' && csAuthMode === 'password';

  const filteredStaff = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return staffAccounts.filter((s) => {
      if (roleFilter !== 'all' && s.role !== roleFilter) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        formatAccountIdentifier(s.email).toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, roleFilter, debouncedSearch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      let targetEmail = email.trim().toLowerCase();
      let linkedUid: string | undefined;

      if (isPasswordMode) {
        const cleanUser = username.trim().toLowerCase().replace(/^@+/, '');
        if (cleanUser.includes('@')) {
          if (!FIELD_PATTERNS.email.test(cleanUser)) {
            throw new Error('Format email dispatcher tidak valid.');
          }
          targetEmail = cleanUser;
        } else {
          if (!FIELD_PATTERNS.username.test(cleanUser)) {
            throw new Error(
              'Username harus 3–32 karakter (huruf kecil, angka, titik, underscore, atau strip), atau masukkan email lengkap.'
            );
          }
          targetEmail = usernameToDispatcherEmail(cleanUser);
        }
        if (password.length < 6) {
          throw new Error('Password minimal 6 karakter.');
        }
        linkedUid = await provisionPasswordAccount(targetEmail, password);
      }

      await createStaffAccount(currentUser.uid, {
        email: targetEmail,
        displayName,
        phone,
        role,
        vehicleInfo: canExecutePickupTasks(role) ? vehicleInfo : '',
        linkedUid,
      });

      setSuccessMsg(
        isPasswordMode
          ? `Akun ${displayName} (${ROLE_LABELS[role]}) berhasil dibuat. Petugas dapat langsung login dengan "${username
              .trim()
              .toLowerCase()}" dan password yang Anda atur.`
          : `Akun ${displayName} (${ROLE_LABELS[role]}) berhasil dibuat. Staf dapat langsung login dengan Google (${targetEmail}).`
      );
      setEmail('');
      setUsername('');
      setPassword('');
      setDisplayName('');
      setPhone('');
      setVehicleInfo('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat akun user.');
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
              <UserPlus className="w-5 h-5 text-[#0F3D4C]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">Buat Akun User</h2>
                <p className="text-xs text-slate-500">
                  Daftarkan akun staf & tentukan peran ekspedisi
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleCreate} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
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

            {role === 'cs' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Metode Login Pickup Dispatcher
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCsAuthMode('password')}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors ${
                      csAuthMode === 'password'
                        ? 'bg-white text-[#0F3D4C] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Username & Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setCsAuthMode('google')}
                    className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors ${
                      csAuthMode === 'google'
                        ? 'bg-white text-[#0F3D4C] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Akun Google
                  </button>
                </div>
              </div>
            )}

            {isPasswordMode ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email atau Username Dispatcher
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.emailMax}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="srg.salatiga@jne.co.id atau cs.pagi"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Bisa dipakai bersamaan dari beberapa perangkat/komputer CS.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Login
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full rounded-lg border border-slate-300 pl-3 pr-10 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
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
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap / Nama Meja
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={isPasswordMode ? 'Contoh: CS Shift Pagi' : 'Contoh: Andi Pratama'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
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
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
              />
            </div>

            {canExecutePickupTasks(role) && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kendaraan & Plat Nomor (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.vehicleInfoMax}
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder={
                    role === 'driver'
                      ? 'Contoh: Blind Van · H 8821 CC'
                      : role === 'admin'
                        ? 'Contoh: Operasional Hub · H 4120 SA'
                        : 'Contoh: Motor Box · H 4120 SA'
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                />
              </div>
            )}

            {formError && (
              <p className="text-xs font-medium text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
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
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F3D4C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A2C37] disabled:opacity-60"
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
                <Users className="w-4 h-4 text-[#C83232]" />
                {seeding ? 'Menyiapkan...' : 'Isi Contoh Tim JNE Salatiga (7 Akun)'}
              </button>
            </div>
          )}
        </section>

        {/* Right: Staff Directory Table */}
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F3D4C]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daftar Akun & Hak Akses ({filteredStaff.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Staf dapat login dengan akun Google atau Username & Password (khusus Dispatcher)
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
                  placeholder="Cari nama, email, username..."
                  className="rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-52 focus:border-[#0F3D4C] focus:outline-none"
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
                  <th className="py-3 px-4">Nama & Akses Login</th>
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
                          {formatAccountIdentifier(s.email)} ·{' '}
                          <span className="font-mono tabular-nums">{s.phone}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#0F3D4C]">
                        {ROLE_LABELS[s.role]}
                        {s.vehicleInfo && (
                          <div className="text-[11px] font-normal text-slate-400">
                            {s.vehicleInfo}
                          </div>
                        )}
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
                          {s.linkedUid ? 'Siap / Aktif' : 'Menunggu login'}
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
                          {s.email !== currentUser.email && (!s.linkedUid || s.isActive) && (
                            <button
                              type="button"
                              onClick={() => handleDelete(s)}
                              className="p-1.5 rounded-md border border-slate-200 text-[#C83232] hover:bg-red-50"
                              title={s.linkedUid ? 'Nonaktifkan Akun' : 'Hapus Undangan'}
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
              <h3 className="text-sm font-bold text-slate-900">
                Edit Akun · {formatAccountIdentifier(editing.email)}
              </h3>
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
              {canExecutePickupTasks(editing.role) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kendaraan & Plat Nomor
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.vehicleInfoMax}
                    value={editing.vehicleInfo || ''}
                    onChange={(e) => setEditing({ ...editing, vehicleInfo: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-semibold text-white"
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
