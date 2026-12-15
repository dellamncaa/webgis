import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client.js';
import { urlApi, useModul } from '../lib/modul.jsx';

/**
 * Satu-satunya sumber data ruas/saluran di layar: { bulan, bulanTersedia, ruas: RuasRow[] }.
 * `pilihModul` = jenis yang dipilih di halaman (filter); tanpa itu mengikuti konteks. Setiap baris membawa `jenis` ('jalan' | 'irigasi').
 */
export function useProgres(bulan, pilihModul = null) {
  const dariKonteks = useModul().modul;
  const modul = pilihModul ?? dariKonteks;
  return useQuery({
    queryKey: ['jalan-ruas', modul, bulan ?? 'terakhir'],
    queryFn: () => apiFetch(`${urlApi(modul)}/ruas${bulan ? `?bulan=${bulan}` : ''}`),
  });
}
