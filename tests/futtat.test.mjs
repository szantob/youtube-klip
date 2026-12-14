import assert from 'node:assert/strict';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

const DENO = Deno.execPath();

Deno.test('futtat: a csendMp nélküli hívás változatlan', () => {
  const r = futtat(DENO, ['eval', 'console.log("szia"); console.error("hiba"); Deno.exit(3)']);
  assert.equal(r.kod, 3);
  assert.equal(r.ki.trim(), 'szia');
  assert.equal(r.hiba.trim(), 'hiba');
  assert.ok(!r.csend);
});

Deno.test('futtat: a hosszan némán futó programot a csendMp után leállítja', () => {
  const indul = Date.now();
  const r = futtat(DENO, ['eval', 'console.log("indul"); await new Promise((r) => setTimeout(r, 60000));'], { csendMp: 1.5 });
  const eltelt = (Date.now() - indul) / 1000;
  assert.ok(eltelt < 20, `túl sokáig futott: ${eltelt} mp`);
  assert.notEqual(r.kod, 0);
  assert.equal(r.csend, true);
  assert.match(r.ki, /indul/);
  assert.match(r.hiba, /nem írt semmit/);
});

Deno.test('futtat: a folyamatosan író programot a csendMp nem állítja le', () => {
  const kod = 'for (let i = 0; i < 8; i++) { console.error("halad " + i); await new Promise((r) => setTimeout(r, 400)); } console.log("kész");';
  const r = futtat(DENO, ['eval', kod], { csendMp: 1.5 });
  assert.equal(r.kod, 0, r.hiba);
  assert.ok(!r.csend);
  assert.equal(r.ki.trim(), 'kész');
  assert.match(r.hiba, /halad 7/);
});

Deno.test('futtat: csendMp mellett is jelzi, ha a program nem indítható', () => {
  assert.throws(() => futtat('nincs-ilyen-program-xyz', [], { csendMp: 2 }), /Nem indítható/);
});
