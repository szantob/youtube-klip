import assert from 'node:assert/strict';
import path from 'node:path';
import { statSync } from 'node:fs';
import { youtubeHiba, szakaszFajl, szakaszLetolt } from '../skills/youtube-klip/scripts/lib/letoltes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';
import { savHosszak } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';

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
  Deno.removeSync(dir, { recursive: true });
});
