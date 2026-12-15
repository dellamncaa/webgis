import { useMemo, useRef, useState } from 'react';
import { getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client.js';
import KurvaS from '../../charts/KurvaS.jsx';
import PerKabupaten from '../../charts/PerKabupaten.jsx';
import { Card, PageHeader } from '../../components/ui.jsx';
import { Deviasi, StatusBadge } from '../../lib/status.jsx';
import { formatPersen, formatTanggal } from '../../lib/format.js';
import { bacaFilter, tulisFilter, saring, ringkas, gabung, formatBulanPanjang, hanyaTugas, milikSaya, daftarPaket, daftarKab } from '../../progres/filter.js';
import { istilah, ModulKonteks, modulDariFilter, TandaJenis, urlApi } from '../../lib/modul.jsx';
import Halaman from '../../components/Halaman.jsx';
import { usePengguna } from '../../auth/AuthProvider.jsx';
import { LabelPaketAnda } from '../../progres/InfoTugas.jsx';
import { useProgres } from '../../progres/useProgres.js';
import { FilterResponsif } from '../../progres/FilterProgres.jsx';
import { useLayarKecil } from '../../lib/useLayarKecil.js';
import KartuRingkas from '../../progres/KartuRingkas.jsx';

/** Daftar tertinggal sudah diurutkan sendiri (paling tertinggal dulu); kolom tabel hanya untuk pagination. */
const KOLOM_TERTINGGAL = [{ id: 'kode', accessorFn: (r) => r.kode }];

function Panel({ judul, children, className = '' }) {
  return (
    <Card as="section" aria-label={judul} className={`p-5 ${className}`}>
      <h2 className="text-base font-bold">{judul}</h2>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

/**
 * Dashboard: kartu, kurva S, per kab/kota, ruas/saluran tertinggal dari rencana. Satu sumber data dengan Peta & Tabel.
 * Mode Semua: ruas jalan & saluran irigasi digabung dalam satu rata-rata biasa (keputusan Della 2026-12-14).
 */
export default function Dashboard() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const filter = bacaFilter(sp);
  const kecil = useLayarKecil();
  const user = usePengguna();
  const modul = modulDariFilter(filter.jenis); // 2026-12-14: jenis dari filter halaman
  const I = istilah(modul);
  const data = useProgres(filter.bulan, modul);
  const semua = useMemo(() => data.data?.ruas ?? [], [data.data]);
  const tersaring = useMemo(() => saring(semua, filter), [semua, filter.paket, filter.kab, filter.status, filter.q]); // eslint-disable-line react-hooks/exhaustive-deps
  const rk = ringkas(tersaring);
  const qKurva = new URLSearchParams();
  if (filter.paket) qKurva.set('paket', filter.paket);
  if (filter.kab) qKurva.set('kab', filter.kab);
  const urlKurva = `${urlApi(modul)}/kurva${qKurva.toString() ? `?${qKurva}` : ''}`;
  const kurva = useQuery({ queryKey: ['jalan-kurva', modul, filter.paket, filter.kab], queryFn: () => apiFetch(urlKurva) });

  const perKab = useMemo(() => {
    const m = new Map();
    for (const r of tersaring) {
      const k = r.kab?.kode ?? '-';
      if (!m.has(k)) m.set(k, { kode: r.kab?.kode, nama: r.kab?.nama ?? 'Tanpa kab/kota', ruas: [] });
      m.get(k).ruas.push(r);
    }
    return [...m.values()].map((x) => ({ ...x, fisik: gabung(x.ruas).real })).filter((x) => x.fisik != null).sort((a, b) => a.fisik - b.fisik);
  }, [tersaring]);
  const tertinggal = useMemo(() => tersaring.filter((r) => r.deviasi != null && r.deviasi < 0).sort((a, b) => a.deviasi - b.deviasi), [tersaring]);
  // Pagination sama dengan halaman Tabel (@tanstack/react-table + components/Halaman.jsx); kembali ke halaman 1 saat filter berganti.
  const [halaman, setHalaman] = useState({ pageIndex: 0, pageSize: 10 });
  const atasDaftar = useRef(null);
  const tabel = useReactTable({
    data: tertinggal, columns: KOLOM_TERTINGGAL, getRowId: (r) => `${r.paket.id}-${r.kode}`,
    state: { pagination: halaman }, autoResetPageIndex: false,
    onPaginationChange: (u) => setHalaman((h) => {
      const baru = typeof u === 'function' ? u(h) : u;
      if (baru.pageIndex !== h.pageIndex || baru.pageSize !== h.pageSize) atasDaftar.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      return baru;
    }),
    getCoreRowModel: getCoreRowModel(), getPaginationRowModel: getPaginationRowModel(),
  });
  const halamanIni = tabel.getRowModel().rows.map((x) => x.original);
  const tertinggalSaya = tertinggal.filter((r) => milikSaya(user, r)).length;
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
      <div className="mx-auto max-w-7xl space-y-5 p-5 md:px-7 md:py-6">
        <PageHeader modul={modul} crumb="Dashboard" title={`Progres ${I.judul.replace(' & ', ' dan ')} bulan ${formatBulanPanjang(data.data?.bulan)}`}>
          {(penuh) => <FilterResponsif kecil={kecil} tata={penuh ? 'penuh' : 'baris'} jumlahCocok={tersaring.length} filter={filter} bulan={data.data?.bulan} bulanTersedia={data.data?.bulanTersedia} paketList={paketList} kabList={kabList} onChange={onFilter} />}
        </PageHeader>
        {data.isLoading && <p className="text-sm text-redup">Memuat dashboard…</p>}
        {data.isError && <p role="alert" className="kartu px-4 py-3 text-sm text-rambu">Dashboard tidak bisa dimuat: {data.error.message}</p>}
        {data.data && (
          <>
            <KartuRingkas rk={rk} I={I} />
            {!tersaring.length ? <Card className="p-6 text-sm text-redup">Tidak ada {I.satuan} yang cocok dengan filter.</Card> : (
              <>
                <div className="grid gap-5 lg:grid-cols-5">
                  <Panel judul="Kurva S realisasi fisik" className="lg:col-span-3">
                    {kurva.isError ? <p className="text-sm text-rambu">{kurva.error.message}</p> : <KurvaS data={kurva.data} />}
                  </Panel>
                  <Panel judul="Realisasi fisik per kabupaten/kota" className="lg:col-span-2"><PerKabupaten data={perKab} /></Panel>
                </div>
                <Panel judul={`${I.Satuan} tertinggal dari rencana (${tertinggal.length})`}>
                  <p ref={atasDaftar} className="-mt-2 mb-3 scroll-mt-4 text-xs text-redup">Deviasi = realisasi − rencana. Urut dari yang paling tertinggal.</p>
                  {hanyaTugas(user) && (
                    <p role="note" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-pemprov-muda px-3 py-2 text-sm text-pemprov">
                      <LabelPaketAnda />
                      {tertinggalSaya
                        ? <span><b>{tertinggalSaya} {I.satuan}</b> yang tertinggal adalah milik paket yang ditugaskan kepada Anda. Klik {I.satuan} Anda untuk membukanya di peta; {I.satuan} paket lain hanya sebagai informasi.</span>
                        : <span>Tidak ada {I.satuan} dari paket Anda yang tertinggal dari rencana. {I.Satuan} paket lain di bawah hanya sebagai informasi.</span>}
                    </p>
                  )}
                  {!tertinggal.length ? <p className="text-sm text-redup">Tidak ada {I.satuan} yang realisasinya di bawah rencana untuk filter ini.</p> : (
                    <div className="space-y-4">
                      {kecil ? (
                        <ul className="divide-y divide-garis">
                          {halamanIni.map((r) => {
                            // Pengawas: hanya ruas paket tugasnya yang bisa dibuka di peta; ruas paket lain sekadar informasi.
                            const bisaBuka = !hanyaTugas(user) || milikSaya(user, r);
                            const Isi = bisaBuka ? 'button' : 'div';
                            return (
                              <li key={`${r.paket.id}-${r.kode}`}>
                                <Isi {...(bisaBuka ? { type: 'button', onClick: () => buka(r) } : { 'data-info-saja': '' })}
                                  className={`flex w-full items-start justify-between gap-3 py-3 text-left ${bisaBuka ? 'hover:bg-pemprov-muda' : 'cursor-default'}`}>
                                  <span className="min-w-0">
                                    <TandaJenis jenis={r.jenis ?? 'jalan'} className="mb-1" />
                                    <span className="flex flex-wrap items-center gap-2 font-medium">{r.nama}{milikSaya(user, r) && <LabelPaketAnda />}</span>
                                    <span className="block text-xs text-redup">{r.paket.nama} · {r.kab?.nama ?? '–'}</span>
                                    <span className="block text-xs text-redup">realisasi {formatPersen(r.real)} / rencana {formatPersen(r.ren)} · update {formatTanggal(r.real_diperbarui)}</span>
                                  </span>
                                  <span className="flex shrink-0 flex-col items-end gap-1.5">
                                    <Deviasi nilai={r.deviasi} className="text-sm" />
                                    <StatusBadge status={r.status} />
                                  </span>
                                </Isi>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-garis">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-garis bg-slate-50/70 text-left text-xs text-redup">
                                {['Jenis preservasi', I.Satuan, 'Kab/kota', 'Realisasi / rencana', 'Deviasi', 'Status', 'Update terakhir'].map((j) => (
                                  <th key={j} scope="col" className="h-11 px-3 font-semibold whitespace-nowrap first:pl-4 last:pr-4">{j}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {halamanIni.map((r) => {
                                const bisaBuka = !hanyaTugas(user) || milikSaya(user, r);
                                return (
                                  <tr key={`${r.paket.id}-${r.kode}`} {...(bisaBuka ? { onClick: () => buka(r) } : { 'data-info-saja': '' })}
                                    className={`border-b border-garis last:border-0 ${bisaBuka ? 'cursor-pointer hover:bg-pemprov-muda' : ''}`}>
                                    <td className="whitespace-nowrap px-3 py-2.5 pl-4"><TandaJenis jenis={r.jenis ?? 'jalan'} /></td>
                                    <td className="min-w-[12rem] px-3 py-2.5">
                                      <span className="flex flex-wrap items-center gap-2 font-medium">
                                        {bisaBuka
                                          ? <button type="button" onClick={(e) => { e.stopPropagation(); buka(r); }} className="text-left hover:underline">{r.nama}</button>
                                          : <span>{r.nama}</span>}
                                        {milikSaya(user, r) && <LabelPaketAnda />}
                                      </span>
                                      <span className="text-xs text-redup">{r.paket.nama}</span>
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2.5">{r.kab?.nama ?? '–'}</td>
                                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{formatPersen(r.real)} <span className="text-redup">/ {formatPersen(r.ren)}</span></td>
                                    <td className="whitespace-nowrap px-3 py-2.5"><Deviasi nilai={r.deviasi} className="text-sm" /></td>
                                    <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                                    <td className="whitespace-nowrap px-3 py-2.5 pr-4 text-xs text-redup">{formatTanggal(r.real_diperbarui)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <Halaman tabel={tabel} total={tertinggal.length} label={`Halaman ${I.satuan} tertinggal`} />
                    </div>
                  )}
                </Panel>
              </>
            )}
          </>
        )}
      </div>
    </div>
    </ModulKonteks>
  );
}
