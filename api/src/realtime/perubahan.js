import pg from 'pg';

/**
 * Kabar perubahan data seketika (2026-12-16): Server-Sent Events (SSE) + PostgreSQL LISTEN/NOTIFY.
 *
 * Alur: rute yang menyimpan data memanggil `umumkan(pesan)` → `pg_notify('simpres_perubahan', json)` → SETIAP proses API yang
 * sedang punya penonton (laptop dev maupun server, karena DB-nya sama) menerima kabar lewat LISTEN → diteruskan ke browser
 * yang membuka GET /api/perubahan. Browser lalu memuat ulang datanya sendiri lewat API biasa (hak akses tetap berlaku);
 * isi kabar hanya ringkasan (jenis, kode, nama ruas/saluran, paket, pengisi), bukan data lengkap.
 *
 * Hemat sumber daya: koneksi LISTEN baru dibuka saat ada penonton pertama dan ditutup ±30 detik setelah penonton terakhir pergi.
 * Satu denyut (komentar SSE) tiap 25 detik untuk semua penonton supaya koneksi tidak diputus proxy/jaringan HP.
 * Koneksi SSE diakhiri server setelah 10 menit; browser otomatis menyambung ulang dan login diperiksa lagi saat itu.
 */
export const KANAL = 'simpres_perubahan';
const MAKS_TEKS = 160;
const potong = (s) => (typeof s === 'string' ? s.slice(0, MAKS_TEKS) : s);

/**
 * @param {{pool: import('pg').Pool, kanal?: string, logger?: object, denyutMs?: number, umurMaksMs?: number,
 *   jedaSambungMs?: number, berhentiSetelahMs?: number, maksPenonton?: number, buatKlien?: () => import('pg').Client,
 *   saatKabar?: (pesan: object) => void}} o
 */
export function createPerubahanHub({
  pool, kanal = KANAL, logger, denyutMs = 25_000, umurMaksMs = 10 * 60_000, jedaSambungMs = 3_000,
  berhentiSetelahMs = 30_000, maksPenonton = 500, buatKlien, saatKabar,
}) {
  const penonton = new Set(); // { res, timer }
  let pendengar = null; // pg.Client yang menjalankan LISTEN
  let menyambung = null;
  let pernahPutus = false;
  let timerDenyut = null;
  let timerBerhenti = null;
  let timerUlang = null;
  let ditutup = false;

  const tulis = (res, teks) => { try { res.write(teks); } catch { /* koneksi sudah tertutup */ } };
  const kirim = (res, event, data) => tulis(res, `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const siarkan = (event, data) => { for (const p of penonton) kirim(p.res, event, data); };

  function terimaKabar(msg) {
    if (msg.channel !== kanal) return;
    let pesan;
    try { pesan = JSON.parse(msg.payload); } catch { return; }
    try { saatKabar?.(pesan); } catch (e) { logger?.warn?.(`[perubahan] saatKabar gagal: ${e.message}`); }
    siarkan('perubahan', pesan);
  }

  function lepasPendengar(c) {
    if (pendengar !== c) return;
    pendengar = null;
    pernahPutus = true;
    if (!ditutup && penonton.size > 0 && !timerUlang) {
      timerUlang = setTimeout(() => { timerUlang = null; mulaiDengar(); }, jedaSambungMs);
      timerUlang.unref?.();
    }
  }

  function mulaiDengar() {
    if (ditutup || pendengar || menyambung) return menyambung;
    const c = buatKlien ? buatKlien() : new pg.Client(pool.options);
    c.on('notification', terimaKabar);
    c.on('error', (e) => { logger?.warn?.(`[perubahan] koneksi LISTEN terputus: ${e.message}`); lepasPendengar(c); c.end().catch(() => {}); });
    c.on('end', () => lepasPendengar(c));
    menyambung = (async () => {
      await c.connect();
      await c.query(`LISTEN ${c.escapeIdentifier(kanal)}`);
      if (ditutup || penonton.size === 0) { await c.end().catch(() => {}); return; }
      pendengar = c;
      // Kabar yang lewat selama koneksi LISTEN putus tidak bisa diulang → minta browser memuat ulang semuanya.
      if (pernahPutus) siarkan('sambung-ulang', {});
    })().catch((e) => {
      logger?.warn?.(`[perubahan] gagal LISTEN, dicoba lagi: ${e.message}`);
      c.end().catch(() => {});
      pernahPutus = true;
      if (!ditutup && penonton.size > 0 && !timerUlang) {
        timerUlang = setTimeout(() => { timerUlang = null; mulaiDengar(); }, jedaSambungMs);
        timerUlang.unref?.();
      }
    }).finally(() => { menyambung = null; });
    return menyambung;
  }

  function berhentiDengar() {
    const c = pendengar;
    pendengar = null;
    pernahPutus = false;
    if (c) c.end().catch(() => {});
  }

  function aturTimer() {
    if (penonton.size > 0) {
      clearTimeout(timerBerhenti); timerBerhenti = null;
      if (!timerDenyut) {
        timerDenyut = setInterval(() => { for (const p of penonton) tulis(p.res, ': denyut\n\n'); }, denyutMs);
        timerDenyut.unref?.();
      }
      mulaiDengar();
    } else {
      clearInterval(timerDenyut); timerDenyut = null;
      if (!timerBerhenti) {
        timerBerhenti = setTimeout(() => { timerBerhenti = null; if (penonton.size === 0) berhentiDengar(); }, berhentiSetelahMs);
        timerBerhenti.unref?.();
      }
    }
  }

  /** GET /api/perubahan — dipasang di belakang requireLogin. */
  function handler(req, res) {
    if (penonton.size >= maksPenonton) {
      res.status(503).json({ error: { code: 'PENUH', message: 'Terlalu banyak koneksi pembaruan langsung' } });
      return;
    }
    // Koneksi ini terbuka lama: JANGAN memperpanjang sesi (aturan "habis 2 jam tidak aktif" tetap berlaku).
    // express-session melewati penyimpanan & cookie bila req.session kosong.
    req.session = null;
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform', // no-transform: proxy (Caddy encode) tidak menahan/mengompres aliran
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    req.socket?.setNoDelay?.(true);
    const p = { res, timer: null };
    tulis(res, 'retry: 3000\n\n');
    kirim(res, 'siap', { waktu: new Date().toISOString() });
    p.timer = setTimeout(() => res.end(), umurMaksMs);
    p.timer.unref?.();
    penonton.add(p);
    aturTimer();
    const selesai = () => {
      if (!penonton.delete(p)) return;
      clearTimeout(p.timer);
      aturTimer();
    };
    req.on('close', selesai);
    res.on('close', selesai);
  }

  /**
   * Umumkan perubahan ke semua penonton (semua proses API). Tidak pernah melempar error: gagal mengumumkan tidak boleh
   * menggagalkan simpan data. Bila NOTIFY gagal, penonton di proses ini tetap diberi tahu langsung.
   */
  async function umumkan(pesan) {
    const isi = { ...Object.fromEntries(Object.entries(pesan).map(([k, v]) => [k, potong(v)])), waktu: new Date().toISOString() };
    try {
      await pool.query('SELECT pg_notify($1, $2)', [kanal, JSON.stringify(isi)]);
    } catch (e) {
      logger?.warn?.(`[perubahan] NOTIFY gagal, hanya penonton lokal yang diberi tahu: ${e.message}`);
      try { saatKabar?.(isi); } catch { /* abaikan */ }
      siarkan('perubahan', isi);
    }
  }

  /** Tutup semua koneksi (dipakai test & saat proses berhenti). */
  async function tutup() {
    ditutup = true;
    clearInterval(timerDenyut); clearTimeout(timerBerhenti); clearTimeout(timerUlang);
    for (const p of penonton) { clearTimeout(p.timer); try { p.res.end(); } catch { /* */ } }
    penonton.clear();
    await menyambung?.catch(() => {});
    berhentiDengar();
  }

  return {
    handler, umumkan, tutup,
    get jumlahPenonton() { return penonton.size; },
    get mendengar() { return !!pendengar; },
  };
}

/**
 * Id tab browser pengirim (header `x-simpres-tab`, dibuat web/src/api/client.js). Ikut dalam kabar supaya tab yang menyimpan
 * tidak menampilkan notifikasi untuk perubahannya sendiri, sementara tab/perangkat lain (akun yang sama sekalipun) tetap dapat.
 */
export const asalTab = (req) => {
  const v = req.get?.('x-simpres-tab');
  return typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null;
};

/** Pengumum kosong (dipakai bila hub tidak dipasang, mis. test unit router). */
export const umumkanKosong = async () => {};
