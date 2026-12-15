import { describe, it, expect } from 'vitest';
import { istilah, urlApi, urlGeo } from './modul.jsx';

describe('modul (2026-12-14: irigasi sama dengan jalan)', () => {
  it('istilah: saluran = ruas, Paket Daerah Irigasi = paket', () => {
    expect(istilah('jalan').Satuan).toBe('Ruas');
    expect(istilah('irigasi').Satuan).toBe('Saluran');
    expect(istilah('irigasi').Paket).toBe('Paket Daerah Irigasi');
    expect(istilah('semua').satuan).toBe('ruas/saluran');
    expect(istilah(undefined).satuan).toBe('ruas');
  });
  it('alamat API & garis per modul', () => {
    expect(urlApi('jalan')).toBe('/api/jalan');
    expect(urlApi('irigasi')).toBe('/api/irigasi');
    expect(urlApi('semua')).toBe('/api/semua');
    expect(urlGeo('jalan')).toBe('/api/geo/ruas');
    expect(urlGeo('irigasi')).toBe('/api/geo/irigasi');
    expect(urlGeo('semua')).toBe('/api/geo/semua');
  });
  it('istilah tidak pernah menyingkat daerah irigasi menjadi "DI"', () => {
    for (const m of ['jalan', 'irigasi', 'semua']) {
      for (const v of Object.values(istilah(m))) expect(v).not.toMatch(/\bDI\b/);
    }
  });
});
