import assert from 'node:assert/strict';
import { javit, sorokra, feliratok, assKeszit, alapBetu, feliratSzoveg, MAX_SOR } from '../skills/youtube-klip/scripts/lib/felirat.mjs';
import { idovonal } from '../skills/youtube-klip/scripts/lib/idovonal.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const klip = (o) => ({ atmenet: 'vagas', borito: null, zaro: null, ...o });
// minden felirat (a végéről kiveve darab kivételével) legalább 0,5 mp, és nincs átfedés
const legalabbFel = (c, kiveve = 0) => {
  for (const x of c.slice(0, c.length - kiveve)) assert.ok(x.veg - x.kezd >= 0.5 - 1e-9, `túl rövid felirat: ${JSON.stringify(x)} – ${JSON.stringify(c)}`);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].kezd >= c[i - 1].veg - 1e-9, `átfedés/sorrendhiba: ${JSON.stringify(c)}`);
};

Deno.test('javit: egy- és többszavas csere, írásjel marad', () => {
  const sz = [{ t: 1, w: 'Kovát' }, { t: 2, w: 'Anna.' }, { t: 3, w: 'Kovát,' }, { t: 4, w: 'Kovátné' }];
  assert.deepEqual(javit(sz, { 'Kovát Anna': 'Kovács Anna', Kovát: 'Kovács' }).map((x) => x.w), ['Kovács Anna.', 'Kovács,', 'Kovátné']);
  assert.equal(javit(sz, {}).length, 4);
});

Deno.test('sorokra', () => {
  assert.deepEqual(sorokra(['egy', 'kettő', 'három'], 9), ['egy kettő', 'három']);
  assert.deepEqual(sorokra(['hosszúszó'], 3), ['hosszúszó']);
});

Deno.test('feliratok: borító eltolás, mondatvég, zaj szűrése, szakaszon kívüli szó', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }], borito: { mod: 'allokep', hossz: 3 } }));
  const sz = [
    { t: 9, w: 'kívül' }, { t: 10, w: 'Jó' }, { t: 10.5, w: 'estét' }, { t: 11, w: 'kívánok!' },
    { t: 11.5, w: '>>' }, { t: 12, w: 'Köszönöm' }, { t: 12.5, w: 'szépen.' }, { t: 13, w: '[taps]' },
  ];
  const c = feliratok(sz, tv, '16:9');
  assert.equal(c.length, 2);
  assert.deepEqual(c[0].sorok, ['Jó estét kívánok!']);
  kozel(c[0].kezd, 3); kozel(c[0].veg, 5);
  assert.deepEqual(c[1].sorok, ['Köszönöm szépen.']);
  kozel(c[1].kezd, 5);
});

Deno.test('feliratok: második szakasz áttűnéssel eltolva', () => {
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  const c = feliratok([{ t: 30.5, w: 'Második.' }], tv, '16:9');
  kozel(c[0].kezd, 10.2);
});

Deno.test('feliratok: áttűnés előtti utolsó 0,3 mp-ben kezdődő felirat nem vész el', () => {
  // a 2. szakasz a kimenetben 9,7 mp-nél indul; a 19,8-as szó (kimenetben 9,8) ennél később kezdődik
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  const sz = [
    { t: 15, w: 'Első.' }, { t: 19.8, w: 'Utolsó' },
    { t: 30, w: 'Második' }, { t: 30.4, w: 'rész.' }, { t: 30.6, w: 'Harmadik.' },
  ];
  const c = feliratok(sz, tv, '16:9');
  for (const x of c) assert.ok(x.veg - x.kezd >= 0.5 - 1e-9, `túl rövid vagy fordított felirat: ${JSON.stringify(x)}`);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].kezd >= c[i - 1].veg - 1e-9, `átfedés/sorrendhiba: ${JSON.stringify(c)}`);
  assert.deepEqual(c.flatMap((x) => x.sorok).join(' '), 'Első. Utolsó Második rész. Harmadik.');
  kozel(c[1].kezd, 9.8);
});

Deno.test('feliratok: áttűnésnél a vágás előtti felirat akkor is legalább 0,5 mp, ha a következő szó tol+0,25-nél jön', () => {
  // a vágási szabály szerint tol = első szó - 0,25: a 30,25-ös szó a kimenetben 9,95-nél, a 19,8-as 9,8-nál kezdődik
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  const sz = [{ t: 19.8, w: 'Utolsó.' }, { t: 30.25, w: 'Második.' }, { t: 31, w: 'Harmadik.' }];
  const c = feliratok(sz, tv, '16:9');
  assert.deepEqual(c.map((x) => x.sorok.join(' ')), ['Utolsó.', 'Második.', 'Harmadik.']);
  kozel(c[0].kezd, 9.8);
  assert.ok(c[0].veg - c[0].kezd >= 0.5 - 1e-9, `túl rövid felirat: ${JSON.stringify(c[0])}`);
  for (const x of c) assert.ok(x.veg > x.kezd, JSON.stringify(c));
  for (let i = 1; i < c.length; i++) assert.ok(c[i].kezd >= c[i - 1].veg - 1e-9, `átfedés/sorrendhiba: ${JSON.stringify(c)}`);
});

Deno.test('feliratok: sok gyors, rövid mondat nem tolja el a későbbi feliratokat', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 10 }] }));
  const sz = [...Array.from({ length: 12 }, (_, i) => ({ t: i * 0.3, w: 'Igen.' })), { t: 4, w: 'Utána' }, { t: 4.3, w: 'jön.' }];
  const c = feliratok(sz, tv, '16:9');
  // a 0,3 mp-enként jövő mondatok párosával egy feliratba kerülnek (különben 0,5 mp alatt villannának)
  assert.equal(c.length, 7);
  c.slice(0, 6).forEach((x, i) => {
    kozel(x.kezd, i * 0.6);
    assert.deepEqual(x.sorok, ['Igen. Igen.']);
  });
  kozel(c[6].kezd, 4);
  legalabbFel(c);
});

Deno.test('feliratok: a felirat nem lóg túl a klip végén', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 5 }] }));
  const c = feliratok([{ t: 4.9, w: 'Vége.' }], tv, '16:9');
  assert.equal(c.length, 1);
  assert.ok(c[0].veg <= tv.teljes + 1e-9, JSON.stringify(c));
  assert.ok(c[0].veg > c[0].kezd);
});

Deno.test('feliratok: legfeljebb 2 sor és 5 mp', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 60 }] }));
  const sz = Array.from({ length: 100 }, (_, i) => ({ t: i * 0.3, w: `szó${i}` }));
  for (const arany of ['16:9', '9:16']) {
    for (const c of feliratok(sz, tv, arany)) {
      assert.ok(c.sorok.length <= 2);
      assert.ok(c.sorok.every((s) => s.length <= MAX_SOR[arany]));
      assert.ok(c.veg - c.kezd <= 5.3 + 1e-9);
    }
  }
});

Deno.test('assKeszit: fejléc, felirat, névkiírás', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }], borito: { mod: 'allokep', hossz: 3 } }));
  const ass = assKeszit({
    cuek: [{ kezd: 3, veg: 5.5, sorok: ['első {sor}', 'második'] }],
    nevkiiras: { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő', tol: 1, hossz: 5 },
    tv, formatum: { arany: '9:16', w: 1080, h: 1920 }, betu: 'Arial',
  });
  assert.match(ass, /PlayResX: 1080\nPlayResY: 1920/);
  assert.match(ass, /Style: Felirat,Arial,49,/);
  assert.match(ass, /Dialogue: 0,0:00:03\.00,0:00:05\.50,Felirat,,0,0,0,,első sor\\Nmásodik/);
  assert.match(ass, /Dialogue: 1,0:00:04\.00,0:00:09\.00,Nev,,0,0,0,,\{\\fad\(300,300\)\}Kovács Anna\\N\{\\b0\\fs39\}országgyűlési képviselő/);
});

Deno.test('alapBetu', () => {
  assert.equal(alapBetu('darwin'), 'Helvetica');
  assert.equal(alapBetu('win32'), 'Arial');
});

Deno.test('feliratSzoveg: fejléc, névkiírás, egy felirat soronként, tizedmásodperces idő', () => {
  const sz = feliratSzoveg({
    nev: 'Kovacs_Anna',
    szakaszok: [{ tol: 10637.44, ig: 10692 }, { tol: 10700, ig: 10712.96 }],
    hossz: 72.5,
    nevkiiras: { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő' },
    cuek: [
      { kezd: 8.44, veg: 10, sorok: ['itt nőttek fel a gyermekei', 'Hódmezővásárhelyen,'] },
      { kezd: 59.96, veg: 61, sorok: ['Köszönöm.'] },
      { kezd: 723.04, veg: 725, sorok: ['Vége.'] },
    ],
    aranyok: ['16:9'],
  });
  assert.equal(sz, [
    'Klip: Kovacs_Anna',
    'Szakaszok (forrásidő): 2:57:17.4–2:58:12.0, 2:58:20.0–2:58:33.0',
    'Hossz: 1:12.5',
    'Névkiírás: Kovács Anna – országgyűlési képviselő',
    '',
    '0:08.4  itt nőttek fel a gyermekei Hódmezővásárhelyen,',
    '1:00.0  Köszönöm.',
    '12:03.0  Vége.',
    '',
  ].join('\n'));
});

Deno.test('feliratSzoveg: titulus és névkiírás nélkül, üres felirat', () => {
  const alap = { nev: 'x', szakaszok: [{ tol: 5, ig: 15 }], cuek: [], aranyok: ['16:9'] };
  const a = feliratSzoveg({ ...alap, nevkiiras: { nev: 'Teszt Elek', titulus: '' } });
  assert.match(a, /^Névkiírás: Teszt Elek$/m);
  assert.match(a, /^Szakaszok \(forrásidő\): 0:05\.0–0:15\.0$/m);
  assert.match(a, /\(a szakaszokban nincs felirat\)/);
  const b = feliratSzoveg(alap);
  assert.doesNotMatch(b, /Névkiírás|Hossz/);
});

Deno.test('feliratSzoveg: eltérő sorhosszú formátumoknál megjegyzés', () => {
  const alap = { nev: 'x', szakaszok: [{ tol: 5, ig: 15 }], cuek: [{ kezd: 1, veg: 2, sorok: ['a'] }] };
  assert.match(feliratSzoveg({ ...alap, aranyok: ['16:9', '9:16', '1:1'] }), /^Tördelés: 16:9 szerint; a 9:16, 1:1 változatban a szöveg ugyanaz, csak máshol törik\.$/m);
  assert.match(feliratSzoveg({ ...alap, aranyok: ['9:16', '16:9'] }), /^Tördelés: 9:16 szerint; a 16:9 változatban/m);
  assert.doesNotMatch(feliratSzoveg({ ...alap, aranyok: ['9:16', '1:1'] }), /Tördelés/);
  assert.doesNotMatch(feliratSzoveg({ ...alap, aranyok: ['16:9'] }), /Tördelés/);
});

Deno.test('feliratSzoveg: a javítás után égetett szöveget mutatja', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 100, ig: 110 }] }));
  const sz = [
    { t: 100.2, w: 'itt' }, { t: 100.5, w: 'nőttek' }, { t: 100.8, w: 'fel' },
    { t: 101.1, w: 'Hód' }, { t: 101.4, w: 'mező' }, { t: 101.7, w: 'vásárhelyen,' }, { t: 102, w: 'aztán.' },
  ];
  const cuek = feliratok(javit(sz, { 'Hód mező vásárhelyen': 'Hódmezővásárhelyen' }), tv, '16:9');
  const s = feliratSzoveg({ nev: 'x', szakaszok: [{ tol: 100, ig: 110 }], cuek, aranyok: ['16:9'] });
  assert.match(s, /^0:00\.2  itt nőttek fel Hódmezővásárhelyen, aztán\.$/m);
});

Deno.test('feliratok: a rövidítés és a sorszám (Dr., 2026.) nem mondatvég', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }] }));
  const a = feliratok([{ t: 1, w: 'Dr.' }, { t: 1.3, w: 'Kovács' }, { t: 1.6, w: 'Anna' }, { t: 1.9, w: 'elmondta.' }], tv, '16:9');
  assert.deepEqual(a.map((c) => c.sorok.join(' ')), ['Dr. Kovács Anna elmondta.']);
  const b = feliratok([{ t: 1, w: '2026.' }, { t: 1.3, w: 'január' }, { t: 1.6, w: '20.' }, { t: 1.9, w: 'óta,' }, { t: 2.2, w: 'stb.' }, { t: 2.5, w: 'kész.' }], tv, '16:9');
  assert.deepEqual(b.map((c) => c.sorok.join(' ')), ['2026. január 20. óta, stb. kész.']);
});

Deno.test('feliratok: a többszavas zajjelölés ([Taps és nevetés]) sem ég be', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }] }));
  const sz = [
    { t: 1, w: 'Köszönöm.' }, { t: 2, w: '[Taps' }, { t: 2.3, w: 'és' }, { t: 2.6, w: 'nevetés]' },
    { t: 4, w: 'Folytatom' }, { t: 4.3, w: '[zene]' }, { t: 4.6, w: 'tovább.' },
  ];
  const szoveg = feliratok(sz, tv, '16:9').map((c) => c.sorok.join(' ')).join(' | ');
  assert.equal(szoveg, 'Köszönöm. | Folytatom tovább.');
});

Deno.test('feliratok: lezáratlan [ nem nyel el minden további szót', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }] }));
  const sz = [{ t: 1, w: '[hibás' }, ...Array.from({ length: 12 }, (_, i) => ({ t: 1.3 + i * 0.3, w: `szó${i}` }))];
  const szoveg = feliratok(sz, tv, '16:9').map((c) => c.sorok.join(' ')).join(' ');
  assert.match(szoveg, /szó0 .*szó11$/);
});

Deno.test('javit: az üres csere a szót írásjelestül elhagyja, nem marad üres szó vagy üres felirat', () => {
  const sz = javit([{ t: 1, w: 'a' }, { t: 2, w: 'öö,' }, { t: 3, w: 'b' }], { 'öö': '' });
  assert.deepEqual(sz.map((x) => x.w), ['a', 'b']);
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }] }));
  assert.deepEqual(feliratok(sz, tv, '16:9').map((c) => c.sorok.join(' ')), ['a b']);
  const c = feliratok(javit([{ t: 1, w: 'öö' }, { t: 5, w: 'b' }], { 'öö': ' ' }), tv, '16:9');
  assert.ok(c.every((x) => x.sorok.length > 0), JSON.stringify(c));
  assert.deepEqual(c.map((x) => x.sorok.join(' ')), ['b']);
  // üres szó a bemenetben (pl. kézzel szerkesztett átirat) sem ad üres feliratot
  const d = feliratok([{ t: 1, w: ' ' }, { t: 5, w: 'b' }], tv, '16:9');
  assert.deepEqual(d.map((x) => x.sorok.join(' ')), ['b']);
});

Deno.test('feliratok: áttűnés utáni tolásnál a következő, azonos szakaszbeli felirat sem villan', () => {
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 100, ig: 110 }, { tol: 200, ig: 210 }] }));
  const sz = [{ t: 109.6, w: 'Na.' }, { t: 200.02, w: 'Igen.' }, { t: 200.45, w: 'Tehát' }, { t: 200.9, w: 'ez' }];
  const c = feliratok(sz, tv, '16:9');
  legalabbFel(c);
  assert.equal(c.map((x) => x.sorok.join(' ')).join(' '), 'Na. Igen. Tehát ez');
});

Deno.test('feliratok: egy szakaszon belül a gyorsan követett rövid mondat is legalább 0,5 mp', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }] }));
  const c = feliratok([{ t: 5, w: 'Jó?' }, { t: 5.2, w: 'Akkor' }, { t: 5.5, w: 'mehetünk.' }, { t: 9, w: 'Utána.' }], tv, '16:9');
  legalabbFel(c);
  assert.ok(c[0].veg - c[0].kezd >= 0.5 - 1e-9);
});

// rögzített seedű álvéletlen (mulberry32)
function veletlen(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

Deno.test('feliratok: véletlen szósorozaton minden felirat (az utolsó kivételével) legalább 0,5 mp, nincs átfedés', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 60 }] }));
  for (const seed of [1, 7, 42, 2026]) {
    const r = veletlen(seed);
    let t = 1;
    const sz = Array.from({ length: 60 }, (_, i) => {
      const x = { t, w: `s${i}${r() < 0.35 ? '.' : ''}` };
      t += 0.15 + r() * 0.45;
      return x;
    });
    for (const arany of ['16:9', '9:16']) {
      const c = feliratok(sz, tv, arany);
      legalabbFel(c, 1);
      assert.equal(c.flatMap((x) => x.sorok).join(' ').split(' ').length, 60, 'szó veszett el');
    }
  }
});

Deno.test('feliratok: az utolsó felirat a törzs végén véget ér, nem lóg rá az álló záróképre', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 10 }], borito: { mod: 'allokep', hossz: 2 }, zaro: { mod: 'allokep', hossz: 3 } }));
  assert.equal(tv.utotag, 3);
  const c = feliratok([{ t: 8, w: 'Köszönöm' }, { t: 9.9, w: 'szépen.' }], tv, '16:9');
  assert.ok(c.length >= 1);
  const utolso = c[c.length - 1];
  assert.ok(utolso.veg <= tv.elotag + tv.torzs + 1e-9, `${utolso.veg} > ${tv.elotag + tv.torzs}`);
  assert.ok(utolso.veg > utolso.kezd);
});
