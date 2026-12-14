import assert from 'node:assert/strict';
import { grafKeszit, kivagasTeglalap, kimenetMeret } from '../skills/youtube-klip/scripts/lib/graf.mjs';

const F169 = { arany: '16:9', w: 1920, h: 1080, utotag: '', mod: 'illeszt', kozep: 0.5 };
const F916 = { arany: '9:16', w: 1080, h: 1920, utotag: '_9x16', mod: 'kivagas', kozep: 0.5 };
const FORRAS = { w: 1920, h: 1080 };
const MERT = { input_i: '-31.1', input_tp: '-11.4', input_lra: '6.5', input_thresh: '-41.6', target_offset: '0.5' };
const klip = (o) => ({ nev: 'k', atmenet: 'vagas', borito: null, zaro: null, nevkiiras: null, felirat: null, formatumok: [F169], szakaszok: [{ tol: 10, ig: 20 }], ...o });
const graf = (k, o = {}) => grafKeszit({ klip: k, formatum: F169, forras: FORRAS, fps: 25, bemenetek: { szakaszok: k.szakaszok.map((_, i) => `s${i}.mp4`) }, mert: MERT, kimenet: 'ki.mp4', ...o });
const fc = (args) => args[args.indexOf('-filter_complex') + 1];

Deno.test('kivagasTeglalap', () => {
  assert.deepEqual(kivagasTeglalap(FORRAS, F916), { x: 657, y: 0, w: 606, h: 1080 });
  assert.equal(kivagasTeglalap(FORRAS, { ...F916, kozep: 0 }).x, 0);
  assert.equal(kivagasTeglalap(FORRAS, { ...F916, kozep: 1 }).x, 1314);
  assert.deepEqual(kivagasTeglalap(FORRAS, { w: 1080, h: 1080, kozep: 0.5 }), { x: 420, y: 0, w: 1080, h: 1080 });
});

Deno.test('kimenetMeret', () => {
  assert.deepEqual(kimenetMeret(F169, FORRAS), F169);
  const k = kimenetMeret(F916, { w: 1280, h: 720 });
  assert.equal(k.w, 720); assert.equal(k.h, 1280);
});

Deno.test('egy szakasz: méretezés, hosszra vágás, kétmenetes loudnorm, kódolás', () => {
  const a = graf(klip());
  const f = fc(a);
  assert.deepEqual(a.slice(0, 5), ['-hide_banner', '-nostats', '-y', '-i', 's0.mp4']);
  assert.match(f, /\[0:v\]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080/);
  assert.match(f, /trim=duration=10\.000/);
  assert.match(f, /\[0:a\]aresample=48000.*apad=whole_dur=10\.000,atrim=duration=10\.000/);
  assert.match(f, /loudnorm=I=-16:TP=-1\.5:LRA=11:measured_I=-31\.1:.*linear=true,aresample=48000\[aout\]/);
  assert.deepEqual(a.slice(a.indexOf('-map'), a.indexOf('-map') + 4), ['-map', '[v0]', '-map', '[aout]']);
  for (const x of ['libx264', '18', 'veryfast', 'aac', '192k', '+faststart']) assert.ok(a.includes(x), x);
  assert.equal(a.at(-1), 'ki.mp4');
});

Deno.test('két szakasz: concat, illetve xfade + acrossfade', () => {
  const sz = [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }];
  assert.match(fc(graf(klip({ szakaszok: sz }))), /\[v0\]\[a0\]\[v1\]\[a1\]concat=n=2:v=1:a=1\[vt\]\[at\]/);
  const f = fc(graf(klip({ szakaszok: sz, atmenet: 'attunes' })));
  assert.match(f, /\[v0\]\[v1\]xfade=transition=fade:duration=0\.3:offset=9\.700\[vx1\]/);
  assert.match(f, /\[a0\]\[a1\]acrossfade=d=0\.3\[ax1\]/);
});

Deno.test('állóképes borító és zárókép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'allokep', hossz: 3 }, zaro: { kep: 'z.png', mod: 'allokep', hossz: 2 } }));
  const f = fc(a);
  assert.deepEqual(a.slice(5, 13), ['-loop', '1', '-framerate', '25', '-t', '3.000', '-i', 'b.png']);
  assert.match(f, /\[v0\]fade=t=in:st=0:d=0\.5,fade=t=out:st=9\.500:d=0\.5\[vh\]/);
  assert.match(f, /\[1:v\]split.*fade=t=out:st=2\.500:d=0\.5\[vb\]/);
  assert.match(f, /anullsrc=r=48000:cl=stereo,atrim=duration=3\.000/);
  assert.match(f, /\[vb\]\[ab\]\[vh\]\[a0\]\[vz\]\[az\]concat=n=3:v=1:a=1\[vc\]\[ac\]/);
});

Deno.test('ráúsztatott borító és zárókép', () => {
  const f = fc(graf(klip({ borito: { kep: 'b.png', mod: 'rausztatva', hossz: 3 }, zaro: { kep: 'z.png', mod: 'rausztatva', hossz: 2 } })));
  assert.match(f, /format=yuva420p,fade=t=out:st=2\.500:d=0\.5:alpha=1\[br\]/);
  assert.match(f, /\[v0\]\[br\]overlay=0:0:eof_action=pass\[vbr\]/);
  assert.match(f, /fade=t=in:st=0:d=0\.5:alpha=1,setpts=PTS\+8\.000\/TB\[zr\]/);
  assert.doesNotMatch(f, /concat/);
});

Deno.test('indexkép: beágyazott előnézeti kép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'indexkep', hossz: 3 } }));
  assert.ok(a.includes('attached_pic'));
  assert.deepEqual(a.slice(a.indexOf('-map', a.indexOf('[aout]')), a.indexOf('-map', a.indexOf('[aout]')) + 2), ['-map', '1:v']);
  assert.ok(a.includes('-pix_fmt:v:0'));
});

Deno.test('formátumok: kivágás és elmosott háttér', () => {
  assert.match(fc(graf(klip(), { formatum: F916 })), /\[0:v\]crop=606:1080:657:0,scale=1080:1920,setsar=1/);
  const f = fc(graf(klip(), { formatum: { ...F916, mod: 'elmosott' } }));
  assert.match(f, /\[0:v\]split\[k0a\]\[k0b\];\[k0a\]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2/);
});

Deno.test('felirat: ass szűrő a végén', () => {
  assert.match(fc(graf(klip(), { assFajl: 'felirat-0_16x9.ass' })), /\[v0\]ass=felirat-0_16x9\.ass\[vs\]/);
});

Deno.test('hang mód: csak hang, mérés, nincs kép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'allokep', hossz: 3 } }), { mod: 'hang', mert: null, formatum: null });
  const f = fc(a);
  assert.ok(!a.includes('b.png'));
  assert.doesNotMatch(f, /scale=|\[v/);
  assert.match(f, /\[ab\]\[a0\]concat=n=2:v=0:a=1\[ac\]/);
  assert.match(f, /loudnorm=I=-16:TP=-1\.5:LRA=11:print_format=json/);
  assert.deepEqual(a.slice(-5), ['-map', '[aout]', '-f', 'null', '-']);
});

Deno.test('kép mód: egy kocka, nincs hang', () => {
  const a = graf(klip(), { mod: 'kep', kepIdo: 2.5, kimenet: 'minta.jpg' });
  assert.doesNotMatch(fc(a), /loudnorm|\[0:a\]/);
  // -update 1: egyetlen kép, a névben lévő %d nem képsorozat-minta
  assert.deepEqual(a.slice(-9), ['-map', '[v0]', '-ss', '2.500', '-frames:v', '1', '-update', '1', 'minta.jpg']);
});
