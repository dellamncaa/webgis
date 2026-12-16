import express, { Router } from 'express';
import { z } from 'zod';
import { ApiError } from '../util/errors.js';
import { audit } from '../util/audit.js';
import { bacaBerkasGaris, BATAS, GalatImpor, panjangKm } from '../services/geometriImpor.js';
import { bagianGaris, keFid } from '../iserver/wfs.js';
import { sinkronTitikPerkiraan } from '../services/titikPerkiraan.js';
import { BATAS_JARAK, cekLokasiGaris } from '../services/jarakGaris.js';
import { pasangkanTerdekat } from '../services/pasangLokasi.js';
import { asalTab } from '../realtime/perubahan.js';

/**
 * /api/admin/geometri/jalan (= /api/admin/geometri, 2026-12-11) dan /api/admin/geometri/irigasi (2026-12-14), khusus admin:
 * garis ruas jalan (line_jalan) / saluran irigasi (line_irigasi) di iServer lewat WFS-T. Isi kedua router sama persis;
 * perbedaannya hanya nama kolom iServer (lihat PROFIL_GEOMETRI).
 *   GET    /                → daftar ruas + status garis + garis iServer (untuk peta admin)
 *   POST   /pratinjau       → baca .zip SHP / .gpkg, kembalikan garis (EPSG:4326) + saran pasangan ruas. TIDAK menyimpan.
 *   POST   /simpan          → simpan garis (dari unggahan atau gambar di peta) ke iServer: tambah baru / ganti garis lama
 *   DELETE /ruas/:kode      → hapus garis ruas dari iServer (ruas kembali tampil sebagai titik perkiraan)
 *   POST   /lengkapi        → garis di iServer TANPA kode_ruas (digambar di QGIS/iDesktopX) diberi atribut ruas dari
 *                              titik perkiraan terdekat (WFS-T Update atribut saja)
 *   POST   /segarkan        → buang cache garis (setelah admin mengedit di iDesktopX / QGIS)
 *   POST   /sinkron-titik   → (perawatan, tanpa tombol) isi ulang dataset titik perkiraan di iServer, mis. bila ada ruas baru.
 *                              Titik TIDAK dihapus otomatis saat ruas mendapat garis (keputusan Della 2026-12-11): SIMPRES
 *                              sendiri menyembunyikan titik perkiraan ruas yang sudah bergaris.
 * Daftar ruas (kode, nama, paket) tetap dari tabel aplikasi; garis dipasangkan lewat kode_ruas seperti sebelumnya.
 */

const POLA_KODE = /^[\w.-]{1,40}$/;
const titik = z.tuple([z.number().finite(), z.number().finite()]).rest(z.number());
const geometri = z.discriminatedUnion('type', [
  z.object({ type: z.literal('LineString'), coordinates: z.array(titik).min(2) }),
  z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(titik).min(2)).min(1) }),
], { error: 'Geometri harus garis (LineString / MultiLineString)' });
const bodySimpan = z.object({
  sumber: z.enum(['unggah', 'gambar']),
  berkas: z.string().max(200).optional().nullable(),
  items: z.array(z.object({
    kode: z.string().regex(POLA_KODE, 'Kode ruas/saluran tidak valid'),
    geometry: geometri,
    ganti: z.boolean().optional(),
    // Admin sudah menyetujui garis yang jauh (> 10 km) dari titik perkiraan ruas.
    yakin: z.boolean().optional(),
  })).min(1, 'Tidak ada garis yang dipilih').max(100, 'Maksimal 100 garis sekali simpan'),
});

const normal = (s) => String(s ?? '').toLowerCase().replace(/\b(jl|jln|jalan|saluran)\b\.?/g, '').replace(/[^a-z0-9]/g, '');

/** Garis harus di wilayah Indonesia (koordinat derajat). Melempar ApiError 400. */
function cekKoordinat(geom) {
  const bag = bagianGaris(geom);
  const n = bag.reduce((s, b) => s + b.length, 0);
  if (n > 50_000) throw new ApiError(400, 'INVALID_INPUT', 'Garis terlalu rinci (lebih dari 50.000 titik)');
  for (const b of bag) for (const [x, y] of b) {
    if (x < 94 || x > 142 || y < -12 || y > 7) throw new ApiError(400, 'INVALID_INPUT', 'Koordinat garis di luar wilayah Indonesia. Periksa sistem koordinatnya.');
  }
  return bag;
}

/** Nomor paket untuk atribut `paket` (int) di line_jalan / line_irigasi: "MYC-P3" → 3, "PDI-14" → 14. */
const nomorPaket = (kode) => {
  const m = String(kode ?? '').match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};
const sama = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

/**
 * Profil per jenis (spec 2026-12-14: irigasi sama persis dengan jalan, hanya nama kolom di iServer yang berbeda).
 * atributTitik = atribut titik perkiraan ruas/saluran = sumber kebenaran atribut garis.
 */
export const PROFIL_GEOMETRI = {
  jalan: {
    jenis: 'jalan', sebut: 'ruas', Sebut: 'Ruas', kolomKode: 'kode_ruas', typeName: 'simpres:line_jalan',
    atributTitik: (x) => ({ kode_ruas: x.kode, nama_ruas: x.nama, paket: nomorPaket(x.paket.kode), kab_kota: x.kab }),
    atributTambahan: (x, km) => ({ panjang_km: x.panjang_km ?? km, ada_geom: true }),
    atributGaris: (p) => ({ nama_ruas: p.NAMA_RUAS ?? '', paket: p.PAKET ?? '', kab_kota: p.KAB_KOTA ?? '' }),
    kolomBanding: ['nama_ruas', 'paket', 'kab_kota'],
    kolomKodeBerkas: ['kode_ruas', 'kd_ruas', 'kode', 'kode_rs', 'id_ruas', 'no_ruas'],
    kolomNamaBerkas: ['nama_ruas', 'nm_ruas', 'nama', 'name', 'ruas', 'nama_jalan'],
  },
  irigasi: {
    jenis: 'irigasi', sebut: 'saluran', Sebut: 'Saluran', kolomKode: 'kode_sal', typeName: 'simpres:line_irigasi',
    atributTitik: (x) => ({ kode_sal: x.kode, nama_sal: x.nama, jenis: x.kelas ?? null, kode_di: x.paket.kode_di ?? null,
      nama_di: x.paket.nama_di ?? null, paket: nomorPaket(x.paket.kode), kab_kota: x.kab }),
    atributTambahan: (x, km) => ({ panjang_m: Math.round((x.panjang_km ?? km) * 1000 * 10) / 10, sumber_geo: 'SIMPRES' }),
    atributGaris: (p) => ({ nama_sal: p.NAMA_RUAS ?? '', jenis: p.KELAS ?? '', kode_di: p.KODE_DI ?? '', nama_di: p.NAMA_DI ?? '',
      paket: p.PAKET ?? '', kab_kota: p.KAB_KOTA ?? '' }),
    kolomBanding: ['nama_sal', 'jenis', 'kode_di', 'nama_di', 'paket', 'kab_kota'],
    kolomKodeBerkas: ['kode_sal', 'kd_sal', 'kode_saluran', 'kode', 'id_sal', 'no_sal'],
    kolomNamaBerkas: ['nama_sal', 'nm_sal', 'nama_saluran', 'nama', 'name', 'saluran'],
  },
};

/**
 * @param {{pool: import('pg').Pool, getRuasGeo: Function & {segarkan?: Function}, wfs?: object|null, wfsUrl?: string|null,
 *   sumber?: string, logger?: object}} deps
 */
export function geometriRouter({ pool, getRuasGeo, profil = PROFIL_GEOMETRI.jalan, wfs = null, wfsTitik = null, wfsUrl = null, sumber = 'file', logger, umumkan = async () => {} }) {
  const r = Router();
  const { sebut, Sebut, kolomKode } = profil;
  // 2026-12-16: kabar seketika ke layar lain (peta memuat ulang garis). Satu kabar per aksi, berisi kode yang berubah.
  const kabarGaris = (req, aksi, kode) => umumkan({ tipe: 'geometri', jenis: profil.jenis, aksi, kode: kode.slice(0, 20).join(','),
    jumlah: kode.length, oleh: req.user.nama, oleh_id: req.user.id, asal: asalTab(req) });

  /** Sinkron titik perkiraan; gagal tidak menggagalkan simpan garis (hasilnya dilaporkan ke admin). */
  const sinkronTitik = async () => {
    if (!wfsTitik) return null;
    try {
      return { ok: true, ...(await sinkronTitikPerkiraan({ pool, getRuasGeo, wfsTitik })) };
    } catch (e) {
      logger?.error?.(`Sinkron titik perkiraan gagal: ${e.message}`);
      return { ok: false, pesan: e instanceof ApiError ? e.message : `Titik perkiraan di iServer belum diperbarui: ${e.message}` };
    }
  };

  const daftarRuas = async () => (await pool.query(`
    SELECT r.kode, r.nama, r.panjang_km, r.lat, r.lon, r.kelas, k.nama kab,
      (array_agg(p.id ORDER BY p.kode))[1] pid, (array_agg(p.kode ORDER BY p.kode))[1] pkode, (array_agg(p.nama ORDER BY p.kode))[1] pnama,
      (array_agg(p.kode_di ORDER BY p.kode))[1] pkode_di, (array_agg(p.nama_di ORDER BY p.kode))[1] pnama_di,
      min(substring(p.kode from '\\d+$')::int) pnomor
    FROM ruas r
    JOIN paket_ruas pr ON pr.ruas_id = r.id
    JOIN paket p ON p.id = pr.paket_id AND p.jenis = $1
    LEFT JOIN kab_kota k ON k.id = r.kab_kota_id
    GROUP BY r.id, k.nama
    ORDER BY pnomor NULLS LAST, pkode, min(pr.urutan) NULLS LAST, r.kode`, [profil.jenis])).rows.map((x) => ({
    kode: x.kode, nama: x.nama, kab: x.kab, panjang_km: x.panjang_km == null ? null : Number(x.panjang_km), lat: x.lat, lon: x.lon,
    ...(x.kelas ? { kelas: x.kelas } : {}),
    paket: { id: x.pid, kode: x.pkode, nama: x.pnama, ...(x.pkode_di ? { kode_di: x.pkode_di, nama_di: x.pnama_di } : {}) },
  }));

  /** Garis iServer per kode ruas (fid WFS ikut, untuk Update/Delete). */
  const garisPerKode = async ({ segar = false } = {}) => {
    if (segar) getRuasGeo.segarkan?.();
    const fc = await getRuasGeo();
    const per = new Map();
    const typeName = wfs?.typeName ?? profil.typeName;
    const tanpaKode = [];
    for (const f of fc.features) {
      const kode = f.properties?.KODE_RUAS;
      if (!kode) { if (f.geometry) tanpaKode.push({ fid: keFid(f.id, typeName), geometry: f.geometry }); continue; }
      if (!per.has(kode)) per.set(kode, []);
      per.get(kode).push({ fid: keFid(f.id, typeName), geometry: f.geometry, nama: f.properties.NAMA_RUAS ?? null,
        atribut: profil.atributGaris(f.properties) });
    }
    return { fc, per, tanpaKode };
  };

  /** Atribut "titik perkiraan" sebuah ruas/saluran (= kolom dataset titik perkiraan), sumber kebenaran atribut garis. */
  const atributTitik = profil.atributTitik;
  /** Garis ber-kode yang atribut lainnya (mis. nama / paket / kab_kota) beda dari titik perkiraan ruas/salurannya. */
  const bedaAtribut = (per, ruasMap) => {
    const hasil = [];
    for (const [kode, garis] of per) {
      const x = ruasMap.get(kode);
      if (!x) continue;
      const mau = atributTitik(x);
      for (const g of garis) {
        const beda = profil.kolomBanding.filter((k) => mau[k] != null && !sama(g.atribut[k], mau[k]));
        if (beda.length) hasil.push({ fid: g.fid, kode, beda, sekarang: g.atribut,
          seharusnya: Object.fromEntries(profil.kolomBanding.filter((k) => mau[k] != null).map((k) => [k, mau[k]])) });
      }
    }
    return hasil;
  };

  /** Garis tanpa kode_ruas + saran ruas dari titik perkiraan terdekat. */
  const saranTanpaKode = (tanpaKode, ruasDenganJumlah) => {
    const cocok = pasangkanTerdekat(tanpaKode.map((g) => ({ id: g.fid, geometry: g.geometry })), ruasDenganJumlah);
    const perKode = new Map(ruasDenganJumlah.map((x) => [x.kode, x]));
    return tanpaKode.map((g) => {
      const c = cocok.get(g.fid);
      const r = c ? perKode.get(c.kode) : null;
      return { fid: g.fid, panjang_km: panjangKm(bagianGaris(g.geometry)), saran: r ? { kode: r.kode, nama: r.nama, jarak_km: c.jarak_km } : null };
    });
  };

  const wajibWfs = () => {
    if (!wfs) throw new ApiError(503, 'EDIT_TIDAK_AKTIF', 'Edit garis hanya tersedia bila GEO_SOURCE=iserver (layanan WFS iServer)');
  };

  r.get('/', async (req, res) => {
    const [ruas, { fc, per, tanpaKode }] = await Promise.all([daftarRuas(), garisPerKode({ segar: req.query.segar === '1' })]);
    const kodeDb = new Set(ruas.map((x) => x.kode));
    const ruasJumlah = ruas.map((x) => ({ ...x, jumlah_garis: per.get(x.kode)?.length ?? 0 }));
    res.set('cache-control', 'no-store');
    res.json({
      jenis: profil.jenis,
      kolom_kode: kolomKode,
      sumber: fc.sumber ?? sumber,
      bisa_edit: !!wfs,
      wfs_url: wfsUrl,
      type_name: wfs?.typeName ?? null,
      titik_type_name: wfsTitik?.typeName ?? null,
      ruas: ruas.map((x) => {
        const g = per.get(x.kode) ?? [];
        return { ...x, jumlah_garis: g.length, panjang_garis_km: g.length ? panjangKm(g.flatMap((y) => bagianGaris(y.geometry))) : null };
      }),
      garis: { type: 'FeatureCollection', features: fc.features.filter((f) => f.properties?.KODE_RUAS)
        .map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { KODE_RUAS: f.properties.KODE_RUAS } })) },
      tanpa_kode: saranTanpaKode(tanpaKode, ruasJumlah),
      beda_atribut: bedaAtribut(per, new Map(ruas.map((x) => [x.kode, x]))),
      lainnya: [...per.entries()].filter(([k]) => !kodeDb.has(k)).map(([kode, g]) => ({ kode, nama: g[0].nama, jumlah_garis: g.length })),
    });
  });

  r.post('/pratinjau', express.raw({ type: () => true, limit: BATAS.berkasByte }), async (req, res) => {
    const nama = String(req.query.nama ?? req.get('x-nama-berkas') ?? '').slice(0, 200);
    let hasil;
    try {
      hasil = await bacaBerkasGaris(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), nama);
    } catch (e) {
      if (e instanceof GalatImpor) throw new ApiError(400, e.code, e.message);
      throw e;
    }
    const ruas = await daftarRuas();
    const { per } = await garisPerKode();
    const perKode = new Map(ruas.map((x) => [x.kode.toUpperCase(), x]));
    const perNama = new Map();
    for (const x of ruas) {
      const n = normal(x.nama);
      if (n) perNama.set(n, perNama.has(n) ? null : x); // nama kembar → tidak disarankan
    }
    const ambil = (atr, daftar) => {
      const kunci = Object.keys(atr).find((k) => daftar.includes(k.toLowerCase()));
      return kunci ? atr[kunci] : null;
    };
    const dipakai = new Set();
    for (const f of hasil.fitur) {
      const kode = ambil(f.atribut, profil.kolomKodeBerkas);
      let cocok = kode != null ? perKode.get(String(kode).trim().toUpperCase()) : null;
      let dasar = cocok ? 'kode' : null;
      if (!cocok) {
        const nm = ambil(f.atribut, profil.kolomNamaBerkas);
        cocok = nm ? perNama.get(normal(nm)) ?? null : null;
        if (cocok) dasar = 'nama';
      }
      if (cocok && dipakai.has(cocok.kode)) { cocok = null; dasar = null; } // satu ruas/saluran satu garis unggahan
      if (cocok) dipakai.add(cocok.kode);
      f.saran = cocok ? { kode: cocok.kode, dasar, sudah_ada_garis: (per.get(cocok.kode)?.length ?? 0) > 0 } : null;
    }
    // Garis tanpa atribut yang cocok → titik perkiraan terdekat (≤ 3 km, ruas belum bergaris & belum dipakai).
    const sisa = hasil.fitur.filter((f) => !f.saran);
    if (sisa.length) {
      const ruasJumlah = ruas.map((x) => ({ ...x, jumlah_garis: per.get(x.kode)?.length ?? 0 }));
      const lokasi = pasangkanTerdekat(sisa.map((f) => ({ id: f.no, geometry: f.geometry })), ruasJumlah, { terpakai: dipakai });
      for (const f of sisa) {
        const c = lokasi.get(f.no);
        if (c) f.saran = { kode: c.kode, dasar: 'lokasi', jarak_km: c.jarak_km, sudah_ada_garis: false };
      }
    }
    res.json(hasil);
  });

  r.post('/simpan', async (req, res) => {
    wajibWfs();
    const p = bodySimpan.safeParse(req.body ?? {});
    if (!p.success) throw new ApiError(400, 'INVALID_INPUT', p.error.issues[0]?.message || 'Data tidak lengkap');
    const b = p.data;
    const kodeUnik = new Set(b.items.map((x) => x.kode));
    if (kodeUnik.size !== b.items.length) throw new ApiError(400, 'INVALID_INPUT', `Satu ${sebut} hanya boleh dipasangkan dengan satu garis`);
    for (const it of b.items) cekKoordinat(it.geometry);

    const ruas = new Map((await daftarRuas()).map((x) => [x.kode, x]));
    const { per } = await garisPerKode({ segar: true });
    const hasil = [];
    for (const it of b.items) {
      const x = ruas.get(it.kode);
      const lama = per.get(it.kode) ?? [];
      const bag = bagianGaris(it.geometry).map((pt) => pt.map((c) => [c[0], c[1]]));
      const geom = bag.length === 1 ? { type: 'LineString', coordinates: bag[0] } : { type: 'MultiLineString', coordinates: bag };
      const km = panjangKm(bag);
      try {
        if (!x) throw new ApiError(404, 'NOT_FOUND', `${Sebut} tidak ada di daftar ${sebut} aplikasi`);
        const lokasi = cekLokasiGaris(x, geom);
        if (lokasi.tingkat === 'luar') {
          throw new ApiError(400, 'DI_LUAR_SULSEL', `Garis berada di luar Sulawesi Selatan. Periksa sistem koordinat atau pasangan ${sebut}nya.`);
        }
        if (lokasi.tingkat === 'jauh' && !it.yakin) {
          throw new ApiError(409, 'JAUH_DARI_TITIK', `Garis berjarak ${lokasi.jarak_km.toLocaleString('id-ID')} km dari titik perkiraan ${sebut} (batas ${BATAS_JARAK.jauhKm} km). Konfirmasi dulu bila memang benar.`);
        }
        if (lama.length > 1) {
          throw new ApiError(409, 'GARIS_GANDA', `${Sebut} ini punya ${lama.length} garis di iServer. Rapikan dulu di iDesktopX/QGIS (gabungkan jadi satu).`);
        }
        let aksi;
        let fid;
        if (lama.length === 1) {
          if (!it.ganti) throw new ApiError(409, 'SUDAH_ADA', `${Sebut} ini sudah punya garis. Centang "ganti garis lama" untuk menimpanya.`);
          fid = lama[0].fid;
          await wfs.ubah(fid, geom, atributTitik(x)); // atribut ikut disamakan dengan titik perkiraan
          aksi = 'ganti';
        } else {
          fid = await wfs.tambah(geom, { ...atributTitik(x), ...profil.atributTambahan(x, km) });
          aksi = 'tambah';
        }
        await audit(pool, { userId: req.user.id, aksi: 'geometri_ruas', objek: 'ruas', objekId: x.kode, ip: req.ip,
          data: { jenis: profil.jenis, aksi, sumber: b.sumber, berkas: b.berkas ?? null, fid, bagian: bag.length, titik: bag.reduce((s, y) => s + y.length, 0), panjang_km: km,
            jarak_titik_km: lokasi.jarak_km, tingkat_lokasi: lokasi.tingkat } });
        hasil.push({ kode: it.kode, ok: true, aksi, panjang_km: km });
      } catch (e) {
        if (!(e instanceof ApiError)) logger?.error?.(e);
        hasil.push({ kode: it.kode, ok: false, kode_galat: e.code ?? 'INTERNAL', pesan: e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server' });
        if (e.code === 'ISERVER_UNAVAILABLE') break; // iServer mati: tidak perlu mencoba sisanya
      }
    }
    getRuasGeo.segarkan?.();
    const berhasil = hasil.filter((h) => h.ok).length;
    if (berhasil) await kabarGaris(req, 'simpan', hasil.filter((h) => h.ok).map((h) => h.kode));
    res.status(berhasil ? 200 : 400).json({ berhasil, gagal: b.items.length - berhasil, hasil });
  });

  r.delete('/ruas/:kode', async (req, res) => {
    wajibWfs();
    const kode = req.params.kode;
    if (!POLA_KODE.test(kode)) throw new ApiError(400, 'INVALID_INPUT', `Kode ${sebut} tidak valid`);
    const { per } = await garisPerKode({ segar: true });
    const lama = per.get(kode) ?? [];
    if (!lama.length) throw new ApiError(404, 'NOT_FOUND', `${Sebut} ini tidak punya garis di iServer`);
    await wfs.hapus(lama.map((x) => x.fid));
    getRuasGeo.segarkan?.();
    await audit(pool, { userId: req.user.id, aksi: 'geometri_ruas', objek: 'ruas', objekId: kode, ip: req.ip,
      data: { jenis: profil.jenis, aksi: 'hapus', fid: lama.map((x) => x.fid) } });
    await kabarGaris(req, 'hapus', [kode]);
    res.json({ dihapus: lama.length });
  });

  const bodyLengkapi = z.object({
    items: z.array(z.object({ fid: z.string().min(1).max(100), kode: z.string().regex(POLA_KODE, 'Kode ruas/saluran tidak valid') })).min(1).max(100),
  });
  r.post('/lengkapi', async (req, res) => {
    wajibWfs();
    const p = bodyLengkapi.safeParse(req.body ?? {});
    if (!p.success) throw new ApiError(400, 'INVALID_INPUT', p.error.issues[0]?.message || 'Data tidak lengkap');
    const ruas = new Map((await daftarRuas()).map((x) => [x.kode, x]));
    const { per, tanpaKode } = await garisPerKode({ segar: true });
    const perFid = new Map(tanpaKode.map((g) => [g.fid, g]));
    const hasil = [];
    const dipakai = new Set();
    for (const it of p.data.items) {
      try {
        const g = perFid.get(it.fid);
        const x = ruas.get(it.kode);
        if (!g) throw new ApiError(404, 'NOT_FOUND', `Garis tidak ditemukan atau sudah punya ${kolomKode}`);
        if (!x) throw new ApiError(404, 'NOT_FOUND', `${Sebut} tidak ada di daftar ${sebut} aplikasi`);
        if (per.get(it.kode)?.length || dipakai.has(it.kode)) throw new ApiError(409, 'SUDAH_ADA', `${Sebut} ini sudah punya garis`);
        const lokasi = cekLokasiGaris(x, g.geometry);
        if (lokasi.tingkat === 'luar' || lokasi.tingkat === 'jauh') {
          throw new ApiError(409, 'JAUH_DARI_TITIK', `Garis berjarak ${lokasi.jarak_km ?? '?'} km dari titik perkiraan ${sebut} ini. Isi ${kolomKode} manual di QGIS/iDesktopX.`);
        }
        await wfs.ubah(g.fid, null, { ...atributTitik(x), ...profil.atributTambahan(x, lokasi.panjang_km) });
        dipakai.add(it.kode);
        await audit(pool, { userId: req.user.id, aksi: 'geometri_ruas', objek: 'ruas', objekId: x.kode, ip: req.ip,
          data: { aksi: 'lengkapi_atribut', fid: g.fid, jarak_titik_km: lokasi.jarak_km } });
        hasil.push({ kode: it.kode, fid: it.fid, ok: true, aksi: 'lengkapi' });
      } catch (e) {
        if (!(e instanceof ApiError)) logger?.error?.(e);
        hasil.push({ kode: it.kode, fid: it.fid, ok: false, kode_galat: e.code ?? 'INTERNAL', pesan: e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server' });
        if (e.code === 'ISERVER_UNAVAILABLE') break;
      }
    }
    getRuasGeo.segarkan?.();
    const berhasil = hasil.filter((h) => h.ok).length;
    if (berhasil) await kabarGaris(req, 'lengkapi', hasil.filter((h) => h.ok).map((h) => h.kode));
    res.status(berhasil ? 200 : 400).json({ berhasil, gagal: p.data.items.length - berhasil, hasil });
  });

  // Samakan nama_ruas / paket / kab_kota garis dengan titik perkiraan ruasnya (kode_ruas & geometri tidak diubah).
  r.post('/samakan', async (req, res) => {
    wajibWfs();
    const fids = z.array(z.string().min(1).max(100)).min(1).max(200).safeParse(req.body?.fids);
    if (!fids.success) throw new ApiError(400, 'INVALID_INPUT', 'Pilih garis yang akan disamakan');
    const ruasMap = new Map((await daftarRuas()).map((x) => [x.kode, x]));
    const { per } = await garisPerKode({ segar: true });
    const perFid = new Map(bedaAtribut(per, ruasMap).map((b) => [b.fid, b]));
    const hasil = [];
    for (const fid of fids.data) {
      const b = perFid.get(fid);
      try {
        if (!b) throw new ApiError(404, 'NOT_FOUND', 'Garis tidak ditemukan atau atributnya sudah sama');
        await wfs.ubah(fid, null, b.seharusnya);
        await audit(pool, { userId: req.user.id, aksi: 'geometri_ruas', objek: 'ruas', objekId: b.kode, ip: req.ip,
          data: { aksi: 'samakan_atribut', fid, sebelum: b.sekarang, sesudah: b.seharusnya } });
        hasil.push({ kode: b.kode, fid, ok: true, aksi: 'samakan' });
      } catch (e) {
        if (!(e instanceof ApiError)) logger?.error?.(e);
        hasil.push({ kode: b?.kode ?? fid, fid, ok: false, kode_galat: e.code ?? 'INTERNAL', pesan: e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server' });
        if (e.code === 'ISERVER_UNAVAILABLE') break;
      }
    }
    getRuasGeo.segarkan?.();
    const berhasil = hasil.filter((h) => h.ok).length;
    if (berhasil) await kabarGaris(req, 'samakan', hasil.filter((h) => h.ok).map((h) => h.kode));
    res.status(berhasil ? 200 : 400).json({ berhasil, gagal: fids.data.length - berhasil, hasil });
  });

  r.post('/segarkan', async (req, res) => {
    getRuasGeo.segarkan?.();
    const fc = await getRuasGeo();
    res.json({ garis: fc.features.length, sumber: fc.sumber ?? sumber });
  });

  r.post('/sinkron-titik', async (req, res) => {
    if (!wfsTitik) throw new ApiError(503, 'EDIT_TIDAK_AKTIF', 'Dataset titik perkiraan tidak diatur (ISERVER_DATASET_TITIK kosong atau GEO_SOURCE bukan iserver)');
    getRuasGeo.segarkan?.();
    const t = await sinkronTitik();
    if (!t.ok) throw new ApiError(502, 'ISERVER_DITOLAK', t.pesan);
    await audit(pool, { userId: req.user.id, aksi: 'sinkron_titik_perkiraan', objek: 'iserver', objekId: wfsTitik.typeName, ip: req.ip,
      data: { tambah: t.tambah, hapus: t.hapus, tetap: t.tetap } });
    res.json(t);
  });

  return r;
}
