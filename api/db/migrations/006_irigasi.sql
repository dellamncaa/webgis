-- 006 (2026-12-14): irigasi sama persis dengan jalan.
-- Paket Daerah Irigasi = paket (jenis 'irigasi'), saluran = ruas (jenis 'irigasi'). Spec docs/superpowers/specs/2026-12-14-irigasi-sama-jalan-design.md
-- Rencana, realisasi, foto, penugasan memakai tabel yang sama dengan jalan (tidak berubah).

ALTER TABLE ruas ADD COLUMN jenis text NOT NULL DEFAULT 'jalan' CHECK (jenis IN ('jalan','irigasi'));
ALTER TABLE ruas ADD COLUMN kelas text;   -- irigasi: primer / sekunder (atribut `jenis` di line_irigasi)
CREATE INDEX ruas_jenis_idx ON ruas (jenis);

ALTER TABLE paket ADD COLUMN kode_di text;  -- irigasi: daerah irigasi asal paket (atribut kode_di / nama_di garis & titik)
ALTER TABLE paket ADD COLUMN nama_di text;

-- Pengaman: ruas/saluran hanya boleh masuk paket dengan jenis yang sama.
CREATE FUNCTION cek_jenis_paket_ruas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT jenis FROM ruas WHERE id = NEW.ruas_id) IS DISTINCT FROM (SELECT jenis FROM paket WHERE id = NEW.paket_id) THEN
    RAISE EXCEPTION 'Jenis ruas/saluran (%) tidak sama dengan jenis paket (%)',
      (SELECT jenis FROM ruas WHERE id = NEW.ruas_id), (SELECT jenis FROM paket WHERE id = NEW.paket_id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER paket_ruas_jenis_sama BEFORE INSERT OR UPDATE ON paket_ruas
  FOR EACH ROW EXECUTE FUNCTION cek_jenis_paket_ruas();
