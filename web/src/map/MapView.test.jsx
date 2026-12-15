import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';

const dibuat = [];
vi.mock('maplibre-gl', () => {
  class Map {
    constructor(opsi) {
      this.opsi = opsi;
      this.touchZoomRotate = { disableRotation: vi.fn() };
      this.keyboard = { disableRotation: vi.fn() };
      dibuat.push(this);
    }
    addControl() {}
    on() {}
    remove() {}
    resize() {}
  }
  const Kontrol = class {};
  return { default: { Map, NavigationControl: Kontrol, ScaleControl: Kontrol } };
});
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));

const { default: MapView } = await import('./MapView.jsx');

describe('MapView', () => {
  it('peta 2D: tidak bisa dimiringkan (tilt) maupun diputar', () => {
    render(<MapView />);
    const m = dibuat.at(-1);
    expect(m.opsi).toMatchObject({ maxPitch: 0, pitchWithRotate: false, dragRotate: false, touchPitch: false });
    expect(m.touchZoomRotate.disableRotation).toHaveBeenCalled();
    expect(m.keyboard.disableRotation).toHaveBeenCalled();
  });
});
