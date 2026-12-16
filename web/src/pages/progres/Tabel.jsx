import { useMemo, useRef, useState } from 'react';
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import { useNavigate, useSearchParams } from 'react-router';
import { Card, PageHeader } from '../../components/ui.jsx';
import { Deviasi, StatusBadge } from '../../lib/status.jsx';
import { formatKm, formatPersen, formatTanggal, formatWaktu } from '../../lib/format.js';
import { bacaFilter, tulisFilter, saring, formatBulan, STATUS_ORDER_RUAS, hanyaTugas, ruasTugas, daftarPaket, daftarKab } from '../../progres/filter.js';
import { istilah, ModulKonteks, modulDariFilter, TandaJenis } from '../../lib/modul.jsx';
import { usePengguna } from '../../auth/AuthProvider.jsx';
import InfoTugas from '../../progres/InfoTugas.jsx';
import { useProgres } from '../../progres/useProgres.js';
import { FilterResponsif } from '../../progres/FilterProgres.jsx';
import { useLayarKecil } from '../../lib/useLayarKecil.js';
import { unduhCsv } from '../../progres/unduhCsv.js';
import { FotoKecil } from '../../components/LihatFoto.jsx';
import Halaman from '../../components/Halaman.jsx';
import { useBaruBerubah } from '../../realtime/Perubahan.jsx';

/** Urutan teks Indonesia (angka di dalam teks diurutkan sebagai angka). */
const urutTeks = (a, b, id) => String(a.getValue(id)).localeCompare(String(b.getValue(id)), 'id', { numeric: true });
/** Nilai kosong (null) → undefined, supaya selalu di bawah apa pun arah urutannya. */
const ada = (v) => (v == null ? undefined : v);
const ANGKA = { sortUndefined: 'last' };
const TEKS = { sortingFn: urutTeks, sortUndefined: 'last' };

/** Ikon urut di samping judul kolom: ↕ redup bila belum dipakai, ▲ / ▼ bila aktif. */
function IkonUrut({ arah }) {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true" className={`shrink-0 ${arah ? 'text-pemprov' : 'text-slate-300 group-hover:text-slate-400'}`}>
      <path d="M5 1 9 5H1z" fill="currentColor" opacity={arah === 'desc' ? 0.25 : 1} />
      <path d="M5 11 1 7h8z" fill="currentColor" opacity={arah === 'asc' ? 0.25 : 1} />
    </svg>
  );
}

/** Angka % + tanggal kecil di bawahnya (kapan nilai itu disimpan). */
function PersenTgl({ nilai, pada }) {
  return (
    <>
      <span className="block">{formatPersen(nilai)}</span>
      {pada && <span className="block text-[11px] text-redup" title={formatWaktu(pada)}>{formatTanggal(pada)}</span>}
    </>
  );
}

/** Tabel ruas/saluran (sesuai pemilih modul) dengan filter yang sama dengan peta, bisa diurutkan & diunduh CSV. HP: daftar kartu. */
export default function Tabel() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const filter = bacaFilter(sp);
  const kecil = useLayarKecil();
  const modul = modulDariFilter(filter.jenis); // 2026-12-14: jenis dari filter halaman
  const I = istilah(modul);
  const data = useProgres(filter.bulan, modul);
  const user = usePengguna();
  const baru = useBaruBerubah(); // kabar seketika: baris yang baru berubah disorot sebentar
  const semua = useMemo(() => ruasTugas(data.data?.ruas ?? [], user), [data.data, user]); // pengawas: hanya paket tugasnya
  const [urut, setUrut] = useState([{ id: 'deviasi', desc: false }]);
  const [halaman, setHalaman] = useState({ pageIndex: 0, pageSize: 25 });
  const atasTabel = useRef(null);
  const tersaring = useMemo(() => saring(semua, filter), [semua, filter.paket, filter.kab, filter.status, filter.q]); // eslint-disable-line react-hooks/exhaustive-deps
  const kolom = useMemo(() => [
    { id: 'paket', header: 'Paket', accessorFn: (r) => r.paket.kode, ...TEKS },
    { id: 'jenis', header: 'Jenis preservasi', accessorFn: (r) => r.jenis ?? 'jalan', ...TEKS },
    { id: 'nama', header: I.Satuan, accessorFn: (r) => r.nama, ...TEKS },
    { id: 'kab', header: 'Kab/kota', accessorFn: (r) => ada(r.kab?.nama), ...TEKS },
    { id: 'panjang', header: 'Panjang', accessorFn: (r) => ada(r.panjang_km), ...ANGKA },
    { id: 'ren', header: 'Rencana', accessorFn: (r) => ada(r.ren), ...ANGKA },
    { id: 'real', header: 'Realisasi', accessorFn: (r) => ada(r.real), ...ANGKA },
    { id: 'deviasi', header: 'Deviasi', accessorFn: (r) => ada(r.deviasi), ...ANGKA },
    { id: 'status', header: 'Status', accessorFn: (r) => STATUS_ORDER_RUAS.indexOf(r.status), ...ANGKA },
    { id: 'foto', header: 'Foto', accessorFn: (r) => r.foto?.ids.length ?? 0, enableSorting: false },
    { id: 'update', header: 'Update terakhir', accessorFn: (r) => ada(r.real_diperbarui ?? r.ren_diperbarui), ...TEKS },
  ], [I.Satuan]);
  // Urut & halaman oleh @tanstack/react-table; halaman kembali ke 1 saat filter/urutan berubah.
  const tabel = useReactTable({
    data: tersaring, columns: kolom, getRowId: (r) => `${r.paket.id}-${r.kode}`,
    state: { sorting: urut, pagination: halaman },
    onSortingChange: (u) => { setUrut(u); setHalaman((h) => ({ ...h, pageIndex: 0 })); },
    onPaginationChange: (u) => {
      setHalaman((h) => {
        const baru = typeof u === 'function' ? u(h) : u;
        // pindah halaman → kembali ke atas tabel (jangan tertinggal di bawah)
        if (baru.pageIndex !== h.pageIndex || baru.pageSize !== h.pageSize) atasTabel.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        return baru;
      });
    },
    sortDescFirst: false, enableSortingRemoval: false,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
  });
  const baris = useMemo(() => tabel.getSortedRowModel().rows.map((x) => x.original), [tabel, tersaring, urut]); // eslint-disable-line react-hooks/exhaustive-deps
  const tampilHalaman = tabel.getRowModel().rows.map((x) => x.original);
  const paketList = daftarPaket(semua);
  const kabList = daftarKab(semua);
  // Mengganti jenis mengosongkan filter paket (paket jalan tidak ada di daftar irigasi, dan sebaliknya).
  const onFilter = (patch) => {
    setHalaman((h) => ({ ...h, pageIndex: 0 }));
    setSp((prev) => tulisFilter({ ...bacaFilter(prev), ...patch, ...('jenis' in patch ? { paket: '' } : {}) }, prev), { replace: true });
  };
  const buka = (r) => {
    const n = tulisFilter(filter);
    n.set('pilih', `ruas:${r.kode}`);
    navigate(`/peta?${n.toString()}`);
  };

  return (
    <ModulKonteks modul={modul}>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-screen-2xl space-y-5 p-5 md:px-7 md:py-6">
        <PageHeader modul={modul} crumb="Tabel" title={`Tabel ${I.judul}`}>
          {(penuh) => <FilterResponsif kecil={kecil} tata={penuh ? 'penuh' : 'baris'} jumlahCocok={baris.length} filter={filter} bulan={data.data?.bulan} bulanTersedia={data.data?.bulanTersedia} paketList={paketList} kabList={kabList} onChange={onFilter} />}
        </PageHeader>
        {hanyaTugas(user) && data.data && <InfoTugas ruas={semua} />}
        <div ref={atasTabel} className="flex scroll-mt-4 items-center justify-between gap-3">
          <p className="text-sm text-redup"><b className="text-aspal">{baris.length} {I.satuan}</b> · posisi {formatBulan(data.data?.bulan)} · deviasi = realisasi − rencana</p>
          <button type="button" disabled={!baris.length} onClick={() => unduhCsv(baris, `${modul === 'irigasi' ? 'saluran-irigasi' : modul === 'semua' ? 'ruas-saluran' : 'ruas-myc'}-${data.data?.bulan ?? ''}.csv`)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold hover:bg-pemprov-muda disabled:opacity-50">Unduh CSV</button>
        </div>
        {data.isLoading && <p className="text-sm text-redup">Memuat data {I.satuan}…</p>}
        {data.isError && <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">Data tidak bisa dimuat: {data.error.message}</p>}
        {data.data && !baris.length && <Card className="p-6 text-sm text-redup">Tidak ada {I.satuan} yang cocok dengan filter.</Card>}
        {!!baris.length && (
          <>
            <Card className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  {tabel.getHeaderGroups().map((g) => (
                    <tr key={g.id} className="border-b border-garis bg-slate-50/70 text-left text-xs text-redup">
                      {g.headers.map((h) => {
                        const arah = h.column.getIsSorted();
                        if (!h.column.getCanSort()) {
                          return <th key={h.id} scope="col" className="px-3 py-0 align-middle font-semibold whitespace-nowrap">{flexRender(h.column.columnDef.header, h.getContext())}</th>;
                        }
                        return (
                          <th key={h.id} scope="col" aria-sort={arah ? (arah === 'asc' ? 'ascending' : 'descending') : 'none'} className="px-3 py-0 align-middle font-semibold whitespace-nowrap first:pl-4 last:pr-4">
                            <button type="button" onClick={h.column.getToggleSortingHandler()}
                              className={`group -mx-1.5 inline-flex h-11 items-center gap-1.5 rounded-md px-1.5 hover:text-aspal ${arah ? 'text-aspal' : ''}`}>
                              <span>{flexRender(h.column.columnDef.header, h.getContext())}</span>
                              <IkonUrut arah={arah} />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {tampilHalaman.map((r) => (
                    <tr key={`${r.paket.id}-${r.kode}`} onClick={() => buka(r)} data-baru={baru.has(r.kode) || undefined}
                      className={`cursor-pointer border-b border-garis align-top last:border-0 hover:bg-pemprov-muda ${baru.has(r.kode) ? 'sorot-baru' : ''}`}>
                      <td className="whitespace-nowrap px-3 py-2.5 pl-4 text-xs text-redup">{r.paket.kode}</td>
                      <td className="whitespace-nowrap px-3 py-2.5"><TandaJenis jenis={r.jenis ?? 'jalan'} /></td>
                      <td className="min-w-[12rem] px-3 py-2.5 font-medium">{r.nama}</td>
                      <td className="whitespace-nowrap px-3 py-2.5">{r.kab?.nama ?? '–'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{formatKm(r.panjang_km)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums"><PersenTgl nilai={r.ren} pada={r.ren_diperbarui} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums"><PersenTgl nilai={r.real} pada={r.real_diperbarui} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5"><Deviasi nilai={r.deviasi} /></td>
                      <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                      <td className="px-3 py-1.5"><FotoKecil foto={r.foto} judul={r.nama} keterangan={r.foto ? `Dokumentasi realisasi ${formatBulan(r.foto.periode)} · ${formatWaktu(r.foto.pada)}` : ''} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 pr-4 text-xs">
                        {r.real_diperbarui ? <span title={formatWaktu(r.real_diperbarui)}>{formatTanggal(r.real_diperbarui)}</span> : <span className="text-redup">belum ada laporan</span>}
                        {r.periode_laporan && <span className="block text-redup">laporan {formatBulan(r.periode_laporan)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <ul className="space-y-2.5 md:hidden" aria-label={`Daftar ${I.satuan}`}>
              {tampilHalaman.map((r) => (
                <li key={`${r.paket.id}-${r.kode}`} className="relative">
                  <button type="button" onClick={() => buka(r)} data-baru={baru.has(r.kode) || undefined}
                    className={`kartu w-full px-4 py-3 text-left ${r.foto ? 'pr-[4.5rem]' : ''} ${baru.has(r.kode) ? 'sorot-baru' : ''}`}>
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <TandaJenis jenis={r.jenis ?? 'jalan'} className="mb-1" />
                        <span className="block font-semibold">{r.nama}</span>
                        <span className="text-xs text-redup">{r.paket.nama} · {r.kab?.nama ?? '–'}</span>
                      </span>
                      <StatusBadge status={r.status} />
                    </span>
                    <span className="mt-1 block text-sm tabular-nums">Realisasi {formatPersen(r.real)} · rencana {formatPersen(r.ren)} · <Deviasi nilai={r.deviasi} /></span>
                    <span className="block text-xs text-redup">{r.real_diperbarui ? `Update ${formatTanggal(r.real_diperbarui)}` : 'Belum ada laporan'}</span>
                  </button>
                  {r.foto && (
                    <span className="absolute right-4 bottom-3">
                      <FotoKecil foto={r.foto} judul={r.nama} keterangan={`Dokumentasi realisasi ${formatBulan(r.foto.periode)} · ${formatWaktu(r.foto.pada)}`} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <Halaman tabel={tabel} total={baris.length} />
          </>
        )}
      </div>
    </div>
    </ModulKonteks>
  );
}
