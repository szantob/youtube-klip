import assert from 'node:assert/strict';
import { idovonal, ATTUNES, KEP_ATTUNES } from '../skills/youtube-klip/scripts/lib/idovonal.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const klip = (o) => ({ atmenet: 'vagas', borito: null, zaro: null, ...o });

Deno.test('állandók', () => {
  assert.equal(ATTUNES, 0.3);
  assert.equal(KEP_ATTUNES, 0.5);
});

Deno.test('egy szakasz, kiegészítők nélkül', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }] }));
  kozel(tv.torzs, 10); kozel(tv.teljes, 10); kozel(tv.elotag, 0);
  kozel(tv.szakaszok[0].kezd, 0); kozel(tv.szakaszok[0].hossz, 10);
});

Deno.test('két szakasz sima vágással', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 35 }] }));
  kozel(tv.szakaszok[1].kezd, 10); kozel(tv.torzs, 15);
});

Deno.test('két szakasz áttűnéssel: 0,3 mp átfedés', () => {
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  kozel(tv.szakaszok[1].kezd, 9.7); kozel(tv.torzs, 19.7);
});

Deno.test('állóképes borító és zárókép hozzáadódik, a ráúsztatott és az indexkép nem', () => {
  const sz = [{ tol: 0, ig: 10 }];
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'allokep', hossz: 3 }, zaro: { mod: 'allokep', hossz: 2 } })).teljes, 15);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'mindketto', hossz: 3 } })).elotag, 3);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'rausztatva', hossz: 3 }, zaro: { mod: 'rausztatva', hossz: 2 } })).teljes, 10);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'indexkep', hossz: 3 } })).teljes, 10);
});
