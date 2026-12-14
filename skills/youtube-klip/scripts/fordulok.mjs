// Szóidős átirat (.szavak.txt) → tömör megszólaláslista (.fordulok.txt).
//
// Futtatás:  deno run --allow-read --allow-write fordulok.mjs <felvetel.hu-orig.szavak.txt>
// Soronként: kezdet  hossz  első 8 szó … utolsó 6 szó   (a [taps] külön sor)

import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { szavakBeolvas } from './lib/szavak.mjs';
import { fordulokKeszit, fordulokSzoveg } from './lib/fordulok.mjs';

const be = process.argv[2];
if (!be || !be.endsWith('.szavak.txt')) {
  console.error('Használat: deno run --allow-read --allow-write fordulok.mjs <felvetel.szavak.txt>');
  process.exit(2);
}
const fordulok = fordulokKeszit(szavakBeolvas(readFileSync(be, 'utf8')));
const ki = be.replace(/\.szavak\.txt$/, '.fordulok.txt');
writeFileSync(ki, fordulokSzoveg(fordulok), 'utf8');
console.log(`OK  fordulók: ${fordulok.length}`);
console.log(ki);
