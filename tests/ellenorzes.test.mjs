import assert from 'node:assert/strict';
import { loudnormJson, mertHiba, itel, savHosszak, videoAdat, klipEllenoriz, assSzuroVan, ffmpegAssVan, ASS_HIANY } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

Deno.test('loudnormJson', () => {
  const stderr = 'valami\n[Parsed_loudnorm_0 @ 0000]\n{\n\t"input_i" : "-31.14",\n\t"input_tp" : "-11.36",\n\t"target_offset" : "0.52"\n}\n';
  assert.deepEqual(loudnormJson(stderr), { input_i: '-31.14', input_tp: '-11.36', target_offset: '0.52' });
  assert.equal(loudnormJson('semmi'), null);
});

Deno.test('mertHiba: néma vagy hiányzó hangmérés', () => {
  assert.match(mertHiba({ input_i: '-inf', input_tp: '-inf', input_lra: '0.00', input_thresh: '-inf', target_offset: 'inf' }), /néma/);
  assert.equal(mertHiba({ input_i: '-23.1', input_tp: '-5', input_lra: '3', input_thresh: '-33', target_offset: '0.1' }), null);
  assert.match(mertHiba(null), /nem adott eredményt/);
});

Deno.test('itel', () => {
  assert.deepEqual(itel({ video: 10.2, audio: 9.8, lufs: -16.3, tp: -1.2 }, 10), []);
  assert.deepEqual(itel({ video: 10, audio: 10 }, 10), []);
  const h = itel({ video: 10, audio: 8, lufs: -18, tp: -0.5 }, 10);
  assert.equal(h.length, 3);
  assert.ok(h[0].startsWith('a hang 8.00 mp'));
  assert.deepEqual(itel({ video: null, audio: null }, 10), ['nincs képsáv', 'nincs hangsáv']);
});

Deno.test('itel: néma vagy nem mérhető hangsáv hiba (loudnorm -inf)', () => {
  for (const lufs of [NaN, -Infinity]) {
    assert.deepEqual(itel({ video: 10, audio: 10, lufs, tp: lufs }, 10), ['a hangsáv néma vagy a hangerő nem mérhető']);
  }
});

Deno.test('klipEllenoriz: teljesen néma hangsáv nem megy át', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-ell-' });
  try {
    const f = `${dir}/nema.mp4`;
    const r = futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=2',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', f]);
    assert.equal(r.kod, 0, r.hiba);
    const e = klipEllenoriz(f, 2);
    assert.equal(e.ok, false, JSON.stringify(e));
    assert.ok(e.hibak.includes('a hangsáv néma vagy a hangerő nem mérhető'), JSON.stringify(e.hibak));
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('savHosszak/itel: olvashatatlan fájl egyetlen érthető hiba', () => {
  const h = itel(savHosszak('nincs-ilyen-fajl-xyz.mp4'), 5);
  assert.equal(h.length, 1, JSON.stringify(h));
  assert.match(h[0], /^a fájl nem olvasható: /);
});

Deno.test('klipEllenoriz: hangsáv nélküli fájlnál nincs külön hangerő-hiba', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-ell-' });
  try {
    const f = `${dir}/kep.mp4`;
    const r = futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=2',
      '-c:v', 'libx264', '-preset', 'ultrafast', f]);
    assert.equal(r.kod, 0, r.hiba);
    const e = klipEllenoriz(f, 2);
    assert.deepEqual(e.hibak, ['nincs hangsáv']);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('futtat: nem létező program → érthető hiba', () => {
  assert.throws(() => futtat('nincs-ilyen-program-xyz', []), /Nem indítható: nincs-ilyen-program-xyz/);
});

Deno.test('ffprobe/ffmpeg: generált próbafájl', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-ell-' });
  try {
    const f = `${dir}/p.mp4`;
    const r = futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=3',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', f]);
    assert.equal(r.kod, 0, r.hiba);
    const h = savHosszak(f);
    assert.ok(Math.abs(h.video - 3) < 0.1 && Math.abs(h.audio - 3) < 0.1, JSON.stringify(h));
    assert.deepEqual(videoAdat(f), { w: 640, h: 360, fps: 25 });
    const e = klipEllenoriz(f, 3);
    assert.equal(typeof e.adatok.lufs, 'number');
    assert.ok(e.hibak.some((x) => x.startsWith('hangerő')), 'a szinuszhang nem -16 LUFS, ezt jelezni kell');
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('assSzuroVan: az ffmpeg -filters kimenetéből', () => {
  const van = ' .. scale             V->V       Scale the input video size.\n' +
    ' .. ass               V->V       Render ASS subtitles onto input video using the libass library.\n';
  const nincs = ' .. scale             V->V       Scale the input video size.\n' +
    ' .. assplit           V->V       nem ez\n T.. passthrough      V->V       hasonló név\n';
  assert.equal(assSzuroVan(van), true);
  assert.equal(assSzuroVan(nincs), false);
  assert.equal(assSzuroVan(''), false);
});

Deno.test('ffmpegAssVan: valódi ffmpeg és csonk', () => {
  assert.equal(ffmpegAssVan(), true, 'a tesztgép ffmpeg-jében van ass szűrő');
  assert.equal(ffmpegAssVan(() => ({ kod: 0, ki: ' .. scale             V->V       Scale\n', hiba: '' })), false);
  assert.match(ASS_HIANY, /libass/);
  assert.match(ASS_HIANY, /telepit-mac\.sh/);
});

// A néma szakasz nem átmeneti mérési eltérés: újrafuttatva ugyanúgy elbukik. A SKILL Hibák-táblájában saját sora
// kell, a „HIBA … hangerő” (futtasd újra) sor előtt, különben Claude azt követi, és feleslegesen újrarenderel.
Deno.test('SKILL Hibák: a néma klipnek saját sora van (tol/ig az átirathoz, nem újrafuttatás)', async () => {
  const skill = await Deno.readTextFile(new URL('../skills/youtube-klip/SKILL.md', import.meta.url));
  const sorok = skill.slice(skill.indexOf('## Hibák')).split('\n').filter((s) => s.startsWith('| '));
  const nemaUzenet = mertHiba({ input_i: '-inf', input_tp: '-inf', target_offset: 'inf' }).split(':')[0];
  const neIdx = sorok.findIndex((s) => s.split(' | ')[0].includes(nemaUzenet));
  assert.ok(neIdx >= 0, `nincs „${nemaUzenet}” sor a Hibák-táblában`);
  const nema = sorok[neIdx];
  assert.ok(nema.includes('a hangsáv néma'), nema);
  assert.match(nema, /`tol`/);
  assert.match(nema, /`ig`/);
  assert.match(nema, /átirat/);
  assert.match(nema, /ne futtasd újra/);
  const hangero = sorok.findIndex((s) => s.startsWith('| `HIBA … hangerő`'));
  assert.ok(hangero >= 0 && neIdx < hangero, 'a néma sor a „HIBA … hangerő” sor előtt legyen');
});
