// Terv → ffmpeg-argumentumok. Tiszta függvények; a futtatás a klip.mjs dolga.
//   mod 'teljes': kép + hang → MP4      'kep': egy képkocka (előnézet)      'hang': csak hang, loudnorm-mérés

import { idovonal, ATTUNES, KEP_ATTUNES } from './idovonal.mjs';

const t3 = (x) => x.toFixed(3);
const parosLe = (x) => 2 * Math.floor(x / 2 + 1e-6);
const paros = (x) => Math.max(2, Math.round(x / 2) * 2);

export function kimenetMeret(formatum, forras) {
  if (forras.h >= 1080) return formatum;
  const k = forras.h / 1080;
  return { ...formatum, w: paros(formatum.w * k), h: paros(formatum.h * k) };
}

export function kivagasTeglalap(forras, formatum) {
  const s = Math.max(formatum.w / forras.w, formatum.h / forras.h);
  const w = Math.min(parosLe(formatum.w / s), forras.w);
  const h = Math.min(parosLe(formatum.h / s), forras.h);
  const x = Math.floor(Math.min(Math.max(forras.w * formatum.kozep - w / 2, 0), forras.w - w));
  return { x, y: Math.floor((forras.h - h) / 2), w, h };
}

// be: bemeneti címke, utana: a lánc folytatása (vesszővel kezdődik, címkével végződik), cimke: belső címkék előtagja
function keretSzuro(mod, formatum, forras, be, utana, cimke) {
  const { w: W, h: H } = formatum;
  if (mod === 'illeszt') {
    return `${be}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1${utana}`;
  }
  if (mod === 'kivagas') {
    const r = kivagasTeglalap(forras, formatum);
    return `${be}crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${W}:${H},setsar=1${utana}`;
  }
  const c = cimke;
  return `${be}split[${c}a][${c}b];` +
    `[${c}a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[${c}h];` +
    `[${c}b]scale=${W}:${H}:force_original_aspect_ratio=decrease[${c}f];` +
    `[${c}h][${c}f]overlay=(W-w)/2:(H-h)/2,setsar=1${utana}`;
}

// assFajl: puszta, relatív fájlnév a munkamappában (az ffmpeg ott fut, cwd = munkaDir), mert a filtergraph-ban
// kerül az ass= után escape nélkül; ezért nem lehet benne ':', '\' vagy ''' (és útvonal sem).
export function grafKeszit({ klip, formatum = null, forras = null, fps = 30, bemenetek, mod = 'teljes', mert = null, assFajl = null, kimenet = null, kepIdo = 0 }) {
  const vid = mod !== 'hang', aud = mod !== 'kep';
  const tv = idovonal(klip);
  const n = tv.szakaszok.length;
  const args = ['-hide_banner', '-nostats', '-y'];
  const sz = [];
  bemenetek.szakaszok.forEach((p) => args.push('-i', p));

  let kov = n;
  const kepBe = (p, hossz) => {
    args.push('-loop', '1', '-framerate', String(fps), '-t', t3(hossz), '-i', p);
    return kov++;
  };
  const b = klip.borito, z = klip.zaro;
  const bAllo = !!b && (b.mod === 'allokep' || b.mod === 'mindketto');
  const zAllo = !!z && z.mod === 'allokep';
  const bRa = !!b && b.mod === 'rausztatva';
  const zRa = !!z && z.mod === 'rausztatva';
  const bIndex = !!b && (b.mod === 'indexkep' || b.mod === 'mindketto') && mod === 'teljes';
  const be = {};
  if (vid) {
    if (bAllo) be.bAllo = kepBe(b.kep, b.hossz);
    if (bRa) be.bRa = kepBe(b.kep, b.hossz);
    if (zAllo) be.zAllo = kepBe(z.kep, z.hossz);
    if (zRa) be.zRa = kepBe(z.kep, z.hossz);
    if (bIndex) {
      args.push('-i', b.kep);
      be.index = kov++;
    }
  }
  const kepLanc = `,fps=${fps},format=yuv420p`;

  // 1. szakaszok, pontosan a várt hosszra
  tv.szakaszok.forEach((s, i) => {
    const L = t3(s.hossz);
    if (vid) sz.push(keretSzuro(formatum.mod, formatum, forras, `[${i}:v]`, `${kepLanc},tpad=stop_mode=clone:stop_duration=1,trim=duration=${L},setpts=PTS-STARTPTS[v${i}]`, `k${i}`));
    if (aud) sz.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${L},atrim=duration=${L},asetpts=PTS-STARTPTS[a${i}]`);
  });
  let v = 'v0', a = 'a0';
  const concat = (parok, ki) => {
    const bemenet = parok.map(([x, y]) => (vid ? `[${x}]` : '') + (aud ? `[${y}]` : '')).join('');
    sz.push(`${bemenet}concat=n=${parok.length}:v=${vid ? 1 : 0}:a=${aud ? 1 : 0}${vid ? `[v${ki}]` : ''}${aud ? `[a${ki}]` : ''}`);
    v = `v${ki}`;
    a = `a${ki}`;
  };

  // 2. összefűzés
  if (n > 1 && klip.atmenet === 'attunes') {
    for (let i = 1; i < n; i++) {
      if (vid) sz.push(`[${v}][v${i}]xfade=transition=fade:duration=${ATTUNES}:offset=${t3(tv.szakaszok[i].kezd)}[vx${i}]`);
      if (aud) sz.push(`[${a}][a${i}]acrossfade=d=${ATTUNES}[ax${i}]`);
      v = `vx${i}`;
      a = `ax${i}`;
    }
  } else if (n > 1) concat(tv.szakaszok.map((_, i) => [`v${i}`, `a${i}`]), 't');

  // 3. a törzs képe: halványítás az állóképek felé, ráúsztatott képek
  if (vid) {
    const halv = [];
    if (bAllo) halv.push(`fade=t=in:st=0:d=${KEP_ATTUNES}`);
    if (zAllo) halv.push(`fade=t=out:st=${t3(tv.torzs - KEP_ATTUNES)}:d=${KEP_ATTUNES}`);
    if (halv.length) {
      sz.push(`[${v}]${halv.join(',')}[vh]`);
      v = 'vh';
    }
    if (bRa) {
      sz.push(keretSzuro('elmosott', formatum, null, `[${be.bRa}:v]`, `${kepLanc},format=yuva420p,fade=t=out:st=${t3(b.hossz - KEP_ATTUNES)}:d=${KEP_ATTUNES}:alpha=1[br]`, 'kbr'));
      sz.push(`[${v}][br]overlay=0:0:eof_action=pass[vbr]`);
      v = 'vbr';
    }
    if (zRa) {
      sz.push(keretSzuro('elmosott', formatum, null, `[${be.zRa}:v]`, `${kepLanc},format=yuva420p,fade=t=in:st=0:d=${KEP_ATTUNES}:alpha=1,setpts=PTS+${t3(tv.torzs - z.hossz)}/TB[zr]`, 'kzr'));
      sz.push(`[${v}][zr]overlay=0:0:eof_action=pass[vzr]`);
      v = 'vzr';
    }
  }

  // 4. állóképek a törzs előtt és után, csenddel
  const csend = (hossz, cimke) => `anullsrc=r=48000:cl=stereo,atrim=duration=${t3(hossz)},aformat=sample_fmts=fltp:channel_layouts=stereo[${cimke}]`;
  const reszek = [];
  if (bAllo) {
    if (vid) sz.push(keretSzuro('elmosott', formatum, null, `[${be.bAllo}:v]`, `${kepLanc},fade=t=out:st=${t3(b.hossz - KEP_ATTUNES)}:d=${KEP_ATTUNES}[vb]`, 'kb'));
    if (aud) sz.push(csend(b.hossz, 'ab'));
    reszek.push(['vb', 'ab']);
  }
  reszek.push([v, a]);
  if (zAllo) {
    if (vid) sz.push(keretSzuro('elmosott', formatum, null, `[${be.zAllo}:v]`, `${kepLanc},fade=t=in:st=0:d=${KEP_ATTUNES}[vz]`, 'kz'));
    if (aud) sz.push(csend(z.hossz, 'az'));
    reszek.push(['vz', 'az']);
  }
  if (reszek.length > 1) concat(reszek, 'c');

  // 5. felirat és hangerő
  if (vid && assFajl) {
    sz.push(`[${v}]ass=${assFajl}[vs]`);
    v = 'vs';
  }
  if (aud) {
    const ln = mert
      ? `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${mert.input_i}:measured_TP=${mert.input_tp}:measured_LRA=${mert.input_lra}:measured_thresh=${mert.input_thresh}:offset=${mert.target_offset}:linear=true`
      : 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json';
    sz.push(`[${a}]${ln},aresample=48000[aout]`);
  }

  args.push('-filter_complex', sz.join(';'));
  if (mod === 'hang') args.push('-map', '[aout]', '-f', 'null', '-');
  // -update 1: a kimenet egyetlen kép; nélküle a képmuxer a névben lévő %d-t képsorozat-mintának venné
  else if (mod === 'kep') args.push('-map', `[${v}]`, '-ss', t3(kepIdo), '-frames:v', '1', '-update', '1', kimenet);
  else {
    args.push('-map', `[${v}]`, '-map', '[aout]');
    if (bIndex) args.push('-map', `${be.index}:v`, '-c:v:1', 'mjpeg', '-disposition:v:1', 'attached_pic');
    args.push('-c:v:0', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt:v:0', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', kimenet);
  }
  return args;
}
