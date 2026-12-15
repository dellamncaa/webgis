import { describe, it, expect } from 'vitest';
import { BASEMAP } from './basemap.js';

describe('peta dasar', () => {
  it('hanya OpenStreetMap, tanpa pilihan lain', () => {
    expect(Object.keys(BASEMAP.sources)).toEqual(['osm']);
    expect(BASEMAP.layers.filter((l) => l.type === 'raster').map((l) => l.id)).toEqual(['osm']);
  });
});
