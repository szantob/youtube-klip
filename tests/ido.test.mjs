import assert from 'node:assert/strict';
import { parseIdo, formatIdo, assIdo, rovidIdo } from '../skills/youtube-klip/scripts/lib/ido.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

Deno.test('parseIdo: ó:pp:mm, pp:mm, mm, szám', () => {
  kozel(parseIdo('1:58:56.2'), 7136.2);
  kozel(parseIdo('2:55'), 175);
  kozel(parseIdo('56.25'), 56.25);
  kozel(parseIdo('00:00:00.900'), 0.9);
  kozel(parseIdo(12.5), 12.5);
});

Deno.test('parseIdo: hibás bemenet → NaN', () => {
  for (const x of ['', 'abc', '1:75:00', '-3', '1::2', null, undefined, -1, {}]) {
    assert.ok(Number.isNaN(parseIdo(x)), String(x));
  }
});

Deno.test('formatIdo', () => {
  assert.equal(formatIdo(7136.2), '1:58:56.200');
  assert.equal(formatIdo(0.6), '0:00:00.600');
  assert.equal(formatIdo(61.05), '0:01:01.050');
});

Deno.test('assIdo', () => {
  assert.equal(assIdo(5.32), '0:00:05.32');
  assert.equal(assIdo(3661.5), '1:01:01.50');
});

Deno.test('rovidIdo', () => {
  assert.equal(rovidIdo(59.9), '0:59');
  assert.equal(rovidIdo(175), '2:55');
  assert.equal(rovidIdo(7136.2), '1:58:56');
});
