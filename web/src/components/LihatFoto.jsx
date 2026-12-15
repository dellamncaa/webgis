import { useEffect, useRef, useState } from 'react';

const urlFoto = (id) => `/api/jalan/foto/${id}`;

/**
 * Popup foto (lightbox): foto besar di tengah layar, tombol ‹ › bila lebih dari satu, tutup dengan ×, Esc, atau klik latar.
 * `ids` = id foto dokumentasi, `judul` = keterangan di atas foto, `awal` = indeks foto pertama yang dibuka.
 */
export default function LihatFoto({ ids, judul, keterangan, awal = 0, onTutup }) {
  const [i, setI] = useState(awal);
  const tutup = useRef(null);
  const n = ids.length;
  const geser = (d) => setI((x) => (x + d + n) % n);

  useEffect(() => {
    tutup.current?.focus();
    const tombol = (e) => {
      if (e.key === 'Escape') onTutup();
      else if (e.key === 'ArrowRight' && n > 1) geser(1);
      else if (e.key === 'ArrowLeft' && n > 1) geser(-1);
    };
    window.addEventListener('keydown', tombol);
    const lama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', tombol); document.body.style.overflow = lama; };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  const panah = 'absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-2xl leading-none text-aspal shadow-lg hover:bg-white';
  return (
    <div role="dialog" aria-modal="true" aria-label={`Foto dokumentasi ${judul}`}
      className="fixed inset-0 z-[70] flex flex-col bg-slate-950/85 p-4 backdrop-blur-sm sm:p-8"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
      <div className="mx-auto flex w-full max-w-5xl items-start justify-between gap-4 pb-3 text-white">
        <div className="min-w-0">
          <p className="truncate font-bold">{judul}</p>
          <p className="text-sm text-white/70">{keterangan}{n > 1 && ` · foto ${i + 1} dari ${n}`}</p>
        </div>
        <button ref={tutup} type="button" onClick={onTutup} aria-label="Tutup foto"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-2xl leading-none hover:bg-white/20">×</button>
      </div>
      <div className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onTutup(); }}>
        <img key={ids[i]} src={urlFoto(ids[i])} alt={`Foto ${i + 1} ${judul}`} className="max-h-full max-w-full rounded-xl object-contain shadow-2xl" />
        {n > 1 && (
          <>
            <button type="button" aria-label="Foto sebelumnya" onClick={() => geser(-1)} className={`${panah} left-1 sm:-left-2`}>‹</button>
            <button type="button" aria-label="Foto berikutnya" onClick={() => geser(1)} className={`${panah} right-1 sm:-right-2`}>›</button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="mx-auto mt-3 flex gap-2">
          {ids.map((id, k) => (
            <button key={id} type="button" aria-label={`Foto ${k + 1}`} aria-current={k === i ? 'true' : undefined} onClick={() => setI(k)}
              className="h-12 w-12 overflow-hidden rounded-lg opacity-60 ring-2 ring-transparent hover:opacity-100 aria-[current=true]:opacity-100 aria-[current=true]:ring-white">
              <img src={urlFoto(id)} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Gambar kecil foto pertama (+jumlah sisanya) untuk tabel; klik membuka popup. Tidak memicu klik baris. */
export function FotoKecil({ foto, judul, keterangan }) {
  const [buka, setBuka] = useState(false);
  if (!foto?.ids?.length) return <span className="text-xs text-redup">–</span>;
  const sisa = foto.ids.length - 1;
  return (
    <>
      <button type="button" aria-label={`Lihat foto ${judul} (${foto.ids.length})`}
        onClick={(e) => { e.stopPropagation(); setBuka(true); }}
        className="relative block h-11 w-11 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-garis transition hover:ring-2 hover:ring-pemprov">
        <img src={urlFoto(foto.ids[0])} alt="" loading="lazy" className="h-full w-full object-cover" />
        {sisa > 0 && <span className="absolute right-0.5 bottom-0.5 rounded bg-slate-950/75 px-1 text-[10px] font-bold text-white">+{sisa}</span>}
      </button>
      {buka && (
        <span onClick={(e) => e.stopPropagation()}>
          <LihatFoto ids={foto.ids} judul={judul} keterangan={keterangan} onTutup={() => setBuka(false)} />
        </span>
      )}
    </>
  );
}
