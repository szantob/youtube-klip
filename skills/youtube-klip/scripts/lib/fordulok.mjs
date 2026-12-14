// Megszólaláslista: új forduló >> jelnél, [taps]-nál és legalább 4 mp (SZUNET) csend után; a [taps] külön sor.
// Az automatikus felirat szóidőinél a 2 mp-es szünet gyakran mondat közepén van; 4 mp-nél ez nem fordul elő.

import { rovidIdo } from './ido.mjs';

export const SZUNET = 4;

export function fordulokKeszit(szavak) {
  const fordulok = [];
  let akt = null, elozo = null;
  for (const sz of szavak) {
    if (sz.w === '[taps]') {
      fordulok.push({ kezd: sz.t, veg: sz.t, szavak: [], taps: true });
      akt = null;
      elozo = sz;
      continue;
    }
    const valtas = sz.w === '>>';
    if (!akt || valtas || (elozo && Math.round((sz.t - elozo.t) * 1000) >= SZUNET * 1000)) {
      akt = { kezd: sz.t, veg: sz.t, szavak: [], taps: false };
      fordulok.push(akt);
    }
    elozo = sz;
    if (valtas) continue;
    if (akt.szavak.length === 0) akt.kezd = sz.t;
    akt.szavak.push(sz.w);
    akt.veg = sz.t;
  }
  return fordulok.filter((f) => f.taps || f.szavak.length > 0);
}

export function fordulokSzoveg(fordulok) {
  return fordulok.map((f) => {
    const ido = rovidIdo(f.kezd).padStart(7);
    if (f.taps) return `${ido}  ${' '.repeat(7)}  [taps]`;
    const hossz = rovidIdo(f.veg - f.kezd + 0.5).padStart(7);
    const sz = f.szavak;
    const szoveg = sz.length <= 14 ? sz.join(' ') : `${sz.slice(0, 8).join(' ')} … ${sz.slice(-6).join(' ')}`;
    return `${ido}  ${hossz}  ${szoveg}`;
  }).join('\n') + '\n';
}
