-- 002: ruas, paket MYC, progres per periode (append-only), pengaturan.
CREATE TABLE ruas (
  id serial PRIMARY KEY,
  kode text NOT NULL UNIQUE,
  nama text NOT NULL,
  panjang_km numeric(8,3),
  kab_kota_id int REFERENCES kab_kota(id),
  catatan text
);

CREATE TABLE paket (
  id serial PRIMARY KEY,
  kode text NOT NULL UNIQUE,
  nama text NOT NULL,
  jenis text NOT NULL CHECK (jenis IN ('jalan','irigasi')),
  opd_id int NOT NULL REFERENCES opd(id),
  tahun_mulai int NOT NULL,
  tahun_selesai int NOT NULL CHECK (tahun_selesai >= tahun_mulai),
  kontraktor text,
  nilai_kontrak numeric(16,2) NOT NULL CHECK (nilai_kontrak >= 0),
  sumber_dana text,
  tgl_mulai date,
  tgl_selesai date,
  catatan text
);

CREATE TABLE paket_ruas (
  paket_id int NOT NULL REFERENCES paket(id) ON DELETE CASCADE,
  ruas_id int NOT NULL REFERENCES ruas(id),
  sta_awal text,
  sta_akhir text,
  panjang_km numeric(8,3),
  PRIMARY KEY (paket_id, ruas_id)
);

CREATE TABLE progres (
  id bigserial PRIMARY KEY,
  paket_id int NOT NULL REFERENCES paket(id) ON DELETE CASCADE,
  periode date NOT NULL CHECK (extract(day FROM periode) = 1),
  rencana_fisik numeric(5,2) NOT NULL CHECK (rencana_fisik BETWEEN 0 AND 100),
  realisasi_fisik numeric(5,2) NOT NULL CHECK (realisasi_fisik BETWEEN 0 AND 100),
  realisasi_keuangan numeric(16,2) NOT NULL DEFAULT 0 CHECK (realisasi_keuangan >= 0),
  keterangan text,
  alasan_koreksi text,
  dibuat_oleh int REFERENCES users(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX progres_paket_periode_idx ON progres (paket_id, periode DESC, dibuat_pada DESC);

-- Nilai berlaku: baris terbaru dari periode terbaru per paket.
CREATE VIEW v_progres_terkini AS
SELECT DISTINCT ON (paket_id)
  paket_id, periode, rencana_fisik, realisasi_fisik, realisasi_keuangan,
  realisasi_fisik - rencana_fisik AS deviasi, dibuat_pada
FROM progres
ORDER BY paket_id, periode DESC, dibuat_pada DESC, id DESC;

CREATE TABLE pengaturan (
  kunci text PRIMARY KEY,
  nilai jsonb NOT NULL
);
INSERT INTO pengaturan (kunci, nilai) VALUES
  ('status_rules', '{"selesai_jika_realisasi_gte": 100, "terlambat_jika_deviasi_lt": 0, "kritis_jika_deviasi_lt": -10}');
