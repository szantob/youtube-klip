import assert from 'node:assert/strict';
import path from 'node:path';
import { tervKeszit, youtubeId, FORMATUMOK } from '../skills/youtube-klip/scripts/lib/vagolista.mjs';

const URL1 = 'https://www.youtube.com/watch?v=abcDEF12345';
const opt = { vagolistaDir: path.resolve('/vl'), letezik: () => true };
const egy = (klip, extra = {}) => ({ forras: URL1, klipek: [{ nev: 'a', szakaszok: [{ tol: '1:00', ig: '1:30' }], ...klip }], ...extra });
const hibaval = (vl, minta, o = opt) => {
  const { terv, hibak } = tervKeszit(vl, o);
  assert.equal(terv, null);
  assert.ok(hibak.some((h) => h.includes(minta)), `nincs ilyen hiba: ${minta}\n${hibak.join('\n')}`);
};

Deno.test('youtubeId', () => {
  assert.equal(youtubeId(URL1), 'abcDEF12345');
  assert.equal(youtubeId('https://youtu.be/abc123?t=5'), 'abc123');
  assert.equal(youtubeId('https://www.youtube.com/shorts/xyz'), 'xyz');
  assert.equal(youtubeId('https://www.youtube.com/live/q1'), 'q1');
  assert.equal(youtubeId('https://example.com/'), null);
  assert.equal(youtubeId('https://m.youtube.com/watch?v=abcDEF12345'), 'abcDEF12345');
  assert.equal(youtubeId('https://www.youtube-nocookie.com/embed/abcDEF12345'), 'abcDEF12345');
  // más host ?v= paramétere, hasonló nevű host, és útvonalként veszélyes azonosító nem megy át
  assert.equal(youtubeId('https://example.com/watch?v=abcdefgh'), null);
  assert.equal(youtubeId('https://notyoutu.be/abcdefgh'), null);
  assert.equal(youtubeId('https://www.youtube.com/watch?v=..'), null);
  assert.equal(youtubeId('https://youtu.be/..%2F..%2Fx'), null);
  assert.equal(youtubeId('https://www.youtube.com/watch?v=C:abc123'), null);
});

Deno.test('minimális vágólista alapértékekkel', () => {
  const { terv, hibak } = tervKeszit(egy({}), opt);
  assert.deepEqual(hibak, []);
  assert.deepEqual(terv.forras, { tipus: 'youtube', ertek: URL1, id: 'abcDEF12345' });
  const k = terv.klipek[0];
  assert.equal(k.nev, 'a');
  assert.equal(k.atmenet, 'vagas');
  assert.deepEqual(k.szakaszok, [{ tol: 60, ig: 90 }]);
  assert.equal(k.borito, null); assert.equal(k.zaro, null);
  assert.equal(k.nevkiiras, null); assert.equal(k.felirat, null);
  assert.deepEqual(k.formatumok, [{ arany: '16:9', w: 1920, h: 1080, utotag: '', mod: 'illeszt', kozep: 0.5 }]);
});

Deno.test('helyi forrás', () => {
  const { terv } = tervKeszit({ ...egy({}), forras: 'video 1.mp4' }, opt);
  assert.deepEqual(terv.forras, { tipus: 'helyi', ertek: path.resolve('/vl', 'video 1.mp4'), id: 'video_1' });
  hibaval({ ...egy({}), forras: 'nincs.mp4' }, 'nincs ilyen fájl', { ...opt, letezik: () => false });
});

Deno.test('szakaszhibák', () => {
  hibaval(egy({ szakaszok: [{ tol: '1:30', ig: '1:00' }] }), '1. klip, 1. szakasz: az ig legyen későbbi a tolnál');
  hibaval(egy({ szakaszok: [{ tol: '1:00', ig: '1:00' }] }), 'az ig legyen későbbi a tolnál');
  hibaval(egy({ szakaszok: [{ tol: 'x', ig: '1:00' }] }), 'érvénytelen tol');
  hibaval(egy({ szakaszok: [] }), 'nincs megadva szakasz');
  hibaval(egy({ atmenet: 'attunes', szakaszok: [{ tol: 1, ig: 1.5 }, { tol: 5, ig: 9 }] }), 'áttűnéshez 0,6 mp-nél hosszabb szakasz kell');
  hibaval(egy({ atmenet: 'csuszas' }), 'ismeretlen atmenet');
});

Deno.test('névhibák', () => {
  hibaval(egy({ nev: 'a/b' }), 'a névben nem lehet');
  hibaval(egy({ nev: '' }), 'hiányzik a nev');
  hibaval({ forras: URL1, klipek: [{ nev: 'x', szakaszok: [{ tol: 0, ig: 1 }] }, { nev: 'x', szakaszok: [{ tol: 0, ig: 1 }] }] }, 'ez a név már szerepel');
  hibaval({ forras: URL1, klipek: [] }, 'a klipek lista üres');
});

Deno.test('borító, zárókép, névkiírás, felirat', () => {
  const { terv, hibak } = tervKeszit(egy({
    borito: { kep: 'b.png' },
    zaro: { kep: '/abs/z.png', mod: 'rausztatva', hossz: 2 },
    nevkiiras: { nev: 'Kovács Anna' },
    felirat: true,
  }), opt);
  assert.deepEqual(hibak, []);
  const k = terv.klipek[0];
  assert.deepEqual(k.borito, { kep: path.resolve('/vl', 'b.png'), mod: 'allokep', hossz: 3 });
  assert.deepEqual(k.zaro, { kep: path.resolve('/abs/z.png'), mod: 'rausztatva', hossz: 2 });
  assert.deepEqual(k.nevkiiras, { nev: 'Kovács Anna', titulus: '', tol: 1, hossz: 5 });
  assert.deepEqual(k.felirat, { javitasok: {} });
});

Deno.test('kiegészítő hibák', () => {
  hibaval(egy({ borito: { kep: 'b.png', mod: 'forgo' } }), 'ismeretlen mod');
  hibaval(egy({ zaro: { kep: 'z.png', mod: 'indexkep' } }), 'ismeretlen mod');
  hibaval(egy({ borito: { kep: 'b.png', mod: 'rausztatva', hossz: 40 } }), 'nem lehet hosszabb a klipnél');
  hibaval(egy({ borito: { kep: 'b.png', hossz: 0.5 } }), 'legalább 1 mp');
  hibaval(egy({ borito: { mod: 'allokep' } }), 'hiányzik a kep');
  hibaval(egy({ borito: { kep: 'b.png' } }), 'nincs ilyen kép', { ...opt, letezik: (p) => !p.endsWith('b.png') });
  hibaval(egy({ nevkiiras: {} }), 'hiányzik a nev');
  hibaval(egy({ felirat: { javitasok: ['x'] } }), 'a javitasok legyen');
});

Deno.test('további ellenőrzések: névkiírás a klip után, titulus, arany, ráúsztatott képek', () => {
  const tiz = { szakaszok: [{ tol: 0, ig: 10 }] };
  hibaval(egy({ ...tiz, nevkiiras: { nev: 'X', tol: 50 } }), 'a névkiírás a klip vége után kezdődne');
  hibaval(egy({ nevkiiras: { nev: 'X', titulus: 7 } }), 'a titulus szöveg legyen');
  hibaval(egy({ formatumok: [{ arany: 'constructor' }] }), 'ismeretlen arany');
  hibaval(egy({ formatumok: [{ arany: 'toString' }] }), 'ismeretlen arany');
  hibaval(egy({ ...tiz, borito: { kep: 'b.png', mod: 'rausztatva', hossz: 6 }, zaro: { kep: 'z.png', mod: 'rausztatva', hossz: 6 } }),
    'a ráúsztatott borító és zárókép együtt hosszabb a klipnél');
  const { hibak } = tervKeszit(egy({ ...tiz, borito: { kep: 'b.png', mod: 'rausztatva', hossz: 4 }, zaro: { kep: 'z.png', mod: 'rausztatva', hossz: 5 } }), opt);
  assert.deepEqual(hibak, []);
});

Deno.test('formátumok', () => {
  const { terv } = tervKeszit(egy({ formatumok: [{ arany: '9:16', kozep: 0.42 }, { arany: '1:1', mod: 'elmosott' }] }), opt);
  assert.deepEqual(terv.klipek[0].formatumok, [
    { arany: '9:16', w: 1080, h: 1920, utotag: '_9x16', mod: 'kivagas', kozep: 0.42 },
    { arany: '1:1', w: 1080, h: 1080, utotag: '_1x1', mod: 'elmosott', kozep: 0.5 },
  ]);
  hibaval(egy({ formatumok: [{ arany: '4:3' }] }), 'ismeretlen arany');
  hibaval(egy({ formatumok: [{ arany: '9:16' }, { arany: '9:16' }] }), 'kétszer szerepel');
  hibaval(egy({ formatumok: [{ arany: '9:16', kozep: 2 }] }), 'a kozep 0 és 1 közötti szám');
  hibaval(egy({ formatumok: [] }), 'legalább egy formátum kell');
  assert.equal(FORMATUMOK['1:1'].utotag, '_1x1');
});

Deno.test('profil: alapértékek, a klip felülírja, null kikapcsol', () => {
  const profil = {
    nev: 'Kovács Anna',
    borito: { kep: 'borito.png' },
    nevkiiras: { titulus: 'országgyűlési képviselő' },
    formatumok: [{ arany: '9:16' }],
  };
  const o = { ...opt, profilok: { kovacs: { adat: profil, dir: path.resolve('/p') } } };
  const { terv } = tervKeszit(egy({}, { profil: 'kovacs' }), o);
  const k = terv.klipek[0];
  assert.equal(k.borito.kep, path.resolve('/p', 'borito.png'));
  assert.deepEqual(k.nevkiiras, { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő', tol: 1, hossz: 5 });
  assert.equal(k.formatumok[0].arany, '9:16');
  const k2 = tervKeszit(egy({ borito: null, formatumok: [{ arany: '16:9' }] }, { profil: 'kovacs' }), o).terv.klipek[0];
  assert.equal(k2.borito, null);
  assert.equal(k2.formatumok[0].arany, '16:9');
});

Deno.test('profil klipenként: a klip saját profilja, a felső szintű csak alapérték, null = nincs profil', () => {
  const kovacs = { adat: { nev: 'Kovács Anna', nevkiiras: { titulus: 'képviselő' }, borito: { kep: 'b.png' } }, dir: path.resolve('/p/kovacs') };
  const o = { ...opt, profilok: { kovacs } };
  const sz = [{ tol: 0, ig: 10 }];
  // felső szintű profil nélkül: csak a Kovacs-klip kapja meg
  const t1 = tervKeszit({ forras: URL1, klipek: [
    { nev: 'Kovacs', profil: 'kovacs', szakaszok: sz },
    { nev: 'Kiss_Anna', szakaszok: sz },
  ] }, o);
  assert.deepEqual(t1.hibak, []);
  const [v, k] = t1.terv.klipek;
  assert.deepEqual(v.nevkiiras, { nev: 'Kovács Anna', titulus: 'képviselő', tol: 1, hossz: 5 });
  assert.equal(v.borito.kep, path.resolve('/p/kovacs', 'b.png'));
  assert.equal(k.nevkiiras, null);
  assert.equal(k.borito, null);
  // felső szintű profil + egy klip "profil": null → annak nincs profilja
  const t2 = tervKeszit({ forras: URL1, profil: 'kovacs', klipek: [
    { nev: 'Kovacs', szakaszok: sz },
    { nev: 'Kiss_Anna', profil: null, szakaszok: sz, nevkiiras: { nev: 'Kiss Anna' } },
  ] }, o);
  assert.deepEqual(t2.hibak, []);
  assert.equal(t2.terv.klipek[0].nevkiiras.nev, 'Kovács Anna');
  assert.deepEqual(t2.terv.klipek[1].nevkiiras, { nev: 'Kiss Anna', titulus: '', tol: 1, hossz: 5 });
  assert.equal(t2.terv.klipek[1].borito, null);
  // be nem töltött profil
  hibaval(egy({ profil: 'nincs' }), 'ismeretlen profil: nincs', o);
  hibaval(egy({ profil: 5 }), 'a profil', o);
});

Deno.test('profil: a klip objektuma egy szint mélyen összefésül a profiléval', () => {
  const adat = {
    nev: 'Kovács Anna',
    nevkiiras: { titulus: 'országgyűlési képviselő' },
    borito: { kep: 'b.png' },
    felirat: { javitasok: { A: 'B' } },
  };
  const o = { ...opt, profilok: { kovacs: { adat, dir: path.resolve('/p') } } };
  const klipje = (k) => {
    const { terv, hibak } = tervKeszit(egy(k, { profil: 'kovacs' }), o);
    assert.deepEqual(hibak, []);
    return terv.klipek[0];
  };
  assert.deepEqual(klipje({ nevkiiras: { tol: 3 } }).nevkiiras, { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő', tol: 3, hossz: 5 });
  assert.deepEqual(klipje({ borito: { hossz: 2 } }).borito, { kep: path.resolve('/p', 'b.png'), mod: 'allokep', hossz: 2 });
  // saját kép a vágólista mappájából
  assert.equal(klipje({ borito: { kep: 'sajat.png' } }).borito.kep, path.resolve('/vl', 'sajat.png'));
  assert.deepEqual(klipje({ felirat: true }).felirat, { javitasok: { A: 'B' } });
  assert.deepEqual(klipje({ felirat: { javitasok: { C: 'D' } } }).felirat, { javitasok: { A: 'B', C: 'D' } });
  assert.equal(klipje({ nevkiiras: null }).nevkiiras, null);
  assert.equal(klipje({ felirat: false }).felirat, null);
  // profil nélkül a felirat: true üres javításlista
  assert.deepEqual(tervKeszit(egy({ felirat: true }), opt).terv.klipek[0].felirat, { javitasok: {} });
});

Deno.test('kimeneti fájlnév-ütközés (kis- és nagybetűtől függetlenül)', () => {
  const sz = [{ tol: 0, ig: 1 }];
  const ket = (k1, k2) => ({ forras: URL1, klipek: [{ szakaszok: sz, ...k1 }, { szakaszok: sz, ...k2 }] });
  hibaval(ket({ nev: 'Interju' }, { nev: 'interju' }), '2. klip: ez a kimeneti fájlnév már foglalt: interju.mp4');
  hibaval(ket({ nev: 'a', formatumok: [{ arany: '9:16' }] }, { nev: 'a_9x16' }), 'ez a kimeneti fájlnév már foglalt: a_9x16.mp4');
  hibaval(ket({ nev: 'a', formatumok: [{ arany: '1:1' }] }, { nev: 'A_1X1' }), 'ez a kimeneti fájlnév már foglalt: A_1X1.mp4');
  hibaval(ket({ nev: 'a_1x1' }, { nev: 'a', formatumok: [{ arany: '16:9' }, { arany: '1:1' }] }), 'ez a kimeneti fájlnév már foglalt: a_1x1.mp4');
  // NFC („ú” egy kódpont) és NFD („u” + ékezet) alak macOS-en (APFS) ugyanaz a fájl
  hibaval(ket({ nev: 'interj\u00fa' }, { nev: 'interju\u0301' }), 'ez a kimeneti fájlnév már foglalt');
  // pontos névegyezésnél csak a régi hibaüzenet jön, nem kettő
  const { hibak } = tervKeszit(ket({ nev: 'x' }, { nev: 'x' }), opt);
  assert.deepEqual(hibak, ['2. klip: ez a név már szerepel: x']);
});

Deno.test('különböző kimeneti fájlnevek nem ütköznek', () => {
  const sz = [{ tol: 0, ig: 1 }];
  const { terv, hibak } = tervKeszit({
    forras: URL1,
    klipek: [
      { nev: 'a', szakaszok: sz, formatumok: [{ arany: '16:9' }, { arany: '9:16' }, { arany: '1:1' }] },
      { nev: 'b', szakaszok: sz, formatumok: [{ arany: '9:16' }] },
      { nev: 'a_16x9', szakaszok: sz },
      { nev: 'a_9x16', szakaszok: sz, formatumok: [{ arany: '9:16' }] },
    ],
  }, opt);
  assert.deepEqual(hibak, []);
  assert.equal(terv.klipek.length, 4);
});
