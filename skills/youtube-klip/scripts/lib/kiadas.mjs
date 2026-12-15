// Kiadás az OUT mappába. Az OUT-ot minden videó közösen használja, ezért a munkamappa feljegyzi
// (kesz/kiadott.json), mely fájlokat adta már ki; más videó azonos nevű klipjét nem írjuk felül.
// Egy név csak akkor számít a sajátunknak, ha (1) a feljegyzés ugyanabból a forrásból való (helyi forrásnál
// a munkamappa a fájlnévből lesz, így két azonos nevű felvétel ugyanazt a mappát kapja), és (2) az OUT-ban
// most is ugyanaz a fájl van (méret és módosítási idő), amelyet kiadtunk: ha azóta a felhasználó törölte,
// és egy másik videó kiadott ugyanilyen nevűt, az már nem a miénk.
// kiadott.json: { "kiadasok": [{ "forras": <forrás azonosítója>, "fajlok": [{ "nev", "meret", "mtimeMs" }] }] },
// forrásonként egy bejegyzés: ha két azonos nevű helyi felvétel felváltva kerül sorra, egyik sem felejti el a sajátját.
// A korábbi, egyetlen forrást tároló { "forras", "fajlok" } alakot is olvassuk (egy bejegyzésnek számít).

import path from 'node:path';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';

// NTFS-en és alapértelmezett APFS-en a kis-/nagybetű, APFS-en az NFC/NFD alak sem számít
const kulcs = (nev) => nev.normalize('NFC').toLowerCase();
const kiadottFajl = (munkaDir) => path.join(munkaDir, 'kesz', 'kiadott.json');

const ervenyes = (f) => f && typeof f.nev === 'string' && Number.isFinite(f.meret) && Number.isFinite(f.mtimeMs);
const ugyanaz = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Az összes forrás feljegyzése ([{ forras, fajlok }]); a régi (csak neveket tartalmazó) vagy hibás fájl
// üresnek számít: abból nem dönthető el, hogy az OUT-beli fájl a miénk-e.
function bejegyzesek(munkaDir) {
  try {
    const j = JSON.parse(readFileSync(kiadottFajl(munkaDir), 'utf8'));
    if (!j || typeof j !== 'object' || Array.isArray(j)) return [];
    const nyers = Array.isArray(j.kiadasok) ? j.kiadasok : [j];
    return nyers.filter((b) => b && typeof b === 'object' && 'forras' in b && Array.isArray(b.fajlok))
      .map((b) => ({ forras: b.forras, fajlok: b.fajlok.filter(ervenyes) }));
  } catch {
    return [];
  }
}

// Az ebből a forrásból kiadott fájlok feljegyzése.
const lista = (munkaDir, forras) => bejegyzesek(munkaDir).find((b) => ugyanaz(b.forras, forras))?.fajlok ?? [];

export function kiadottOlvas(munkaDir, forras) {
  return new Map(lista(munkaDir, forras).map((f) => [kulcs(f.nev), { meret: f.meret, mtimeMs: f.mtimeMs }]));
}

// A már az OUT-ba került fájl feljegyzése (az athelyez után); a régi bejegyzést lecseréli. Csak ennek a
// forrásnak a feljegyzése változik, a többi forrásé megmarad.
export function kiadottHozzaad(munkaDir, forras, fajl) {
  const nev = path.basename(fajl);
  const st = statSync(fajl);
  const mind = bejegyzesek(munkaDir);
  let sajat = mind.find((b) => ugyanaz(b.forras, forras));
  if (!sajat) mind.push(sajat = { forras, fajlok: [] });
  sajat.fajlok = sajat.fajlok.filter((f) => kulcs(f.nev) !== kulcs(nev));
  sajat.fajlok.push({ nev, meret: st.size, mtimeMs: st.mtimeMs });
  mkdirSync(path.dirname(kiadottFajl(munkaDir)), { recursive: true });
  writeFileSync(kiadottFajl(munkaDir), JSON.stringify({ kiadasok: mind }, null, 2) + '\n', 'utf8');
}

// A fajlnevek közül azok, amelyek már megvannak az OUT-ban, de nem ez a munkamappa adta ki őket
// (vagy azóta a helyükön más fájl van).
export function utkozesek(outDir, fajlnevek, kiadott) {
  const bent = new Map();
  try {
    for (const n of readdirSync(outDir)) bent.set(kulcs(n), n);
  } catch {
    return [];
  }
  const sajat = (n) => {
    const k = kiadott.get(kulcs(n));
    if (!k) return false;
    try {
      const st = statSync(path.join(outDir, bent.get(kulcs(n))));
      return st.size === k.meret && st.mtimeMs === k.mtimeMs;
    } catch {
      return false;
    }
  };
  return fajlnevek.filter((n) => bent.has(kulcs(n)) && !sajat(n));
}

// Ütközéskor a munkamappa csak annyit tud, hogy a fájlt nem ő adta ki (vagy azóta más fájl van a helyén);
// ebből nem következik, hogy más videóé: a munkamappa (benne a kiadott.json) azóta törlődhetett, vagy a helyi
// felvétel máshová került. Ezt csak a felhasználó tudja megmondani.
export function utkozesUzenet(outDir, nevek) {
  return `Már van ilyen nevű kész klip a(z) ${outDir} mappában: ${nevek.join(', ')}. ` +
    'Ez a munkamappa nem tudja, hogy ő készítette-e: lehet egy másik videó klipje, de az is lehet, hogy a munkamappát ' +
    'azóta törölték, a helyi felvétel máshová került, vagy a fájlt azóta lecserélték. Kérdezd meg a felhasználót, hogy ' +
    'ugyanennek a klipnek az újrakészítése-e: ha igen, és kifejezetten jóváhagyja a régi fájl cseréjét, a régit tedd félre ' +
    'vagy töröld, és futtasd újra; különben adj a klipnek más nevet (pl. dátummal vagy helyszínnel).';
}

// Az ellenőrzött fájl a helyére: a régit lecseréli. Más kötetre (EXDEV) másol. Ha a régi nem
// cserélhető (pl. Windowson nyitva van egy lejátszóban), az új a tmp helyén marad, és ezt az üzenet megmondja.
export function athelyez(tmp, cel) {
  const nemIrhato = (e) => new Error(`A régi ${cel} nem írható felül (valószínűleg nyitva van egy lejátszóban): zárd be, és futtasd újra. ` +
    `Az új, ellenőrzött változat itt van: ${tmp} (${e.code ?? e.message})`);
  try {
    rmSync(cel, { force: true });
    renameSync(tmp, cel);
  } catch (e) {
    if (e.code !== 'EXDEV') throw nemIrhato(e);
    try {
      copyFileSync(tmp, cel);
    } catch (e2) {
      throw nemIrhato(e2);
    }
    rmSync(tmp, { force: true });
  }
}

// Az ellenőrzött klip (tmp, a kesz/ mappában) kiadása az OUT-ba, feljegyzéssel. Az induláskori ütközésvizsgálat
// óta percek telhettek el (letöltés, render), és közben egy másik futás (pl. egy háttérben futó másik videó
// vágása) ugyanilyen nevű klipet tehetett az OUT-ba: ezért közvetlenül az áthelyezés előtt újra megnézzük.
// Ha a célfájl nem a miénk, nem írjuk felül; az új változat a tmp helyén marad, és ezt az üzenet megmondja.
// Feloldása újrafuttatás (a régi félretéve), nem kézi másolás: a kiadott.json-ba csak ez a függvény ír.
export function kiad(tmp, outDir, munkaDir, forras) {
  const nev = path.basename(tmp);
  const cel = path.join(outDir, nev);
  if (utkozesek(outDir, [nev], kiadottOlvas(munkaDir, forras)).length) {
    throw new Error(`Közben ugyanilyen nevű kész klip került a(z) ${outDir} mappába, amelyet nem ez a munkamappa adott ki ` +
      `(pl. egy közben futó másik vágás): ${nev}; nem írom felül. Az új, ellenőrzött változat itt van: ${tmp}. ` +
      'Kérdezd meg a felhasználót, melyik maradjon. Ha az új, és jóváhagyja a régi cseréjét: a régit tedd félre ' +
      '(nevezd át, pl. …_regi.mp4), és futtasd újra a vágást; az újat kézzel ne másold át, mert akkor ez a munkamappa ' +
      'nem jegyzi fel (kesz/kiadott.json), és a klip következő javítása újra jóváhagyást kérne. Különben adj a klipnek más nevet.');
  }
  athelyez(tmp, cel);
  kiadottHozzaad(munkaDir, forras, cel);
  return cel;
}
