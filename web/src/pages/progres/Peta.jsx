import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import MapView from '../../map/MapView.jsx';
import Legend from '../../map/Legend.jsx';
import { loadGeometry } from '../../map/sources.js';
import { istilah, ModulKonteks, modulDariFilter } from '../../lib/modul.jsx';
import { addRuasLayer, denyutBaru, fitTo, highlightRuas, saringLapis, sorotBaru, susunFitur, updateRuas } from '../../map/ruasLayer.js';
import { useBaruBerubah } from '../../realtime/Perubahan.jsx';
import { Card, PageHeader } from '../../components/ui.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { bacaFilter, tulisFilter, saring, ringkas, judulPeta, formatBulan, bolehIsi, hanyaTugas, ruasTugas, daftarPaket, daftarKab } from '../../progres/filter.js';
import InfoTugas from '../../progres/InfoTugas.jsx';
import { useProgres } from '../../progres/useProgres.js';
import FilterProgres, { FilterResponsif } from '../../progres/FilterProgres.jsx';
import BottomSheet from '../../components/BottomSheet.jsx';
import { useLayarKecil } from '../../lib/useLayarKecil.js';
import KartuRingkas from '../../progres/KartuRingkas.jsx';
import PanelDaftarPaket from '../../progres/PanelDaftarPaket.jsx';
import PanelPaket from '../../progres/PanelPaket.jsx';
import PanelRuas from '../../progres/PanelRuas.jsx';

/**
 * Peta (spec 2026-12-06 §8.2; 2026-12-14: jalan, irigasi, atau keduanya sesuai pemilih modul): satu daftar ruas/saluran
 * → kartu, peta, judul, dan panel.
 * Filter & pilihan tersimpan di URL (?bulan&paket&kab&status&q&pilih=paket:<id>|ruas:<kode>).
 */
export default function Peta() {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const filter = bacaFilter(sp);
  // 2026-12-14 (revisi UI): jenis dipilih lewat filter halaman (?jenis=), bukan pemilih global.
  const modul = modulDariFilter(filter.jenis);
  const I = istilah(modul);
  // Tampil/sembunyikan lapisan di peta (legenda). Hanya memengaruhi peta; kartu & panel tetap mengikuti filter.
  const [lapis, setLapis] = useState({ jalan: true, irigasi: true, titik_jalan: true, titik_irigasi: true });
  const pilih = sp.get('pilih') ?? '';
  const [jenisPilih, nilaiPilih] = pilih.includes(':') ? [pilih.slice(0, pilih.indexOf(':')), pilih.slice(pilih.indexOf(':') + 1)] : ['', ''];

  const kecil = useLayarKecil();
  const [posisiSheet, setPosisiSheet] = useState('tutup');
  const data = useProgres(filter.bulan, modul);
  const geo = useQuery({ queryKey: ['geo-ruas', modul], queryFn: () => loadGeometry(modul), staleTime: Infinity });
  const seluruh = useMemo(() => data.data?.ruas ?? [], [data.data]);
  const semua = useMemo(() => ruasTugas(seluruh, user), [seluruh, user]); // pengawas: hanya paket tugasnya
  const { paket: fPaket, kab: fKab, status: fStatus, q: fQ } = filter;
  const tersaring = useMemo(() => saring(semua, { paket: fPaket, kab: fKab, status: fStatus, q: fQ }), [semua, fPaket, fKab, fStatus, fQ]);
  const rk = useMemo(() => ringkas(tersaring), [tersaring]);
  const paketList = useMemo(() => daftarPaket(semua), [semua]);
  const kabList = useMemo(() => daftarKab(semua), [semua]);
  const ruasDipilih = jenisPilih === 'ruas' ? semua.find((r) => r.kode === nilaiPilih) ?? null : null; // pengawas: hanya ruas paket tugasnya
  const paketDipilih = jenisPilih === 'paket' ? Number(nilaiPilih) : null;

  const ubah = useCallback((patch, pilihBaru) => {
    setSp((prev) => {
      const n = tulisFilter({ ...bacaFilter(prev), ...patch }, prev);
      if (pilihBaru === null) n.delete('pilih');
      else if (pilihBaru !== undefined) n.set('pilih', pilihBaru);
      return n;
    }, { replace: true });
  }, [setSp]);
  const onFilter = useCallback((patch) => {
    // Mengganti paket di filter juga mengganti panel; filter lain tetap pada pilihan sekarang.
    // Mengganti jenis mengosongkan paket & pilihan (paket jalan tidak ada di daftar irigasi, dan sebaliknya).
    if ('jenis' in patch) ubah({ ...patch, paket: '' }, null);
    else if ('paket' in patch) ubah(patch, patch.paket ? `paket:${patch.paket}` : null);
    else ubah(patch);
  }, [ubah]);
  const pilihPaket = useCallback((id) => ubah({ paket: String(id) }, `paket:${id}`), [ubah]);
  const pilihRuas = useCallback((kode) => ubah({}, `ruas:${kode}`), [ubah]);

  // ── Peta ──
  const [map, setMap] = useState(null);
  const layerSiap = useRef(false);
  const kodeDipilih = jenisPilih === 'ruas' ? nilaiPilih : '';
  // Ruas/saluran terpilih selalu ikut tampil walau tersaring keluar (mis. dibuka dari notifikasi "Lihat di peta"), supaya bisa di-zoom.
  const tampil = useMemo(() => {
    const t = new Set(tersaring.map((r) => r.kode));
    if (kodeDipilih) t.add(kodeDipilih);
    return t;
  }, [tersaring, kodeDipilih]);
  // Isi legenda (garis & titik per jenis): filter jenis dipilih → jenis itu; "Jalan & irigasi" → jenis yang ada di data
  // (pengawas: sesuai paket tugasnya), atau keduanya bila belum ada data.
  const jenisAda = useMemo(() => {
    if (filter.jenis) return [filter.jenis];
    const ada = ['jalan', 'irigasi'].filter((j) => semua.some((r) => (r.jenis ?? 'jalan') === j));
    return ada.length ? ada : ['jalan', 'irigasi'];
  }, [semua, filter.jenis]);
  const fitur = useMemo(() => {
    // Legenda: "Jenis ruas" = garis, "Titik perkiraan" = titik; keduanya terpisah (map/ruasLayer.js → saringLapis).
    return saringLapis(susunFitur(geo.data, semua, tampil), lapis, kodeDipilih);
  }, [geo.data, semua, tampil, lapis, kodeDipilih]);
  const onReady = useCallback((m) => { layerSiap.current = false; setMap(m); }, []);
  useEffect(() => {
    if (!map) return;
    if (!layerSiap.current) { addRuasLayer(map, fitur, { onClick: pilihRuas }); layerSiap.current = true; } else updateRuas(map, fitur);
  }, [map, fitur, pilihRuas]);
  // Zoom mengikuti luas data (2026-12-14): seluruh garis/titik yang tampil dimuatkan ke peta; paket atau ruas
  // pendek di-zoom dekat, yang panjang diperkecil sampai muat. Batas zoom hanya untuk titik tunggal.
  const kunciZoom = `${filter.jenis}|${fPaket}|${fKab}|${fStatus}|${fQ}|${data.data?.bulan}|${geo.data ? 1 : 0}`;
  useEffect(() => {
    if (map && layerSiap.current && !ruasDipilih) fitTo(map, fitur, () => true, { maxZoom: 15 });
  }, [map, kunciZoom]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map || !layerSiap.current) return;
    highlightRuas(map, ruasDipilih?.kode);
    if (ruasDipilih) fitTo(map, fitur, (f) => f.properties.KODE_RUAS === ruasDipilih.kode, { maxZoom: ruasDipilih.ada_garis ? 17 : 15 });
  }, [map, ruasDipilih?.kode, geo.data ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kabar seketika (2026-12-16): ruas/saluran yang baru berubah berkilau ungu & berdenyut ±8 detik.
  const baru = useBaruBerubah();
  const kunciBaru = [...baru].sort().join('|');
  useEffect(() => {
    if (!map || !layerSiap.current) return undefined;
    const kode = kunciBaru ? kunciBaru.split('|') : [];
    sorotBaru(map, kode);
    if (!kode.length) return undefined;
    let id;
    const mulai = performance.now();
    // tiap frame (bukan 20 fps) supaya denyut mulus; satu siklus ±1,8 detik
    const putar = (t) => {
      denyutBaru(map, (1 - Math.cos(((t - mulai) / 900) * Math.PI)) / 2);
      id = requestAnimationFrame(putar);
    };
    id = requestAnimationFrame(putar);
    return () => cancelAnimationFrame(id);
  }, [map, kunciBaru, fitur]);

  const judul = judulPeta({
    bulanLabel: formatBulan(data.data?.bulan),
    paketNama: paketList.find((p) => String(p.id) === fPaket)?.nama,
    kabNama: kabList.find((k) => k.kode === fKab)?.nama,
    status: fStatus, q: fQ, ringkas: rk, I,
  });

  // HP: memilih paket/ruas (mis. ketuk peta) membuka lembar bawah bila sedang tertutup.
  useEffect(() => { if (kecil && pilih) setPosisiSheet((p) => (p === 'tutup' ? 'setengah' : p)); }, [kecil, pilih]);

  let panel;
  if (ruasDipilih) {
    panel = <PanelRuas ruas={ruasDipilih} bolehIsi={bolehIsi(user, ruasDipilih.paket.id)} onKembali={() => pilihPaket(ruasDipilih.paket.id)} />;
  } else if (paketDipilih) {
    panel = <PanelPaket paketId={paketDipilih} ruas={tersaring.filter((r) => r.paket.id === paketDipilih)}
      onKembali={() => ubah({ paket: '' }, null)} onPilihRuas={pilihRuas} />;
  } else {
    panel = <PanelDaftarPaket ruas={tersaring} onPilih={pilihPaket} I={I} />;
  }

  const filterUi = (penuh) => (
    <FilterProgres tata={penuh ? 'penuh' : 'baris'} filter={filter} bulan={data.data?.bulan} bulanTersedia={data.data?.bulanTersedia} paketList={paketList} kabList={kabList} onChange={onFilter} />
  );
  const kartuPeta = (
    <Card as="section" aria-labelledby="judul-peta" className={`flex flex-1 flex-col overflow-hidden ${kecil ? 'min-h-0' : 'min-h-[420px] lg:min-h-0'}`}>
      <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 id="judul-peta" className="truncate text-sm font-bold">{judul.utama}</h2>
          <p className="truncate text-xs text-redup">{judul.sub}</p>
        </div>
        {/* desktop: keterangan pengawas di kepala kartu peta, bukan baris sendiri (tidak menambah tinggi halaman) */}
        {!kecil && hanyaTugas(user) && data.data && <InfoTugas ruas={semua} className="max-w-[55%] shrink-0 px-3 py-1.5 text-xs" />}
      </header>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0"><MapView className="h-full w-full" onReady={onReady} /></div>
        {!kecil && <div className="pointer-events-none absolute top-4 left-4"><Legend hitung={rk.perStatus} modul={modul} jenisAda={jenisAda} lapis={lapis} onLapis={setLapis} /></div>}
        {(data.error || geo.error) && (
          <p role="alert" className="absolute inset-x-4 top-4 rounded-xl bg-white px-4 py-2.5 text-sm text-rambu shadow">
            {data.error ? `Data ${I.satuan} tidak bisa dimuat: ${data.error.message}` : `Garis peta tidak bisa dimuat (${geo.error.message}); ${I.satuan} tampil sebagai titik perkiraan.`}
          </p>
        )}
        {data.data && !tersaring.length && (
          <p className={`absolute inset-x-4 mx-auto max-w-md rounded-xl bg-white px-4 py-2.5 text-center text-sm shadow ${kecil ? 'top-4' : 'bottom-10'}`}>
            Tidak ada {I.satuan} yang cocok dengan filter.
          </p>
        )}
      </div>
    </Card>
  );
  const isiPanel = data.isLoading ? <p className="p-5 text-sm text-redup">Memuat data {I.satuan}…</p> : panel;

  if (kecil) {
    return (
      <ModulKonteks modul={modul}>
      <div className="flex min-h-0 flex-1 flex-col">
        {/* HP (2026-12-15): jarak tepi 20px (px-5), sama dengan halaman Tabel & Dashboard; peta jadi kartu bersudut, tidak menempel ke tepi layar */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h1 className="text-lg font-extrabold tracking-tight">Peta progres {I.satuan}</h1>
          <FilterResponsif kecil jumlahCocok={rk.jumlah} filter={filter} bulan={data.data?.bulan} bulanTersedia={data.data?.bulanTersedia}
            paketList={paketList} kabList={kabList} onChange={onFilter} />
        </div>
        {hanyaTugas(user) && data.data && <div className="px-5 pb-3"><InfoTugas ruas={semua} className="py-2 text-xs" /></div>}
        <div className="px-5 pb-3"><KartuRingkas rk={rk} I={I} /></div>
        <div className="flex min-h-0 flex-1 flex-col px-5 pb-[4.5rem]">{kartuPeta}</div>
        <BottomSheet posisi={posisiSheet} onPosisi={setPosisiSheet} judul={`${rk.jumlah} ${I.satuan} · ${rk.tertinggal} tertinggal dari rencana`}>
          {isiPanel}
        </BottomSheet>
      </div>
      </ModulKonteks>
    );
  }

  return (
    <ModulKonteks modul={modul}>
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 md:px-7 md:py-5">
      <PageHeader modul={modul} crumb="Peta" title={`Peta progres ${I.judul}`}>
        {filterUi}
      </PageHeader>

      <KartuRingkas rk={rk} padat I={I} />

      {/* lg: peta & panel paket selalu sama tinggi dan mengisi sisa layar; baru bergulir kalau sisa < 360px (layar sangat pendek) */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:min-h-[360px] lg:flex-row">
        {kartuPeta}
        <Card className="flex min-h-[320px] flex-col overflow-hidden lg:w-[380px] lg:shrink-0">
          {isiPanel}
        </Card>
      </div>
    </div>
    </ModulKonteks>
  );
}
