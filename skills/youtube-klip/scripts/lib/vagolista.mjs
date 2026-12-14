// Vágólista → ellenőrzött, kitöltött terv. Tiszta függvény; a fájl létezését a hívó adja (letezik).

import path from 'node:path';
import { existsSync } from 'node:fs';
import { parseIdo } from './ido.mjs';
import { ATTUNES } from './idovonal.mjs';

export const FORMATUMOK = {
  '16:9': { w: 1920, h: 1080, utotag: '', alapMod: 'illeszt' },
  '9:16': { w: 1080, h: 1920, utotag: '_9x16', alapMod: 'kivagas' },
  '1:1': { w: 1080, h: 1080, utotag: '_1x1', alapMod: 'kivagas' },
};
const BORITO_MODOK = ['allokep', 'rausztatva', 'indexkep', 'mindketto'];
const ZARO_MODOK = ['allokep', 'rausztatva'];
const FORMATUM_MODOK = ['illeszt', 'kivagas', 'elmosott'];
const TILTOTT = /[/\\:*?"<>|]/;
const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Az azonosító a munkamappa neve lesz (path.join(WORK, id)), ezért csak YouTube-hostról, és csak
// betű, szám, _ és - lehet benne (így nem léphet ki a munkamappából, és nem lehet benne meghajtó-előtag).
const ID_MINTA = /^[A-Za-z0-9_-]{1,20}$/;

export function youtubeId(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const h = u.hostname.toLowerCase();
  const yt = h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'youtube-nocookie.com' || h.endsWith('.youtube-nocookie.com');
  const rov = h === 'youtu.be' || h === 'www.youtu.be';
  let id = null;
  if (rov) id = u.pathname.slice(1).split('/')[0] || null;
  else if (yt) id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/)?.[1] || null;
  return id && ID_MINTA.test(id) ? id : null;
}

// profilok: { <azonosító>: { adat: <profil.json tartalma>, dir: <a profil mappája> } } – a hívó tölti be.
// A klip profilja: a klip saját "profil" mezője (null = nincs), különben a felső szintű "profil".
export function tervKeszit(vl, { vagolistaDir, profilok = {}, letezik = existsSync } = {}) {
  const hibak = [];
  const hiba = (hely, uzenet) => hibak.push(hely ? `${hely}: ${uzenet}` : uzenet);
  if (!vl || typeof vl !== 'object' || Array.isArray(vl)) return { terv: null, hibak: ['A vágólista nem JSON-objektum.'] };

  let forras = null;
  if (typeof vl.forras !== 'string' || !vl.forras.trim()) hiba('', 'hiányzik a forras');
  else if (/^https?:\/\//i.test(vl.forras)) {
    const id = youtubeId(vl.forras);
    if (id) forras = { tipus: 'youtube', ertek: vl.forras, id };
    else hiba('forras', 'nem ismerem fel a videó azonosítóját a linkben');
  } else {
    const p = path.resolve(vagolistaDir, vl.forras);
    if (letezik(p)) forras = { tipus: 'helyi', ertek: p, id: path.basename(p).replace(/\.[^.]+$/, '').replace(/[^\w.-]/g, '_') };
    else hiba('forras', `nincs ilyen fájl: ${p}`);
  }

  if (!Array.isArray(vl.klipek) || vl.klipek.length === 0) {
    hiba('', 'a klipek lista üres vagy hiányzik');
    return { terv: null, hibak };
  }
  const nevek = new Set();
  // kimeneti fájlnév (NFC-re hozva, kisbetűsítve) → az eredeti alak; NTFS-en és alapértelmezett APFS-en a kis-/nagybetű,
  // APFS-en az ékezetes betű NFC/NFD alakja sem számít
  const fajlnevek = new Map();
  const klipek = vl.klipek.map((k, ki) => klipTerv(k, `${ki + 1}. klip`));
  return { terv: hibak.length ? null : { forras, klipek }, hibak };

  function klipProfil(k, hely) {
    const pid = Object.hasOwn(k, 'profil') ? k.profil : (vl.profil ?? null);
    if (pid === null) return null;
    if (typeof pid !== 'string') {
      hiba(hely, 'a profil egy profilazonosító (szöveg) vagy null legyen');
      return null;
    }
    if (!Object.hasOwn(profilok, pid)) {
      hiba(hely, `ismeretlen profil: ${pid}`);
      return null;
    }
    return profilok[pid];
  }

  // A klip mezője felülírja a profilét; a null (és a false) kikapcsolja. Ha mindkettő objektum, egy szint
  // mélyen összefésülődnek (a klipé az erősebb), a felirat javításai pedig összeadódnak; a felirat: true a profil
  // feliratbeállítását veszi át. A dir a kép mappája: a vágólistáé, ha a klip saját kep-et ad, különben a profilé.
  function mezo(k, p, kulcs) {
    const vanP = !!p?.adat && Object.hasOwn(p.adat, kulcs);
    const pe = vanP ? p.adat[kulcs] : undefined;
    if (!Object.hasOwn(k, kulcs)) return vanP ? { ertek: pe, dir: p.dir } : { ertek: undefined, dir: null };
    const ke = k[kulcs];
    if (kulcs === 'felirat' && ke === true && obj(pe)) return { ertek: pe, dir: p.dir };
    if (!obj(ke) || !obj(pe)) return { ertek: ke, dir: vagolistaDir };
    const ertek = { ...pe, ...ke };
    if (kulcs === 'felirat' && obj(pe.javitasok) && obj(ke.javitasok)) ertek.javitasok = { ...pe.javitasok, ...ke.javitasok };
    return { ertek, dir: Object.hasOwn(ke, 'kep') ? vagolistaDir : p.dir };
  }

  function klipTerv(k, hely) {
    if (!k || typeof k !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const p = klipProfil(k, hely);
    const nev = k.nev;
    let nevRendben = false;
    if (typeof nev !== 'string' || !nev.trim()) hiba(hely, 'hiányzik a nev');
    else if (TILTOTT.test(nev)) hiba(hely, `a névben nem lehet / \\ : * ? " < > | karakter: ${nev}`);
    else if (nevek.has(nev)) hiba(hely, `ez a név már szerepel: ${nev}`);
    else {
      nevek.add(nev);
      nevRendben = true;
    }

    const atmenet = k.atmenet ?? 'vagas';
    if (!['vagas', 'attunes'].includes(atmenet)) hiba(hely, `ismeretlen atmenet: ${atmenet} (vagas | attunes)`);

    const szakaszok = [];
    if (!Array.isArray(k.szakaszok) || k.szakaszok.length === 0) hiba(hely, 'nincs megadva szakasz');
    else {
      k.szakaszok.forEach((s, si) => {
        const sh = `${hely}, ${si + 1}. szakasz`;
        const tol = parseIdo(s?.tol), ig = parseIdo(s?.ig);
        if (Number.isNaN(tol)) hiba(sh, `érvénytelen tol: ${s?.tol}`);
        if (Number.isNaN(ig)) hiba(sh, `érvénytelen ig: ${s?.ig}`);
        if (Number.isNaN(tol) || Number.isNaN(ig)) return;
        if (ig <= tol) hiba(sh, 'az ig legyen későbbi a tolnál');
        else if (atmenet === 'attunes' && ig - tol <= 2 * ATTUNES) hiba(sh, `áttűnéshez ${String(2 * ATTUNES).replace('.', ',')} mp-nél hosszabb szakasz kell`);
        else szakaszok.push({ tol, ig });
      });
    }
    const atfedes = atmenet === 'attunes' ? ATTUNES : 0;
    const torzs = szakaszok.reduce((a, s) => a + s.ig - s.tol, 0) - Math.max(0, szakaszok.length - 1) * atfedes;

    const borito = kepBeallitas(mezo(k, p, 'borito'), `${hely}, borito`, BORITO_MODOK, torzs);
    const zaro = kepBeallitas(mezo(k, p, 'zaro'), `${hely}, zaro`, ZARO_MODOK, torzs);
    if (borito?.mod === 'rausztatva' && zaro?.mod === 'rausztatva' && borito.hossz + zaro.hossz > torzs) {
      hiba(hely, 'a ráúsztatott borító és zárókép együtt hosszabb a klipnél');
    }
    const nevkiiras = nevBeallitas(mezo(k, p, 'nevkiiras'), `${hely}, nevkiiras`, torzs, p?.adat?.nev);
    const felirat = feliratBeallitas(mezo(k, p, 'felirat'), `${hely}, felirat`);
    const formatumok = formatumBeallitas(mezo(k, p, 'formatumok'), `${hely}, formatumok`);
    if (nevRendben) {
      for (const f of formatumok) {
        const fajlnev = `${nev}${f.utotag}.mp4`;
        const kulcs = fajlnev.normalize('NFC').toLowerCase();
        if (fajlnevek.has(kulcs)) hiba(hely, `ez a kimeneti fájlnév már foglalt: ${fajlnev} (ütközik: ${fajlnevek.get(kulcs)})`);
        else fajlnevek.set(kulcs, fajlnev);
      }
    }

    return { nev, atmenet, szakaszok, borito, zaro, nevkiiras, felirat, formatumok };
  }

  function kepBeallitas({ ertek, dir }, hely, modok, torzs) {
    if (ertek === undefined || ertek === null) return null;
    if (typeof ertek !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const mod = ertek.mod ?? 'allokep';
    if (!modok.includes(mod)) {
      hiba(hely, `ismeretlen mod: ${mod} (${modok.join(' | ')})`);
      return null;
    }
    const hossz = ertek.hossz ?? 3;
    if (typeof hossz !== 'number' || !(hossz > 0)) {
      hiba(hely, 'a hossz legyen pozitív szám (mp)');
      return null;
    }
    if (mod !== 'indexkep' && hossz < 1) {
      hiba(hely, 'a hossz legalább 1 mp legyen');
      return null;
    }
    if (mod === 'rausztatva' && hossz >= torzs) {
      hiba(hely, 'a ráúsztatott kép nem lehet hosszabb a klipnél');
      return null;
    }
    if (typeof ertek.kep !== 'string' || !ertek.kep) {
      hiba(hely, 'hiányzik a kep');
      return null;
    }
    const kep = path.resolve(dir, ertek.kep);
    if (!letezik(kep)) {
      hiba(hely, `nincs ilyen kép: ${kep}`);
      return null;
    }
    return { kep, mod, hossz };
  }

  function nevBeallitas({ ertek }, hely, torzs, profilNev) {
    if (ertek === undefined || ertek === null) return null;
    if (typeof ertek !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const nev = ertek.nev ?? profilNev;
    if (typeof nev !== 'string' || !nev.trim()) {
      hiba(hely, 'hiányzik a nev');
      return null;
    }
    const tol = ertek.tol ?? 1, hossz = ertek.hossz ?? 5;
    if (typeof tol !== 'number' || tol < 0 || typeof hossz !== 'number' || !(hossz > 0)) {
      hiba(hely, 'a tol és a hossz nemnegatív, illetve pozitív szám (mp)');
      return null;
    }
    if (torzs > 0 && tol >= torzs) {
      hiba(hely, 'a névkiírás a klip vége után kezdődne');
      return null;
    }
    if (ertek.titulus !== undefined && typeof ertek.titulus !== 'string') {
      hiba(hely, 'a titulus szöveg legyen');
      return null;
    }
    return { nev, titulus: ertek.titulus ?? '', tol, hossz };
  }

  function feliratBeallitas({ ertek }, hely) {
    if (ertek === undefined || ertek === null || ertek === false) return null;
    if (ertek === true) return { javitasok: {} };
    const j = typeof ertek === 'object' ? (ertek.javitasok ?? {}) : null;
    if (!j || typeof j !== 'object' || Array.isArray(j) || Object.values(j).some((v) => typeof v !== 'string')) {
      hiba(hely, 'a javitasok legyen { "rossz": "jó" } alakú');
      return null;
    }
    return { javitasok: { ...j } };
  }

  function formatumBeallitas({ ertek }, hely) {
    const lista = ertek ?? [{ arany: '16:9' }];
    if (!Array.isArray(lista) || lista.length === 0) {
      hiba(hely, 'legalább egy formátum kell');
      return [];
    }
    const latott = new Set();
    return lista.flatMap((f, fi) => {
      const fh = `${hely}, ${fi + 1}.`;
      const alap = Object.hasOwn(FORMATUMOK, f?.arany) ? FORMATUMOK[f.arany] : null;
      if (!alap) {
        hiba(fh, `ismeretlen arany: ${f?.arany} (16:9 | 9:16 | 1:1)`);
        return [];
      }
      if (latott.has(f.arany)) {
        hiba(fh, `a(z) ${f.arany} kétszer szerepel`);
        return [];
      }
      latott.add(f.arany);
      const mod = f.mod ?? alap.alapMod;
      if (!FORMATUM_MODOK.includes(mod)) {
        hiba(fh, `ismeretlen mod: ${mod} (${FORMATUM_MODOK.join(' | ')})`);
        return [];
      }
      const kozep = f.kozep ?? 0.5;
      if (typeof kozep !== 'number' || kozep < 0 || kozep > 1) {
        hiba(fh, 'a kozep 0 és 1 közötti szám');
        return [];
      }
      return [{ arany: f.arany, w: alap.w, h: alap.h, utotag: alap.utotag, mod, kozep }];
    });
  }
}
