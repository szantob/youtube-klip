// Megszólaláslista: új forduló ">>" jelnél és legalább SZUNET mp csend után; a [taps] külön sor.

import { rovidIdo } from './ido.mjs';

export const SZUNET = 2;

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
    if (!akt || valtas || (elozo && sz.t - elozo.t >= SZUNET)) {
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
    if (f.taps) return `${ido}  ${' '.repeat(5)}  [taps]`;
    const hossz = rovidIdo(f.veg - f.kezd + 0.5).padStart(5);
    const sz = f.szavak;
    const szoveg = sz.length <= 14 ? sz.join(' ') : `${sz.slice(0, 8).join(' ')} … ${sz.slice(-6).join(' ')}`;
    return `${ido}  ${hossz}  ${szoveg}`;
  }).join('\n') + '\n';
}
