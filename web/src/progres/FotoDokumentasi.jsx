import { useRef, useState } from 'react';
import { kompresFoto as kompresBawaan } from './kompresFoto.js';

export const MAKS_FOTO = 5;

/**
 * Isian foto dokumentasi: "Ambil foto" membuka kamera belakang HP, "Pilih dari galeri" membuka galeri (bisa pilih beberapa).
 * Di laptop keduanya membuka jendela pilih berkas. Foto dikecilkan dulu sebelum masuk daftar.
 * @param {{ foto: string[], onChange: (foto: string[]) => void, kompres?: (f: File) => Promise<string>, disabled?: boolean }} props
 */
export default function FotoDokumentasi({ foto, onChange, kompres = kompresBawaan, disabled = false }) {
  const kamera = useRef(null);
  const galeri = useRef(null);
  const [memproses, setMemproses] = useState(false);
  const [galat, setGalat] = useState('');
  const sisa = MAKS_FOTO - foto.length;

  async function tambah(e) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // supaya foto yang sama bisa dipilih lagi setelah dihapus
    if (!files.length) return;
    setGalat('');
    const dipakai = files.slice(0, sisa);
    setMemproses(true);
    const hasil = [];
    let gagal = 0;
    for (const f of dipakai) {
      try { hasil.push(await kompres(f)); } catch { gagal++; }
    }
    setMemproses(false);
    if (hasil.length) onChange([...foto, ...hasil]);
    const pesan = [];
    if (files.length > dipakai.length) pesan.push(`Maksimal ${MAKS_FOTO} foto; ${files.length - dipakai.length} foto tidak ditambahkan.`);
    if (gagal) pesan.push(`${gagal} berkas tidak bisa dibaca sebagai foto.`);
    setGalat(pesan.join(' '));
  }

  const hapus = (i) => { onChange(foto.filter((_, j) => j !== i)); setGalat(''); };
  const tombol = 'flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-3 text-sm font-semibold text-pemprov ring-1 ring-pemprov/30 hover:bg-pemprov/5 disabled:opacity-50';

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Foto dokumentasi <span className="font-normal text-redup">(opsional, maks. {MAKS_FOTO})</span></legend>
      <div className="flex gap-2">
        <button type="button" className={tombol} onClick={() => kamera.current?.click()} disabled={disabled || memproses || sisa <= 0}>
          <IkonKamera /> Ambil foto
        </button>
        <button type="button" className={tombol} onClick={() => galeri.current?.click()} disabled={disabled || memproses || sisa <= 0}>
          <IkonGaleri /> Pilih dari galeri
        </button>
      </div>
      <input ref={kamera} type="file" accept="image/*" capture="environment" onChange={tambah} hidden data-testid="input-kamera" aria-label="Ambil foto dengan kamera" />
      <input ref={galeri} type="file" accept="image/*" multiple onChange={tambah} hidden data-testid="input-galeri" aria-label="Pilih foto dari galeri" />

      {memproses && <p className="text-sm text-redup" role="status">Memproses foto…</p>}
      {galat && <p className="text-sm text-amber-800" role="alert">{galat}</p>}

      {foto.length > 0 && (
        <ul aria-label="Foto terpilih" className="grid grid-cols-3 gap-2">
          {foto.map((src, i) => (
            <li key={i} className="relative aspect-square overflow-hidden rounded-xl bg-kapur ring-1 ring-garis">
              <img src={src} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
              <button type="button" onClick={() => hapus(i)} disabled={disabled} aria-label={`Hapus foto ${i + 1}`}
                className="absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-lg leading-none text-white">×</button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function IkonKamera() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
function IkonGaleri() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" />
    </svg>
  );
}
