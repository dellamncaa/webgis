import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import BottomSheet from './BottomSheet.jsx';

function Uji() {
  const [posisi, setPosisi] = useState('tutup');
  return <BottomSheet posisi={posisi} onPosisi={setPosisi} judul="10 ruas · 4 kritis"><p>Isi panel</p></BottomSheet>;
}

describe('BottomSheet', () => {
  it('klik pegangan: tutup → setengah → penuh → setengah; dialog hanya saat penuh', () => {
    render(<Uji />);
    const pegangan = screen.getByRole('button', { name: /10 ruas · 4 kritis/ });
    expect(pegangan).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(pegangan);
    expect(pegangan).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Isi panel')).toBeVisible();
    fireEvent.click(pegangan);
    expect(screen.getByRole('dialog', { name: /10 ruas · 4 kritis/ })).toBeInTheDocument();
    fireEvent.click(pegangan);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pegangan).toHaveAttribute('aria-expanded', 'true');
  });
  it('tarik ke atas > 60 px membuka satu tingkat; tarik ke bawah menutup satu tingkat', () => {
    render(<Uji />);
    const pegangan = screen.getByRole('button', { name: /10 ruas/ });
    fireEvent.pointerDown(pegangan, { clientY: 500, pointerId: 1 });
    fireEvent.pointerUp(pegangan, { clientY: 420, pointerId: 1 });
    expect(pegangan).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(pegangan, { clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(pegangan, { clientY: 380, pointerId: 1 });
    expect(pegangan).toHaveAttribute('aria-expanded', 'false');
  });
});
