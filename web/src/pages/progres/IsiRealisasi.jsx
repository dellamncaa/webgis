import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiRequestError } from '../../api/client.js';
import { formatKm, formatPersen } from '../../lib/format.js';
import { useProgres } from '../../progres/useProgres.js';
import { parseAngka, bulanIniWita, namaBulan } from '../../progres/angka.js';
import { bolehIsi } from '../../progres/filter.js';
import { useAuth } from '../../auth/AuthProvider.jsx';
import FotoDokumentasi from '../../progres/FotoDokumentasi.jsx';
import Konfirmasi from '../../components/Konfirmasi.jsx';
import { formatBulan } from '../../progres/filter.js';
import { istilah, urlApi, useModul } from '../../lib/modul.jsx';

const kunciDraf = (paketId, kode, periode) => `draf-realisasi:${paketId}:${kode}:${periode}`;
const bacaDraf = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const tulisDraf = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan tidak tersedia */ } };
const hapusDraf = (k) => { try { sessionStorage.removeItem(k); } catch { /* abaikan */ } };
const KOSONG = { nilai: '', catatan: '', alasan: '' };
/** 96 → "96%", 95.5 → "95,5%" */
const persenRingkas = (n) => `${String(n).replace('.', ',')}%`;
/** Foto yang sudah tersimpan ditampilkan lewat URL-nya; foto baru berupa data URL. */
const URL_FOTO = '/api/jalan/foto/'; // foto bisa dibaca lewat jalur modul mana pun
const idFotoLama = (src) => (src.startsWith(URL_FOTO) ? Number(src.slice(URL_FOTO.length)) : null);

/**
 * Form isi realisasi satu ruas (spec 2026-12-06 §8.3), dirancang untuk HP: satu layar, keypad angka, tombol besar.
 * Rencana bulan itu ditampilkan (dari admin, tidak bisa diubah). Draf disimpan di sessionStorage supaya
 * tidak hilang bila sinyal putus atau sesi habis lalu login ulang. Foto dokumentasi (opsional, maks. 5) ikut terkirim
 * dalam satu permintaan dan disimpan di database; foto hanya disimpan di memori halaman (terlalu besar untuk draf).
 * Saat mengedit isian bulan yang sama, nilai/catatan/foto isian terakhir dimuat; foto lama bisa dihapus atau ditambah.
 * Nilai lebih kecil dari realisasi bulan sebelumnya boleh, setelah pengisi mengonfirmasi lewat dialog.
 * Admin: halaman dibagi dua bagian, (1) Rencana (bisa diubah langsung, tombol sendiri) dan (2) Realisasi; kembali ke Riwayat isian.
 */
export default function IsiRealisasi() {
  const { paketId: paketIdTeks, kode } = useParams();
  const paketId = Number(paketIdTeks);
  const navigate = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = useId();
  const [bulanIni, bulanLalu] = bulanIniWita();
  const [cari] = useSearchParams();
  const awal = [bulanIni, bulanLalu].includes(cari.get('bulan')) ? cari.get('bulan') : bulanIni;
  const [periode, setPeriode] = useState(awal);
  const [isian, setIsian] = useState(() => bacaDraf(kunciDraf(paketId, kode, awal)) ?? KOSONG);
  const admin = user?.role === 'admin';
  const { modul } = useModul();
  // Form isi dipakai ruas jalan & saluran irigasi (2026-12-14), lewat jalur modul yang sedang dipilih (/api/semua menerima keduanya).
  const API = urlApi(modul);
  const asal = admin ? { to: '/riwayat-isian', label: 'Riwayat isian' } : { to: '/ruas-saya', label: istilah(modul).satuanSaya };
  const [ren, setRen] = useState({ nilai: '', alasan: '' });
  const [renPesan, setRenPesan] = useState({ ok: '', galat: '' });
  const [renMenyimpan, setRenMenyimpan] = useState(false);
  const renDimuat = useRef(null);
  const [galat, setGalat] = useState('');
  const [gagalJaringan, setGagalJaringan] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [foto, setFoto] = useState([]);
  const [tanyaTurun, setTanyaTurun] = useState(false);
  const dimuat = useRef(null); // isian terakhir yang sudah dimuat ke form (sekali per bulan/isian)

  const daftar = useProgres(null);
  const ruas = daftar.data?.ruas.find((r) => r.kode === kode && r.paket.id === paketId);
  const riwayat = useQuery({ queryKey: ['jalan-riwayat', kode], queryFn: () => apiFetch(`${API}/ruas/${encodeURIComponent(kode)}/riwayat`) });

  const { rencana, sebelum, bulanSebelum, terakhir } = useMemo(() => {
    const ren = (riwayat.data?.rencana ?? []).find((x) => x.paket_id === paketId && x.periode === periode);
    const real = (riwayat.data?.realisasi ?? []).filter((x) => x.paket_id === paketId); // urut terbaru dulu
    const lalu = real.find((x) => x.periode < periode);
    return { rencana: ren?.nilai ?? null, sebelum: lalu?.nilai ?? null, bulanSebelum: lalu?.periode ?? null, terakhir: real.find((x) => x.periode === periode) ?? null };
  }, [riwayat.data, paketId, periode]);
  const sudahDiisi = !!terakhir;

  // Admin: muat rencana bulan terpilih ke kolom rencana (sekali per bulan / per nilai tersimpan).
  useEffect(() => {
    if (!admin || !riwayat.data) return;
    const kunci = `${periode}:${rencana ?? '-'}`;
    if (renDimuat.current === kunci) return;
    renDimuat.current = kunci;
    setRen({ nilai: rencana == null ? '' : String(rencana).replace('.', ','), alasan: '' });
  }, [admin, riwayat.data, periode, rencana]);
  const renNilai = parseAngka(ren.nilai);
  const renBerubah = renNilai !== (rencana ?? null);
  const renPerluAlasan = rencana != null; // mengubah rencana yang sudah ada wajib alasan

  async function simpanRencana() {
    setRenPesan({ ok: '', galat: '' });
    if (renNilai == null) return setRenPesan({ ok: '', galat: 'Isi angka rencana.' });
    if (Number.isNaN(renNilai) || renNilai < 0 || renNilai > 100) return setRenPesan({ ok: '', galat: 'Rencana harus angka antara 0 dan 100.' });
    if (renPerluAlasan && !ren.alasan.trim()) return setRenPesan({ ok: '', galat: 'Isi alasan perubahan rencana (mis. Adendum 1).' });
    setRenMenyimpan(true);
    try {
      await apiFetch(`${API}/rencana`, { method: 'POST', body: {
        paket_id: paketId, ruas_kode: kode, periode, rencana_fisik: renNilai, alasan: renPerluAlasan ? ren.alasan.trim() : null,
      } });
      qc.invalidateQueries({ queryKey: ['jalan-ruas'] });
      qc.invalidateQueries({ queryKey: ['jalan-ruas-saya'] });
      qc.invalidateQueries({ queryKey: ['jalan-aktivitas'] });
      await qc.invalidateQueries({ queryKey: ['jalan-riwayat', kode] });
      setRenPesan({ ok: `Rencana ${namaBulan(periode)} tersimpan: ${persenRingkas(renNilai)}.`, galat: '' });
    } catch (e) {
      setRenPesan({ ok: '', galat: e instanceof ApiRequestError ? e.message : 'Gagal menyimpan rencana. Periksa sinyal lalu coba lagi.' });
    } finally {
      setRenMenyimpan(false);
    }
  }

  // Mengedit: muat nilai & catatan isian terakhir (kecuali ada draf) dan fotonya, supaya bisa dihapus/ditambah.
  useEffect(() => {
    if (!riwayat.data) return;
    const kunci = `${periode}:${terakhir?.id ?? '-'}`;
    if (dimuat.current === kunci) return;
    dimuat.current = kunci;
    // Foto lama di depan; foto baru yang sempat ditambahkan sebelum riwayat termuat tetap dipertahankan.
    const lama = (terakhir?.foto ?? []).map((id) => URL_FOTO + id);
    setFoto((f) => [...lama, ...f.filter((x) => idFotoLama(x) == null)].slice(0, 5));
    if (terakhir && !bacaDraf(kunciDraf(paketId, kode, periode))) {
      setIsian({ nilai: String(terakhir.nilai ?? '').replace('.', ','), catatan: terakhir.catatan ?? '', alasan: '' });
    }
  }, [riwayat.data, terakhir, periode, paketId, kode]);

  useEffect(() => { if (isian !== KOSONG) tulisDraf(kunciDraf(paketId, kode, periode), isian); }, [isian, paketId, kode, periode]);

  const nilai = parseAngka(isian.nilai);
  const perluAlasan = sudahDiisi; // mengedit isian bulan yang sama
  const turun = Number.isFinite(nilai) && nilai != null && sebelum != null && nilai < sebelum;
  const ubah = (k) => (e) => { setIsian((x) => ({ ...x, [k]: e.target.value })); setGalat(''); setGagalJaringan(false); };
  const gantiBulan = (b) => { setPeriode(b); setIsian(bacaDraf(kunciDraf(paketId, kode, b)) ?? KOSONG); setFoto([]); setGalat(''); setRenPesan({ ok: '', galat: '' }); };

  async function simpan({ konfirmasiTurun = false } = {}) {
    if (nilai == null) return setGalat('Isi angka realisasi.');
    if (Number.isNaN(nilai)) return setGalat('Realisasi harus angka, mis. 95,5.');
    if (nilai < 0 || nilai > 100) return setGalat('Realisasi harus antara 0 dan 100.');
    if (perluAlasan && !isian.alasan.trim()) return setGalat('Isi alasan koreksi: bulan ini sudah pernah diisi.');
    if (turun && !konfirmasiTurun) return setTanyaTurun(true);
    setTanyaTurun(false);
    const fotoLama = foto.map(idFotoLama).filter((x) => x != null);
    const fotoBaru = foto.filter((x) => idFotoLama(x) == null);
    setMenyimpan(true);
    setGalat('');
    setGagalJaringan(false);
    try {
      await apiFetch(`${API}/realisasi`, { method: 'POST', body: {
        paket_id: paketId, ruas_kode: kode, periode, realisasi_fisik: nilai,
        catatan: isian.catatan.trim() || null, alasan_koreksi: perluAlasan ? isian.alasan.trim() : null,
        ...(fotoBaru.length ? { foto: fotoBaru } : {}),
        ...(fotoLama.length ? { foto_lama: fotoLama } : {}),
        ...(konfirmasiTurun ? { konfirmasi_turun: true } : {}),
      } });
      hapusDraf(kunciDraf(paketId, kode, periode));
      qc.invalidateQueries({ queryKey: ['jalan-ruas'] });
      qc.invalidateQueries({ queryKey: ['jalan-ruas-saya'] });
      qc.invalidateQueries({ queryKey: ['jalan-riwayat', kode] });
      qc.invalidateQueries({ queryKey: ['jalan-aktivitas'] });
      navigate(asal.to, { state: { toast: `Tersimpan · ${ruas?.nama ?? kode} ${persenRingkas(nilai)}${foto.length ? ` · ${foto.length} foto` : ''}` } });
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'KONFIRMASI_TURUN') setTanyaTurun(true);
      else if (e instanceof ApiRequestError) setGalat(e.message); // pesan server apa adanya (mis. bukan paket Anda)
      else setGagalJaringan(true);
    } finally {
      setMenyimpan(false);
    }
  }

  if (!bolehIsi(user, paketId)) {
    return (
      <div className="mx-auto max-w-md space-y-4 p-6">
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">{istilah(ruas?.jenis).Satuan} ini bukan bagian paket yang ditugaskan kepada Anda.</p>
        <Link to="/ruas-saya" className="inline-flex h-11 items-center rounded-xl bg-pemprov px-4 font-semibold text-white">Kembali ke {asal.label}</Link>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-white md:bg-kapur">
      <form noValidate onSubmit={(e) => { e.preventDefault(); simpan(); }} className="mx-auto max-w-md space-y-4 p-4 md:my-6 md:kartu md:p-6">
        <div>
          <Link to={asal.to} className="text-sm font-semibold text-pemprov">‹ {asal.label}</Link>
          <h1 className="mt-1 text-xl leading-snug font-extrabold">{ruas?.nama ?? kode}</h1>
          <p className="text-sm text-redup">{ruas ? `${ruas.paket.nama} · ${ruas.kab?.nama ?? '–'} · ${formatKm(ruas.panjang_km)}` : 'Memuat…'}</p>
        </div>

        <label className="block">
          <span className="text-sm font-semibold">Bulan</span>
          <select value={periode} onChange={(e) => gantiBulan(e.target.value)} className="field mt-1 h-12">
            <option value={bulanIni}>{namaBulan(bulanIni)}</option>
            <option value={bulanLalu}>{namaBulan(bulanLalu)}</option>
          </select>
        </label>

        {admin && (
          <section aria-labelledby={`${uid}-ren`} className="space-y-3 rounded-2xl bg-violet-50/60 p-4 ring-1 ring-violet-200">
            <div>
              <h2 id={`${uid}-ren`} className="font-bold text-violet-900">1. Rencana {namaBulan(periode)}</h2>
              <p className="text-xs text-violet-900/70">Hanya admin. Disimpan terpisah dari realisasi.</p>
            </div>
            <label className="block">
              <span className="text-sm font-semibold">Rencana s.d. bulan ini (%)</span>
              <input type="text" inputMode="decimal" autoComplete="off" placeholder="mis. 70,3" value={ren.nilai}
                onChange={(e) => { setRen((x) => ({ ...x, nilai: e.target.value })); setRenPesan({ ok: '', galat: '' }); }}
                className="field mt-1 h-12 text-xl font-bold tabular-nums" />
            </label>
            {renPerluAlasan && renBerubah && (
              <label className="block">
                <span className="text-sm font-semibold">Alasan perubahan rencana</span>
                <input type="text" value={ren.alasan} onChange={(e) => setRen((x) => ({ ...x, alasan: e.target.value }))} placeholder="mis. Adendum 1" className="field mt-1 h-11" />
              </label>
            )}
            {renPesan.galat && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-rambu">{renPesan.galat}</p>}
            {renPesan.ok && <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm font-medium text-green-800">{renPesan.ok}</p>}
            <button type="button" onClick={simpanRencana} disabled={renMenyimpan || !renBerubah}
              className="h-11 w-full rounded-xl bg-violet-700 font-semibold text-white hover:bg-violet-800 disabled:opacity-50">
              {renMenyimpan ? 'Menyimpan…' : renBerubah ? 'Simpan rencana' : 'Rencana belum diubah'}
            </button>
          </section>
        )}

        {admin && <h2 className="pt-1 font-bold">2. Realisasi {namaBulan(periode)}</h2>}
        <dl className={`grid gap-3 text-sm ${admin ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <div className={`rounded-xl bg-kapur px-3 py-2 ${admin ? 'hidden' : ''}`}>
            <dt className="text-redup">Rencana bulan ini</dt>
            <dd className="text-lg font-bold tabular-nums">{riwayat.isLoading ? '…' : rencana == null ? <span className="text-sm font-semibold text-amber-700">Rencana belum ditetapkan admin</span> : formatPersen(rencana)}</dd>
          </div>
          <div className="rounded-xl bg-kapur px-3 py-2">
            <dt className="text-redup">Realisasi bulan lalu</dt>
            <dd className="text-lg font-bold tabular-nums">{riwayat.isLoading ? '…' : formatPersen(sebelum)}</dd>
          </div>
        </dl>
        {sudahDiisi && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Bulan ini sudah pernah diisi. Nilai, catatan, dan foto terakhir sudah dimuat. Simpan akan menjadi koreksi (riwayat lama tetap tersimpan).</p>}

        <label className="block" htmlFor={`${uid}-nilai`}>
          <span className="text-sm font-semibold">Realisasi s.d. bulan ini (%)</span>
        </label>
        <input id={`${uid}-nilai`} type="text" inputMode="decimal" autoComplete="off" placeholder="mis. 95,5"
          value={isian.nilai} onChange={ubah('nilai')} aria-invalid={!!galat && !perluAlasan}
          className="field -mt-3 h-14 text-2xl font-bold tabular-nums" />

        {perluAlasan && (
          <label className="block">
            <span className="text-sm font-semibold">Alasan koreksi</span>
            <input type="text" value={isian.alasan} onChange={ubah('alasan')} placeholder="mis. salah ketik, hasil opname ulang" className="field mt-1 h-12" />
          </label>
        )}

        <label className="block">
          <span className="text-sm font-semibold">Catatan (opsional)</span>
          <textarea value={isian.catatan} onChange={ubah('catatan')} rows={2} maxLength={500} placeholder="mis. pekerjaan lapis AC-WC" className="field mt-1" />
        </label>

        <FotoDokumentasi foto={foto} onChange={(f) => { setFoto(f); setGalat(''); setGagalJaringan(false); }} disabled={menyimpan} />

        {galat && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-rambu">{galat}</p>}
        {gagalJaringan && (
          <div role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-rambu">
            <p className="font-medium">Gagal menyimpan. Periksa sinyal lalu coba lagi.</p>
            <button type="button" onClick={simpan} className="mt-2 h-11 rounded-lg bg-white px-4 font-semibold text-rambu ring-1 ring-rambu/30">Coba lagi</button>
          </div>
        )}

        {turun && !galat && <p className="text-sm text-amber-800">Nilai ini lebih kecil dari realisasi bulan sebelumnya ({formatPersen(sebelum)}). Anda akan diminta konfirmasi saat menyimpan.</p>}

        <button type="submit" disabled={menyimpan} className="h-12 w-full rounded-xl bg-pemprov text-base font-semibold text-white hover:bg-pemprov-gelap disabled:opacity-60">
          {menyimpan ? 'Menyimpan…' : admin ? 'Simpan realisasi' : 'Simpan'}
        </button>
      </form>
      {tanyaTurun && (
        <Konfirmasi judul="Nilai lebih kecil dari bulan sebelumnya" tombol="Ya, nilai sudah benar" pending={menyimpan}
          onYa={() => simpan({ konfirmasiTurun: true })} onBatal={() => setTanyaTurun(false)}>
          Anda memasukkan <b>{persenRingkas(nilai)}</b>, kurang dari nilai realisasi bulan sebelumnya
          (<b>{formatPersen(sebelum)}</b>{bulanSebelum ? `, ${formatBulan(bulanSebelum)}` : ''}). Apakah nilai yang Anda masukkan sudah benar?
        </Konfirmasi>
      )}
    </div>
  );
}
