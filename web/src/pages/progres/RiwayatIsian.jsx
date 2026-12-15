import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.js';
import { formatJam, formatPersen, formatTanggal } from '../../lib/format.js';
import { bulanIniWita, namaBulan } from '../../progres/angka.js';
import DaftarStatusRuas from '../../progres/DaftarStatusRuas.jsx';
import { Toast } from './RuasSaya.jsx';
import { istilah, ModulKonteks, TandaJenis, urlApi } from '../../lib/modul.jsx';
import { Cari, Pilih } from '../../components/ui.jsx';
import PilihBanyak from '../../components/PilihBanyak.jsx';

const LABEL = {
  'realisasi:kirim': { teks: 'Kirim realisasi', gaya: 'bg-green-100 text-green-800' },
  'realisasi:edit': { teks: 'Edit realisasi', gaya: 'bg-blue-100 text-blue-800' },
  'rencana:kirim': { teks: 'Isi rencana', gaya: 'bg-violet-100 text-violet-800' },
  'rencana:edit': { teks: 'Ubah rencana', gaya: 'bg-violet-100 text-violet-800' },
};
const PERAN = { admin: 'Admin', pengawas: 'Pengawas', pemantau: 'Pemantau' };

/** 6 bulan terakhir (WITA), terbaru dulu. */
function daftarBulan() {
  const [ini] = bulanIniWita();
  const [y, m] = ini.split('-').map(Number);
  return Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}

/**
 * Admin: riwayat isian satu bulan. Tab "Aktivitas" = siapa mengirim/mengedit realisasi & rencana, kapan, berapa;
 * tab "Status per ruas" = ruas mana yang belum diisi / terkirim / diedit. Setiap ruas bisa langsung diedit (realisasi & rencana).
 */
export default function RiwayatIsian() {
  const pilihan = useMemo(daftarBulan, []);
  const { state } = useLocation();
  const [bulan, setBulan] = useState(pilihan[0]);
  const [tab, setTab] = useState('aktivitas');
  const [jenis, setJenis] = useState('semua');
  const [orang, setOrang] = useState([]); // pengisi terpilih (kosong = semua)
  // 2026-12-14 (revisi UI): jenis (Semua/Jalan/Irigasi) & pencarian di halaman ini sendiri.
  const [modul, setModul] = useState('semua');
  const [cari, setCari] = useState('');
  const I = istilah(modul);
  const akt = useQuery({ queryKey: ['jalan-aktivitas', modul, bulan], queryFn: () => apiFetch(`${urlApi(modul)}/aktivitas?bulan=${bulan}`) });
  const status = useQuery({ queryKey: ['jalan-ruas-saya', modul, bulan], queryFn: () => apiFetch(`${urlApi(modul)}/ruas-saya?bulan=${bulan}`) });

  const entri = akt.data?.entri ?? [];
  const pengisi = useMemo(() => {
    const m = new Map();
    for (const e of entri) {
      const k = e.oleh ?? '–';
      if (!m.has(k)) m.set(k, { nama: k, peran: e.peran, kirim: 0, edit: 0 });
      m.get(k)[e.aksi]++;
    }
    return [...m.values()].sort((a, b) => b.kirim + b.edit - (a.kirim + a.edit));
  }, [entri]);
  const orangAda = orang.filter((o) => pengisi.some((p) => p.nama === o));
  const kata = cari.trim().toLowerCase();
  const cocokCari = (e) => !kata || [e.ruas.nama, e.ruas.kode, e.paket.nama, e.oleh].some((t) => String(t ?? '').toLowerCase().includes(kata));
  const tersaring = entri.filter((e) => (jenis === 'semua' || e.jenis === jenis) && (!orangAda.length || orangAda.includes(e.oleh ?? '–')) && cocokCari(e));
  const adaFilter = Boolean(modul !== 'semua' || bulan !== pilihan[0] || cari.trim() || orangAda.length);
  const hapusFilter = () => { setModul('semua'); setBulan(pilihan[0]); setCari(''); setOrang([]); };
  const perTanggal = [];
  for (const e of tersaring) {
    const t = formatTanggal(e.pada);
    if (perTanggal.at(-1)?.tanggal !== t) perTanggal.push({ tanggal: t, isi: [] });
    perTanggal.at(-1).isi.push(e);
  }
  const bisaEdit = pilihan.slice(0, 2).includes(bulan); // realisasi hanya bisa diisi bulan ini & bulan lalu
  const tombolSaring = 'h-9 rounded-full px-3 text-sm font-semibold ring-1 ring-garis aria-pressed:bg-pemprov aria-pressed:text-white aria-pressed:ring-pemprov';

  return (
    <ModulKonteks modul={modul}>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
        <div>
          <p className="text-sm font-semibold text-pemprov">Admin</p>
          <h1 className="text-2xl font-extrabold tracking-tight">Riwayat isian</h1>
          <p className="text-sm text-redup">Siapa yang sudah mengirim & mengedit realisasi dan rencana. Klik {I.satuan} untuk mengeditnya.</p>
        </div>

        {/* Filter (2026-12-15), seperti halaman lain: cari · jenis preservasi · bulan · pengisi (boleh beberapa). Berlaku untuk Aktivitas & Status. */}
        <section aria-label="Filter riwayat" className="kartu space-y-2 p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
            <Cari label={`Cari ${I.satuan}, paket, atau pengisi`} placeholder={`Cari ${I.satuan}, paket, atau pengisi`} value={cari} onChange={setCari} className="w-full sm:col-span-2 lg:col-span-1" />
            <Pilih label="Jenis preservasi" className="w-full" value={modul} onChange={(m) => { setModul(m); setOrang([]); }}>
              <option value="semua">Jalan &amp; irigasi</option>
              <option value="jalan">Preservasi jalan</option>
              <option value="irigasi">Rehabilitasi irigasi</option>
            </Pilih>
            <Pilih label="Bulan" className="w-full" value={bulan} onChange={(b) => { setBulan(b); setOrang([]); }}>
              {pilihan.map((b) => <option key={b} value={b}>{namaBulan(b)}</option>)}
            </Pilih>
            <PilihBanyak label="Pengisi" semuaTeks="Semua pengisi" terpilih={orangAda} onChange={setOrang}
              kosongTeks={akt.isLoading ? 'Memuat…' : `Belum ada yang mengisi bulan ${namaBulan(bulan, { tahun: false })}`}
              opsi={pengisi.map((p) => ({ nilai: p.nama, label: p.nama, ket: `${PERAN[p.peran] ?? 'Lainnya'} · ${p.kirim} kirim · ${p.edit} edit` }))} />
          </div>
          {adaFilter && (
            <p className="flex flex-wrap items-center gap-x-2 px-1 text-xs text-redup">
              <span>{tersaring.length} dari {entri.length} aktivitas{orangAda.length ? ` oleh ${orangAda.join(', ')}` : ''}</span>
              <button type="button" onClick={hapusFilter} className="font-semibold text-pemprov hover:underline">Hapus filter</button>
            </p>
          )}
        </section>

        <div role="tablist" aria-label="Tampilan" className="flex gap-1 rounded-xl bg-kapur p-1">
          {[['aktivitas', `Aktivitas (${tersaring.length})`], ['status', `Status per ${I.satuan}`]].map(([k, t]) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
              className="h-10 flex-1 rounded-lg text-sm font-semibold text-redup aria-selected:bg-white aria-selected:text-aspal aria-selected:shadow-sm">{t}</button>
          ))}
        </div>

        {tab === 'aktivitas' && (
          <div role="tabpanel" aria-label="Aktivitas" className="space-y-4">
            <div role="group" aria-label="Saring jenis isian" className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-redup">Isian:</span>
              {[['semua', 'Semua'], ['realisasi', 'Realisasi'], ['rencana', 'Rencana']].map(([k, t]) => (
                <button key={k} type="button" aria-pressed={jenis === k} onClick={() => setJenis(k)} className={tombolSaring}>{t}</button>
              ))}
            </div>
            {akt.isError && <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">{akt.error.message}</p>}
            {akt.data && !tersaring.length && <p className="kartu p-4 text-sm text-redup">{kata ? `Tidak ada aktivitas yang cocok dengan "${cari.trim()}".` : 'Tidak ada aktivitas yang cocok.'}</p>}
            {perTanggal.map((g) => (
              <section key={g.tanggal} className="space-y-2">
                <h3 className="px-1 text-sm font-bold text-redup">{g.tanggal}</h3>
                <ol aria-label={`Aktivitas ${g.tanggal}`} className="kartu divide-y divide-garis overflow-hidden">
                  {g.isi.map((e) => {
                    const l = LABEL[`${e.jenis}:${e.aksi}`];
                    return (
                      <li key={`${e.jenis}-${e.id}`} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm">
                            <span className="font-mono text-xs text-redup tabular-nums">{formatJam(e.pada)}</span>
                            <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${l.gaya}`}>{l.teks}</span>
                            <b className="text-base tabular-nums">{formatPersen(e.nilai)}</b>
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-2 font-semibold">{e.ruas.nama}<TandaJenis jenis={e.modul} pendek /></p>
                          <p className="text-xs text-redup">{e.ruas.kode} · {e.paket.nama}</p>
                          <p className="mt-1 text-sm">oleh <b>{e.oleh ?? '–'}</b>{e.peran && <span className="text-redup"> ({PERAN[e.peran] ?? e.peran})</span>}
                            {e.foto > 0 && <span className="text-redup"> · {e.foto} foto</span>}</p>
                          {e.alasan && <p className="text-sm text-redup">Alasan: {e.alasan}</p>}
                          {e.catatan && <p className="text-sm text-redup">Catatan: {e.catatan}</p>}
                        </div>
                        {bisaEdit && (
                          <Link to={`/isi/${e.paket.id}/${encodeURIComponent(e.ruas.kode)}?bulan=${bulan}`}
                            className="inline-flex h-9 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-pemprov ring-1 ring-pemprov/30 hover:bg-pemprov-muda">Edit {istilah(e.modul).satuan} ›</Link>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}

        {tab === 'status' && (
          <div role="tabpanel" aria-label={`Status per ${I.satuan}`}>
            {status.isLoading && <p className="text-sm text-redup">Memuat {I.satuan}…</p>}
            {status.isError && <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">{status.error.message}</p>}
            {status.data && <DaftarStatusRuas paket={status.data.paket} bulan={bulan} tombolEdit={bisaEdit} cari={cari} pengisi={orangAda} />}
          </div>
        )}
      </div>
      {state?.toast && <Toast teks={state.toast} />}
    </div>
    </ModulKonteks>
  );
}
