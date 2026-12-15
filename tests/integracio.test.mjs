// Teljes út helyi próbavideóval (internet nélkül). ffmpeg kell a PATH-on: előbb `source skills/youtube-klip/scripts/env.sh`.
// Egyetlen teszt lépésekkel: az előkészítés (60 mp-es forrás) csak akkor fut, ha ez a teszt fut, és a végén
// a temp mappa akkor is törlődik, ha egy lépés elbukik.

import assert from 'node:assert/strict';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, readFileSync, rmSync } from 'node:fs';

const KLIP = fileURLToPath(new URL('../skills/youtube-klip/scripts/klip.mjs', import.meta.url));

function ff(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
function probe(fajl) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,duration:stream_disposition=attached_pic', '-of', 'json', fajl], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).streams;
}
const ido = (t) => {
  const ms = Math.round(t * 1000);
  const p = (x, n = 2) => String(x).padStart(n, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};

Deno.test('integráció', async (t) => {
  const tmp = Deno.makeTempDirSync({ prefix: 'yk-int-' });
  try {
    const OUT = path.join(tmp, 'out'), WORK = path.join(tmp, 'work'), PROF = path.join(tmp, 'profilok');
    const MUNKA = path.join(WORK, 'forras');
    const klipEnv = (env, ...args) => spawnSync(Deno.execPath(), ['run', '-A', KLIP, ...args], {
      encoding: 'utf8', env: { ...process.env, OUT, WORK, YK_PROFILOK: PROF, ...env },
    });
    const klip = (...args) => klipEnv({}, ...args);

    // --- előkészítés ---
    ff(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=25:duration=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=60',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', path.join(tmp, 'forras.mp4')]);
    ff(['-f', 'lavfi', '-i', 'color=c=red:s=1280x720', '-frames:v', '1', path.join(tmp, 'borito.png')]);
    ff(['-f', 'lavfi', '-i', 'color=c=blue:s=800x800', '-frames:v', '1', path.join(tmp, 'zaro.png')]);
    mkdirSync(path.join(PROF, 'teszt'), { recursive: true });
    copyFileSync(path.join(tmp, 'borito.png'), path.join(PROF, 'teszt', 'borito.png'));
    writeFileSync(path.join(PROF, 'teszt', 'profil.json'), JSON.stringify({
      nev: 'Teszt Elek', borito: { kep: 'borito.png', mod: 'allokep', hossz: 2 }, nevkiiras: { titulus: 'próbabábu' },
    }));
    mkdirSync(MUNKA, { recursive: true });
    writeFileSync(path.join(MUNKA, 'felvetel.hu.szavak.txt'),
      Array.from({ length: 120 }, (_, i) => `${ido(i * 0.5)}  szo${i}${i % 8 === 7 ? '.' : ''}`).join('\n') + '\n');

    const VL = path.join(tmp, 'vagolista.json');
    writeFileSync(VL, JSON.stringify({
      forras: 'forras.mp4',
      profil: 'teszt',
      klipek: [
        { nev: 'egyszeru', borito: null, szakaszok: [{ tol: '0:05', ig: '0:15' }] },
        {
          nev: 'osszetett', atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }],
          zaro: { kep: 'zaro.png', hossz: 2 }, felirat: { javitasok: { szo21: 'Javított' } },
          formatumok: [{ arany: '16:9' }, { arany: '9:16', kozep: 0.3 }, { arany: '1:1', mod: 'elmosott' }],
        },
        { nev: 'rausztatott', szakaszok: [{ tol: 40, ig: 50 }], borito: { kep: 'borito.png', mod: 'rausztatva', hossz: 3 }, zaro: { kep: 'zaro.png', mod: 'rausztatva', hossz: 2 } },
        { nev: 'indexkepes', szakaszok: [{ tol: 50, ig: 55 }], borito: { kep: 'borito.png', mod: 'indexkep' } },
      ],
    }));

    const SZAKASZ = path.join(MUNKA, 'szakaszok', '10.000-20.000.mp4');
    let szakaszIdo = 0;

    await t.step('hibás vágólista: 2-es kód, magyar hibaüzenet, nincs letöltés', () => {
      const rossz = path.join(tmp, 'rossz.json');
      writeFileSync(rossz, JSON.stringify({ forras: 'forras.mp4', klipek: [{ nev: 'x', szakaszok: [{ tol: 20, ig: 10 }] }] }));
      const r = klip(rossz);
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stderr, /1\. klip, 1\. szakasz: az ig legyen későbbi a tolnál/);
      assert.ok(!existsSync(path.join(MUNKA, 'szakaszok')), 'hibás vágólistánál nem indulhat letöltés');
    });

    // olcsó futások, letöltés nélkül: egy vágólista a megadott felső szintű mezőkkel és egy klippel
    const rovid = (nev, extra, klipExtra = {}) => {
      const f = path.join(tmp, `${nev}.json`);
      writeFileSync(f, JSON.stringify({ forras: 'forras.mp4', ...extra, klipek: [{ nev: 'x', szakaszok: [{ tol: 0, ig: 2 }], ...klipExtra }] }));
      return f;
    };

    await t.step('profil: érvénytelen azonosító és hiányzó profil → 2-es kód', () => {
      for (const [extra, klipExtra] of [[{ profil: 5 }, {}], [{ profil: '../x' }, {}], [{}, { profil: '..\\teszt' }]]) {
        const r = klip(rovid('profilrossz', extra, klipExtra));
        assert.equal(r.status, 2, JSON.stringify(extra) + r.stdout + r.stderr);
        assert.match(r.stderr, /Érvénytelen profilazonosító/);
      }
      const r = klip(rovid('profilnincs', { profil: 'nincs-ilyen' }));
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stderr, /Nincs ilyen profil: nincs-ilyen/);
      assert.ok(!existsSync(path.join(MUNKA, 'szakaszok')), 'profilhibánál nem indulhat letöltés');
    });

    await t.step('előnézet: %d a klipnévben nem képsorozat-minta', () => {
      const r = klip(rovid('szazalek', {}, { nev: 'szaz %d' }), '--elonezet');
      assert.equal(r.status, 0, r.stdout + r.stderr);
      for (const f of ['szaz %d_1_eleje.jpg', 'szaz %d_1_vege.jpg', 'szaz %d_16x9_minta.jpg']) {
        const p = path.join(MUNKA, 'elonezet', f);
        assert.ok(existsSync(p), `hiányzik: ${f}`);
        assert.ok(r.stdout.includes(p), `nincs a kiírt képek között: ${p}`);
      }
    });

    await t.step('hibás bemenet: null vágólista, ismeretlen kapcsoló, két argumentum → 2-es kód', () => {
      const nul = path.join(tmp, 'null.json');
      writeFileSync(nul, 'null');
      let r = klip(nul);
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stderr, /nem JSON-objektum/);
      assert.doesNotMatch(r.stderr, /TypeError/);
      const jo = rovid('kapcsolo', {});
      for (const args of [[jo, '--elonezet=1'], [jo, '-e'], [jo, jo], []]) {
        r = klip(...args);
        assert.equal(r.status, 2, JSON.stringify(args) + r.stdout + r.stderr);
        assert.match(r.stderr, /Használat/);
      }
    });

    await t.step('YouTube-szakasz a videó vége után: hiba letöltés nélkül (cim.txt)', () => {
      const id = 'kamuVideo01';
      mkdirSync(path.join(WORK, id), { recursive: true });
      writeFileSync(path.join(WORK, id, 'cim.txt'), 'Fórum | 2. rész | 0:30\n');
      const f = path.join(tmp, 'tulvege.json');
      writeFileSync(f, JSON.stringify({ forras: `https://www.youtube.com/watch?v=${id}`, klipek: [{ nev: 'tul', szakaszok: [{ tol: '0:20', ig: '0:45' }] }] }));
      const r = klip(f, '--elonezet');
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stderr, /tul 1\. szakasza \(0:00:45\.000\) a videó vége \(0:00:30\.000\) után ér véget/);
      assert.ok(!existsSync(path.join(WORK, id, 'szakaszok')), 'nem indulhat letöltés');
    });

    await t.step('más videó azonos nevű kész klipje az OUT-ban: 2-es kód már az előnézetnél, nincs felülírás', () => {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(path.join(OUT, 'regi.mp4'), 'kamu');
      const f = rovid('utkozes', {}, { nev: 'REGI', szakaszok: [{ tol: 3, ig: 5 }] });
      for (const extra of [['--elonezet'], []]) {
        const r = klip(f, ...extra);
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.match(r.stderr, /Már van ilyen nevű kész klip/);
        assert.match(r.stderr, /REGI\.mp4/);
        assert.equal(readFileSync(path.join(OUT, 'regi.mp4'), 'utf8'), 'kamu');
        assert.ok(!existsSync(path.join(MUNKA, 'szakaszok', '3.000-5.000.mp4')), 'nem indulhat letöltés');
      }
      rmSync(OUT, { recursive: true });
    });

    await t.step('egy klip hibája a többit nem viszi magával; hiányzó átirat', () => {
      const WORK2 = path.join(tmp, 'work2');
      const f = path.join(tmp, 'atiratnelkul.json');
      writeFileSync(f, JSON.stringify({ forras: 'forras.mp4', klipek: [
        { nev: 'felir', felirat: true, szakaszok: [{ tol: 0, ig: 2 }] },
        { nev: 'sima', szakaszok: [{ tol: 0, ig: 2 }] },
      ] }));
      const r = klipEnv({ WORK: WORK2 }, f, '--elonezet');
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /HIBA  felir/);
      assert.match(r.stdout, /nincs átirat/);
      assert.ok(existsSync(path.join(WORK2, 'forras', 'elonezet', 'sima_1_eleje.jpg')), r.stdout);
    });

    await t.step('előnézet: rövidebb képsáv a szakasznál (zárókocka a kép végéről)', () => {
      ff(['-t', '9.6', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=25', '-t', '10', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', path.join(tmp, 'rovidkep.mp4')]);
      const s = probe(path.join(tmp, 'rovidkep.mp4'));
      assert.ok(Number(s.find((x) => x.codec_type === 'video').duration) < 9.7, JSON.stringify(s));
      const f = path.join(tmp, 'rovidkep.json');
      writeFileSync(f, JSON.stringify({ forras: 'rovidkep.mp4', klipek: [{ nev: 'rk', szakaszok: [{ tol: 0, ig: 10 }] }] }));
      const r = klip(f, '--elonezet');
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.ok(existsSync(path.join(WORK, 'rovidkep', 'elonezet', 'rk_1_vege.jpg')), r.stdout);
    });

    await t.step('előnézet: képek, kész klip nélkül', () => {
      const r = klip(VL, '--elonezet');
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const el = readdirSync(path.join(MUNKA, 'elonezet'));
      for (const f of ['osszetett_1_eleje.jpg', 'osszetett_2_vege.jpg', 'osszetett_9x16_minta.jpg', 'osszetett_16x9_minta.jpg', 'egyszeru_16x9_minta.jpg']) {
        assert.ok(el.includes(f), `hiányzik: ${f} (${el.join(', ')})`);
      }
      assert.ok(!existsSync(OUT) || readdirSync(OUT).length === 0, 'előnézetben nem készülhet klip');
      const szf = path.join(MUNKA, 'elonezet', 'osszetett.felirat.txt');
      const szoveg = readFileSync(szf, 'utf8');
      assert.match(szoveg, /^Klip: osszetett$/m);
      assert.match(szoveg, /^Névkiírás: Teszt Elek – próbabábu$/m);
      assert.match(szoveg, /^Tördelés: 16:9 szerint; a 9:16, 1:1 változatban/m);
      assert.match(szoveg, /^\d+:\d\d\.\d  .*szo20 Javított szo22/m);
      assert.doesNotMatch(szoveg, /szo21/);
      assert.ok(!el.includes('egyszeru.felirat.txt'), 'felirat nélküli klipnek nem kell szövegfájl');
      assert.ok(r.stdout.includes(`Felirat szövege: ${szf}`), r.stdout);
      assert.deepEqual(readdirSync(MUNKA).filter((n) => n.endsWith('.ass')), [], 'a feliratfájlok nem maradhatnak a munkamappában');
      szakaszIdo = statSync(SZAKASZ).mtimeMs;
    });

    await t.step('összeállítás: minden klip és formátum átmegy az ellenőrzésen', () => {
      const r = klip(VL);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const vart = {
        'egyszeru.mp4': [1920, 1080, 10],
        'osszetett.mp4': [1920, 1080, 23.7],
        'osszetett_9x16.mp4': [1080, 1920, 23.7],
        'osszetett_1x1.mp4': [1080, 1080, 23.7],
        'rausztatott.mp4': [1920, 1080, 10],
        'indexkepes.mp4': [1920, 1080, 5],
      };
      for (const [nev, [w, h, hossz]] of Object.entries(vart)) {
        const s = probe(path.join(OUT, nev));
        const v = s.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic);
        const a = s.find((x) => x.codec_type === 'audio');
        assert.equal(v.width, w, nev); assert.equal(v.height, h, nev);
        assert.ok(Math.abs(Number(v.duration) - hossz) <= 0.5, `${nev}: kép ${v.duration}`);
        assert.ok(Math.abs(Number(a.duration) - hossz) <= 0.5, `${nev}: hang ${a.duration}`);
      }
      assert.ok(probe(path.join(OUT, 'indexkepes.mp4')).some((x) => x.disposition?.attached_pic === 1), 'nincs beágyazott előnézeti kép');
      assert.match(r.stdout, /OK\s+.*osszetett_9x16\.mp4/);
      assert.deepEqual(readdirSync(MUNKA).filter((n) => n.endsWith('.ass')), [], 'a feliratfájlok nem maradhatnak a munkamappában');
      const { kiadasok } = JSON.parse(readFileSync(path.join(MUNKA, 'kesz', 'kiadott.json'), 'utf8'));
      assert.equal(kiadasok.length, 1);
      const kiadott = kiadasok[0];
      assert.equal(kiadott.forras.ertek, path.join(tmp, 'forras.mp4'));
      assert.deepEqual(kiadott.fajlok.map((f) => f.nev).sort(), Object.keys(vart).sort());
      for (const f of kiadott.fajlok) assert.equal(f.meret, statSync(path.join(OUT, f.nev)).size, f.nev);
    });

    await t.step('formátumonkénti hiba: a régi klip nem írható felül, a többi formátum elkészül', () => {
      // a 16:9-es fájl helyén nem üres mappa (mintha nyitva lenne egy lejátszóban); ezt a videó adta ki korábban
      mkdirSync(path.join(OUT, 'zarolt.mp4'));
      writeFileSync(path.join(OUT, 'zarolt.mp4', 'benne.txt'), 'x');
      const kf = path.join(MUNKA, 'kesz', 'kiadott.json');
      const j = JSON.parse(readFileSync(kf, 'utf8'));
      const st = statSync(path.join(OUT, 'zarolt.mp4'));
      j.kiadasok[0].fajlok.push({ nev: 'zarolt.mp4', meret: st.size, mtimeMs: st.mtimeMs });
      writeFileSync(kf, JSON.stringify(j));
      const r = klip(rovid('zarolt', {}, { nev: 'zarolt', szakaszok: [{ tol: 0, ig: 3 }], formatumok: [{ arany: '16:9' }, { arany: '9:16' }] }));
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /HIBA  zarolt\.mp4\n\s+A régi .*zarolt\.mp4 nem írható felül/);
      assert.match(r.stdout, /OK\s+.*zarolt_9x16\.mp4/);
      assert.ok(existsSync(path.join(OUT, 'zarolt_9x16.mp4')));
      assert.ok(existsSync(path.join(MUNKA, 'kesz', 'zarolt.mp4')), 'az új, ellenőrzött 16:9-es változat a kesz/-ben marad');
    });

    await t.step('más helyi felvétel azonos fájlnévvel (ugyanaz a munkamappa): a kész klipet nem írja felül', () => {
      // a kamerák fájlneve (C0001, GX010001) kártyánként ismétlődik: a munkamappa közös, a kiadott.json nem lehet az övé
      const masik = path.join(tmp, 'masik');
      mkdirSync(masik);
      copyFileSync(path.join(tmp, 'forras.mp4'), path.join(masik, 'forras.mp4'));
      const f = path.join(masik, 'vagolista.json');
      writeFileSync(f, JSON.stringify({ forras: 'forras.mp4', klipek: [{ nev: 'egyszeru', szakaszok: [{ tol: 0, ig: 2 }] }] }));
      const kesz = path.join(OUT, 'egyszeru.mp4');
      const elotte = statSync(kesz);
      for (const extra of [['--elonezet'], []]) {
        const r = klip(f, ...extra);
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.match(r.stderr, /Már van ilyen nevű kész klip/);
        assert.match(r.stderr, /nem tudja, hogy ő készítette-e/);
        assert.match(r.stderr, /egyszeru\.mp4/);
      }
      const utana = statSync(kesz);
      assert.equal(utana.size, elotte.size);
      assert.equal(utana.mtimeMs, elotte.mtimeMs);
      // az eredeti forrás a saját klipjét továbbra is újrakészítheti
      const r = klip(rovid('sajat', {}, { nev: 'egyszeru', szakaszok: [{ tol: 0, ig: 2 }] }), '--elonezet');
      assert.equal(r.status, 0, r.stdout + r.stderr);
    });

    await t.step('gyorsítótár: az előnézetben letöltött szakaszt nem vágja újra', () => {
      assert.ok(szakaszIdo > 0, 'az előnézet lépés nem futott');
      assert.equal(statSync(SZAKASZ).mtimeMs, szakaszIdo);
    });
  } finally {
    Deno.removeSync(tmp, { recursive: true });
  }
});
