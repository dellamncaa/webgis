import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.js';
import { bulanIniWita, namaBulan } from '../../progres/angka.js';
import { usePengguna } from '../../auth/AuthProvider.jsx';
import DaftarStatusRuas, { statusIsian } from '../../progres/DaftarStatusRuas.jsx';
import { istilah, urlApi, useModul } from '../../lib/modul.jsx';

/**
 * Pengawas: ruas di paket yang ditugaskan untuk bulan berjalan. Ringkasan Belum diisi / Terkirim / Diedit
 * (juga sebagai filter), yang belum diisi di atas. Halaman pertama pengawas setelah login.
 * Admin diarahkan ke "Riwayat isian" (berisi status per ruas + aktivitas semua pengisi).
 */
export default function RuasSaya() {
  const user = usePengguna();
  const [bulan] = bulanIniWita();
  const { state } = useLocation();
  const { modul } = useModul();
  const I = istilah(modul);
  const q = useQuery({ queryKey: ['jalan-ruas-saya', modul, bulan], queryFn: () => apiFetch(`${urlApi(modul)}/ruas-saya?bulan=${bulan}`), enabled: user?.role !== 'admin' });
  if (user?.role === 'admin') return <Navigate to="/riwayat-isian" replace state={state} />;

  const paket = q.data?.paket ?? [];
  const semua = paket.flatMap((p) => p.ruas);
  const sorot = state?.toast ? semua.filter((r) => statusIsian(r) === 'belum')[0]?.kode : null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
        <div>
          <p className="text-sm font-semibold text-pemprov">{I.nama}</p>
          <h1 className="text-2xl font-extrabold tracking-tight">{I.satuanSaya} · {namaBulan(bulan)}</h1>
        </div>
        {q.isLoading && <p className="text-sm text-redup">Memuat {I.satuan}…</p>}
        {q.isError && <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">{q.error.message}</p>}
        {q.data && !semua.length && (
          <p className="kartu p-4 text-sm text-redup">Belum ada paket yang ditugaskan kepada Anda. Hubungi admin untuk penugasan paket.</p>
        )}
        <DaftarStatusRuas paket={paket} bulan={bulan} sorot={sorot} />
      </div>
      {state?.toast && <Toast teks={state.toast} />}
    </div>
  );
}

/** Pesan singkat di bawah layar, hilang sendiri setelah 4 detik. */
export function Toast({ teks }) {
  const [ada, setAda] = useState(true);
  useEffect(() => { const t = setTimeout(() => setAda(false), 4000); return () => clearTimeout(t); }, [teks]);
  if (!ada) return null;
  return <p role="status" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-aspal px-4 py-2.5 text-sm font-medium text-white shadow-lg md:bottom-6">{teks}</p>;
}
