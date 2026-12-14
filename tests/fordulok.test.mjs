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

Deno.test('fordulók: >> és taps vág, a 3,6 mp-es szünet még nem', () => {
  const f = fordulokKeszit(szavakBeolvas(MINTA));
  assert.equal(f.length, 3);
  assert.deepEqual(f[0], { kezd: 0, veg: 0.5, szavak: ['Jó', 'estét.'], taps: false });
  assert.deepEqual(f[1], { kezd: 1, veg: 5.3, szavak: ['Köszönöm', 'szépen.', 'Új', 'mondat.'], taps: false });
  assert.equal(f[2].taps, true);
});

Deno.test('fordulók: a mondatközi 2,1 mp-es szünet nem vág', () => {
  const sz = [{ t: 10, w: 'Azt' }, { t: 10.4, w: 'gondolom,' }, { t: 12.5, w: 'hogy' }, { t: 12.8, w: 'jó.' }];
  const f = fordulokKeszit(sz);
  assert.equal(f.length, 1);
  assert.deepEqual(f[0].szavak, ['Azt', 'gondolom,', 'hogy', 'jó.']);
});

Deno.test('fordulók: pontosan 4 mp csend vág, az abszolút időtől függetlenül (lebegőpontos hiba nélkül)', () => {
  for (const [a, b] of [[0.3, 4.3], [7200.3, 7204.3], [2.3, 6.3]]) {
    const f = fordulokKeszit([{ t: a, w: 'egy.' }, { t: b, w: 'kettő.' }]);
    assert.equal(f.length, 2, `${a} → ${b}`);
  }
  assert.equal(fordulokKeszit([{ t: 0.3, w: 'egy' }, { t: 4.29, w: 'kettő' }]).length, 1);
});

Deno.test('fordulók szövege: rövidítés hosszú fordulónál', () => {
  const sok = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.4, w: `s${i}` }));
  const sor = fordulokSzoveg(fordulokKeszit(sok)).trim();
  assert.match(sor, /0:00\s+0:08\s+s0 s1 s2 s3 s4 s5 s6 s7 … s14 s15 s16 s17 s18 s19$/);
  const rovid = fordulokSzoveg(fordulokKeszit(szavakBeolvas(MINTA))).split('\n');
  assert.match(rovid[0], /Jó estét\.$/);
  assert.match(rovid[2], /\[taps\]$/);
  // hosszú (óránál hosszabb) fordulónál is egy oszlopban marad a szöveg
  const hosszu = fordulokSzoveg([{ kezd: 7200, veg: 7200 + 3700, szavak: ['a'], taps: false }, { kezd: 7300, veg: 7310, szavak: ['b'], taps: false }]).split('\n');
  assert.equal(hosszu[0].indexOf(' a'), hosszu[1].indexOf(' b'));
});
