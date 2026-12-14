// Kiadás az OUT mappába. Az OUT-ot minden videó közösen használja, ezért a munkamappa feljegyzi
// (kesz/kiadott.json), mely fájlokat adta már ki; más videó azonos nevű klipjét nem írjuk felül.

import path from 'node:path';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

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
