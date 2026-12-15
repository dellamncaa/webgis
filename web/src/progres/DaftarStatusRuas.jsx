import { useState } from 'react';
import { Link } from 'react-router';
import { Deviasi, StatusBadge } from '../lib/status.jsx';
import { formatPersen, formatTanggal, formatWaktu } from '../lib/format.js';
import { formatBulan } from './filter.js';
import { namaBulan } from './angka.js';
import { istilah, TandaJenis, useModul } from '../lib/modul.jsx';

/** Status isian bulan ini: belum (tidak ada isian), terkirim (1 isian), diedit (>1 isian, ada koreksi). */
export const statusIsian = (r) => r.isian_bulan?.status ?? (r.sudah_diisi ? 'terkirim' : 'belum');
const URUT = { belum: 0, diedit: 1, terkirim: 2 };

export const GAYA = {
  belum: { label: 'Belum diisi', kartu: 'bg-amber-50 text-amber-900 ring-amber-200', titik: 'bg-amber-500', teks: 'text-amber-700' },
  terkirim: { label: 'Terkirim', kartu: 'bg-green-50 text-green-900 ring-green-200', titik: 'bg-green-600', teks: 'text-green-700' },
  diedit: { label: 'Diedit', kartu: 'bg-blue-50 text-blue-900 ring-blue-200', titik: 'bg-blue-600', teks: 'text-blue-700' },
};

function LabelIsian({ r }) {
  const s = statusIsian(r);
  const g = GAYA[s];
  const i = r.isian_bulan;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${g.teks}`}>
      <span className={`h-2 w-2 rounded-full ${g.titik}`} aria-hidden="true" />
      {s === 'diedit' && i ? `Diedit ${i.jumlah - 1}×` : g.label}
    </span>
  );
}

/** Baris keterangan isian bulan ini: kapan dikirim/diedit, oleh siapa, nilai, alasan koreksi, foto. */
function KeteranganIsian({ r }) {
  const i = r.isian_bulan;
  if (!i) return null;
  const bagian = i.status === 'diedit'
    ? [`Dikirim ${formatWaktu(i.pertama)}`, `diedit terakhir ${formatWaktu(i.terakhir)}`]
    : [`Dikirim ${formatWaktu(i.terakhir)}`];
  return (
    <span className="mt-0.5 block text-xs text-redup">
      {bagian.join(' · ')}{i.oleh && <> · oleh {i.oleh}</>}
      {' · '}<b className="font-semibold text-aspal">{formatPersen(i.nilai)}</b>
      {i.foto > 0 && <> · {i.foto} foto</>}
      {i.status === 'diedit' && i.alasan && <span className="block">Alasan koreksi: {i.alasan}</span>}
    </span>
  );
}

/**
 * Daftar ruas per paket untuk satu bulan: ringkasan Belum diisi / Terkirim / Diedit (juga sebagai saringan),
 * label & keterangan isian tiap ruas, tautan ke form isi. Dipakai "Ruas saya" (pengawas) dan "Riwayat isian" (admin).
 * `cari` (2026-12-14) menyaring nama/kode ruas atau nama paket; label jenis (JALAN/IRIGASI) di setiap paket.
 * `pengisi` (2026-12-15): bila diisi, hanya ruas/saluran yang isian terakhir bulan ini oleh salah satu nama itu.
 * @param {{ paket: object[], bulan: string, sorot?: string|null, tombolEdit?: boolean, cari?: string, pengisi?: string[] }} props
 */
export default function DaftarStatusRuas({ paket, bulan, sorot = null, tombolEdit = false, cari = '', pengisi = [] }) {
  const [saring, setSaring] = useState('semua');
  const { modul } = useModul();
  const S = istilah(modul).satuan;
  const semua = paket.flatMap((p) => p.ruas);
  const hitung = { belum: 0, terkirim: 0, diedit: 0 };
  for (const r of semua) hitung[statusIsian(r)]++;
  const belum = hitung.belum;
  const bulanPendek = namaBulan(bulan, { tahun: false });
  if (!semua.length) return null;
  return (
    <div className="space-y-4">
      <p className={`rounded-xl px-4 py-3 text-sm font-semibold ${belum ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-900'}`}>
        {belum ? `${belum} dari ${semua.length} ${S} belum diisi bulan ${bulanPendek}` : `Semua ${semua.length} ${S} sudah diisi bulan ${bulanPendek}`}
      </p>
      <div role="group" aria-label="Saring status isian" className="grid grid-cols-3 gap-2">
        {['belum', 'terkirim', 'diedit'].map((s) => (
          <button key={s} type="button" aria-pressed={saring === s} onClick={() => setSaring((x) => (x === s ? 'semua' : s))}
            className={`rounded-xl px-3 py-2.5 text-left ring-1 transition ${GAYA[s].kartu} aria-pressed:ring-2 aria-pressed:ring-pemprov`}>
            <span className="block text-2xl leading-tight font-extrabold tabular-nums">{hitung[s]}</span>
            <span className="text-xs font-semibold">{GAYA[s].label}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-redup">
        <b>Terkirim</b> = sudah diisi sekali bulan ini · <b>Diedit</b> = sudah dikoreksi setelah dikirim (isian lama tetap di riwayat).
        {saring !== 'semua' && <> Menampilkan: <b>{GAYA[saring].label}</b>. <button type="button" onClick={() => setSaring('semua')} className="font-semibold text-pemprov underline">Tampilkan semua</button></>}
      </p>
      {paket.map((p) => {
        const kata = cari.trim().toLowerCase();
        const cocokPaket = kata && p.nama.toLowerCase().includes(kata);
        const urut = [...p.ruas]
          .filter((r) => saring === 'semua' || statusIsian(r) === saring)
          .filter((r) => !kata || cocokPaket || r.nama.toLowerCase().includes(kata) || r.kode.toLowerCase().includes(kata))
          .filter((r) => !pengisi.length || pengisi.includes(r.isian_bulan?.oleh))
          .sort((a, b) => URUT[statusIsian(a)] - URUT[statusIsian(b)] || (a.urutan ?? 1e9) - (b.urutan ?? 1e9));
        if (!urut.length) return null;
        return (
          <section key={p.id} className="space-y-2">
            <h2 className="flex flex-wrap items-center gap-2 px-1 text-sm font-bold text-redup">{p.nama}<TandaJenis jenis={p.jenis ?? 'jalan'} pendek /></h2>
            <ul aria-label={p.nama} className="kartu divide-y divide-garis overflow-hidden">
              {urut.map((r) => (
                <li key={r.kode} data-status-isian={statusIsian(r)} className="border-l-4 border-l-transparent data-[status-isian=belum]:border-l-amber-400 data-[status-isian=diedit]:border-l-blue-500 data-[status-isian=terkirim]:border-l-green-500">
                  <Link to={`/isi/${p.id}/${encodeURIComponent(r.kode)}${tombolEdit ? `?bulan=${bulan}` : ''}`} aria-current={r.kode === sorot ? 'true' : undefined}
                    className="flex min-h-[4rem] items-center justify-between gap-3 px-4 py-3 hover:bg-pemprov-muda aria-[current=true]:bg-pemprov-muda aria-[current=true]:ring-2 aria-[current=true]:ring-pemprov aria-[current=true]:ring-inset">
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.nama}</span>
                      <span className="block text-xs text-redup">{r.kode}</span>
                      <span className="text-xs text-redup">
                        {formatPersen(r.real)} / rencana {formatPersen(r.ren)} · <Deviasi nilai={r.deviasi} />
                      </span>
                      {r.isian_bulan ? <KeteranganIsian r={r} /> : (
                        <span className="block text-xs text-redup">
                          {r.periode_laporan ? `laporan terakhir ${formatBulan(r.periode_laporan)} · diisi ${formatTanggal(r.real_diperbarui)}` : 'belum ada laporan'}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <LabelIsian r={r} />
                      <StatusBadge status={r.status} />
                      {tombolEdit && <span className="text-xs font-semibold text-pemprov">Edit ›</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {cari.trim() && !semua.some((r) => [r.nama, r.kode].some((t) => t.toLowerCase().includes(cari.trim().toLowerCase())))
        && !paket.some((p) => p.nama.toLowerCase().includes(cari.trim().toLowerCase())) && (
        <p className="kartu p-4 text-sm text-redup">Tidak ada {S} atau paket yang cocok dengan “{cari.trim()}”.</p>
      )}
      {saring !== 'semua' && hitung[saring] === 0 && (
        <p className="kartu p-4 text-sm text-redup">Tidak ada {S} berstatus “{GAYA[saring].label}” bulan ini.</p>
      )}
    </div>
  );
}
