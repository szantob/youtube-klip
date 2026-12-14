import assert from 'node:assert/strict';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { athelyez, kiadottHozzaad, kiadottOlvas, utkozesek } from '../skills/youtube-klip/scripts/lib/kiadas.mjs';

function temp(fn) {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-kiad-' });
  try {
    fn(dir);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

Deno.test('utkozesek: más videó azonos nevű klipje az OUT-ban', () => temp((dir) => {
  const out = path.join(dir, 'out');
  mkdirSync(out);
  writeFileSync(path.join(out, 'Anna.mp4'), 'régi');
  assert.deepEqual(utkozesek(out, ['anna.mp4', 'bela.mp4'], new Set()), ['anna.mp4']);
  assert.deepEqual(utkozesek(out, ['anna.mp4'], new Set(['anna.mp4'])), []);
  assert.deepEqual(utkozesek(path.join(dir, 'nincs'), ['anna.mp4'], new Set()), []);
  // macOS: NFD alakú fájlnév az OUT-ban, NFC alakú klipnév
  writeFileSync(path.join(out, 'interjú.mp4'), 'régi');
  assert.deepEqual(utkozesek(out, ['Interjú.mp4'], new Set()), ['Interjú.mp4']);
}));

Deno.test('kiadott.json: olvasás, hozzáadás, hibás fájl', () => temp((dir) => {
  assert.equal(kiadottOlvas(dir).size, 0);
  kiadottHozzaad(dir, 'Anna.mp4');
  kiadottHozzaad(dir, 'anna.mp4');
  kiadottHozzaad(dir, 'Béla_9x16.mp4');
  assert.deepEqual([...kiadottOlvas(dir)], ['anna.mp4', 'béla_9x16.mp4']);
  assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'kesz', 'kiadott.json'), 'utf8')), ['Anna.mp4', 'Béla_9x16.mp4']);
  writeFileSync(path.join(dir, 'kesz', 'kiadott.json'), '{ hibás');
  assert.equal(kiadottOlvas(dir).size, 0);
}));

Deno.test('athelyez: felülírja a régit; ha nem lehet, érthető hiba, az új megmarad', () => temp((dir) => {
  const tmp = path.join(dir, 'uj.mp4');
  const cel = path.join(dir, 'x.mp4');
  writeFileSync(tmp, 'új');
  writeFileSync(cel, 'régi');
  athelyez(tmp, cel);
  assert.equal(readFileSync(cel, 'utf8'), 'új');
  assert.ok(!existsSync(tmp));

  const tmp2 = path.join(dir, 'uj2.mp4');
  const zarolt = path.join(dir, 'z.mp4');
  writeFileSync(tmp2, 'új');
  mkdirSync(zarolt);
  writeFileSync(path.join(zarolt, 'benne.txt'), 'x');
  assert.throws(() => athelyez(tmp2, zarolt), (e) => {
    assert.match(e.message, /nem írható felül/);
    assert.ok(e.message.includes(tmp2), e.message);
    return true;
  });
  assert.equal(readFileSync(tmp2, 'utf8'), 'új');
}));
