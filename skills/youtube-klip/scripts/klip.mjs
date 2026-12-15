// Vágólista → kész klipek.
//
// Futtatás (env.sh után):  deno run -A "$YK_SCRIPTS/klip.mjs" <vagolista.json> [--elonezet]
//   --elonezet  csak ellenőrző képek a munka/<id>/elonezet/ mappába, klip nem készül
// Kilépési kód: 0 minden OK, 1 valamelyik klip hibás, 2 hibás bemenet.

import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tervKeszit } from './lib/vagolista.mjs';
import { idovonal } from './lib/idovonal.mjs';
import { szakaszLetolt, forrasAzonosito } from './lib/letoltes.mjs';
import { szavakBeolvas } from './lib/szavak.mjs';
import { javit, feliratok, assKeszit, alapBetu, feliratSzoveg } from './lib/felirat.mjs';
import { grafKeszit, kimenetMeret, kivagasTeglalap } from './lib/graf.mjs';
import { videoAdat, loudnormJson, mertHiba, klipEllenoriz, savHosszak, ffmpegAssVan, ASS_HIANY } from './lib/ellenorzes.mjs';
import { futtat } from './lib/futtat.mjs';
import { parseIdo, formatIdo } from './lib/ido.mjs';
import { kiadottOlvas, kiadottHozzaad, utkozesek, athelyez } from './lib/kiadas.mjs';

function kilep(kod, uzenetek) {
  for (const u of uzenetek) console.error(u);
  process.exit(kod);
}

const HASZNALAT = 'Használat: deno run -A klip.mjs <vagolista.json> [--elonezet]';
const argv = process.argv.slice(2);
// ismeretlen kapcsoló (pl. --elonezet=1) ne induljon el csendben teljes renderként
const ismeretlen = argv.filter((a) => a.startsWith('-') && a !== '--elonezet');
const poz = argv.filter((a) => !a.startsWith('-'));
if (ismeretlen.length || poz.length !== 1) {
  kilep(2, [...(ismeretlen.length ? [`Ismeretlen kapcsoló: ${ismeretlen.join(' ')}`] : []), HASZNALAT]);
}
const elonezet = argv.includes('--elonezet');
const vlFajl = poz[0];
const { OUT, WORK } = process.env;
if (!OUT || !WORK) kilep(2, ['Hiányzik az OUT vagy a WORK: előbb töltsd be az env.sh-t.']);

let vl;
try {
  vl = JSON.parse(readFileSync(vlFajl, 'utf8'));
} catch (e) {
  kilep(2, [`A vágólista nem olvasható: ${e.message}`]);
}
if (!vl || typeof vl !== 'object' || Array.isArray(vl)) kilep(2, ['A vágólista nem JSON-objektum.']);

// Profilok: a felső szintű "profil" és a klipek saját "profil" mezője; mindegyiket egyszer töltjük be.
// Az azonosító mappanév a profilok alatt, ezért csak betű, szám, pont, _ és - lehet benne.
const PROFIL_MINTA = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const profilIdk = new Set();
for (const [hely, x] of [['profil', vl?.profil], ...(Array.isArray(vl?.klipek) ? vl.klipek : [])
  .map((k, i) => [`${i + 1}. klip, profil`, k && typeof k === 'object' ? k.profil : undefined])]) {
  if (x === undefined || x === null) continue;
  if (typeof x !== 'string' || !PROFIL_MINTA.test(x) || x.includes('..')) {
    kilep(2, [`Érvénytelen profilazonosító (${hely}): ${JSON.stringify(x)} – ékezet nélküli, kötőjeles név kell, pl. "kovacs-anna".`]);
  }
  profilIdk.add(x);
}
const profilok = {};
for (const id of profilIdk) {
  const dir = path.join(process.env.YK_PROFILOK ?? path.join(os.homedir(), '.youtube-klip', 'profilok'), id);
  const pf = path.join(dir, 'profil.json');
  if (!existsSync(pf)) kilep(2, [`Nincs ilyen profil: ${id} (${pf})`]);
  try {
    profilok[id] = { adat: JSON.parse(readFileSync(pf, 'utf8')), dir };
  } catch (e) {
    kilep(2, [`A profil nem olvasható: ${e.message}`]);
  }
}

const { terv, hibak } = tervKeszit(vl, { vagolistaDir: path.dirname(path.resolve(vlFajl)), profilok });
if (!terv) kilep(2, ['A vágólista hibás:', ...hibak.map((h) => `  - ${h}`)]);

const munkaDir = path.join(WORK, terv.forras.id);

// A videó hossza a felirat lépésben írt cim.txt-ből („<cím> | <hossz>”; a cím is tartalmazhat „ | ”-t).
// Ha a hossz ismert, a videó vége utáni szakasz már letöltés előtt hiba (különben két szakaszpróba és egy
// teljes letöltés után derülne ki). Ha nincs cim.txt, vagy nem értelmezhető, megyünk tovább.
function videoHossz() {
  try {
    const sor = readFileSync(path.join(munkaDir, 'cim.txt'), 'utf8').split(/\r?\n/)[0];
    const i = sor.lastIndexOf(' | ');
    return i < 0 ? NaN : parseIdo(sor.slice(i + 3));
  } catch {
    return NaN;
  }
}
if (terv.forras.tipus === 'youtube') {
  const hossz = videoHossz();
  if (Number.isFinite(hossz)) {
    const tul = terv.klipek.flatMap((k) => k.szakaszok.flatMap((s, i) => (s.ig > hossz + 1
      ? [`${k.nev} ${i + 1}. szakasza (${formatIdo(s.ig)}) a videó vége (${formatIdo(hossz)}) után ér véget`]
      : [])));
    if (tul.length) kilep(2, ['A vágólista hibás:', ...tul.map((h) => `  - ${h}`)]);
  }
}

// Az OUT közös minden videónak: más videó (vagy azonos nevű másik helyi felvétel) kész klipjét nem írjuk
// felül (az előnézet is szól, hogy már a jóváhagyás előtt kiderüljön).
const forrasJel = forrasAzonosito(terv.forras);
const utk = utkozesek(OUT, terv.klipek.flatMap((k) => k.formatumok.map((f) => `${k.nev}${f.utotag}.mp4`)), kiadottOlvas(munkaDir, forrasJel));
if (utk.length) {
  kilep(2, [`Már van ilyen nevű kész klip a(z) ${OUT} mappában, és nem ennek a videónak a vágásaiból való (vagy azóta lecserélték): ${utk.join(', ')}. ` +
    'Adj a klipnek más nevet (pl. dátummal vagy helyszínnel); a régit csak a felhasználó kérésére töröld.']);
}
try {
  // Felirat és névkiírás (előnézetben is) az ffmpeg „ass” szűrőjével készül: ha hiányzik, ne induljon a munka.
  if (terv.klipek.some((k) => k.felirat || k.nevkiiras) && !ffmpegAssVan()) kilep(2, [ASS_HIANY]);
  for (const d of ['szakaszok', 'naplo', 'elonezet', 'kesz']) mkdirSync(path.join(munkaDir, d), { recursive: true });
  if (!elonezet) mkdirSync(OUT, { recursive: true });
} catch (e) {
  kilep(2, [`A munka nem indítható: ${e.message}`]);
}

function ffmpeg(args, nev) {
  const r = futtat('ffmpeg', args, { cwd: munkaDir });
  writeFileSync(path.join(munkaDir, 'naplo', `${nev}.log`), `ffmpeg ${args.map((a) => JSON.stringify(a)).join(' ')}\n\n${r.hiba}`, 'utf8');
  if (r.kod !== 0) throw new Error(`ffmpeg-hiba (${nev}), napló: naplo/${nev}.log\n${r.hiba.trim().split('\n').slice(-10).join('\n')}`);
  return r;
}

function szavakFajl() {
  for (const n of ['felvetel.hu-orig.szavak.txt', 'felvetel.hu.szavak.txt']) {
    if (existsSync(path.join(munkaDir, n))) return path.join(munkaDir, n);
  }
  const e = readdirSync(munkaDir).find((n) => n.endsWith('.szavak.txt'));
  return e ? path.join(munkaDir, e) : null;
}

let szavak = null;
function atirat() {
  if (!szavak) {
    const sf = szavakFajl();
    if (!sf) throw new Error('A felirathoz nincs átirat (*.szavak.txt) a munkamappában; előbb a felirat- és átiratlépés kell.');
    szavak = szavakBeolvas(readFileSync(sf, 'utf8'));
  }
  return szavak;
}

function szakaszKepek(klip, forras, bemenetek, tv, kepek) {
  const rajz = klip.formatumok.filter((f) => f.mod === 'kivagas')
    .map((f) => kivagasTeglalap(forras, f))
    .map((r) => `drawbox=x=${r.x}:y=${r.y}:w=${r.w}:h=${r.h}:color=yellow:t=6`);
  const vf = [...rajz, 'scale=960:-2'].join(',');
  bemenetek.szakaszok.forEach((sf, i) => {
    const L = tv.szakaszok[i].hossz;
    // a képsáv lehet kicsit rövidebb a szakasznál (a letöltés ±0,5 mp-et enged): a zárókocka a kép végéről
    const v = savHosszak(sf).video;
    const vege = Math.max(Math.min(L, v ?? L) - 0.2, 0);
    for (const [nev, t] of [['eleje', Math.min(0.2, L / 2)], ['vege', vege]]) {
      const ki = path.join(munkaDir, 'elonezet', `${klip.nev}_${i + 1}_${nev}.jpg`);
      ffmpeg(['-hide_banner', '-nostats', '-y', '-ss', t.toFixed(3), '-i', sf, '-frames:v', '1', '-vf', vf, '-update', '1', ki], `elonezet_${klip.nev}_${i + 1}_${nev}`);
      kepek.push(ki);
    }
  });
}

function mintaIdo(klip, tv, cuek) {
  if (klip.nevkiiras) return Math.min(tv.elotag + klip.nevkiiras.tol + 0.6, tv.teljes - 0.1);
  if (cuek.length) return (cuek[0].kezd + cuek[0].veg) / 2;
  return Math.min(tv.elotag + 1, tv.teljes - 0.1);
}

const jelentes = [];
const kepek = [];
const feliratSzovegek = [];
// Hibaelszigetelés: a klipszintű lépések (letöltés, hangmérés, előnézeti képek, átirat) hibája a klip minden
// formátumát érinti, és mindegyik várt fájl HIBA-sort kap; egy formátum hibája (ffmpeg, ellenőrzés, áthelyezés)
// csak azt a formátumot, a többi elkészül.
terv.klipek.forEach((klip, ki) => {
  const fajlnev = (f) => `${klip.nev}${f.utotag}.mp4`;
  let tv, bemenetek, forras, mert = null;
  try {
    tv = idovonal(klip);
    bemenetek = { szakaszok: klip.szakaszok.map((s) => szakaszLetolt(terv.forras, s.tol, s.ig, munkaDir, console.log)) };
    forras = videoAdat(bemenetek.szakaszok[0]);
    if (elonezet) {
      szakaszKepek(klip, forras, bemenetek, tv, kepek);
      // Jóváhagyásra: a felirat szövege úgy, ahogy beég (javítások után, az első formátum tördelésével).
      if (klip.felirat) {
        const aranyok = klip.formatumok.map((f) => f.arany);
        const cuek = feliratok(javit(atirat(), klip.felirat.javitasok), tv, aranyok[0]);
        const fajl = path.join(munkaDir, 'elonezet', `${klip.nev}.felirat.txt`);
        writeFileSync(fajl, feliratSzoveg({ nev: klip.nev, szakaszok: klip.szakaszok, hossz: tv.teljes, nevkiiras: klip.nevkiiras, cuek, aranyok }), 'utf8');
        feliratSzovegek.push(fajl);
      }
    } else {
      mert = loudnormJson(ffmpeg(grafKeszit({ klip, bemenetek, mod: 'hang' }), `${klip.nev}_hangmeres`).hiba);
      const mh = mertHiba(mert);
      if (mh) throw new Error(mh);
    }
  } catch (err) {
    // előnézetben nem készül mp4, ott a klip neve a jelentés sora
    if (elonezet) jelentes.push({ fajl: klip.nev, ok: false, hibak: [err.message], adatok: {} });
    else for (const f of klip.formatumok) jelentes.push({ fajl: fajlnev(f), ok: false, hibak: [err.message], adatok: {} });
    return;
  }
  for (const f0 of klip.formatumok) {
    const formatum = kimenetMeret(f0, forras);
    const jel = formatum.utotag || '_16x9';
    let assFajl = null;
    try {
      const cuek = klip.felirat ? feliratok(javit(atirat(), klip.felirat.javitasok), tv, formatum.arany) : [];
      if (klip.felirat || klip.nevkiiras) {
        // a munkamappa közös (pl. háttérben futó render mellett egy előnézet): a folyamat azonosítója a névben,
        // hogy ne írják felül egymás feliratfájlját; a klipnév szándékosan nem kerül bele (ass= escape nélkül)
        assFajl = `felirat-${process.pid}-${ki}${jel}.ass`;
        writeFileSync(path.join(munkaDir, assFajl), assKeszit({ cuek, nevkiiras: klip.nevkiiras, tv, formatum, betu: alapBetu() }), 'utf8');
      }
      const kozos = { klip, formatum, forras, fps: forras.fps, bemenetek, assFajl };
      if (elonezet) {
        const kep = path.join(munkaDir, 'elonezet', `${klip.nev}${jel}_minta.jpg`);
        ffmpeg(grafKeszit({ ...kozos, mod: 'kep', kepIdo: mintaIdo(klip, tv, cuek), kimenet: kep }), `elonezet_${klip.nev}${jel}`);
        kepek.push(kep);
        continue;
      }
      const tmp = path.join(munkaDir, 'kesz', fajlnev(formatum));
      ffmpeg(grafKeszit({ ...kozos, mod: 'teljes', mert, kimenet: tmp }), `${klip.nev}${jel}`);
      const e = klipEllenoriz(tmp, tv.teljes);
      let fajl = tmp;
      if (e.ok) {
        fajl = path.join(OUT, path.basename(tmp));
        athelyez(tmp, fajl);
        kiadottHozzaad(munkaDir, forrasJel, fajl);
      }
      jelentes.push({ fajl, ...e });
    } catch (err) {
      jelentes.push({ fajl: elonezet ? `${klip.nev}${jel} (előnézet)` : fajlnev(formatum), ok: false, hibak: [err.message], adatok: {} });
    } finally {
      if (assFajl) rmSync(path.join(munkaDir, assFajl), { force: true });
    }
  }
});

console.log('');
if (elonezet && kepek.length) {
  console.log('ELŐNÉZET');
  for (const k of kepek) console.log(`  ${k}`);
}
for (const f of feliratSzovegek) console.log(`Felirat szövege: ${f}`);
let rossz = 0;
for (const j of jelentes) {
  if (j.ok) {
    const a = j.adatok;
    console.log(`OK    ${j.fajl}  ${a.video.toFixed(1)} mp  ${a.lufs} LUFS  csúcs ${a.tp} dBTP`);
  } else {
    rossz++;
    console.log(`HIBA  ${j.fajl}`);
    for (const h of j.hibak) console.log(`      ${h}`);
  }
}
process.exit(rossz ? 1 : 0);
