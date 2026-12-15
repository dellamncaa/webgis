import { Logo } from '@supermapgis/iclient-maplibregl/control/Logo';

/**
 * Logo iClient sebagai kontrol MapLibre. Kelas Logo bawaan iClient 12.1.5 tidak punya onRemove,
 * sehingga map.remove() (saat pindah halaman / React StrictMode) melempar "onRemove is not a function".
 */
export function createLogoControl(options) {
  const logo = new Logo(options);
  let el = null;
  return {
    onAdd(map) {
      el = logo.onAdd(map);
      return el;
    },
    onRemove() {
      el?.remove();
      el = null;
    },
  };
}
