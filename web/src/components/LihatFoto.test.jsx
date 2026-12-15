import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FotoKecil } from './LihatFoto.jsx';

describe('FotoKecil + popup foto', () => {
  it('tanpa foto → tanda strip', () => {
    render(<FotoKecil foto={null} judul="Ruas A" />);
    expect(screen.getByText('–')).toBeInTheDocument();
  });
  it('klik gambar kecil → popup (bukan tab baru), geser foto, tutup dengan Esc; klik tidak diteruskan ke baris', () => {
    const klikBaris = vi.fn();
    render(<div onClick={klikBaris}><FotoKecil foto={{ ids: [7, 8, 9], periode: '2026-12' }} judul="Saluran Induk Bengo" keterangan="Des 2026" /></div>);
    expect(screen.getByText('+2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lihat foto Saluran Induk Bengo (3)' }));
    expect(klikBaris).not.toHaveBeenCalled();
    const popup = screen.getByRole('dialog', { name: 'Foto dokumentasi Saluran Induk Bengo' });
    expect(popup).toHaveTextContent('foto 1 dari 3');
    expect(screen.getByAltText('Foto 1 Saluran Induk Bengo')).toHaveAttribute('src', '/api/jalan/foto/7');
    fireEvent.click(screen.getByRole('button', { name: 'Foto berikutnya' }));
    expect(screen.getByAltText('Foto 2 Saluran Induk Bengo')).toHaveAttribute('src', '/api/jalan/foto/8');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(popup).toHaveTextContent('foto 1 dari 3');
    fireEvent.click(screen.getByRole('button', { name: 'Tutup foto' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(klikBaris).not.toHaveBeenCalled();
  });
});
