"""Generator data CONTOH rehabilitasi daerah irigasi (DI) Sulsel.

Masukan : osm.json  -> {id_di: [elemen OSM (t, tags, g, p)]} hasil Overpass
Keluaran: irrigation-rehabilitation.json (struktur mirip road-preservation.json)
          irigasi_areal.geojson, irigasi_saluran.geojson,
          irigasi_bangunan.geojson, irigasi_spot_perbaikan.geojson

Geometri saluran & bendung: OpenStreetMap (ODbL). Semua atribut progres,
luas, kontraktor, anggaran = DATA CONTOH (karangan, ber-seed agar bisa diulang).
"""
import json
import warnings
warnings.filterwarnings('ignore', category=DeprecationWarning)
import random
import sys
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import LineString, Point, mapping, shape
from shapely.ops import linemerge, substring, transform, unary_union

SEED = 20261204
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else ".")
def _dec(a):
    out, x, y = [], 0, 0
    for i in range(0, len(a), 2):
        x += a[i]
        y += a[i + 1]
        out.append([x / 1e5, y / 1e5])
    return out


# osm_sel.json: [{id, moved (meter|false), L:[[c|d, nama, delta-int]], B:[[nama, delta-int]]}]
_SEL = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else "osm_sel.json").read_text())
OSM, MOVED = {}, {}
for _r in _SEL:
    els = [{"t": "way", "tags": {"waterway": "canal" if k == "c" else "ditch", "name": n}, "g": _dec(g)}
           for k, n, g in _r["L"]]
    els += [{"t": "node", "tags": {"waterway": "weir", "name": n}, "p": _dec(g)[0]} for n, g in _r["B"]]
    OSM[str(_r["id"])] = els
    MOVED[_r["id"]] = _r["moved"]

to_utm = Transformer.from_crs(4326, 32750, always_xy=True).transform
to_wgs = Transformer.from_crs(32750, 4326, always_xy=True).transform

KAB_KODE = {
    "Bulukumba": "7302", "Sinjai": "7307", "Bone": "7311", "Soppeng": "7312",
    "Wajo": "7313", "Sidenreng Rappang": "7314", "Enrekang": "7316", "Luwu": "7317",
    "Luwu Utara": "7322", "Luwu Timur": "7325", "Toraja Utara": "7326",
}

# sumberNama: berita = nama DI muncul di berita Pemprov/BPK; jica = studi JICA;
#             karangan = nama diambil dari nama kecamatan (bukan nama DI resmi).
# lokasi: osm = titik dari OpenStreetMap; perkiraan = titik dipilih manual.
PAKET = [
    {
        "id": "1", "namaPaket": "Paket 1 - Rehabilitasi Daerah Irigasi",
        "nilaiKontrak": 150_000_000_000, "kontraktor": "PT. Tirta Persada Nusantara (CONTOH)",
        "catatanPaket": "Isi & nilai paket 1 ASUMSI (tidak ditemukan di berita).",
        "rencanaBasis": 24, "di": [
            (1, "DI Bayang-bayang", "Bulukumba", "jica", "perkiraan"),
            (2, "DI Bontomanai", "Bulukumba", "jica", "osm"),
            (3, "DI Bongki-bongki", "Sinjai", "berita", "osm"),
            (4, "DI Aparang", "Sinjai", "berita", "perkiraan"),
        ],
    },
    {
        "id": "2", "namaPaket": "Paket 2 - Rehabilitasi Daerah Irigasi",
        "nilaiKontrak": 268_900_000_000, "kontraktor": "PT. Mitra Pengairan Sulsel - KSO (CONTOH)",
        "catatanPaket": "Wilayah & nilai paket sesuai berita (Bone, Soppeng, Wajo; Rp268,9 M).",
        "rencanaBasis": 30, "di": [
            (5, "DI Bengo", "Bone", "berita", "osm"),
            (6, "DI Coppobulu", "Bone", "berita", "perkiraan"),
            (7, "DI Jaling", "Bone", "berita", "osm"),
            (8, "DI Leworeng", "Soppeng", "berita", "osm"),
            (9, "DI Salobunne", "Soppeng", "berita", "perkiraan"),
            (10, "DI Cilellang", "Wajo", "berita", "perkiraan"),
        ],
    },
    {
        "id": "3", "namaPaket": "Paket 3 - Rehabilitasi Daerah Irigasi",
        "nilaiKontrak": 89_800_000_000, "kontraktor": "PT. Saluran Emas Konstruksi (CONTOH)",
        "catatanPaket": "Nilai paket sesuai berita (Rp89,8 M); isi DI Sidrap = dugaan.",
        "rencanaBasis": 34, "di": [
            (11, "DI Alakarajae", "Sidenreng Rappang", "berita", "osm"),
            (12, "DI Bilokka", "Sidenreng Rappang", "berita", "osm"),
            (13, "DI Bulutimorang", "Sidenreng Rappang", "jica", "perkiraan"),
        ],
    },
    {
        "id": "4", "namaPaket": "Paket 4 - Rehabilitasi Daerah Irigasi",
        "nilaiKontrak": 120_000_000_000, "kontraktor": "PT. Bumi Air Lestari (CONTOH)",
        "catatanPaket": "Wilayah, jumlah DI (8) & nilai sesuai berita; hanya DI Balombong (Rp24,6 M) yang namanya diketahui.",
        "rencanaBasis": 12, "di": [
            (14, "DI Balombong", "Toraja Utara", "berita", "perkiraan"),
            (15, "DI Padang Sappa", "Luwu", "jica", "perkiraan"),
            (16, "DI Maiwa", "Enrekang", "karangan", "perkiraan"),
            (17, "DI Bajo", "Luwu", "karangan", "perkiraan"),
            (18, "DI Sabbang", "Luwu Utara", "karangan", "perkiraan"),
            (19, "DI Bone-Bone", "Luwu Utara", "karangan", "perkiraan"),
            (20, "DI Mangkutana", "Luwu Timur", "karangan", "perkiraan"),
            (21, "DI Burau", "Luwu Timur", "karangan", "perkiraan"),
        ],
    },
]
ANCHOR = {1: (-5.43, 120.14), 2: (-5.4607, 120.2177), 3: (-5.3123, 120.0766), 4: (-5.15, 120.22),
          5: (-4.6057, 120.0467), 6: (-4.88, 120.12), 7: (-4.4456, 120.2596), 8: (-4.2426, 119.909),
          9: (-4.47, 119.95), 10: (-3.95, 120.05), 11: (-3.9073, 119.7392), 12: (-4.0718, 119.7938),
          13: (-3.95, 119.9), 14: (-2.88, 119.88), 15: (-3.21, 120.27), 16: (-3.62, 119.9),
          17: (-3.48, 120.08), 18: (-2.65, 120.27), 19: (-2.63, 120.57), 20: (-2.47, 120.78),
          21: (-2.73, 120.97)}
FIXED_ANGGARAN = {14: 24_600_000_000}  # berita: DI Balombong Rp24,6 M
FIXED_LUAS = {14: 800}  # berita: DI Balombong mengairi ±800 ha sawah
SPOT_KET = ["Perbaikan lining saluran (pasangan batu retak)", "Normalisasi & pengerukan sedimen",
            "Rehabilitasi pintu air & bangunan bagi", "Perkuatan tanggul saluran longsor",
            "Penggantian gorong-gorong / talang"]
TARGET = ["Juni 2027", "Agustus 2027", "Oktober 2027", "Desember 2027"]


def rp(n):
    return f"Rp {n / 1e9:.1f} Miliar".replace(".", ",")


def km_str(m):
    return f"{m / 1000:.2f} km".replace(".", ",")


def coords(geom_wgs, nd=7):
    return [[round(x, nd), round(y, nd)] for x, y in geom_wgs.coords]


def pick_network(elems, anchor_utm, rng):
    """Pilih saluran OSM: komponen terpanjang = primer, sisanya sekunder dekat primer."""
    lines = []
    for e in elems:
        if e["t"] == "way" and e.get("g") and (e["tags"] or {}).get("waterway") in ("canal", "ditch"):
            if len(e["g"]) >= 2:
                ln = transform(to_utm, LineString(e["g"]))
                if ln.length > 80:
                    lines.append((ln, e["tags"]))
    if not lines:
        return None, []
    u = unary_union([l for l, _ in lines])
    merged = linemerge(u) if u.geom_type == "MultiLineString" else u
    parts = list(merged.geoms) if merged.geom_type == "MultiLineString" else [merged]
    parts = [p for p in parts if p.length > 150]
    if not parts:
        return None, []
    # primer: terpanjang, dengan sedikit bobot kedekatan ke titik DI
    parts.sort(key=lambda p: p.length - 0.3 * p.distance(anchor_utm), reverse=True)
    primer = parts[0]
    sek = [p for p in parts[1:] if p.distance(primer) < 4000]
    sek.sort(key=lambda p: p.length, reverse=True)
    return primer, sek[: rng.randint(4, 9)]


def main():
    rng = random.Random(SEED)
    out_json = {
        "keterangan": "DATA CONTOH - progres rehabilitasi daerah irigasi MYP Sulsel 2025-2027. "
                      "Bukan data resmi. Geometri saluran & bendung dari OpenStreetMap (ODbL); "
                      "areal DI, bangunan turunan, progres, luas, kontraktor & anggaran = karangan.",
        "sumberGeometri": "© OpenStreetMap contributors (ODbL)",
        "dibuat": "2026-12-04", "periodeProgres": "2026-11",
        "paketList": [],
    }
    fc = {k: [] for k in ("areal", "saluran", "bangunan", "spot")}
    laporan = []

    for pk in PAKET:
        dis = []
        luas_list = {d[0]: FIXED_LUAS.get(d[0], rng.randint(1050, 2950)) for d in pk["di"]}
        sisa = pk["nilaiKontrak"] - sum(FIXED_ANGGARAN.get(i, 0) for i in luas_list)
        luas_bebas = sum(v for i, v in luas_list.items() if i not in FIXED_ANGGARAN)
        for no, (id_, nama, kab, sumber_nama, sumber_lok) in enumerate(pk["di"], 1):
            lat, lng = ANCHOR[id_]
            a_utm = transform(to_utm, Point(lng, lat))
            elems = OSM.get(str(id_), [])
            primer, sek = pick_network(elems, a_utm, rng)
            geom_src = "osm"
            if primer is None:
                geom_src = "tidak-ada"  # tidak ada saluran OSM di sekitar titik
            kode = f"DI-{KAB_KODE[kab]}-{id_:03d}"
            luas = luas_list[id_]
            anggaran = FIXED_ANGGARAN.get(id_) or round(sisa * luas / luas_bebas, -8)
            rencana = max(0.0, min(100.0, round(pk["rencanaBasis"] + rng.uniform(-9, 9), 2)))
            realisasi = max(0.0, min(100.0, round(rencana + rng.gauss(0, 7), 2)))
            dev = realisasi - rencana
            props = {"KODE_DI": kode, "NAMA_DI": nama, "KAB_KOTA": kab, "PAKET": pk["id"]}

            saluran_out, bangunan_out, spot_out = [], [], []
            total_len = 0.0
            if primer is not None:
                sal_all = [("primer", primer)] + [("sekunder", s) for s in sek]
                for j, (jenis, g) in enumerate(sal_all, 1):
                    nm = f"Saluran Induk {nama[3:]}" if jenis == "primer" else f"Saluran Sekunder {nama[3:]} {j - 1}"
                    kode_sal = f"{kode}-{'P' if jenis == 'primer' else 'S'}{j:02d}"
                    gw = transform(to_wgs, g.simplify(3))
                    total_len += g.length
                    saluran_out.append({"kode": kode_sal, "jenis": jenis, "nama": nm,
                                        "panjang": km_str(g.length), "coordinates": coords(gw)})
                    fc["saluran"].append({"type": "Feature", "geometry": mapping(gw), "properties": {
                        **props, "KODE_SAL": kode_sal, "JENIS": jenis, "NAMA_SAL": nm,
                        "PANJANG_M": round(g.length, 1), "SUMBER_GEO": "OSM"}})
                # bendung: weir/dam OSM terdekat (<3 km dari primer), kalau tidak ada -> ujung primer (turunan)
                weirs = []
                for e in elems:
                    tg = e.get("tags") or {}
                    if tg.get("waterway") in ("weir", "dam") or tg.get("man_made") == "dam":
                        pt = e.get("p") or (e["g"][0] if e.get("g") else None)
                        if pt:
                            pu = transform(to_utm, Point(pt))
                            if pu.distance(primer) < 3000:
                                weirs.append((pu.distance(primer), pu, tg.get("name")))
                weirs.sort(key=lambda w: w[0])
                if weirs:
                    bpt, bsrc, bnm = weirs[0][1], "OSM", weirs[0][2]
                else:
                    bpt, bsrc, bnm = Point(primer.coords[0]), "turunan", None
                bangunan = [("bendung", bnm or f"Bendung {nama[3:]}", bpt, bsrc)]
                for k, s in enumerate(sek, 1):  # bangunan bagi di titik sekunder terdekat ke primer
                    d0 = Point(s.coords[0]).distance(primer)
                    d1 = Point(s.coords[-1]).distance(primer)
                    sp = Point(s.coords[0] if d0 <= d1 else s.coords[-1])
                    bangunan.append(("bangunan bagi", f"B.{nama[3:6].upper()}.{k}",
                                     primer.interpolate(primer.project(sp)), "turunan"))
                for jenis, nm, p, src in bangunan:
                    pw = transform(to_wgs, p)
                    bangunan_out.append({"jenis": jenis, "nama": nm, "lng": round(pw.x, 7), "lat": round(pw.y, 7), "sumber": src})
                    fc["bangunan"].append({"type": "Feature", "geometry": mapping(Point(round(pw.x, 7), round(pw.y, 7))),
                                           "properties": {**props, "JENIS": jenis, "NAMA_BGN": nm, "SUMBER_GEO": src}})
                # areal DI: sebaran saluran di-buffer & dihaluskan
                net = unary_union([g for _, g in sal_all])
                areal = net.buffer(1800).buffer(-800).simplify(40)
                if areal.geom_type == "MultiPolygon":
                    areal = max(areal.geoms, key=lambda x: x.area)
                aw = transform(to_wgs, areal)
                fc["areal"].append({"type": "Feature", "geometry": json.loads(json.dumps(mapping(aw))),
                                    "properties": {**props, "LUAS_HA": luas, "LUAS_PETA_HA": round(areal.area / 1e4, 1),
                                                   "REALISASI": realisasi, "RENCANA": rencana,
                                                   "DEVIASI": round(dev, 2), "ANGGARAN": anggaran,
                                                   "SUMBER_GEO": "turunan dari saluran OSM"}})
                # spot perbaikan: 1-3 potongan saluran 150-900 m
                for k in range(rng.randint(1, 3)):
                    _, g = rng.choice(sal_all)
                    L = min(g.length * 0.6, rng.uniform(150, 900))
                    s0 = rng.uniform(0, max(0.0, g.length - L))
                    seg = substring(g, s0, s0 + L)
                    sw = transform(to_wgs, seg)
                    spot = {"keterangan": rng.choice(SPOT_KET), "panjangSpot": f"{round(L / 10) * 10} Meter",
                            "kontraktor": pk["kontraktor"], "targetSelesai": rng.choice(TARGET),
                            "anggaran": rp(anggaran * rng.uniform(0.04, 0.15)), "coordinates": coords(sw)}
                    spot_out.append(spot)
                    fc["spot"].append({"type": "Feature", "geometry": mapping(sw), "properties": {
                        **props, "KETERANGAN": spot["keterangan"], "PANJANG_M": round(L, 1),
                        "KONTRAKTOR": spot["kontraktor"], "TARGET": spot["targetSelesai"], "ANGGARAN": spot["anggaran"]}})
                c = transform(to_wgs, areal.centroid)
                lat, lng = round(c.y, 6), round(c.x, 6)

            dis.append({
                "no": str(no), "kodeDI": kode, "nama": nama, "kabupaten": kab,
                "luasHa": luas, "panjangSaluran": km_str(total_len) if total_len else "-",
                "realisasi": realisasi, "rencana": rencana, "deviasi": f"{dev:+.2f}%",
                "anggaran": rp(anggaran), "lat": lat, "lng": lng,
                "sumberNama": sumber_nama,
                "sumberLokasi": (f"digeser {MOVED[id_] / 1000:.1f} km ke jaringan saluran OSM terdekat"
                                 if MOVED.get(id_) else sumber_lok),
                "sumberGeometri": geom_src,
                "fotoSebelum": "", "fotoSesudah": "",
                "saluran": saluran_out, "bangunan": bangunan_out, "spotPerbaikan": spot_out,
            })
            laporan.append((kode, nama, geom_src, len(saluran_out), round(total_len / 1000, 2)))
        out_json["paketList"].append({"id": pk["id"], "namaPaket": pk["namaPaket"],
                                      "kontraktor": pk["kontraktor"], "nilaiKontrak": pk["nilaiKontrak"],
                                      "catatan": pk["catatanPaket"], "daerahIrigasi": dis})

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "irrigation-rehabilitation.json").write_text(json.dumps(out_json, ensure_ascii=False, indent=2))
    meta = {"name": None, "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}}}
    for key, fname in (("areal", "irigasi_areal"), ("saluran", "irigasi_saluran"),
                       ("bangunan", "irigasi_bangunan"), ("spot", "irigasi_spot_perbaikan")):
        gj = {"type": "FeatureCollection", "name": fname, "crs": meta["crs"], "features": fc[key]}
        (OUT / f"{fname}.geojson").write_text(json.dumps(gj, ensure_ascii=False))
    for r in laporan:
        print(*r, sep="\t")
    print({k: len(v) for k, v in fc.items()})


if __name__ == "__main__":
    main()
