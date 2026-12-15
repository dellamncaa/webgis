import { NavLink } from 'react-router';

const IKON = {
  peta: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  tabel: <path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14" />,
  isi: <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />,
  riwayat: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  akun: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
};

function Item({ to, ikon, children }) {
  return (
    <NavLink to={to} className="flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-redup aria-[current=page]:text-pemprov">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IKON[ikon]}</svg>
      <span>{children}</span>
    </NavLink>
  );
}

/** Navigasi bawah untuk HP (< 768 px). "Ruas saya" untuk pengawas, "Riwayat" (riwayat isian) untuk admin. */
export default function NavBawah({ role }) {
  return (
    <nav aria-label="Navigasi bawah" className="fixed inset-x-0 bottom-0 z-40 flex h-16 border-t border-garis bg-white pb-[env(safe-area-inset-bottom)]">
      <Item to="/peta" ikon="peta">Peta</Item>
      <Item to="/tabel" ikon="tabel">Tabel</Item>
      {role === 'pengawas' && <Item to="/ruas-saya" ikon="isi">Ruas saya</Item>}
      {role === 'admin' && <Item to="/riwayat-isian" ikon="riwayat">Riwayat</Item>}
      <Item to="/akun" ikon="akun">Akun</Item>
    </nav>
  );
}
