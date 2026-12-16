import { STATUS_META, STATUS_KEYS } from '../lib/status.jsx';
import { WARNA_JENIS } from './ruasLayer.js';

/** Contoh garis jenis, sama bentuknya dengan lapisan di map/ruasLayer.js (jalan: marka putih; irigasi: garis tipis). */
function Garis({ jenis }) {
  if (jenis === 'irigasi') {
    return (
      <svg width="30" height="12" aria-hidden="true">
        <line x1="4" y1="6" x2="26" y2="6" stroke={WARNA_JENIS.irigasi} strokeWidth="7" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="30" height="12" aria-hidden="true">
      <line x1="4" y1="6" x2="26" y2="6" stroke={WARNA_JENIS.jalan} strokeWidth="7" strokeLinecap="round" />
      <line x1="5" y1="6" x2="25" y2="6" stroke="#fff" strokeWidth="1.3" strokeDasharray="4 3" />
    </svg>
  );
}

/** Contoh titik perkiraan: isi warna jenis, cincin warna status. */
function Titik({ jenis, status = STATUS_META.belum_mulai.color }) {
  return (
    <svg width="30" height="18" aria-hidden="true">
      <circle cx="15" cy="9" r="7.5" fill={status} />
      <circle cx="15" cy="9" r="4.8" fill={WARNA_JENIS[jenis]} />
    </svg>
  );
}

function Kotak({ color }) {
  return <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />;
}

const Judul = ({ children }) => <p className="mb-1.5 text-[11px] font-bold tracking-[.06em] text-redup uppercase">{children}</p>;

/**
 * Legenda peta (revisi 2026-12-14 sore): Status preservasi (warna) · Jenis ruas (bentuk garis, bisa ditampilkan/disembunyikan)
 * · Titik perkiraan (isi = jenis, cincin = status). `lapis` + `onLapis` = tampil/sembunyi garis & titik perkiraan per jenis.
 * 2026-12-16: `jenisAda` = jenis yang benar-benar ada di data yang tampil (mis. pengawas jalan → hanya jalan; pengawas jalan &
 * irigasi → keduanya). Kotak centang tampil/sembunyi selalu ada, juga saat hanya satu jenis; bagian titik perkiraan selalu tampil
 * (simbolnya tetap dijelaskan walau saat ini semua ruas sudah bergaris).
 */
export default function Legend({ hitung = {}, titik = true, modul = 'jalan', jenisAda, lapis, onLapis }) {
  const dariModul = modul === 'semua' ? ['jalan', 'irigasi'] : [modul === 'irigasi' ? 'irigasi' : 'jalan'];
  const jenis = jenisAda?.length ? jenisAda : dariModul;
  const label = { jalan: 'Ruas jalan', irigasi: 'Saluran irigasi' };
  const bisaAtur = !!onLapis;
  const tampil = (j) => lapis?.[j] !== false;
  return (
    <div className="pointer-events-auto w-[212px] space-y-3 rounded-2xl border border-garis/70 bg-white/95 px-4 py-3.5 text-xs text-aspal shadow-[0_8px_24px_rgba(23,43,77,.12)] backdrop-blur">
      <div>
        <Judul>Status preservasi</Judul>
        <ul className="space-y-1.5">
          {STATUS_KEYS.map((k) => (
            <li key={k} className="flex items-center gap-2">
              <Kotak color={STATUS_META[k].color} />
              <span>{STATUS_META[k].label}</span>
              {hitung[k] != null && <span className="ml-auto tabular-nums text-redup">{hitung[k]}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-garis/70 pt-2.5">
        <Judul>Jenis ruas</Judul>
        <ul className="space-y-1">
          {jenis.map((j) => (
            <li key={j}>
              {bisaAtur ? (
                <label className={`-mx-1 flex cursor-pointer items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-slate-50 ${tampil(j) ? '' : 'opacity-45'}`}>
                  <input type="checkbox" className="h-3.5 w-3.5 accent-pemprov" checked={tampil(j)}
                    onChange={(e) => onLapis((x) => ({ ...x, [j]: e.target.checked }))} />
                  <Garis jenis={j} />
                  <span>{label[j]}</span>
                </label>
              ) : (
                <span className="flex items-center gap-2"><Garis jenis={j} />{label[j]}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {titik && (
        <div className="border-t border-garis/70 pt-2.5">
          <Judul>Titik perkiraan</Judul>
          <ul className="space-y-1">
            {jenis.map((j) => {
              const kunci = `titik_${j}`;
              const isi = <><Titik jenis={j} /><span>{label[j]}</span></>;
              return (
                <li key={j}>
                  {onLapis ? (
                    <label className={`-mx-1 flex cursor-pointer items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-slate-50 ${tampil(kunci) ? '' : 'opacity-45'}`}>
                      <input type="checkbox" aria-label={`Titik perkiraan ${label[j].toLowerCase()}`} className="h-3.5 w-3.5 accent-pemprov"
                        checked={tampil(kunci)} onChange={(e) => onLapis((x) => ({ ...x, [kunci]: e.target.checked }))} />
                      {isi}
                    </label>
                  ) : <span className="flex items-center gap-2">{isi}</span>}
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-[11px] text-redup">Belum ada garis. Warna cincin = status preservasi.</p>
        </div>
      )}
      <p className="border-t border-garis/70 pt-2.5 text-[11px] text-redup">Klik garis atau titik untuk detail &amp; zoom ke lokasinya.</p>
    </div>
  );
}
