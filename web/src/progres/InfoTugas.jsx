import { istilah, useModul } from '../lib/modul.jsx';

/** Keterangan untuk pengawas: Peta/Tabel hanya menampilkan ruas/saluran paket yang ditugaskan kepadanya. */
export default function InfoTugas({ ruas, className = '' }) {
  const paket = new Set(ruas.map((r) => r.paket.id)).size;
  const { modul } = useModul();
  const I = istilah(modul);
  return (
    <p role="note" className={`rounded-xl bg-pemprov-muda px-4 py-2.5 text-sm text-pemprov ${className}`}>
      {ruas.length
        ? <>Menampilkan <b>{ruas.length} {I.satuan}</b> dari <b>{paket} {I.paket}</b> yang ditugaskan kepada Anda.</>
        : 'Belum ada paket yang ditugaskan kepada Anda. Hubungi admin untuk penugasan paket.'}
    </p>
  );
}

/** Label kecil "Paket Anda" (dashboard) untuk ruas milik paket pengawas. */
export function LabelPaketAnda() {
  return <span className="shrink-0 rounded-md bg-pemprov px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">PAKET ANDA</span>;
}
