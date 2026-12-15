import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { Deviasi, StatusBadge } from '../lib/status.jsx';
import { formatKm, formatPersen, formatWaktu } from '../lib/format.js';
import KurvaMini from '../components/KurvaMini.jsx';
import { formatBulan } from './filter.js';
import { istilah, TandaJenis, urlApi, useModul } from '../lib/modul.jsx';

/** Angka terkini + bilah + kapan terakhir diperbarui & oleh siapa. */
function Terkini({ label, value, color, periode, pada, oleh, kosong }) {
  return (
    <div>
      <div className="flex justify-between text-xs text-redup">
        <span>{label}{periode && <> · {formatBulan(periode)}</>}</span>
        <span className="font-semibold text-aspal">{formatPersen(value)}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-2 rounded-full" style={{ width: `${Math.min(100, value ?? 0)}%`, backgroundColor: color }} />
      </div>
      <p className="mt-1 text-[11px] text-redup">
        {pada ? <>Diperbarui {formatWaktu(pada)}{oleh && <> · {oleh}</>}</> : kosong}
      </p>
    </div>
  );
}

/** Gabungkan riwayat rencana & realisasi per bulan (realisasi dibawa maju) untuk kurva mini. Terbaru dulu. */
function untukKurva({ rencana, realisasi }) {
  const urutBulan = (xs) => [...xs].sort((a, b) => a.periode.localeCompare(b.periode) || String(a.pada).localeCompare(String(b.pada)));
  const ren = new Map();
  for (const x of urutBulan(rencana)) ren.set(x.periode, x.nilai);
  const real = new Map();
  for (const x of urutBulan(realisasi)) real.set(x.periode, x.nilai);
  const bulan = [...new Set([...ren.keys(), ...real.keys()])].sort();
  let terakhir = null;
  const out = [];
  for (const b of bulan) {
    if (real.has(b)) terakhir = real.get(b);
    if (ren.has(b) && terakhir != null) out.push({ periode: b, rencana_fisik: ren.get(b), realisasi_fisik: terakhir });
  }
  return out.reverse();
}

/** Satu daftar riwayat (rencana + realisasi), urut waktu simpan terbaru dulu. */
export function gabungRiwayat({ rencana = [], realisasi = [] }) {
  return [
    ...rencana.map((x) => ({ ...x, jenis: 'Rencana', ket: x.alasan ? `Alasan: ${x.alasan}` : null })),
    ...realisasi.map((x) => ({ ...x, jenis: 'Realisasi', ket: [x.alasan_koreksi && `Koreksi: ${x.alasan_koreksi}`, x.catatan].filter(Boolean).join(' · ') || null })),
  ].sort((a, b) => String(b.pada ?? '').localeCompare(String(a.pada ?? '')));
}

const BATAS = 8;

/** Deretan foto kecil; ketuk untuk membuka ukuran penuh di tab baru. */
export function DeretFoto({ ids, label = 'Foto dokumentasi' }) {
  if (!ids?.length) return null;
  return (
    <ul aria-label={label} className="mt-2 flex flex-wrap gap-1.5">
      {ids.map((id, i) => (
        <li key={id}>
          <a href={`/api/jalan/foto/${id}`} target="_blank" rel="noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg bg-white ring-1 ring-garis">
            <img src={`/api/jalan/foto/${id}`} alt={`Foto ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Detail satu ruas jalan / saluran irigasi (2026-12-14: tampilan & alur sama persis): angka terkini + tanggal update,
 * deviasi, lokasi, kurva, riwayat isian, tombol isi (pengawas/admin).
 */
export default function PanelRuas({ ruas: r, onKembali, bolehIsi }) {
  const { modul } = useModul();
  const I = istilah(r.jenis ?? 'jalan');
  const riwayat = useQuery({ queryKey: ['jalan-riwayat', r.kode], queryFn: () => apiFetch(`${urlApi(modul)}/ruas/${encodeURIComponent(r.kode)}/riwayat`) });
  const [semua, setSemua] = useState(false);
  const daftar = riwayat.data ? gabungRiwayat(riwayat.data) : [];
  const fotoTerakhir = riwayat.data?.realisasi?.find((x) => x.foto?.length); // realisasi terbaru yang berfoto
  return (
    <section aria-label={`Detail ${I.satuan}`} role="complementary" className="flex min-h-0 flex-col overflow-y-auto">
      <div className="border-b border-garis px-5 py-4">
        <button type="button" onClick={onKembali} aria-label={`Kembali ke ${r.paket.nama}`}
          className="-ml-2 mb-3 inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-pemprov hover:bg-pemprov-muda">
          <span aria-hidden="true">‹</span><span className="truncate">{r.paket.nama}</span>
        </button>
        <div className="mb-1.5"><TandaJenis jenis={r.jenis ?? 'jalan'} /></div>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg leading-snug font-bold">{r.nama}</h3>
          <StatusBadge status={r.status} />
        </div>
        <p className="mt-0.5 text-xs text-redup">
          {r.kelas && <>{I.Satuan} {r.kelas} · </>}{r.kode} · {r.kab?.nama ?? 'kab/kota belum diisi'} · {formatKm(r.panjang_km)} · {r.periode_laporan ? `laporan: ${formatBulan(r.periode_laporan)}` : 'belum ada laporan'}
        </p>
        {!r.ada_garis && <p className="mt-2 rounded-lg bg-kapur px-3 py-2 text-xs text-redup">Lokasi perkiraan, belum ada garis di peta.</p>}
      </div>
      <div className="space-y-3 px-5 py-4">
        <h4 className="text-sm font-bold">Laporan terkini</h4>
        <Terkini label="Rencana" value={r.ren} color="#98A2B3" periode={r.periode_rencana} pada={r.ren_diperbarui} oleh={r.ren_oleh} kosong="Rencana belum diisi admin" />
        <Terkini label="Realisasi" value={r.real} color="#168AAD" periode={r.periode_laporan} pada={r.real_diperbarui} oleh={r.real_oleh} kosong="Pengawas belum pernah mengisi realisasi" />
        <p className="text-sm">Deviasi <Deviasi nilai={r.deviasi} keterangan /></p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-redup">Kontraktor</dt><dd>{r.kontraktor ?? 'belum diisi'}</dd>
        </dl>
        {fotoTerakhir && (
          <div>
            <p className="text-xs text-redup">Foto dokumentasi terakhir · {formatBulan(fotoTerakhir.periode)} · {formatWaktu(fotoTerakhir.pada)}</p>
            <DeretFoto ids={fotoTerakhir.foto} label="Foto dokumentasi terakhir" />
          </div>
        )}
        {bolehIsi && (
          <Link to={`/isi/${r.paket.id}/${encodeURIComponent(r.kode)}`}
            className="flex h-12 items-center justify-center rounded-xl bg-pemprov font-semibold text-white hover:bg-pemprov-gelap">Isi realisasi</Link>
        )}
      </div>
      <div className="border-t border-garis px-5 py-4">
        <h4 className="mb-2 text-sm font-bold">Riwayat</h4>
        {riwayat.isLoading && <p className="text-sm text-redup">Memuat riwayat…</p>}
        {riwayat.isError && <p className="text-sm text-rambu">{riwayat.error.message}</p>}
        {riwayat.data && (
          <>
            <KurvaMini riwayat={untukKurva(riwayat.data)} />
            {daftar.length ? (
              <>
                <ul aria-label="Riwayat isian" className="mt-3 space-y-2 text-xs">
                  {(semua ? daftar : daftar.slice(0, BATAS)).map((x, i) => (
                    <li key={`${x.jenis}-${x.periode}-${x.pada}-${i}`} className="rounded-lg bg-kapur px-3 py-2">
                      <span className="block text-redup">{formatWaktu(x.pada)} · {x.oleh ?? '–'}</span>
                      <span className="font-semibold">{x.jenis} {formatBulan(x.periode)}: {formatPersen(x.nilai)}</span>
                      {x.ket && <span className="block text-redup">{x.ket}</span>}
                      <DeretFoto ids={x.foto} label={`Foto ${x.jenis.toLowerCase()} ${formatBulan(x.periode)}`} />
                    </li>
                  ))}
                </ul>
                {daftar.length > BATAS && (
                  <button type="button" onClick={() => setSemua((v) => !v)} className="mt-2 text-xs font-semibold text-pemprov hover:underline">
                    {semua ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${daftar.length})`}
                  </button>
                )}
              </>
            ) : <p className="mt-2 text-sm text-redup">Belum ada isian rencana maupun realisasi.</p>}
          </>
        )}
      </div>
    </section>
  );
}
