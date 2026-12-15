import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FilterProgres from './FilterProgres.jsx';
import { formatBulanPanjang } from './filter.js';

const props = (o = {}) => ({ filter: { q: '', paket: '', kab: '', status: '' }, bulan: '2026-12', bulanTersedia: ['2026-12', '2026-11'],
  paketList: [{ id: 1, nama: 'Paket 1 - Preservasi Jalan Ruas Panjang Sekali' }], kabList: [], onChange: vi.fn(), ...o });

describe('FilterProgres', () => {
  it('bulan tampil lengkap tanpa "Posisi"', () => {
    render(<FilterProgres {...props()} />);
    expect(screen.getByRole('option', { name: 'Desember 2026' })).toBeInTheDocument();
    expect(screen.queryByText(/Posisi/)).toBeNull();
    expect(formatBulanPanjang('2026-02')).toBe('Februari 2026');
  });
  it('lapisan teks menampilkan opsi terpilih dan ikut berubah', () => {
    const { rerender } = render(<FilterProgres {...props()} />);
    const pilihPaket = screen.getByLabelText('Paket');
    expect(pilihPaket.parentElement).toHaveTextContent('Semua paket');
    rerender(<FilterProgres {...props({ filter: { q: '', paket: '1', kab: '', status: 'tertinggal' } })} />);
    expect(pilihPaket.parentElement.querySelector('[aria-hidden] span')).toHaveTextContent('Paket 1 - Preservasi Jalan Ruas Panjang Sekali');
    expect(screen.getByLabelText('Status')).toHaveAttribute('title', 'Tertinggal dari rencana (deviasi minus)');
    expect(screen.getByLabelText('Bulan').parentElement.querySelector('[aria-hidden] span')).toHaveTextContent('Desember 2026');
  });
  it('memilih opsi memanggil onChange', () => {
    const p = props();
    render(<FilterProgres {...p} />);
    fireEvent.change(screen.getByLabelText('Bulan'), { target: { value: '2026-11' } });
    expect(p.onChange).toHaveBeenCalledWith({ bulan: '2026-11' });
  });
  it('hover: tidak berjalan kalau teks muat (jsdom lebar 0)', () => {
    render(<FilterProgres {...props()} />);
    const label = screen.getByLabelText('Paket').parentElement;
    fireEvent.mouseEnter(label);
    expect(label.querySelector('.animate-geser')).toBeNull();
  });
});
