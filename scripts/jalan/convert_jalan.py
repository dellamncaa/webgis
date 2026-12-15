"""Konversi road-preservation.json (situs lama) -> GeoJSON + CSV siap impor iDesktopX / PostGIS.

Keluaran:
  jalan_ruas.geojson            garis ruas (hanya ruas yang punya koordinat)
  jalan_spot_perbaikan.geojson  garis spot perbaikan
  jalan_ruas_semua.csv          84 ruas tanpa geometri (tabel atribut lengkap)
Kode ruas SEMENTARA: MYC-P<paket>-<no> (situs lama tidak punya kode ruas resmi).
"""
import csv
import json
import re
import sys
from pathlib import Path

src = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
data = json.loads(src.read_text(encoding="utf-8"))

KAB = {  # samakan dengan tabel kab_kota (001_init.sql)
    "Makassar": "Kota Makassar", "Palopo": "Kota Palopo", "Parepare": "Kota Parepare",
    "Sidrap": "Sidenreng Rappang", "Pangkep": "Pangkajene dan Kepulauan", "Selayar": "Kepulauan Selayar",
}


def num(v):
    if v is None or v == "" or v == "-":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).replace("%", "").replace("km", "").strip().replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


def rapikan_nama(s):
    s = re.sub(r"Bts,\s*", "Bts. ", s)       # "Bts, Gowa" -> "Bts. Gowa"
    s = re.sub(r"\s*[–—]\s*", " - ", s)       # samakan tanda pisah
    return re.sub(r"\s+", " ", s).strip()


crs = {"type": "name", "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}}
ruas_f, spot_f, rows = [], [], []
for pk in data["paketList"]:
    for r in pk["ruasJalan"]:
        no = str(r["no"]).replace(".", "")
        kode = f"MYC-P{pk['id']}-{int(re.sub(r'\D', '', no)):02d}{re.sub(r'\d', '', no)}"
        real, ren = num(r.get("realisasi")), num(r.get("rencana"))
        props = {
            "KODE_RUAS": kode,
            "NAMA_RUAS": rapikan_nama(r["nama"]),
            "PAKET": int(pk["id"]),
            "KAB_KOTA": KAB.get(r["kabupaten"], r["kabupaten"]),
            "PANJANG_KM": num(r.get("panjang")),
            "REALISASI": real,
            "RENCANA": ren,
            "DEVIASI": round(real - ren, 2) if real is not None and ren is not None else None,
            "ADA_GEOM": bool(r.get("coordinates")),
            "FOTO_SBLM": r.get("fotoSebelum") or "",
            "FOTO_SSDH": r.get("fotoSesudah") or "",
        }
        rows.append({**props, "NAMA_ASLI": r["nama"], "KAB_ASLI": r["kabupaten"],
                     "LAT": r.get("lat"), "LNG": r.get("lng")})
        if r.get("coordinates"):
            ruas_f.append({"type": "Feature", "properties": props,
                           "geometry": {"type": "LineString", "coordinates": r["coordinates"]}})
        for i, s in enumerate(r.get("spotPerbaikan") or [], 1):
            if s.get("coordinates"):
                spot_f.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": s["coordinates"]},
                               "properties": {"KODE_RUAS": kode, "KODE_SPOT": f"{kode}-S{i}",
                                              "KETERANGAN": s.get("keterangan", ""),
                                              "PANJANG_M": num(str(s.get("panjangSpot", "")).replace("Meter", "")),
                                              "KONTRAKTOR": s.get("kontraktor", ""),
                                              "TARGET": s.get("targetSelesai", ""),
                                              "ANGGARAN": s.get("anggaran", "")}})

for name, feats in (("jalan_ruas", ruas_f), ("jalan_spot_perbaikan", spot_f)):
    (out / f"{name}.geojson").write_text(json.dumps(
        {"type": "FeatureCollection", "name": name, "crs": crs, "features": feats}, ensure_ascii=False), encoding="utf-8")
with open(out / "jalan_ruas_semua.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)

print(f"ruas: {len(rows)} total, {len(ruas_f)} bergeometri; spot: {len(spot_f)}")
anomali = [(x["KODE_RUAS"], x["REALISASI"]) for x in rows if x["REALISASI"] and x["REALISASI"] > 100]
print("realisasi > 100%:", anomali)
print("kab unik:", sorted({x["KAB_KOTA"] for x in rows}))
