// Égetett felirat és névkiírás: szóidős átirat → feliratblokkok → ASS.

import process from 'node:process';
import { assIdo } from './ido.mjs';

export const MAX_SOR = { '16:9': 42, '9:16': 28, '1:1': 28 };
export const MAX_FELIRAT_HOSSZ = 5;
const ZAJ = /^(>>|\[.*\])$/;
const MONDATVEG = /[.?!…]["”»)]*$/;
// Ponttal végződő, de nem mondatvégi szavak: rövidítés (Dr., stb.) és sorszám (20., 2026.).
const ROVIDITES = /^(dr|prof|stb|ill|pl|kb|ifj|id|özv|ún|vö|sz|u)\.$/iu;
const SORSZAM = /^\d+\.$/;
const mondatveg = (w) => MONDATVEG.test(w) && !ROVIDITES.test(w) && !SORSZAM.test(w);
const ZAJ_MAX = 8; // ennyi szón belül kell lezárulnia egy többszavas [..] zajjelölésnek
const SZUNET = 1.5; // ekkora csend után új felirat kezdődik
const SZO_MAX = 1.0; // egy szó legfeljebb ennyi ideig "tart"
const FELIRAT_MIN = 0.5; // egy felirat legalább ennyi ideig látszik

export function alapBetu(platform = process.platform) {
  return platform === 'darwin' ? 'Helvetica' : 'Arial';
}

const kulcs = (w) => w.replace(/[.,!?;:…"„”»«()]+$/u, '');

// Pontos (kis- és nagybetűt megkülönböztető) szósorozat-csere; a hosszabb minta előbb.
// Üres csere ({"öö": ""}): a minta szavai írásjelestül kimaradnak.
export function javit(szavak, javitasok) {
  const szabalyok = Object.entries(javitasok)
    .map(([rossz, jo]) => ({ minta: rossz.split(/\s+/).filter(Boolean), jo }))
    .filter((sz) => sz.minta.length)
    .sort((a, b) => b.minta.length - a.minta.length);
  const ki = [];
  for (let i = 0; i < szavak.length;) {
    const sz = szabalyok.find(({ minta }) => minta.every((m, j) => szavak[i + j] && kulcs(szavak[i + j].w) === m));
    if (sz && !sz.jo.trim()) {
      i += sz.minta.length;
    } else if (sz) {
      const utolso = szavak[i + sz.minta.length - 1].w;
      ki.push({ ...szavak[i], w: sz.jo + utolso.slice(kulcs(utolso).length) });
      i += sz.minta.length;
    } else {
      ki.push(szavak[i]);
      i++;
    }
  }
  return ki;
}

export function sorokra(szavak, max) {
  const sorok = [];
  let sor = '';
  for (const w of szavak) {
    if (sor && (sor + ' ' + w).length > max) {
      sorok.push(sor);
      sor = w;
    } else sor = sor ? `${sor} ${w}` : w;
  }
  if (sor) sorok.push(sor);
  return sorok;
}

// Zajjelölések kiszűrése: az egyszavas [..] és a >>, valamint a többszavas „[Taps és nevetés]”: a '['-kel
// kezdődő szótól a ']'-re végződőig minden kimarad. Ha ZAJ_MAX szón belül nincs lezárás, a '[' nem zajjelölés.
function zajSzur(szavak) {
  const ki = [];
  for (let i = 0; i < szavak.length; i++) {
    const w = szavak[i].w;
    if (ZAJ.test(w)) continue;
    if (w.startsWith('[') && !w.endsWith(']')) {
      const zar = szavak.slice(i + 1, i + 1 + ZAJ_MAX).findIndex((x) => x.w.endsWith(']'));
      if (zar >= 0) {
        i += zar + 1;
        continue;
      }
    }
    ki.push(szavak[i]);
  }
  return ki;
}

export function feliratok(szavak, tv, arany) {
  const max = MAX_SOR[arany];
  const lista = [];
  const szurt = zajSzur(szavak);
  tv.szakaszok.forEach((s, si) => {
    const benne = szurt.filter((sz) => sz.t >= s.tol && sz.t < s.ig && sz.w.trim());
    benne.forEach((sz, i) => {
      const kov = benne[i + 1];
      const veg = Math.min(kov ? kov.t : sz.t + 0.6, sz.t + SZO_MAX, s.ig);
      const eltol = tv.elotag + s.kezd - s.tol;
      lista.push({ w: sz.w, kezd: sz.t + eltol, veg: veg + eltol, si });
    });
  });

  const blokkok = [];
  let akt = null;
  for (const sz of lista) {
    if (akt) {
      const elso = akt[0], utolso = akt[akt.length - 1];
      const tul = sorokra([...akt.map((x) => x.w), sz.w], max).length > 2;
      if (sz.si !== utolso.si || sz.kezd - utolso.veg > SZUNET || tul || sz.veg - elso.kezd > MAX_FELIRAT_HOSSZ) {
        blokkok.push(akt);
        akt = null;
      }
    }
    if (!akt) akt = [];
    akt.push(sz);
    if (mondatveg(sz.w)) {
      blokkok.push(akt);
      akt = null;
    }
  }
  if (akt) blokkok.push(akt);

  // Egy szakaszon belül a FELIRAT_MIN-nél hamarabb követett blokkot (pl. „Jó? Akkor mehetünk.”) összevonjuk a
  // következővel, ha együtt is elférnek (2 sor, MAX_FELIRAT_HOSSZ): így a gyors, rövid mondatok sora sem villan,
  // és nem is csúszik el.
  const vont = [];
  for (const b of blokkok) {
    const e = vont[vont.length - 1];
    const befer = e && sorokra([...e, ...b].map((x) => x.w), max).length <= 2 && b[b.length - 1].veg - e[0].kezd <= MAX_FELIRAT_HOSSZ;
    if (befer && b[0].si === e[0].si && b[0].kezd - e[0].kezd < FELIRAT_MIN) e.push(...b);
    else vont.push([...b]);
  }

  // Minden felirat legalább FELIRAT_MIN ideig látszik, és legkésőbb a következő kezdetéig tart; ha a következő
  // ennél hamarabb (vagy egy korábbi tolás miatt nem később) kezdődne, azt toljuk az előző végére. Ez kell
  // áttűnésnél is: ott a következő szakasz 0,3 mp-cel korábban indul, mint ahogy az előző véget ér, így a
  // következő felirat kezdete megelőzheti, elérheti vagy alig követheti az előzőét. Nincs fordított, eldobott,
  // villanásnyi vagy egymásra lógó felirat. A tolás blokkonként legfeljebb FELIRAT_MIN-nel nő, és az első olyan
  // blokknál elfogy, amelyik (a tolással együtt) legalább FELIRAT_MIN-nel a következő kezdete előtt indul.
  // Egy felirat legfeljebb MAX_FELIRAT_HOSSZ + 0,3 mp (az utolsó szó utáni ráhagyás). A felirat a klip törzsének
  // végén véget ér, az álló zárókép (és a klip vége) felirat nélküli, mint a névkiírásnál; ez az egyetlen eset,
  // amikor FELIRAT_MIN-nél rövidebb lehet. A szavak a szakaszokból jönnek, így egy kezdet csak tolás miatt érheti
  // el a törzs végét; az ilyen, nulla hosszú felirat kimarad.
  const ki = [];
  let elozoVeg = -Infinity;
  vont.forEach((b, i) => {
    const kezd = Math.max(b[0].kezd, elozoVeg);
    let veg = Math.max(b[b.length - 1].veg + 0.3, kezd + 0.8);
    const kov = vont[i + 1];
    if (kov) veg = Math.min(veg, Math.max(kov[0].kezd, kezd + FELIRAT_MIN));
    veg = Math.min(veg, tv.elotag + tv.torzs);
    elozoVeg = veg;
    const sorok = sorokra(b.map((x) => x.w), max);
    if (veg > kezd && sorok.length) ki.push({ kezd, veg, sorok });
  });
  return ki;
}

const tiszta = (s) => s.replace(/[{}\\]/g, '');

export function assKeszit({ cuek, nevkiiras, tv, formatum, betu }) {
  const { w, h } = formatum;
  const alap = Math.min(w, h);
  const fs = Math.round(alap * 0.045);
  const nevFs = Math.round(alap * 0.05);
  const titFs = Math.round(alap * 0.036);
  const oldal = Math.round(w * 0.05);
  const sorok = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Felirat,${betu},${fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(fs / 16))},0,2,${oldal},${oldal},${Math.round(h * 0.06)},1`,
    `Style: Nev,${betu},${nevFs},&H00FFFFFF,&H00FFFFFF,&H60000000,&H00000000,-1,0,0,0,100,100,0,0,3,${Math.round(nevFs * 0.35)},0,1,${oldal},${oldal},${Math.round(h * 0.2)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...cuek.map((c) => `Dialogue: 0,${assIdo(c.kezd)},${assIdo(c.veg)},Felirat,,0,0,0,,${c.sorok.map(tiszta).join('\\N')}`),
  ];
  if (nevkiiras) {
    const kezd = tv.elotag + nevkiiras.tol;
    const veg = Math.min(kezd + nevkiiras.hossz, tv.elotag + tv.torzs);
    if (veg > kezd) {
      const titulus = nevkiiras.titulus ? `\\N{\\b0\\fs${titFs}}${tiszta(nevkiiras.titulus)}` : '';
      sorok.push(`Dialogue: 1,${assIdo(kezd)},${assIdo(veg)},Nev,,0,0,0,,{\\fad(300,300)}${tiszta(nevkiiras.nev)}${titulus}`);
    }
  }
  return sorok.join('\n') + '\n';
}

// Időpont tizedmásodpercre: "0:08.4", "12:03.0", "2:57:11.4".
function tizedIdo(sec) {
  const t = Math.round(sec * 10);
  const h = Math.floor(t / 36000), m = Math.floor(t / 600) % 60;
  const s = `${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// Az előnézethez: a klip égetett feliratának szövege jóváhagyásra (a cuek a feliratok() kimenete, az első
// formátum tördelésével). Fejléc, majd feliratonként egy sor: kimeneti kezdőidő, két szóköz, szöveg.
export function feliratSzoveg({ nev, szakaszok, hossz = null, nevkiiras = null, cuek, aranyok = [] }) {
  const sorok = [
    `Klip: ${nev}`,
    `Szakaszok (forrásidő): ${szakaszok.map((s) => `${tizedIdo(s.tol)}–${tizedIdo(s.ig)}`).join(', ')}`,
  ];
  if (hossz !== null) sorok.push(`Hossz: ${tizedIdo(hossz)}`);
  if (nevkiiras) sorok.push(`Névkiírás: ${nevkiiras.nev}${nevkiiras.titulus ? ` – ${nevkiiras.titulus}` : ''}`);
  const [elso, ...tobbi] = aranyok;
  const elter = [...new Set(tobbi.filter((a) => MAX_SOR[a] !== MAX_SOR[elso]))];
  if (elter.length) sorok.push(`Tördelés: ${elso} szerint; a ${elter.join(', ')} változatban a szöveg ugyanaz, csak máshol törik.`);
  sorok.push('');
  if (cuek.length) for (const c of cuek) sorok.push(`${tizedIdo(c.kezd)}  ${c.sorok.join(' ')}`);
  else sorok.push('(a szakaszokban nincs felirat)');
  return sorok.join('\n') + '\n';
}
