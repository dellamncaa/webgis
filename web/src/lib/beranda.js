export const BERANDA = '/peta';
/** Halaman pertama setelah login: pengawas langsung ke "Ruas saya" (isi dari lapangan), lainnya ke peta. */
export const berandaUntuk = (role) => (role === 'pengawas' ? '/ruas-saya' : BERANDA);
