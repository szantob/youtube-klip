// Kiadás az OUT mappába. Az OUT-ot minden videó közösen használja, ezért a munkamappa feljegyzi
// (kesz/kiadott.json), mely fájlokat adta már ki; más videó azonos nevű klipjét nem írjuk felül.

import path from 'node:path';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

// NTFS-en és alapértelmezett APFS-en a kis-/nagybetű, APFS-en az NFC/NFD alak sem számít
const kulcs = (nev) => nev.normalize('NFC').toLowerCase();
const kiadottFajl = (munkaDir) => path.join(munkaDir, 'kesz', 'kiadott.json');

function lista(munkaDir) {
  try {
    const l = JSON.parse(readFileSync(kiadottFajl(munkaDir), 'utf8'));
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function kiadottOlvas(munkaDir) {
  return new Set(lista(munkaDir).map(kulcs));
}

export function kiadottHozzaad(munkaDir, nev) {
  const l = lista(munkaDir);
  if (l.some((x) => kulcs(x) === kulcs(nev))) return;
  l.push(nev);
  mkdirSync(path.dirname(kiadottFajl(munkaDir)), { recursive: true });
  writeFileSync(kiadottFajl(munkaDir), JSON.stringify(l, null, 2) + '\n', 'utf8');
}

// A fajlnevek közül azok, amelyek már megvannak az OUT-ban, de nem ez a munkamappa adta ki őket.
export function utkozesek(outDir, fajlnevek, kiadott) {
  let bent;
  try {
    bent = new Set(readdirSync(outDir).map(kulcs));
  } catch {
    return [];
  }
  return fajlnevek.filter((n) => bent.has(kulcs(n)) && !kiadott.has(kulcs(n)));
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
