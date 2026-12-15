import { apiFetch } from '../api/client.js';
import { urlGeo } from '../lib/modul.jsx';

/**
 * Garis peta, diambil server Express dari WFS iServer (`simpres_pg`: `line_jalan` & `line_irigasi`); token iServer tetap di server.
 * Properti garis jalan & saluran sama (KODE_RUAS, NAMA_RUAS, PAKET, KAB_KOTA, KODE_KAB, MODUL), lihat api/src/iserver/features.js.
 */
export function loadRuasGeometry() {
  return apiFetch('/api/geo/ruas');
}

/** Garis untuk modul (jalan | irigasi | semua). */
export function loadGeometry(modul) {
  return modul === 'jalan' ? loadRuasGeometry() : apiFetch(urlGeo(modul));
}
