import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../auth/AuthProvider.jsx';
import { Card, DataContoh } from '../components/ui.jsx';
import { ROLE_LABEL } from '../layout/AppShell.jsx';
import { KonfirmasiKeluar } from '../components/Konfirmasi.jsx';

const BARIS = 'flex min-h-[3rem] items-center justify-between px-4 text-sm font-medium hover:bg-slate-50';

/** Akun (dipakai terutama di HP): siapa yang masuk, menu lain, dan tombol Keluar yang jelas. */
export default function Akun() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tanya, setTanya] = useState(false);
  const [pending, setPending] = useState(false);
  const keluar = async () => {
    setPending(true);
    try { await logout(); } finally { setPending(false); }
    navigate('/login', { replace: true });
  };
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => apiFetch('/api/meta'), staleTime: 60_000 });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-lg space-y-4 p-5">
        <h1 className="text-2xl font-extrabold">Akun</h1>
        <Card className="p-4">
          <p className="text-lg font-bold">{user.nama}</p>
          <p className="text-sm text-redup">{user.username} · {ROLE_LABEL[user.role] ?? user.role}{user.opd ? ` · ${user.opd.kode}` : ''}</p>
          {meta.data?.contoh && <p className="mt-2"><DataContoh /></p>}
        </Card>
        <Card className="divide-y divide-garis overflow-hidden">
          <Link to="/dashboard" className={BARIS}>Dashboard <span aria-hidden="true">›</span></Link>
          {user.role === 'admin' && <Link to="/pengaturan" className={BARIS}>Pengaturan <span aria-hidden="true">›</span></Link>}
        </Card>
        <button type="button" onClick={() => setTanya(true)}
          className="h-12 w-full rounded-xl border border-rambu/30 bg-white font-semibold text-rambu hover:bg-red-50">Keluar</button>
        <p className="text-center text-xs text-redup">Keluar dari perangkat ini bila memakai HP/komputer bersama.</p>
      </div>
      {tanya && <KonfirmasiKeluar pending={pending} onYa={keluar} onBatal={() => setTanya(false)} />}
    </div>
  );
}
