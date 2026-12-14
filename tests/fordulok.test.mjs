import assert from 'node:assert/strict';
import { szavakBeolvas } from '../skills/youtube-klip/scripts/lib/szavak.mjs';
import { fordulokKeszit, fordulokSzoveg } from '../skills/youtube-klip/scripts/lib/fordulok.mjs';

const MINTA = [
  '00:00:00.000  Jó',
  '00:00:00.500  estét.',
  '00:00:01.000  >>',
  '00:00:01.000  Köszönöm',
  '00:00:01.400  szépen.',
  '00:00:05.000  Új',
  '00:00:05.300  mondat.',
  '00:00:06.000  >>',
  '00:00:06.000  [taps]',
  'szemét sor',
].join('\r\n');

Deno.test('szavakBeolvas', () => {
  const sz = szavakBeolvas(MINTA);
  assert.equal(sz.length, 9);
  assert.deepEqual(sz[1], { t: 0.5, w: 'estét.' });
});

Deno.test('fordulók: >>, 2 mp szünet és taps', () => {
  const f = fordulokKeszit(szavakBeolvas(MINTA));
  assert.equal(f.length, 4);
  assert.deepEqual(f[0], { kezd: 0, veg: 0.5, szavak: ['Jó', 'estét.'], taps: false });
  assert.deepEqual(f[1].szavak, ['Köszönöm', 'szépen.']);
  assert.equal(f[2].kezd, 5);
  assert.equal(f[3].taps, true);
});

Deno.test('fordulók szövege: rövidítés hosszú fordulónál', () => {
  const sok = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.4, w: `s${i}` }));
  const sor = fordulokSzoveg(fordulokKeszit(sok)).trim();
  assert.match(sor, /0:00\s+0:08\s+s0 s1 s2 s3 s4 s5 s6 s7 … s14 s15 s16 s17 s18 s19$/);
  const rovid = fordulokSzoveg(fordulokKeszit(szavakBeolvas(MINTA))).split('\n');
  assert.match(rovid[0], /Jó estét\.$/);
  assert.match(rovid[3], /\[taps\]$/);
});
