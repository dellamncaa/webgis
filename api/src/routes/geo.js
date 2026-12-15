import { Router } from 'express';
import { readFile } from 'node:fs/promises';

/** Geometri dari file GeoJSON (mode GEO_SOURCE=file: data contoh & test). */
export function createGeoSource(file) {
  let cache = null;
  return async () => (cache ??= JSON.parse(await readFile(file, 'utf8')));
}

const EMPTY = { type: 'FeatureCollection', features: [] };
export const kosong = async () => EMPTY;

/**
 * Gabungan garis jalan + saluran (mode "Semua", spec 2026-12-14). Satu sumber gagal → yang lain tetap dipakai;
 * keduanya gagal → error sumber pertama dilempar. `.segarkan()` membuang cache keduanya.
 */
export function gabungGeo(sumber, logger) {
  const f = async () => {
    const hasil = await Promise.allSettled(sumber.map((s) => s()));
    const ok = hasil.filter((h) => h.status === 'fulfilled').map((h) => h.value);
    if (!ok.length) throw hasil[0].reason;
    for (const h of hasil) if (h.status === 'rejected') logger?.error?.(`Sebagian garis gagal dimuat: ${h.reason?.message}`);
    return { type: 'FeatureCollection', features: ok.flatMap((fc) => fc.features ?? []) };
  };
  f.segarkan = () => sumber.forEach((s) => s.segarkan?.());
  return f;
}

/**
 * /api/geo/ruas (garis jalan), /api/geo/irigasi (garis saluran), /api/geo/semua (keduanya).
 * Properti fitur sama untuk keduanya (KODE_RUAS, NAMA_RUAS, PAKET, KAB_KOTA, KODE_KAB, MODUL), lihat src/iserver/features.js.
 * @param {{ruas: Function, saluran?: Function, semua?: Function}} src
 */
export function geoRouter({ ruas, saluran = kosong, semua }) {
  const r = Router();
  const kirim = (get) => async (req, res) => {
    res.set('cache-control', 'private, max-age=60');
    res.json(await get());
  };
  r.get('/ruas', kirim(ruas));
  r.get('/irigasi', kirim(saluran));
  r.get('/semua', kirim(semua ?? gabungGeo([ruas, saluran])));
  return r;
}
