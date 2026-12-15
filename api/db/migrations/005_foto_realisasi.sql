-- 005: foto dokumentasi realisasi (2026-12-09). Foto disimpan langsung di database (bytea), menempel pada satu isian realisasi.
-- Isian realisasi tidak pernah diubah (koreksi = baris baru), jadi foto ikut riwayat isian masing-masing.
CREATE TABLE foto_realisasi (
  id bigserial PRIMARY KEY,
  realisasi_id bigint NOT NULL REFERENCES realisasi_ruas(id) ON DELETE CASCADE,
  urutan smallint NOT NULL DEFAULT 1,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  ukuran int NOT NULL CHECK (ukuran > 0),
  data bytea NOT NULL,
  dibuat_pada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX foto_realisasi_realisasi_idx ON foto_realisasi (realisasi_id, urutan);
