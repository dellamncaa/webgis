/** Ukuran halaman yang bisa dipilih (Tabel & Dashboard). */
export const UKURAN_HALAMAN = [10, 25, 50, 100];

/** Navigasi halaman di bawah tabel: jumlah baris per halaman, posisi, dan tombol halaman (dari @tanstack/react-table). */
export default function Halaman({ tabel, total, label = 'Halaman tabel' }) {
  const { pageIndex, pageSize } = tabel.getState().pagination;
  const jumlah = tabel.getPageCount();
  const awal = total ? pageIndex * pageSize + 1 : 0;
  const akhir = Math.min(total, (pageIndex + 1) * pageSize);
  // nomor halaman ringkas: 1 … 4 5 6 … 12
  const nomor = [];
  for (let i = 0; i < jumlah; i += 1) {
    if (i === 0 || i === jumlah - 1 || Math.abs(i - pageIndex) <= 1) nomor.push(i);
    else if (nomor[nomor.length - 1] !== '…') nomor.push('…');
  }
  const tombol = 'grid h-9 min-w-9 place-items-center rounded-lg px-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <nav aria-label={label} className="flex flex-col items-center justify-between gap-3 text-sm text-redup sm:flex-row">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">
          <span>Baris per halaman</span>
          <select value={pageSize} onChange={(e) => tabel.setPageSize(Number(e.target.value))}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-aspal">
            {UKURAN_HALAMAN.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="tabular-nums">{awal}–{akhir} dari {total}</span>
      </div>
      {jumlah > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Halaman sebelumnya" className={`${tombol} hover:bg-slate-100`} disabled={!tabel.getCanPreviousPage()} onClick={() => tabel.previousPage()}>‹</button>
          {nomor.map((n, i) => (n === '…'
            ? <span key={`e${i}`} className="px-1">…</span>
            : <button key={n} type="button" aria-label={`Halaman ${n + 1}`} aria-current={n === pageIndex ? 'page' : undefined} onClick={() => tabel.setPageIndex(n)}
                className={`${tombol} tabular-nums ${n === pageIndex ? 'bg-pemprov text-white' : 'text-aspal hover:bg-slate-100'}`}>{n + 1}</button>))}
          <button type="button" aria-label="Halaman berikutnya" className={`${tombol} hover:bg-slate-100`} disabled={!tabel.getCanNextPage()} onClick={() => tabel.nextPage()}>›</button>
        </div>
      )}
    </nav>
  );
}
