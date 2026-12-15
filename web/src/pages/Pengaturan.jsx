import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import Rencana from './admin/Rencana.jsx';
import Tentang from './admin/Tentang.jsx';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Card, PageHeader } from '../components/ui.jsx';
import Konfirmasi from '../components/Konfirmasi.jsx';

export const ROLE_INFO = {
  pemantau: { label: 'Pemantau', ket: 'Melihat peta, tabel, dashboard, dan nilai kontrak. Tidak mengisi data.' },
  pengawas: { label: 'Pengawas', ket: 'Mengisi realisasi ruas jalan / saluran irigasi di paket yang ditugaskan (biasanya dari HP di lapangan).' },
  admin: { label: 'Admin', ket: 'Semua akses: kelola akun & penugasan, rencana, geometri garis, koreksi progres.' },
};

const waktu = (s) => (s ? new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : 'Belum pernah');

function Modal({ judul, onClose, onSubmit, pending, error, children, tombol }) {
  const id = useId();
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('input, select')?.focus();
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-aspal/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} noValidate
        onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-xl">
        <h2 id={id} className="border-b border-aspal/10 p-5 text-lg font-bold tracking-tight">{judul}</h2>
        <div className="space-y-4 p-5">
          {children}
          {error && <p role="alert" className="rounded-md bg-rambu/10 px-3 py-2 text-sm text-rambu">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-aspal/10 p-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-kapur">Batal</button>
          <button type="submit" disabled={pending} className="rounded-xl bg-aspal px-4 py-2 text-sm font-bold text-white hover:bg-aspal-terang disabled:opacity-60">
            {pending ? 'Menyimpan…' : tombol}
          </button>
        </div>
      </form>
    </div>
  );
}

function Input({ label, hint, ...p }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <input id={id} className="field mt-1" {...p} />
      {hint && <p className="mt-1 text-xs text-aspal/60">{hint}</p>}
    </div>
  );
}

function PilihPeran({ role, opd, paketIds = [], onChange, opdList, paketList, kunci }) {
  const idR = useId();
  const idO = useId();
  const idP = useId();
  const centang = (id, on) => onChange({ paket_ids: on ? [...paketIds, id].sort((a, b) => a - b) : paketIds.filter((x) => x !== id) });
  return (
    <>
      <div>
        <label htmlFor={idR} className="block text-sm font-medium">Peran</label>
        <select id={idR} className="field mt-1" value={role} disabled={kunci} onChange={(e) => onChange({ role: e.target.value })}>
          {Object.entries(ROLE_INFO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <p className="mt-1 text-xs text-aspal/60">{kunci ? 'Peran akun Anda sendiri tidak bisa diubah' : ROLE_INFO[role]?.ket}</p>
      </div>
      {role === 'pengawas' && (
        <fieldset aria-labelledby={idP} className="rounded-xl border border-slate-200 p-3">
          <legend id={idP} className="px-1 text-sm font-medium">Paket yang diawasi</legend>
          {!paketList.length && <p className="text-xs text-redup">Memuat paket…</p>}
          {/* 2026-12-14: paket jalan dan Paket Daerah Irigasi, dikelompokkan */}
          {[['jalan', 'Preservasi jalan'], ['irigasi', 'Rehabilitasi irigasi']].map(([j, judul]) => {
            const xs = paketList.filter((p) => (p.jenis ?? 'jalan') === j);
            if (!xs.length) return null;
            return (
              <div key={j} className="mt-1 first:mt-0">
                {paketList.some((p) => (p.jenis ?? 'jalan') !== j) && <p className="pb-1 text-xs font-semibold text-redup">{judul}</p>}
                <div className={`grid gap-1.5 ${xs.length > 8 ? 'sm:grid-cols-2' : ''}`}>
                  {xs.map((p) => (
                    <label key={p.id} className="flex min-h-[2.25rem] items-center gap-2.5 text-sm">
                      <input type="checkbox" checked={paketIds.includes(p.id)} onChange={(e) => centang(p.id, e.target.checked)} />
                      <span>{j === 'irigasi' ? p.nama : <><b>{p.kode}</b> · {p.nama}</>}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </fieldset>
      )}
      <div>
        <label htmlFor={idO} className="block text-sm font-medium">OPD (opsional)</label>
        <select id={idO} className="field mt-1" value={opd ?? ''} onChange={(e) => onChange({ opd_kode: e.target.value || null })}>
          <option value="">— tanpa OPD —</option>
          {opdList.map((o) => <option key={o.kode} value={o.kode}>{o.kode} · {o.nama}</option>)}
        </select>
      </div>
    </>
  );
}

/** Pengawas wajib punya minimal satu paket. */
const cekPaket = (v) => (v.role === 'pengawas' && !v.paket_ids.length ? 'Centang minimal satu paket untuk pengawas' : '');

const cekSandi = (a, b) => (a.length < 10 ? 'Kata sandi minimal 10 karakter' : a !== b ? 'Konfirmasi kata sandi tidak sama' : '');

function FormTambah({ opdList, paketList, onClose, onDone }) {
  const [v, setV] = useState({ username: '', nama: '', role: 'pemantau', opd_kode: null, paket_ids: [], password: '', ulang: '' });
  const [err, setErr] = useState('');
  const m = useMutation({ mutationFn: (body) => apiFetch('/api/admin/pengguna', { method: 'POST', body }), onSuccess: (u) => onDone(`Akun ${u.username} dibuat`) });
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const kirim = () => {
    const e = !v.username.trim() ? 'Isi username' : v.nama.trim().length < 2 ? 'Isi nama lengkap' : cekPaket(v) || cekSandi(v.password, v.ulang);
    setErr(e);
    if (!e) m.mutate({ username: v.username, nama: v.nama, role: v.role, opd_kode: v.opd_kode, paket_ids: v.role === 'pengawas' ? v.paket_ids : [], password: v.password });
  };
  return (
    <Modal judul="Tambah akun" onClose={onClose} onSubmit={kirim} pending={m.isPending} error={err || m.error?.message} tombol="Buat akun">
      <Input label="Username" value={v.username} onChange={set('username')} autoComplete="off" autoCapitalize="none" spellCheck={false} hint="Dipakai untuk masuk. Huruf kecil, angka, titik, garis bawah, strip; 3–32 karakter" />
      <Input label="Nama lengkap" value={v.nama} onChange={set('nama')} autoComplete="off" />
      <PilihPeran role={v.role} opd={v.opd_kode} paketIds={v.paket_ids} opdList={opdList} paketList={paketList} onChange={(x) => setV((y) => ({ ...y, ...x }))} />
      <Input label="Kata sandi awal" type="password" value={v.password} onChange={set('password')} autoComplete="new-password" hint="Minimal 10 karakter. Sampaikan ke pengguna secara langsung, bukan lewat grup." />
      <Input label="Ulangi kata sandi" type="password" value={v.ulang} onChange={set('ulang')} autoComplete="new-password" />
    </Modal>
  );
}

function FormUbah({ u, diriSendiri, opdList, paketList, onClose, onDone }) {
  const [v, setV] = useState({ username: u.username, nama: u.nama, role: u.role, opd_kode: u.opd?.kode ?? null, paket_ids: u.paket_ids ?? [] });
  const [err, setErr] = useState('');
  const m = useMutation({ mutationFn: (body) => apiFetch(`/api/admin/pengguna/${u.id}`, { method: 'PATCH', body }), onSuccess: (b) => onDone(`Akun ${b?.username ?? u.username} diperbarui`) });
  const kirim = () => {
    const e = !v.username.trim() ? 'Isi username' : v.nama.trim().length < 2 ? 'Isi nama lengkap' : cekPaket(v);
    setErr(e);
    if (!e) m.mutate({ ...v, paket_ids: v.role === 'pengawas' ? v.paket_ids : [] });
  };
  const gantiUsername = v.username.trim().toLowerCase() !== u.username;
  return (
    <Modal judul={`Ubah akun ${u.username}`} onClose={onClose} onSubmit={kirim} pending={m.isPending} error={err || m.error?.message} tombol="Simpan">
      <Input label="Username" value={v.username} onChange={(e) => setV((x) => ({ ...x, username: e.target.value }))} autoComplete="off" autoCapitalize="none" spellCheck={false}
        hint={gantiUsername
          ? `Setelah disimpan, ${diriSendiri ? 'Anda' : 'pengguna ini'} masuk dengan username baru. Sesi yang sedang berjalan tidak terputus.`
          : 'Dipakai untuk masuk. Huruf kecil, angka, titik, garis bawah, strip; 3–32 karakter'} />
      <Input label="Nama lengkap" value={v.nama} onChange={(e) => setV((x) => ({ ...x, nama: e.target.value }))} />
      <PilihPeran role={v.role} opd={v.opd_kode} paketIds={v.paket_ids} opdList={opdList} paketList={paketList} kunci={diriSendiri} onChange={(x) => setV((y) => ({ ...y, ...x }))} />
    </Modal>
  );
}

function FormSandi({ u, onClose, onDone }) {
  const [v, setV] = useState({ password: '', ulang: '' });
  const [err, setErr] = useState('');
  const m = useMutation({ mutationFn: (body) => apiFetch(`/api/admin/pengguna/${u.id}/password`, { method: 'POST', body }), onSuccess: () => onDone(`Kata sandi ${u.username} direset`) });
  const kirim = () => { const e = cekSandi(v.password, v.ulang); setErr(e); if (!e) m.mutate({ password: v.password }); };
  return (
    <Modal judul={`Reset kata sandi ${u.username}`} onClose={onClose} onSubmit={kirim} pending={m.isPending} error={err || m.error?.message} tombol="Reset kata sandi">
      <p className="text-sm text-aspal/70">Pengguna akan dikeluarkan dari semua perangkat dan harus masuk dengan kata sandi baru.</p>
      <Input label="Kata sandi baru" type="password" value={v.password} onChange={(e) => setV((x) => ({ ...x, password: e.target.value }))} autoComplete="new-password" hint="Minimal 10 karakter" />
      <Input label="Ulangi kata sandi" type="password" value={v.ulang} onChange={(e) => setV((x) => ({ ...x, ulang: e.target.value }))} autoComplete="new-password" />
    </Modal>
  );
}

function FormHapus({ u, onClose, onDone }) {
  const m = useMutation({ mutationFn: () => apiFetch(`/api/admin/pengguna/${u.id}`, { method: 'DELETE' }), onSuccess: () => onDone(`Akun ${u.username} dihapus`) });
  return (
    <Konfirmasi judul={`Hapus akun ${u.username}?`} tombol="Ya, hapus akun" bahaya pending={m.isPending} error={m.error?.message}
      onYa={() => m.mutate()} onBatal={onClose}>
      <p><b>{u.nama}</b> tidak bisa masuk lagi dan langsung dikeluarkan dari semua perangkat. Tindakan ini tidak bisa dibatalkan.</p>
      <p className="mt-2">Progres yang pernah diisi akun ini <b>tetap tersimpan</b> (tercatat sebagai &ldquo;akun dihapus&rdquo;).</p>
    </Konfirmasi>
  );
}

const TAB = [['akun', 'Kelola akun'], ['rencana', 'Rencana'], ['tentang', 'Tentang aplikasi']];

/** Pengaturan (khusus admin): Kelola akun | Rencana | Tentang aplikasi. Tab tersimpan di URL (?tab=).
 * Cek data dihapus 2026-12-15 (keputusan Della); ?tab=cek lama jatuh ke Kelola akun. */
export default function Pengaturan() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = TAB.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'akun';
  const qc = useQueryClient();
  const [form, setForm] = useState(null); // {jenis: 'tambah'|'ubah'|'sandi'|'hapus', u?}
  const [toast, setToast] = useState('');
  const admin = user?.role === 'admin';
  const list = useQuery({ queryKey: ['pengguna'], queryFn: () => apiFetch('/api/admin/pengguna'), enabled: admin && tab === 'akun' });
  const opd = useQuery({ queryKey: ['opd-admin'], queryFn: () => apiFetch('/api/admin/pengguna/opd'), enabled: admin, staleTime: Infinity });
  const paket = useQuery({ queryKey: ['paket-admin'], queryFn: () => apiFetch('/api/admin/pengguna/paket'), enabled: admin, staleTime: 60_000 });
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);
  if (!admin) return <Navigate to="/peta" replace />;

  const selesai = (pesan) => { setForm(null); setToast(pesan); qc.invalidateQueries({ queryKey: ['pengguna'] }); };
  const opdList = opd.data ?? [];
  const paketList = paket.data ?? [];
  const kodePaket = (ids) => (ids?.length ? ids.map((id) => paketList.find((p) => p.id === id)?.kode ?? `#${id}`).join(', ') : '–');

  return (
    <div className="min-h-0 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-5 p-5 md:px-7 md:py-6">
        <PageHeader crumb="Pengaturan" title={TAB.find(([k]) => k === tab)[1]}>
          {tab === 'akun' && (
            <button type="button" onClick={() => setForm({ jenis: 'tambah' })}
              className="h-[42px] rounded-xl bg-aspal px-4 text-sm font-bold text-white hover:bg-aspal-terang">+ Tambah akun</button>
          )}
        </PageHeader>
        <div role="tablist" aria-label="Pengaturan" className="flex gap-1 border-b border-garis">
          {TAB.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setSp(k === 'akun' ? {} : { tab: k }, { replace: true })}
              className="-mb-px border-b-2 border-transparent px-4 py-2.5 text-sm font-semibold text-redup aria-selected:border-aspal aria-selected:text-aspal">{label}</button>
          ))}
        </div>
        {tab === 'rencana' && <Rencana />}
        {tab === 'tentang' && <Tentang />}
        {tab === 'akun' && (<>
        <p className="-mt-2 text-sm text-redup">Tambah akun, atur peran &amp; paket yang diawasi pengawas, reset kata sandi, atau hapus akun. Semua perubahan tercatat di log audit.</p>

        {list.isLoading && <p className="text-sm text-aspal/60">Memuat daftar akun…</p>}
        {list.isError && <p role="alert" className="text-sm text-rambu">{list.error.message}</p>}
        {list.data && (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/70 text-left text-xs text-redup">
                  <th className="px-4 py-3 font-medium">Akun</th><th className="px-3 font-medium">Peran</th><th className="px-3 font-medium">OPD</th><th className="px-3 font-medium">Paket diawasi</th>
                  <th className="px-3 font-medium">Terakhir masuk</th><th className="px-4 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((u) => (
                  <tr key={u.id} className={`border-t border-garis ${u.aktif ? '' : 'text-aspal/50'}`}>
                    <td className="px-4 py-3">
                      <span className="block font-semibold">{u.username}{u.id === user.id && <span className="ml-2 text-xs font-normal text-pemprov">(Anda)</span>}
                        {!u.aktif && <span className="ml-2 rounded-full bg-aspal/10 px-2 py-0.5 text-[11px] font-semibold text-aspal/60" title="Akun lama yang dinonaktifkan; tidak bisa masuk. Hapus bila tidak dipakai.">Nonaktif</span>}</span>
                      <span className="block text-xs text-aspal/60">{u.nama}</span>
                    </td>
                    <td className="px-3">{ROLE_INFO[u.role]?.label ?? u.role}</td>
                    <td className="px-3">{u.opd?.kode ?? '–'}</td>
                    <td className="px-3 text-xs">{u.role === 'pengawas' ? kodePaket(u.paket_ids) : '–'}</td>
                    <td className="px-3 text-xs">{waktu(u.last_login)}</td>
                    <td className="whitespace-nowrap px-4 text-right">
                      <button type="button" onClick={() => setForm({ jenis: 'ubah', u })} aria-label={`Ubah ${u.username}`}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-kapur">Ubah</button>
                      <button type="button" onClick={() => setForm({ jenis: 'sandi', u })} aria-label={`Reset kata sandi ${u.username}`}
                        className="ml-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-kapur">Reset sandi</button>
                      <button type="button" onClick={() => setForm({ jenis: 'hapus', u })} aria-label={`Hapus ${u.username}`}
                        disabled={u.id === user.id} title={u.id === user.id ? 'Akun Anda sendiri tidak bisa dihapus' : undefined}
                        className="ml-2 rounded-lg border border-rambu/30 px-3 py-1.5 text-xs font-semibold text-rambu hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">Hapus</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <Card as="section" className="p-5 text-sm">
          <h2 className="font-semibold">Hak akses per peran</h2>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-[auto_1fr]">
            {Object.values(ROLE_INFO).map((r) => (<Fragment key={r.label}><dt className="font-medium">{r.label}</dt><dd className="text-aspal/70">{r.ket}</dd></Fragment>))}
          </dl>
        </Card>
        </>)}
      </div>

      {form?.jenis === 'tambah' && <FormTambah opdList={opdList} paketList={paketList} onClose={() => setForm(null)} onDone={selesai} />}
      {form?.jenis === 'ubah' && <FormUbah u={form.u} diriSendiri={form.u.id === user.id} opdList={opdList} paketList={paketList} onClose={() => setForm(null)} onDone={selesai} />}
      {form?.jenis === 'sandi' && <FormSandi u={form.u} onClose={() => setForm(null)} onDone={selesai} />}
      {form?.jenis === 'hapus' && <FormHapus u={form.u} onClose={() => setForm(null)} onDone={selesai} />}
      {toast && <p role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-md bg-aspal px-4 py-2.5 text-sm font-medium text-kapur shadow-lg">{toast}</p>}
    </div>
  );
}
