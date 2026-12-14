import assert from 'node:assert/strict';
import { loudnormJson, itel, savHosszak, videoAdat, klipEllenoriz } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

Deno.test('loudnormJson', () => {
  const stderr = 'valami\n[Parsed_loudnorm_0 @ 0000]\n{\n\t"input_i" : "-31.14",\n\t"input_tp" : "-11.36",\n\t"target_offset" : "0.52"\n}\n';
  assert.deepEqual(loudnormJson(stderr), { input_i: '-31.14', input_tp: '-11.36', target_offset: '0.52' });
  assert.equal(loudnormJson('semmi'), null);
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
  const f = `${dir}/nema.mp4`;
  const r = futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', f]);
  assert.equal(r.kod, 0, r.hiba);
  const e = klipEllenoriz(f, 2);
  assert.equal(e.ok, false, JSON.stringify(e));
  assert.ok(e.hibak.includes('a hangsáv néma vagy a hangerő nem mérhető'), JSON.stringify(e.hibak));
  Deno.removeSync(dir, { recursive: true });
});

Deno.test('futtat: nem létező program → érthető hiba', () => {
  assert.throws(() => futtat('nincs-ilyen-program-xyz', []), /Nem indítható: nincs-ilyen-program-xyz/);
});

Deno.test('ffprobe/ffmpeg: generált próbafájl', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-ell-' });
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
  Deno.removeSync(dir, { recursive: true });
});
