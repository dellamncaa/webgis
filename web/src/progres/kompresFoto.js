/**
 * Kecilkan foto dari kamera/galeri sebelum diunggah: sisi terpanjang maks. `maks` px, disimpan ulang sebagai JPEG.
 * Foto HP 4–12 MB biasanya jadi ±200–500 KB, jadi tetap ringan dikirim lewat sinyal lapangan.
 * Menyimpan ulang lewat kanvas juga membuang data EXIF (termasuk lokasi GPS HP).
 * @param {File} file
 * @returns {Promise<string>} data URL "data:image/jpeg;base64,…"
 */
export async function kompresFoto(file, { maks = 1600, kualitas = 0.8 } = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error('Berkas bukan gambar.');
  const gambar = await muatGambar(file);
  try {
    const lebar = gambar.width ?? gambar.naturalWidth;
    const tinggi = gambar.height ?? gambar.naturalHeight;
    const skala = Math.min(1, maks / Math.max(lebar, tinggi));
    const kanvas = document.createElement('canvas');
    kanvas.width = Math.max(1, Math.round(lebar * skala));
    kanvas.height = Math.max(1, Math.round(tinggi * skala));
    const ctx = kanvas.getContext('2d');
    ctx.fillStyle = '#fff'; // PNG transparan → latar putih, bukan hitam
    ctx.fillRect(0, 0, kanvas.width, kanvas.height);
    ctx.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
    return kanvas.toDataURL('image/jpeg', kualitas);
  } finally {
    gambar.close?.();
  }
}

/** createImageBitmap (memutar sesuai orientasi EXIF) bila ada; selain itu <img>. */
async function muatGambar(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* coba cara <img> di bawah */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Format foto tidak didukung. Pilih foto JPG atau PNG.'));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
