import { useEffect, useState } from 'react';

const KUERI = '(max-width: 767px)';
const cocok = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(KUERI).matches : false);

/** true bila lebar layar < 768 px (tata letak HP). Ikut berubah saat layar diputar/diubah ukurannya. */
export function useLayarKecil() {
  const [kecil, setKecil] = useState(cocok);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(KUERI);
    const ubah = () => setKecil(mq.matches);
    mq.addEventListener?.('change', ubah);
    return () => mq.removeEventListener?.('change', ubah);
  }, []);
  return kecil;
}
