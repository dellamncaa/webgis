// Foto dokumentasi realisasi: dikirim web sebagai data URL (sudah dikecilkan di HP), disimpan sebagai bytea.
export const MAKS_FOTO = 5;
export const MAKS_BYTE_FOTO = 3 * 1024 * 1024; // per foto, setelah didekode

const POLA = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

/** Cek tanda tangan berkas supaya isi benar-benar gambar sesuai jenisnya (bukan sekadar label). */
function cocokJenis(mime, buf) {
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === 'image/png') return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}

/**
 * Ubah daftar data URL menjadi [{mime, data: Buffer}]. Melempar Error ber-`code` FOTO_TIDAK_VALID dengan pesan Indonesia.
 * @param {string[]|undefined|null} daftar
 */
export function bacaFoto(daftar) {
  if (daftar == null) return [];
  const galat = (pesan) => Object.assign(new Error(pesan), { code: 'FOTO_TIDAK_VALID' });
  if (!Array.isArray(daftar)) throw galat('Format foto tidak valid');
  if (daftar.length > MAKS_FOTO) throw galat(`Foto maksimal ${MAKS_FOTO}`);
  return daftar.map((s, i) => {
    const m = typeof s === 'string' ? POLA.exec(s) : null;
    if (!m) throw galat(`Foto ke-${i + 1} bukan gambar JPG/PNG/WEBP`);
    const data = Buffer.from(m[2], 'base64');
    if (!data.length || !cocokJenis(m[1], data)) throw galat(`Foto ke-${i + 1} rusak atau bukan gambar`);
    if (data.length > MAKS_BYTE_FOTO) throw galat(`Foto ke-${i + 1} terlalu besar (maks. 3 MB)`);
    return { mime: m[1], data };
  });
}

/** Simpan foto untuk satu isian realisasi (dipanggil di dalam transaksi). */
export async function simpanFoto(c, realisasiId, foto, mulai = 1) {
  for (const [i, f] of foto.entries()) {
    await c.query('INSERT INTO foto_realisasi (realisasi_id, urutan, mime, ukuran, data) VALUES ($1,$2,$3,$4,$5)',
      [realisasiId, mulai + i, f.mime, f.data.length, f.data]);
  }
}

/**
 * Salin foto isian sebelumnya (ruas & paket yang sama) ke isian baru, urut sesuai `ids`, mulai dari urutan `mulai`.
 * Isian lama tidak diubah, jadi fotonya tetap ada di riwayat. Melempar FOTO_LAMA_TIDAK_ADA bila ada id yang bukan milik ruas ini.
 */
export async function salinFotoLama(c, realisasiId, ids, { paketId, ruasId }, mulai = 1) {
  if (!ids.length) return 0;
  const r = await c.query(
    `INSERT INTO foto_realisasi (realisasi_id, urutan, mime, ukuran, data)
     SELECT $1, $2 + u.n - 1, f.mime, f.ukuran, f.data
     FROM unnest($3::bigint[]) WITH ORDINALITY u(id, n)
     JOIN foto_realisasi f ON f.id = u.id
     JOIN realisasi_ruas x ON x.id = f.realisasi_id AND x.paket_id = $4 AND x.ruas_id = $5`,
    [realisasiId, mulai, ids, paketId, ruasId]);
  if (r.rowCount !== ids.length) throw Object.assign(new Error('foto lama'), { code: 'FOTO_LAMA_TIDAK_ADA' });
  return r.rowCount;
}

/** Ambil satu foto: {mime, data} atau null. */
export async function ambilFoto(pool, id) {
  if (!/^\d{1,18}$/.test(String(id))) return null;
  return (await pool.query('SELECT mime, data FROM foto_realisasi WHERE id = $1', [id])).rows[0] ?? null;
}
