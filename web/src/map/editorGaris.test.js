import { describe, it, expect, vi } from 'vitest';
import { bagianBaru, bagianTanggung, dariGeometri, hapusTitik, keGeometri, keTampilan, kosong, pasangEditor, pindahTitik, sisipTitik, tambahTitik } from './editorGaris.js';
import { fiturUnggah, titikPerkiraan } from './geometriLayer.js';

describe('editorGaris (fungsi murni)', () => {
  it('menggambar garis titik demi titik; < 2 titik belum jadi geometri', () => {
    let s = kosong();
    expect(keGeometri(s)).toBeNull();
    s = tambahTitik(s, [119.1, -5.1]);
    expect(keGeometri(s)).toBeNull();
    s = tambahTitik(s, [119.2, -5.2]);
    expect(keGeometri(s)).toEqual({ type: 'LineString', coordinates: [[119.1, -5.1], [119.2, -5.2]] });
  });

  it('pindah, sisip, hapus titik tidak mengubah state lama (bisa diurungkan)', () => {
    const a = dariGeometri({ type: 'LineString', coordinates: [[0, 0], [2, 0]] });
    const b = sisipTitik(a, 0, 0, [1, 1]);
    expect(b.bagian[0]).toEqual([[0, 0], [1, 1], [2, 0]]);
    expect(a.bagian[0]).toEqual([[0, 0], [2, 0]]);
    expect(pindahTitik(b, 0, 1, [1, 2]).bagian[0][1]).toEqual([1, 2]);
    expect(hapusTitik(b, 0, 1).bagian[0]).toEqual([[0, 0], [2, 0]]);
  });

  it('bagian baru → MultiLineString; bagian 1 titik diabaikan saat simpan', () => {
    let s = dariGeometri({ type: 'LineString', coordinates: [[0, 0], [1, 0]] });
    expect(bagianBaru(kosong()).bagian).toHaveLength(1); // belum ada garis: tidak membuat bagian baru
    s = bagianBaru(s);
    s = tambahTitik(s, [5, 5]);
    expect(bagianTanggung(s)).toBe(1);
    expect(keGeometri(s).type).toBe('LineString');
    s = tambahTitik(s, [6, 5]);
    expect(keGeometri(s)).toEqual({ type: 'MultiLineString', coordinates: [[[0, 0], [1, 0]], [[5, 5], [6, 5]]] });
    const h = hapusTitik(hapusTitik(s, 1, 1), 1, 0);
    expect(h.bagian).toHaveLength(1);
    expect(h.aktif).toBe(0);
  });

  it('dariGeometri MultiLineString & tampilan (titik sudut, titik tengah, ujung aktif)', () => {
    const s = dariGeometri({ type: 'MultiLineString', coordinates: [[[0, 0], [2, 0]], [[3, 3], [5, 3], [5, 5]]] });
    expect(s.aktif).toBe(1);
    const t = keTampilan(s);
    expect(t.titik.features).toHaveLength(5);
    expect(t.tengah.features.map((f) => f.geometry.coordinates)).toEqual([[1, 0], [4, 3], [5, 4]]);
    expect(t.titik.features.filter((f) => f.properties.ujung).map((f) => f.geometry.coordinates)).toEqual([[5, 5]]);
  });
});

describe('pasangEditor (peta tiruan)', () => {
  function petaTiruan() {
    const h = {};
    const sumber = {};
    const lapisan = new Set();
    const m = {
      kanvas: { style: {} },
      getCanvas: () => m.kanvas,
      addSource: (id, o) => { sumber[id] = { data: o.data, setData(d) { this.data = d; } }; },
      getSource: (id) => sumber[id],
      removeSource: (id) => { delete sumber[id]; },
      addLayer: (l) => lapisan.add(l.id),
      getLayer: (id) => lapisan.has(id),
      removeLayer: (id) => lapisan.delete(id),
      on: (ev, a, b) => { const k = b ? `${ev}:${a}` : ev; (h[k] ??= []).push(b ?? a); },
      off: (ev, a, b) => { const k = b ? `${ev}:${a}` : ev; h[k] = (h[k] ?? []).filter((f) => f !== (b ?? a)); },
      fire: (k, e) => (h[k] ?? []).forEach((f) => f(e)),
      queryRenderedFeatures: () => [],
      dragPan: { disable: vi.fn(), enable: vi.fn() },
      doubleClickZoom: { isEnabled: () => true, disable: vi.fn(), enable: vi.fn() },
      sumber, lapisan, h,
    };
    return m;
  }

  it('klik peta menambah titik, lepas() membersihkan lapisan & event', () => {
    const m = petaTiruan();
    const onUbah = vi.fn();
    const ed = pasangEditor(m, kosong(), onUbah);
    expect(m.lapisan.has('edit-titik')).toBe(true);
    expect(m.doubleClickZoom.disable).toHaveBeenCalled();
    m.fire('click', { point: {}, lngLat: { lng: 119.4, lat: -5.1 } });
    m.fire('click', { point: {}, lngLat: { lng: 119.5, lat: -5.2 } });
    expect(onUbah).toHaveBeenCalledTimes(2);
    expect(keGeometri(onUbah.mock.calls[1][0]).coordinates).toEqual([[119.4, -5.1], [119.5, -5.2]]);
    expect(m.sumber['edit-garis'].data.features[0].geometry.type).toBe('LineString');
    ed.set(kosong(), { diam: true });
    expect(onUbah).toHaveBeenCalledTimes(2);
    ed.lepas();
    expect(m.lapisan.size).toBe(0);
    expect(Object.keys(m.sumber)).toHaveLength(0);
    expect(m.h.click).toHaveLength(0);
    expect(m.doubleClickZoom.enable).toHaveBeenCalled();
  });
});

describe('geometriLayer', () => {
  it('titik perkiraan hanya untuk ruas tanpa garis yang punya koordinat; unggahan ditandai dipasang', () => {
    const t = titikPerkiraan([
      { kode: 'A', jumlah_garis: 1, lat: -5, lon: 119 }, { kode: 'B', jumlah_garis: 0, lat: -5.1, lon: 119.1 }, { kode: 'C', jumlah_garis: 0, lat: null, lon: null }]);
    expect(t.features.map((f) => f.properties.KODE_RUAS)).toEqual(['B']);
    const u = fiturUnggah([{ no: 1, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }, { no: 2, geometry: null }], { 1: { kode: 'B' } });
    expect(u.features.map((f) => f.properties)).toEqual([{ no: 1, dipasang: true }, { no: 2, dipasang: false }]);
  });
});
