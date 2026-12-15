// Membuat DATA CONTOH (fiktif) untuk demo Fase 1:
//   api/data/contoh/ruas_jalan.geojson  — garis ruas antar kota Sulsel (koordinat kota asli, jalur fiktif)
//   api/data/contoh/paket.json          — paket MYC fiktif + profil progres
// Deterministik: menjalankan ulang menghasilkan file yang sama.  Jalankan: node scripts/buat_data_contoh.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'api', 'data', 'contoh');

// [lon, lat] perkiraan pusat kota; kode kab/kota Kemendagri
const K = {
  Makassar: [[119.432, -5.135], '7371'], Maros: [[119.574, -5.006], '7308'], Pangkajene: [[119.553, -4.832], '7309'],
  Barru: [[119.623, -4.418], '7310'], Parepare: [[119.627, -4.013], '7372'], Pinrang: [[119.652, -3.790], '7315'],
  Sidrap: [[119.840, -3.942], '7314'], Sengkang: [[120.022, -4.133], '7313'], Watansoppeng: [[119.886, -4.351], '7312'],
  Watampone: [[120.329, -4.540], '7311'], Sinjai: [[120.253, -5.124], '7307'], Bulukumba: [[120.196, -5.553], '7302'],
  Bantaeng: [[119.948, -5.545], '7303'], Jeneponto: [[119.735, -5.677], '7304'], Takalar: [[119.493, -5.417], '7305'],
  Sungguminasa: [[119.452, -5.204], '7306'], Malino: [[119.860, -5.252], '7306'], Camba: [[119.852, -4.928], '7308'],
  Enrekang: [[119.778, -3.563], '7316'], Makale: [[119.856, -3.097], '7318'], Rantepao: [[119.894, -2.969], '7326'],
  Palopo: [[120.196, -2.993], '7373'], Belopa: [[120.384, -3.383], '7317'], Masamba: [[120.327, -2.552], '7322'],
  Malili: [[121.098, -2.632], '7325'],
};

const RUAS = [
  ['Maros', 'Pangkajene'], ['Pangkajene', 'Barru'], ['Barru', 'Parepare'], ['Parepare', 'Pinrang'],
  ['Parepare', 'Sidrap'], ['Sidrap', 'Sengkang'], ['Sengkang', 'Watampone'], ['Watansoppeng', 'Sengkang'],
  ['Barru', 'Watansoppeng'], ['Watampone', 'Sinjai'], ['Sinjai', 'Bulukumba'], ['Bulukumba', 'Bantaeng'],
  ['Bantaeng', 'Jeneponto'], ['Jeneponto', 'Takalar'], ['Takalar', 'Sungguminasa'], ['Sungguminasa', 'Malino'],
  ['Pinrang', 'Enrekang'], ['Enrekang', 'Makale'], ['Makale', 'Rantepao'], ['Rantepao', 'Palopo'],
  ['Palopo', 'Belopa'], ['Masamba', 'Malili'], ['Maros', 'Camba'], ['Camba', 'Watampone'],
];

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function km([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Garis berkelok lembut antara dua titik (offset sinus tegak lurus, deterministik per indeks). */
function jalur(a, b, i) {
  const n = 24;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const amp = len * (0.04 + (i % 4) * 0.015) * (i % 2 ? 1 : -1);
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const off = amp * Math.sin(Math.PI * t) + len * 0.008 * Math.sin(6 * Math.PI * t + i);
    pts.push([+(a[0] + dx * t + nx * off).toFixed(5), +(a[1] + dy * t + ny * off).toFixed(5)]);
  }
  return pts;
}

const features = RUAS.map(([from, to], i) => {
  const coords = jalur(K[from][0], K[to][0], i);
  let panjang = 0;
  for (let k = 1; k < coords.length; k++) panjang += km(coords[k - 1], coords[k]);
  return {
    type: 'Feature',
    properties: {
      KODE_RUAS: `C-${String(i + 1).padStart(3, '0')}`,
      NAMA_RUAS: `${from} – ${to}`,
      KODE_KAB: K[from][1],
      PANJANG_KM: +panjang.toFixed(2),
      contoh: true,
    },
    geometry: { type: 'LineString', coordinates: coords },
  };
});

// Paket MYC fiktif. profil: deviasi realisasi terhadap rencana pada Nov 2026 (persen poin), 'selesai' = tuntas.
const KONTRAKTOR = ['PT Contoh Karya Utama', 'PT Contoh Jaya Konstruksi', 'CV Contoh Mandiri', 'PT Contoh Beton Nusantara', 'PT Contoh Marga Persada'];
const PAKET = [
  { ruas: ['C-001', 'C-002'], selesai: 2026, profil: 'selesai' },
  { ruas: ['C-003'], selesai: 2026, profil: 'selesai' },
  { ruas: ['C-004'], selesai: 2027, profil: 2.5 },
  { ruas: ['C-005', 'C-006'], selesai: 2027, profil: 1.2 },
  { ruas: ['C-007'], selesai: 2027, profil: -6.5 },
  { ruas: ['C-008'], selesai: 2026, profil: 0.4 },
  { ruas: ['C-009'], selesai: 2027, profil: -14.8 },
  { ruas: ['C-010'], selesai: 2027, profil: -3.2 },
  { ruas: ['C-011', 'C-012'], selesai: 2027, profil: 3.8 },
  { ruas: ['C-013'], selesai: 2027, profil: -8.9 },
  { ruas: ['C-014', 'C-015'], selesai: 2027, profil: 0.9 },
  { ruas: ['C-016'], selesai: 2026, profil: -17.5 },
  { ruas: ['C-017'], selesai: 2027, profil: 1.6 },
  { ruas: ['C-018', 'C-019'], selesai: 2027, profil: -4.4 },
  { ruas: ['C-020'], selesai: 2027, profil: 2.1 },
  // C-021..C-024 sengaja tanpa paket (abu: belum ada data)
];

const paket = PAKET.map((p, i) => ({
  kode: `MYC-CONTOH-${String(i + 1).padStart(2, '0')}`,
  nama: `Preservasi Jalan ${p.ruas.map((k) => features.find((f) => f.properties.KODE_RUAS === k).properties.NAMA_RUAS).join(' dan ')}`,
  ruas: p.ruas,
  tahun_mulai: 2025,
  tahun_selesai: p.selesai,
  kontraktor: KONTRAKTOR[i % KONTRAKTOR.length],
  nilai_kontrak: (25 + ((i * 37) % 110)) * 1_000_000_000,
  sumber_dana: 'APBD Provinsi (contoh)',
  profil: p.profil,
}));

mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'ruas_jalan.geojson'), JSON.stringify({ type: 'FeatureCollection', name: 'RuasJalanProv_CONTOH', features }, null, 1));
writeFileSync(path.join(OUT, 'paket.json'), JSON.stringify(paket, null, 2));
console.log(`DATA CONTOH: ${features.length} ruas, ${paket.length} paket → ${OUT}`);
