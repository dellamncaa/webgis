-- 003: progres per ruas (rencana oleh admin, realisasi oleh pengawas), penugasan pengawas ↔ paket, peran baru.
-- Spec: docs/superpowers/specs/2026-12-06-progres-per-ruas-design.md §6. Tabel `progres` (per paket) dibiarkan, tidak dipakai lagi.

ALTER TABLE ruas ADD COLUMN lat double precision, ADD COLUMN lon double precision;  -- titik perkiraan (situs lama)

ALTER TABLE paket_ruas ADD COLUMN kontraktor text;  -- NULL = ikut paket.kontraktor
ALTER TABLE paket_ruas ADD COLUMN urutan int;        -- urutan tampil dalam paket

CREATE TABLE rencana_ruas (
  id bigserial PRIMARY KEY,
  paket_id int NOT NULL,
  ruas_id int NOT NULL,
  periode date NOT NULL CHECK (extract(day FROM periode) = 1),
  rencana_fisik numeric(5,2) NOT NULL CHECK (rencana_fisik BETWEEN 0 AND 100),  -- kumulatif s.d. akhir bulan
  alasan text,
  sumber text NOT NULL DEFAULT 'aplikasi' CHECK (sumber IN ('aplikasi','impor_csv','impor_situs_lama')),
  dibuat_oleh int REFERENCES users(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (paket_id, ruas_id) REFERENCES paket_ruas(paket_id, ruas_id) ON DELETE CASCADE
);
CREATE INDEX rencana_ruas_kunci_idx ON rencana_ruas (paket_id, ruas_id, periode, dibuat_pada DESC);

CREATE TABLE realisasi_ruas (
  id bigserial PRIMARY KEY,
  paket_id int NOT NULL,
  ruas_id int NOT NULL,
  periode date NOT NULL CHECK (extract(day FROM periode) = 1),
  realisasi_fisik numeric(5,2) NOT NULL CHECK (realisasi_fisik BETWEEN 0 AND 100),  -- kumulatif
  catatan text,
  alasan_koreksi text,
  sumber text NOT NULL DEFAULT 'aplikasi' CHECK (sumber IN ('aplikasi','impor_situs_lama')),
  dibuat_oleh int REFERENCES users(id),
  dibuat_pada timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (paket_id, ruas_id) REFERENCES paket_ruas(paket_id, ruas_id) ON DELETE CASCADE
);
CREATE INDEX realisasi_ruas_kunci_idx ON realisasi_ruas (paket_id, ruas_id, periode, dibuat_pada DESC);

CREATE TABLE penugasan (
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  paket_id int NOT NULL REFERENCES paket(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, paket_id)
);

-- Peran baru: admin, pengawas, pemantau
ALTER TABLE users DROP CONSTRAINT users_role_check;
INSERT INTO penugasan (user_id, paket_id)
  SELECT u.id, p.id FROM users u CROSS JOIN paket p WHERE u.role = 'opd_jalan' AND p.jenis = 'jalan';
UPDATE users SET role = CASE role WHEN 'opd_jalan' THEN 'pengawas' WHEN 'admin' THEN 'admin' ELSE 'pemantau' END;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','pengawas','pemantau'));
