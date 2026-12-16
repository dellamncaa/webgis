import { describe, it, expect } from 'vitest';
import { boundsOf } from './ruasLayer.js';

const fc = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { KODE_RUAS: 'C-001', NAMA_RUAS: 'Maros – Pangkajene', KODE_KAB: '7308' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
    { type: 'Feature', properties: { KODE_RUAS: 'C-021', NAMA_RUAS: 'Palopo – Belopa', KODE_KAB: '7373' }, geometry: { type: 'LineString', coordinates: [[1, 1], [2, 2]] } },
  ],
};

describe('boundsOf', () => {
  it('menangani LineString & MultiLineString (data iServer bisa multi-part)', () => {
    const multi = { type: 'FeatureCollection', features: [
      ...fc.features,
      { type: 'Feature', properties: { KODE_RUAS: 'M' }, geometry: { type: 'MultiLineString', coordinates: [[[5, -1], [6, 0]], [[-3, 4], [0, 0]]] } },
    ] };
    expect(boundsOf(multi)).toEqual([[-3, -1], [6, 4]]);
    expect(boundsOf(multi, (f) => f.properties.KODE_RUAS === 'C-001')).toEqual([[0, 0], [1, 1]]);
    expect(boundsOf(multi, () => false)).toBeNull();
  });
});

// ── Task 10: garis + titik perkiraan dari daftar ruas (spec 2026-12-06 §8.2) ──
import { susunFitur } from './ruasLayer.js';

describe('susunFitur', () => {
  const geo = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { KODE_RUAS: 'A' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
    { type: 'Feature', properties: { KODE_RUAS: 'B' }, geometry: { type: 'LineString', coordinates: [[2, 2], [3, 3]] } },
  ] };
  const ruas = [
    { kode: 'A', nama: 'Ruas A', status: 'kritis', ada_garis: true, lat: null, lon: null },
    { kode: 'B', nama: 'Ruas B', status: 'sesuai', ada_garis: true, lat: null, lon: null },
    { kode: 'C', nama: 'Ruas C', status: 'terlambat', ada_garis: false, lat: -5.3, lon: 119.4 },
    { kode: 'D', nama: 'Ruas D', status: 'belum_mulai', ada_garis: false, lat: null, lon: null },
  ];
  it('ruas bergaris → garis; tanpa garis tapi berkoordinat → titik; di luar `tampil` tidak muncul', () => {
    const { garis, titik } = susunFitur(geo, ruas, new Set(['A', 'C', 'D']));
    expect(garis.features.map((f) => f.properties)).toEqual([{ KODE_RUAS: 'A', nama: 'Ruas A', status: 'kritis', modul: 'jalan' }]);
    expect(titik.features).toEqual([{ type: 'Feature', properties: { KODE_RUAS: 'C', nama: 'Ruas C', status: 'terlambat', modul: 'jalan' },
      geometry: { type: 'Point', coordinates: [119.4, -5.3] } }]);
  });
  it('saluran irigasi membawa modul "irigasi" (digambar putus-putus di peta)', () => {
    const g = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { KODE_RUAS: 'DI-1-P01', MODUL: 'irigasi' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }] };
    const { garis } = susunFitur(g, [{ kode: 'DI-1-P01', nama: 'Saluran Induk', status: 'dikerjakan', jenis: 'irigasi', ada_garis: true }], new Set(['DI-1-P01']));
    expect(garis.features[0].properties.modul).toBe('irigasi');
  });
  it('geo belum dimuat → garis kosong, titik tetap', () => {
    const { garis, titik } = susunFitur(null, ruas, new Set(['A', 'C']));
    expect(garis.features).toEqual([]);
    expect(titik.features).toHaveLength(1);
  });
});

describe('boundsOf dengan titik', () => {
  it('mencakup Point', () => {
    const fc = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [119.4, -5.3] } },
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[119, -5], [119.2, -5.1]] } },
    ] };
    expect(boundsOf(fc)).toEqual([[119, -5.3], [119.4, -5]]);
  });
});

import { saringLapis } from './ruasLayer.js';

describe('saringLapis (legenda: garis & titik terpisah)', () => {
  const f = (kode, modul, geom) => ({ type: 'Feature', properties: { KODE_RUAS: kode, modul }, geometry: geom });
  const L = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
  const P = { type: 'Point', coordinates: [0, 0] };
  const data = {
    garis: { type: 'FeatureCollection', features: [f('J1', 'jalan', L), f('S1', 'irigasi', L)] },
    titik: { type: 'FeatureCollection', features: [f('J2', 'jalan', P), f('S2', 'irigasi', P)] },
  };
  const kode = (fc) => fc.features.map((x) => x.properties.KODE_RUAS);
  it('mematikan garis irigasi tidak menyembunyikan titik irigasi', () => {
    const r = saringLapis(data, { irigasi: false });
    expect(kode(r.garis)).toEqual(['J1']);
    expect(kode(r.titik)).toEqual(['J2', 'S2']);
  });
  it('mematikan titik jalan tidak menyembunyikan garis jalan', () => {
    const r = saringLapis(data, { titik_jalan: false });
    expect(kode(r.garis)).toEqual(['J1', 'S1']);
    expect(kode(r.titik)).toEqual(['S2']);
  });
  it('yang sedang dipilih tetap tampil', () => {
    const r = saringLapis(data, { jalan: false, titik_irigasi: false }, 'J1');
    expect(kode(r.garis)).toEqual(['J1', 'S1']);
    expect(kode(r.titik)).toEqual(['J2']);
  });
});

import { addRuasLayer, WARNA_HOVER } from './ruasLayer.js';

describe('hover garis (2026-12-15)', () => {
  function petaPalsu() {
    const layer = []; const h = {}; const state = [];
    return {
      layer, state, h,
      addSource() {}, addLayer(l) { layer.push(l); }, getLayer() { return undefined; },
      on(ev, id, fn) { h[`${ev}:${id}`] = fn; },
      getCanvas: () => ({ style: {} }),
      setFeatureState(f, s) { state.push([f.id, s.hover]); },
    };
  }
  it('sorotan hover garis & titik berwarna pejal (tidak menumpuk) dan tidak digambar ulang selama kursor di objek yang sama', () => {
    const m = petaPalsu();
    addRuasLayer(m);
    const hover = m.layer.find((l) => l.id === 'ruas-hover');
    expect(hover.paint['line-color']).toBe(WARNA_HOVER);
    expect(hover.paint['line-opacity']).toEqual(['case', ['boolean', ['feature-state', 'hover'], false], 1, 0]);
    const gerak = (id) => m.h['mousemove:ruas-klik']({ features: [{ source: 'ruas', id }] });
    gerak('A'); gerak('A'); gerak('A');
    expect(m.state).toEqual([['A', true]]);
    gerak('B');
    expect(m.state).toEqual([['A', true], ['A', false], ['B', true]]);
    m.h['mouseleave:ruas-klik']();
    expect(m.state.at(-1)).toEqual(['B', false]);
    const titik = m.layer.find((l) => l.id === 'ruas-titik-hover');
    expect(titik.paint['circle-color']).toBe(WARNA_HOVER);
    expect(m.layer.findIndex((l) => l.id === 'ruas-titik-hover')).toBeLessThan(m.layer.findIndex((l) => l.id === 'ruas-titik-cincin'));
    m.h['mousemove:ruas-titik']({ features: [{ source: 'ruas-titik', id: 'C' }] });
    expect(m.state.at(-1)).toEqual(['C', true]);
  });
});

describe('sorotBaru & denyutBaru (kabar seketika 2026-12-16)', () => {
  const petaPalsu = () => {
    const m = { filter: {}, paint: {}, getLayer: (id) => ['ruas-baru', 'ruas-titik-baru'].includes(id),
      setFilter(id, f) { m.filter[id] = f; }, setPaintProperty(id, k, v) { m.paint[`${id}.${k}`] = v; } };
    return m;
  };
  it('menyaring kilau ke kode yang baru berubah; kosong = tidak ada', async () => {
    const { sorotBaru } = await import('./ruasLayer.js');
    const m = petaPalsu();
    sorotBaru(m, ['A', 'B']);
    expect(m.filter['ruas-baru']).toEqual(['in', ['get', 'KODE_RUAS'], ['literal', ['A', 'B']]]);
    expect(m.filter['ruas-titik-baru']).toEqual(m.filter['ruas-baru']);
    sorotBaru(m, []);
    expect(m.filter['ruas-baru']).toEqual(['==', ['get', 'KODE_RUAS'], '']);
  });
  it('denyut = warna pejal ungu muda → ungu (tanpa transparansi, supaya tidak berbercak di tikungan)', async () => {
    const { denyutBaru, WARNA_BARU_MUDA, WARNA_BARU_TUA, campurWarna } = await import('./ruasLayer.js');
    const m = petaPalsu();
    denyutBaru(m, 0);
    expect(m.paint['ruas-baru.line-color']).toBe(WARNA_BARU_MUDA.toLowerCase());
    denyutBaru(m, 1);
    expect(m.paint['ruas-titik-baru.circle-color']).toBe(WARNA_BARU_TUA.toLowerCase());
    expect(campurWarna('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(Object.keys(m.paint).some((k) => k.includes('opacity'))).toBe(false);
  });
});
