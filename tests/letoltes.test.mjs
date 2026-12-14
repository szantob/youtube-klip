import assert from 'node:assert/strict';
import path from 'node:path';
import { statSync, copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { youtubeHiba, szakaszFajl, szakaszLetolt, folyamat } from '../skills/youtube-klip/scripts/lib/letoltes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';
import { savHosszak, videoAdat } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';

Deno.test('youtubeHiba', () => {
  assert.match(youtubeHiba('ERROR: Sign in to confirm you’re not a bot'), /robotellenőrzés/);
  assert.match(youtubeHiba('ERROR: unable to download video data: HTTP Error 403: Forbidden'), /Frissítsd a yt-dlp-t/);
  assert.match(youtubeHiba('WARNING: nsig extraction failed'), /Frissítsd/);
  assert.equal(youtubeHiba('minden rendben'), null);
});

Deno.test('szakaszFajl', () => {
  assert.equal(szakaszFajl('/m', 7136.2, 7245), path.join('/m', 'szakaszok', '7136.200-7245.000.mp4'));
});

Deno.test('helyi forrás: vágás és gyorsítótár', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const src = path.join(dir, 'src.mp4');
  try {
    futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=20',
      '-f', 'lavfi', '-i', 'sine=duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', src]);
    const forras = { tipus: 'helyi', ertek: src, id: 'src' };
    const f = szakaszLetolt(forras, 5, 12, path.join(dir, 'm'));
    const h = savHosszak(f);
    assert.ok(Math.abs(h.video - 7) < 0.2 && Math.abs(h.audio - 7) < 0.2, JSON.stringify(h));
    const ido = statSync(f).mtimeMs;
    assert.equal(szakaszLetolt(forras, 5, 12, path.join(dir, 'm')), f);
    assert.equal(statSync(f).mtimeMs, ido, 'a meglévő jó szakaszt nem szabad újravágni');
    assert.throws(() => szakaszLetolt(forras, 15, 30, path.join(dir, 'm')), /rövidebb/);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

// yt-dlp helyett csonk: a hívásokat rögzíti, a megadott kilépési kóddal és stderr-rel tér vissza,
// és ha kap mintafájlt, azt „letölti” a -P/-o szerinti helyre. Más programot a valódi futtat indít.
function ytCsonk(kod, hiba, minta = null, csend = false, tullepes = false) {
  const hivasok = [], opciok = [];
  const eredeti = folyamat.futtat;
  folyamat.futtat = (cmd, args, opts) => {
    if (cmd !== 'yt-dlp') return eredeti(cmd, args, opts);
    hivasok.push(args);
    opciok.push(opts ?? {});
    if (minta) {
      const dir = args[args.indexOf('-P') + 1], nev = args[args.indexOf('-o') + 1].replace('%(ext)s', 'mp4');
      copyFileSync(minta, path.join(dir, nev));
    }
    return { kod, ki: '', hiba, csend, tullepes };
  };
  return { hivasok, opciok, vissza: () => { folyamat.futtat = eredeti; } };
}
const YT = { tipus: 'youtube', ertek: 'https://www.youtube.com/watch?v=abc', id: 'abc' };

Deno.test('yt-dlp: WARNING-sor és 0-s kilépés → a letöltés sikeres, nem hiba', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const minta = path.join(dir, 'minta.mp4');
  futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=7',
    '-f', 'lavfi', '-i', 'sine=duration=7', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', minta]);
  const cs = ytCsonk(0, 'WARNING: [youtube] abc: nsig extraction failed: You may experience throttling for some formats\n' +
    'WARNING: [youtube] abc: n challenge solving failed: Some formats may be missing\n', minta);
  try {
    const f = szakaszLetolt(YT, 5, 12, path.join(dir, 'm'));
    assert.equal(f, szakaszFajl(path.join(dir, 'm'), 5, 12));
    assert.equal(cs.hivasok.length, 1);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: ERROR-sor és 1-es kilépés → magyar YouTube-hibaüzenet', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'WARNING: [youtube] abc: valami\nERROR: unable to download video data: HTTP Error 403: Forbidden\n');
  try {
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm')), /A YouTube elutasította a letöltést\. Frissítsd a yt-dlp-t/);
    assert.equal(cs.hivasok.length, 1);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: hibás futásnál a WARNING-sorok nem számítanak a besorolásban', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'WARNING: [youtube] abc: nsig extraction failed\nERROR: [download] Got error: timed out\n');
  try {
    // nem YouTube-elutasítás: két próba, aztán a tartalék út (teljes letöltés) is elbukik az általános üzenettel
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm')), /A teljes letöltés sikertelen/);
    assert.equal(cs.hivasok.length, 3);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('gyorsítótár: más forrásfájl azonos munkamappában és időpontokkal nem kapja a régi szakaszt', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const keszit = (fajl, meret) => futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${meret}:rate=25:duration=20`,
    '-f', 'lavfi', '-i', 'sine=duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', fajl]);
  // /a/interju.mp4 és /b/interju.mp4: a terv id-je mindkettőnél „interju”, tehát közös a munkamappa
  Deno.mkdirSync(path.join(dir, 'a'));
  Deno.mkdirSync(path.join(dir, 'b'));
  const a = path.join(dir, 'a', 'interju.mp4'), b = path.join(dir, 'b', 'interju.mp4');
  keszit(a, '640x360');
  keszit(b, '320x180');
  const m = path.join(dir, 'm');
  try {
    assert.equal(videoAdat(szakaszLetolt({ tipus: 'helyi', ertek: a, id: 'interju' }, 5, 12, m)).w, 640);
    assert.equal(videoAdat(szakaszLetolt({ tipus: 'helyi', ertek: b, id: 'interju' }, 5, 12, m)).w, 320, 'a másik fájl szakaszát adta vissza');
    // ugyanaz az útvonal, de a fájlt közben lecserélték
    keszit(b, '480x270');
    assert.equal(videoAdat(szakaszLetolt({ tipus: 'helyi', ertek: b, id: 'interju' }, 5, 12, m)).w, 480, 'a lecserélt fájl régi szakaszát adta vissza');
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: a szakaszletöltés HLS-t (m3u8) részesít előnyben, h264/aac, legfeljebb 1080p; csendfigyelővel fut', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'ERROR: [download] Got error: timed out\n');
  try {
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm')));
    const szakasz = cs.hivasok[0];
    assert.ok(szakasz.includes('--download-sections'));
    const S = szakasz[szakasz.indexOf('-S') + 1];
    assert.match(S, /proto:m3u8/);
    assert.match(S, /res:1080/);
    assert.match(S, /vcodec:h264/);
    assert.match(S, /acodec:aac/);
    // ha nincs HLS, a -f tartalék (bv*+ba/b) mást is elfogad
    assert.equal(szakasz[szakasz.indexOf('-f') + 1], 'bv*+ba/b');
    for (const o of cs.opciok) assert.ok(o.csendMp > 0, 'minden yt-dlp-hívásnak csendfigyelő kell');
    assert.ok(cs.opciok[0].csendMp <= 300);
    // teljes időkorlát is kell (a haladás nélküli ffmpeg-állássor ellen is), legalább 600 mp, hosszú szakasznál 20× a hossz
    for (const o of cs.opciok) assert.ok(o.maxMp >= 600, 'minden yt-dlp-hívásnak teljes időkorlát kell');
    assert.equal(cs.opciok[0].maxMp, 600);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: a csendfigyelő leállította a szakaszletöltést → újrapróba, majd tartalék út, magyar napló', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(124, 'A program 120 mp óta nem írt semmit; leállítottam.\n', null, true);
  const naplo = [];
  try {
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm'), (s) => naplo.push(s)), /teljes letöltés/);
    assert.equal(cs.hivasok.length, 3);
    assert.ok(naplo.some((s) => /nem adott jelet/.test(s)), naplo.join('\n'));
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: hosszú szakasznál az időkorlát a szakaszhossz 20-szorosa', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'ERROR: [download] Got error: timed out\n');
  try {
    assert.throws(() => szakaszLetolt(YT, 100, 160, path.join(dir, 'm')));
    assert.equal(cs.opciok[0].maxMp, 1200);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: az időkorlát leállította a szakaszletöltést → újrapróba, majd tartalék út, magyar napló', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(124, 'A program 600 mp alatt nem végzett; leállítottam.\n', null, false, true);
  const naplo = [];
  try {
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm'), (s) => naplo.push(s)), /teljes letöltés/);
    assert.equal(cs.hivasok.length, 3);
    assert.ok(naplo.some((s) => /nem végzett/.test(s)), naplo.join('\n'));
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('gyorsítótár: feljegyzés (forras.json) nélküli régi munkamappa szakaszai és teljes.mp4-e megmarad', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const m = path.join(dir, 'm');
  mkdirSync(path.join(m, 'szakaszok'), { recursive: true });
  futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=7',
    '-f', 'lavfi', '-i', 'sine=duration=7', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', szakaszFajl(m, 5, 12)]);
  writeFileSync(path.join(m, 'teljes.mp4'), 'régi teljes letöltés');
  const cs = ytCsonk(1, 'ERROR: nem szabadna letölteni\n');
  try {
    assert.equal(szakaszLetolt(YT, 5, 12, m), szakaszFajl(m, 5, 12));
    assert.equal(cs.hivasok.length, 0, 'a meglévő jó szakaszt újra letöltötte');
    assert.ok(existsSync(path.join(m, 'teljes.mp4')), 'a teljes.mp4-et törölte');
    assert.ok(existsSync(path.join(m, 'szakaszok', 'forras.json')), 'a feljegyzést meg kell írni');
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: mp4-re remuxál (a /b tartalék .webm-et is adhat), UTF-8 kimenet, a hibaüzenetben nincs \\r', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'ERROR: elso sor\r\nERROR: masodik sor\r\n');
  try {
    let hiba = null;
    try {
      szakaszLetolt(YT, 5, 12, path.join(dir, 'm'));
    } catch (e) {
      hiba = e;
    }
    assert.ok(hiba, 'hibát kellett volna dobnia');
    assert.equal(cs.hivasok.length, 3);
    const par = (args, a, b) => args.some((x, i) => x === a && args[i + 1] === b);
    for (const args of cs.hivasok) {
      assert.ok(par(args, '--remux-video', 'mp4'), args.join(' '));
      assert.ok(par(args, '--encoding', 'utf-8'), args.join(' '));
    }
    assert.ok(!cs.hivasok[2].includes('--download-sections'), 'a harmadik hívás a teljes letöltés');
    assert.match(hiba.message, /A teljes letöltés sikertelen: ERROR: elso sor \| ERROR: masodik sor$/);
    assert.doesNotMatch(hiba.message, /\r/);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: ismeretlen hibánál a napló a yt-dlp hibasorát is megmutatja', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const cs = ytCsonk(1, 'ERROR: [download] network unreachable\n');
  const naplo = [];
  try {
    assert.throws(() => szakaszLetolt(YT, 5, 12, path.join(dir, 'm'), (s) => naplo.push(s)));
    assert.ok(naplo.some((s) => /hibával állt le \(1\).*network unreachable/.test(s)), naplo.join('\n'));
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('helyi vágás: sikertelen ffmpeg után nem marad .tmp.mp4', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const eredeti = folyamat.futtat;
  folyamat.futtat = (cmd, args, opts) => {
    if (cmd !== 'ffmpeg') return eredeti(cmd, args, opts);
    writeFileSync(args[args.length - 1], 'félbehagyott kimenet');
    return { kod: 1, ki: '', hiba: 'Conversion failed!\n' };
  };
  const m = path.join(dir, 'm');
  try {
    assert.throws(() => szakaszLetolt({ tipus: 'helyi', ertek: path.join(dir, 'src.mp4'), id: 'src' }, 5, 12, m), /helyi vágás sikertelen.*Conversion failed/);
    const maradt = readdirSync(path.join(m, 'szakaszok')).filter((n) => n.endsWith('.tmp.mp4'));
    assert.deepEqual(maradt, []);
  } finally {
    folyamat.futtat = eredeti;
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('helyi forrás hangsáv nélkül: a hibaüzenet a hiányzó hangsávot mondja, nem a forrás végét', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const src = path.join(dir, 'kep.mp4');
  futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=15',
    '-c:v', 'libx264', '-preset', 'ultrafast', src]);
  try {
    let hiba = null;
    try {
      szakaszLetolt({ tipus: 'helyi', ertek: src, id: 'kep' }, 5, 12, path.join(dir, 'm'));
    } catch (e) {
      hiba = e;
    }
    assert.ok(hiba, 'hibát kellett volna dobnia');
    assert.match(hiba.message, /nincs hangsáv/);
    assert.doesNotMatch(hiba.message, /forrás vége/);
    assert.deepEqual(readdirSync(path.join(dir, 'm', 'szakaszok')).filter((n) => n.endsWith('.mp4')), []);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('helyi forrás: a forrás vége utáni szakasznál a forrás végére utal', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const src = path.join(dir, 'src.mp4');
  futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=10',
    '-f', 'lavfi', '-i', 'sine=duration=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', src]);
  try {
    assert.throws(() => szakaszLetolt({ tipus: 'helyi', ertek: src, id: 'src' }, 12, 18, path.join(dir, 'm')), /forrás vége/);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

// Hívásonkénti forgatókönyvű yt-dlp-csonk: az n-edik hívás a lepesek[n] szerint tér vissza ({ kod, hiba, fajl }),
// és ha van fajl, azt a -P/-o szerinti helyre másolja (teljes letöltésnél teljes.mp4, szakasznál <név>.mp4).
// A forgatókönyvön túli hívás hiba.
function ytForgatokonyv(lepesek) {
  const hivasok = [];
  const eredeti = folyamat.futtat;
  folyamat.futtat = (cmd, args, opts) => {
    if (cmd !== 'yt-dlp') return eredeti(cmd, args, opts);
    hivasok.push(args);
    const l = lepesek[hivasok.length - 1];
    if (!l) throw new Error(`váratlan yt-dlp-hívás (${hivasok.length}.): ${args.join(' ')}`);
    if (l.fajl) {
      const dir = args[args.indexOf('-P') + 1], nev = args[args.indexOf('-o') + 1].replace('%(ext)s', 'mp4');
      copyFileSync(l.fajl, path.join(dir, nev));
    }
    return { kod: l.kod ?? 0, ki: '', hiba: l.hiba ?? '' };
  };
  return { hivasok, vissza: () => { folyamat.futtat = eredeti; } };
}
const mintaKeszit = (fajl, mp) => futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=320x180:rate=25:duration=${mp}`,
  '-f', 'lavfi', '-i', `sine=duration=${mp}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', fajl]);
const hosszKozel = (f, mp) => {
  const h = savHosszak(f);
  assert.ok(Math.abs(h.video - mp) < 0.2 && Math.abs(h.audio - mp) < 0.2, JSON.stringify(h));
};

Deno.test('yt-dlp: csonka első szakasz, jó második → újrapróbával kész', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const csonka = path.join(dir, 'csonka.mp4'), minta7 = path.join(dir, 'minta7.mp4');
  writeFileSync(csonka, 'csonka');
  mintaKeszit(minta7, 7);
  const cs = ytForgatokonyv([{ fajl: csonka }, { fajl: minta7 }]);
  try {
    const f = szakaszLetolt(YT, 5, 12, path.join(dir, 'm'));
    assert.equal(cs.hivasok.length, 2);
    assert.equal(f, szakaszFajl(path.join(dir, 'm'), 5, 12));
    hosszKozel(f, 7);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('yt-dlp: két csonka szakasz → tartalék út: teljes letöltés és helyi vágás', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const csonka = path.join(dir, 'csonka.mp4'), minta30 = path.join(dir, 'minta30.mp4');
  writeFileSync(csonka, 'csonka');
  mintaKeszit(minta30, 30);
  const cs = ytForgatokonyv([{ fajl: csonka }, { fajl: csonka }, { fajl: minta30 }]);
  const naplo = [];
  try {
    const f = szakaszLetolt(YT, 5, 12, path.join(dir, 'm'), (s) => naplo.push(s));
    assert.equal(cs.hivasok.length, 3);
    const harmadik = cs.hivasok[2];
    assert.ok(!harmadik.includes('--download-sections'), harmadik.join(' '));
    assert.equal(harmadik[harmadik.indexOf('-o') + 1], 'teljes.%(ext)s');
    hosszKozel(f, 7);
    assert.ok(naplo.some((s) => /tartalék út/.test(s)), naplo.join('\n'));
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('gyorsítótár: a kért tartományt egy korábbi, bővebb szakaszból vágja, letöltés nélkül', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const m = path.join(dir, 'm');
  mkdirSync(path.join(m, 'szakaszok'), { recursive: true });
  mintaKeszit(szakaszFajl(m, 0, 20), 20);
  writeFileSync(path.join(m, 'szakaszok', 'forras.json'), JSON.stringify({ tipus: 'youtube', id: 'abc' }));
  writeFileSync(path.join(m, 'szakaszok', '4.000-13.000.tmp.mp4'), 'félbehagyott');
  const cs = ytForgatokonyv([]);
  const naplo = [];
  try {
    const f = szakaszLetolt(YT, 5, 12, m, (s) => naplo.push(s));
    assert.equal(cs.hivasok.length, 0, 'a gyorsítótárban megvolt a tartomány, mégis letöltötte');
    assert.equal(f, szakaszFajl(m, 5, 12));
    hosszKozel(f, 7);
    assert.ok(naplo.some((s) => /gyorsítótárból \(0:00:00\.000–0:00:20\.000\)/.test(s)), naplo.join('\n'));
    // a bővebb (forrás) szakasz megmaradt
    hosszKozel(szakaszFajl(m, 0, 20), 20);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('gyorsítótár: ha már van teljes.mp4, abból vág, letöltés nélkül', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const m = path.join(dir, 'm');
  mkdirSync(path.join(m, 'szakaszok'), { recursive: true });
  mintaKeszit(path.join(m, 'teljes.mp4'), 30);
  const cs = ytForgatokonyv([]);
  const naplo = [];
  try {
    const f = szakaszLetolt(YT, 3, 9, m, (s) => naplo.push(s));
    assert.equal(cs.hivasok.length, 0, 'a teljes.mp4 megvolt, mégis letöltötte');
    hosszKozel(f, 6);
    assert.ok(naplo.some((s) => /teljes letöltésből/.test(s)), naplo.join('\n'));
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('gyorsítótár: a tartományt csak részben fedő szakaszt nem használja', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const m = path.join(dir, 'm');
  mkdirSync(path.join(m, 'szakaszok'), { recursive: true });
  mintaKeszit(szakaszFajl(m, 0, 10), 10);
  const minta7 = path.join(dir, 'minta7.mp4');
  mintaKeszit(minta7, 7);
  const cs = ytForgatokonyv([{ fajl: minta7 }]);
  try {
    hosszKozel(szakaszLetolt(YT, 5, 12, m), 7);
    assert.equal(cs.hivasok.length, 1);
  } finally {
    cs.vissza();
    Deno.removeSync(dir, { recursive: true });
  }
});
