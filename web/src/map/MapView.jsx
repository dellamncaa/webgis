import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createLogoControl } from './logoControl.js';
import { BASEMAP } from './basemap.js';

export const SULSEL_CENTER = [120.0, -4.0];

/** Opsi peta 2D (dipakai juga oleh test): tanpa kemiringan & tanpa putar. */
export const OPSI_2D = { maxPitch: 0, pitchWithRotate: false, dragRotate: false, touchPitch: false };

/**
 * Peta MapLibre + iClient. Dibuat SEKALI saat komponen dipasang dan dihapus saat dilepas.
 * Komponen lain mengubah isi peta lewat objek `map` yang diberikan `onReady`.
 */
export default function MapView({ onReady, className = '' }) {
  const container = useRef(null);
  const onReadyRef = useRef(onReady);
  const [error, setError] = useState('');
  onReadyRef.current = onReady;

  useEffect(() => {
    let map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: BASEMAP,
        center: SULSEL_CENTER,
        zoom: 6.5,
        attributionControl: { compact: true },
        // Data 2D (2026-12-15): peta dikunci datar & menghadap utara — tidak bisa dimiringkan (tilt) maupun diputar,
        // baik lewat klik kanan + geser, Ctrl + geser, dua jari di HP, maupun keyboard.
        ...OPSI_2D,
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
    } catch (e) {
      setError('Peta tidak bisa ditampilkan di browser ini (WebGL tidak tersedia).');
      return undefined;
    }
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false, showCompass: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(createLogoControl(), 'bottom-right');
    map.on('load', () => onReadyRef.current?.(map));
    // Ukuran kontainer bisa berubah tanpa jendela berubah (mis. panel detail dibuka) → sesuaikan kanvas peta.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.resize()) : null;
    ro?.observe(container.current);
    return () => { ro?.disconnect(); map.remove(); };
  }, []);

  return (
    <div className={`relative ${className}`}>
      {/* style inline: CSS MapLibre (.maplibregl-map {position: relative}) menimpa class Tailwind */}
      <div ref={container} style={{ position: "absolute", inset: 0 }} />
      {error && <p className="absolute inset-0 grid place-items-center bg-kapur p-6 text-center">{error}</p>}
    </div>
  );
}
