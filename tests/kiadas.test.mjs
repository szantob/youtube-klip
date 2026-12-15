import assert from 'node:assert/strict';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { athelyez, kiad, kiadottHozzaad, kiadottOlvas, utkozesek, utkozesUzenet } from '../skills/youtube-klip/scripts/lib/kiadas.mjs';

function temp(fn) {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-kiad-' });
  try {
    fn(dir);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

const YT = { tipus: 'youtube', id: 'abc' };

Deno.test('utkozesek: más videó azonos nevű klipje az OUT-ban', () => temp((dir) => {
  const out = path.join(dir, 'out');
  mkdirSync(out);
  writeFileSync(path.join(out, 'Anna.mp4'), 'régi');
  assert.deepEqual(utkozesek(out, ['anna.mp4', 'bela.mp4'], new Map()), ['anna.mp4']);
  assert.deepEqual(utkozesek(path.join(dir, 'nincs'), ['anna.mp4'], new Map()), []);
  // macOS: NFD alakú fájlnév az OUT-ban, NFC alakú klipnév
  writeFileSync(path.join(out, 'interju\u0301.mp4'), 'régi');
  assert.deepEqual(utkozesek(out, ['Interjú.mp4'], new Map()), ['Interjú.mp4']);
}));

Deno.test('utkozesek: a saját kiadott fájl csak addig saját, amíg ugyanaz a fájl (méret, módosítás ideje)', () => temp((dir) => {
  const out = path.join(dir, 'out');
  mkdirSync(out);
  const anna = path.join(out, 'Anna.mp4');
  writeFileSync(anna, 'ez a videó adta ki');
  kiadottHozzaad(dir, YT, anna);
  assert.deepEqual(utkozesek(out, ['anna.mp4'], kiadottOlvas(dir, YT)), []);
  // a felhasználó törölte, egy másik videó kiadta ugyanezen a néven: már nem a miénk
  rmSync(anna);
  writeFileSync(anna, 'egy másik videó klipje, más hosszal');
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), ['Anna.mp4']);
  // azonos méret, más módosítási idő
  writeFileSync(anna, 'ez a videó adta ki');
  utimesSync(anna, new Date(2020, 0, 1), new Date(2020, 0, 1));
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), ['Anna.mp4']);
  // az újrakiadás frissíti a feljegyzést
  kiadottHozzaad(dir, YT, anna);
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), []);
}));

// A munkamappa csak azt tudja, hogy ő adta-e ki a fájlt; ha nem tudja, az nem jelenti, hogy más videóé:
// a munkamappa azóta törlődhetett, vagy a helyi felvétel máshová kerülhetett.
Deno.test('utkozesUzenet: semleges ok, és a felhasználót kell megkérdezni', () => {
  const u = utkozesUzenet('/x/Kivagasok', ['Anna.mp4', 'Anna_9x16.mp4']);
  assert.ok(u.includes('/x/Kivagasok') && u.includes('Anna.mp4, Anna_9x16.mp4'), u);
  assert.match(u, /^Már van ilyen nevű kész klip/);
  assert.match(u, /nem tudja, hogy ő készítette-e/);
  assert.match(u, /másik videó/);
  assert.match(u, /munkamappát azóta törölték/);
  assert.match(u, /máshová került/);
  assert.match(u, /Kérdezd meg a felhasználót/);
  assert.match(u, /más nevet/);
  assert.doesNotMatch(u, /nem ennek a videónak/);
});

Deno.test('kiadott.json: más forrás (azonos nevű helyi fájl) feljegyzése nem számít sajátnak', () => temp((dir) => {
  const out = path.join(dir, 'out');
  mkdirSync(out);
  const anna = path.join(out, 'Anna.mp4');
  writeFileSync(anna, 'első esemény');
  const a = { tipus: 'helyi', ertek: '/a/C0001.mp4', meret: 10, modositva: 1 };
  const b = { tipus: 'helyi', ertek: '/b/C0001.mp4', meret: 10, modositva: 1 };
  kiadottHozzaad(dir, a, anna);
  assert.equal(kiadottOlvas(dir, a).size, 1);
  assert.equal(kiadottOlvas(dir, b).size, 0);
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, b)), ['Anna.mp4']);
  // a másik forrás kiadása a régi forrás feljegyzéseit megtartja: forrásonként egy feljegyzés
  const bela = path.join(out, 'Bela.mp4');
  writeFileSync(bela, 'második esemény');
  kiadottHozzaad(dir, b, bela);
  assert.deepEqual([...kiadottOlvas(dir, b).keys()], ['bela.mp4']);
  assert.deepEqual([...kiadottOlvas(dir, a).keys()], ['anna.mp4']);
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, a)), []);
  assert.deepEqual(utkozesek(out, ['Bela.mp4'], kiadottOlvas(dir, a)), ['Bela.mp4']);
  // a régi forrás újrakiadása sem viszi el a másikét
  kiadottHozzaad(dir, a, anna);
  assert.deepEqual([...kiadottOlvas(dir, b).keys()], ['bela.mp4']);
  const j = JSON.parse(readFileSync(path.join(dir, 'kesz', 'kiadott.json'), 'utf8'));
  assert.equal(j.kiadasok.length, 2);
}));

Deno.test('kiadott.json: a korábbi, egyforrású { forras, fajlok } alak is olvasható, és hozzáadáskor megmarad', () => temp((dir) => {
  const out = path.join(dir, 'out');
  mkdirSync(out);
  mkdirSync(path.join(dir, 'kesz'));
  const anna = path.join(out, 'Anna.mp4');
  writeFileSync(anna, 'korábban kiadva');
  const st = statSync(anna);
  writeFileSync(path.join(dir, 'kesz', 'kiadott.json'),
    JSON.stringify({ forras: YT, fajlok: [{ nev: 'Anna.mp4', meret: st.size, mtimeMs: st.mtimeMs }] }));
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), []);
  const masik = { tipus: 'youtube', id: 'xyz' };
  const bela = path.join(out, 'Bela.mp4');
  writeFileSync(bela, 'másik videó');
  kiadottHozzaad(dir, masik, bela);
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), []);
  assert.deepEqual([...kiadottOlvas(dir, masik).keys()], ['bela.mp4']);
}));

Deno.test('kiadott.json: olvasás, hozzáadás, hibás és régi formátumú fájl', () => temp((dir) => {
  assert.equal(kiadottOlvas(dir, YT).size, 0);
  const out = path.join(dir, 'out');
  mkdirSync(out);
  for (const n of ['Anna.mp4', 'Béla_9x16.mp4']) writeFileSync(path.join(out, n), n);
  kiadottHozzaad(dir, YT, path.join(out, 'Anna.mp4'));
  kiadottHozzaad(dir, YT, path.join(out, 'Anna.mp4'));
  kiadottHozzaad(dir, YT, path.join(out, 'Béla_9x16.mp4'));
  assert.deepEqual([...kiadottOlvas(dir, YT).keys()], ['anna.mp4', 'béla_9x16.mp4']);
  const j = JSON.parse(readFileSync(path.join(dir, 'kesz', 'kiadott.json'), 'utf8'));
  assert.equal(j.kiadasok.length, 1);
  assert.deepEqual(j.kiadasok[0].forras, YT);
  assert.deepEqual(j.kiadasok[0].fajlok.map((f) => f.nev), ['Anna.mp4', 'Béla_9x16.mp4']);
  writeFileSync(path.join(dir, 'kesz', 'kiadott.json'), '{ hibás');
  assert.equal(kiadottOlvas(dir, YT).size, 0);
  // korábbi változat: csak nevek, azonosítás nélkül → nem bizonyítható, hogy a fájl a miénk
  writeFileSync(path.join(dir, 'kesz', 'kiadott.json'), JSON.stringify(['Anna.mp4']));
  assert.equal(kiadottOlvas(dir, YT).size, 0);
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

// Az induláskori ütközésvizsgálat és a kiadás között percek telnek el (letöltés, render): közben egy másik
// futás (pl. egy háttérben futó másik videó vágása) ugyanilyen nevű klipet tehet az OUT-ba. Azt nem írjuk felül.
Deno.test('kiad: közvetlenül az áthelyezés előtt újra megnézi, kié a célfájl', () => temp((dir) => {
  const out = path.join(dir, 'out');
  const kesz = path.join(dir, 'kesz');
  mkdirSync(out);
  mkdirSync(kesz);
  // induláskor még nincs ütközés
  assert.deepEqual(utkozesek(out, ['Anna.mp4'], kiadottOlvas(dir, YT)), []);
  // közben egy másik futás kiadja a saját Anna.mp4-ét
  const idegen = path.join(out, 'Anna.mp4');
  writeFileSync(idegen, 'másik videó klipje');
  const tmp = path.join(kesz, 'Anna.mp4');
  writeFileSync(tmp, 'új, ellenőrzött');
  assert.throws(() => kiad(tmp, out, dir, YT), (e) => {
    assert.match(e.message, /nem írom felül/);
    assert.ok(e.message.includes(tmp), e.message);
    assert.ok(e.message.includes('Anna.mp4'), e.message);
    return true;
  });
  assert.equal(readFileSync(idegen, 'utf8'), 'másik videó klipje');
  assert.equal(readFileSync(tmp, 'utf8'), 'új, ellenőrzött');
  assert.equal(kiadottOlvas(dir, YT).size, 0);

  // a saját, korábban kiadott fájlt lecseréli, és feljegyzi
  const bela = path.join(kesz, 'Bela.mp4');
  writeFileSync(bela, 'első');
  assert.equal(kiad(bela, out, dir, YT), path.join(out, 'Bela.mp4'));
  writeFileSync(bela, 'második, hosszabb');
  kiad(bela, out, dir, YT);
  assert.equal(readFileSync(path.join(out, 'Bela.mp4'), 'utf8'), 'második, hosszabb');
  assert.ok(!existsSync(bela));
  assert.deepEqual(utkozesek(out, ['Bela.mp4'], kiadottOlvas(dir, YT)), []);
}));

// A közbeni ütközés feloldása: csak a kiad() jegyzi fel a kiadott fájlt a kiadott.json-ba. Ha Claude a kesz/-beli
// változatot kézzel másolná az OUT-ba, a munkamappa nem tudna róla, és a klip következő javítása újra „Már van
// ilyen nevű” hibával állna meg. Ezért az üzenet és a SKILL Hibák-sora is újrafuttatást mond, kézi másolást nem.
Deno.test('kiad: a közbeni ütközés üzenete és a SKILL Hibák-sora újrafuttatást mond, kézi másolást nem', async () => {
  await temp((dir) => {
    const out = path.join(dir, 'out');
    mkdirSync(out);
    mkdirSync(path.join(dir, 'kesz'));
    writeFileSync(path.join(out, 'Anna.mp4'), 'másik videó klipje');
    const tmp = path.join(dir, 'kesz', 'Anna.mp4');
    writeFileSync(tmp, 'új');
    assert.throws(() => kiad(tmp, out, dir, YT), (e) => {
      assert.match(e.message, /félre/);
      assert.match(e.message, /futtasd újra/);
      assert.match(e.message, /ne másold/);
      return true;
    });
  });
  const skill = await Deno.readTextFile(new URL('../skills/youtube-klip/SKILL.md', import.meta.url));
  const sor = skill.slice(skill.indexOf('## Hibák')).split('\n').find((s) => s.startsWith('| ') && s.includes('Közben ugyanilyen nevű'));
  assert.ok(sor, 'nincs „Közben ugyanilyen nevű” sor a Hibák-táblában');
  const teendo = sor.split(' | ').slice(1).join(' | ');
  assert.doesNotMatch(teendo, /másold a helyére/);
  assert.match(teendo, /futtasd újra/);
  assert.match(teendo, /ne másold/);
  assert.match(teendo, /kiadott\.json/);
});

// A spec hibatáblája ugyanazt mondja, mint a „Kiadás és névütközés” rész: az induláskori ütközésnél a felhasználót
// kell megkérdezni (nem „más videóé, más nevet kér”), és a render alatti ütközésnek is van sora.
Deno.test('spec Hibakezelés: a névütközés sorai a megvalósított viselkedést írják le', async () => {
  const spec = await Deno.readTextFile(new URL('../docs/superpowers/specs/2026-12-14-vagolista-design.md', import.meta.url));
  const sorok = spec.slice(spec.indexOf('## 4. Hibakezelés')).split('\n').filter((s) => s.startsWith('| '));
  assert.ok(!sorok.some((s) => s.includes('Más videó azonos nevű')), 'a hibatábla még „más videó” klipjéről beszél');
  const indulas = sorok.find((s) => s.includes('nem ez a munkamappa adott ki'));
  assert.ok(indulas, 'nincs sor az induláskori névütközésre');
  assert.match(indulas, /2-es kód/);
  assert.match(indulas, /megkérdezni/);
  const kozben = sorok.find((s) => s.includes('render alatt'));
  assert.ok(kozben, 'nincs sor a render alatti névütközésre');
  assert.match(kozben, /nem írja felül/);
  assert.match(kozben, /`kesz\/`/);
});
