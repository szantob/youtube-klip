// Kész fájlok ellenőrzése: sávhosszak (ffprobe) és hangerő (loudnorm-mérés).

import { futtat } from './futtat.mjs';

export const TURES = { hossz: 0.5, lufs: 1, cel: -16, csucs: -1 };

export function loudnormJson(stderr) {
  const m = stderr.match(/\{\s*"input_i"[\s\S]*?\}/);
  return m ? JSON.parse(m[0]) : null;
}

// A loudnorm első menetének eredménye használható-e a második menethez. Néma hangnál "-inf"/"inf"
// értékek jönnek; ezekkel az ffmpeg angol hibával („measured_I out of range”) állna le.
export function mertHiba(mert) {
  if (!mert) return 'A hangmérés nem adott eredményt.';
  const kell = ['input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset'];
  return kell.every((k) => Number.isFinite(Number(mert[k])))
    ? null
    : 'A klip hangja néma: a hangerő nem állítható be (−16 LUFS). Ellenőrizd a szakaszt.';
}

export function itel({ video, audio, lufs, tp, hiba }, elvart) {
  if (hiba) return [`a fájl nem olvasható: ${hiba}`];
  const h = [];
  if (video === null) h.push('nincs képsáv');
  else if (Math.abs(video - elvart) > TURES.hossz) h.push(`a kép ${video.toFixed(2)} mp, várt ${elvart.toFixed(2)}`);
  if (audio === null) h.push('nincs hangsáv');
  else if (Math.abs(audio - elvart) > TURES.hossz) h.push(`a hang ${audio.toFixed(2)} mp, várt ${elvart.toFixed(2)}`);
  if (lufs !== undefined) {
    if (lufs === null) h.push('a hangerő nem mérhető');
    // néma hangsávnál a loudnorm "-inf"-et ad; ez sem a NaN, sem a -Infinity nem mehet át
    else if (!Number.isFinite(lufs)) h.push('a hangsáv néma vagy a hangerő nem mérhető');
    else if (Math.abs(lufs - TURES.cel) > TURES.lufs) h.push(`hangerő ${lufs} LUFS (cél −16 ±1)`);
  }
  if (Number.isFinite(tp) && tp > TURES.csucs) h.push(`csúcs ${tp} dBTP (legfeljebb −1)`);
  return h;
}

export function savHosszak(fajl) {
  const r = futtat('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration:stream_disposition=attached_pic', '-of', 'json', fajl]);
  // az ffprobe hibáját továbbadjuk: hiányzó vagy sérült fájlnál ne „nincs képsáv; nincs hangsáv” legyen a jelentés
  if (r.kod !== 0) return { video: null, audio: null, hiba: r.hiba.trim().split(/\r?\n/)[0] || 'ismeretlen hiba' };
  const s = JSON.parse(r.ki).streams ?? [];
  const hossz = (tipus) => {
    const x = s.find((y) => y.codec_type === tipus && y.duration !== undefined && !y.disposition?.attached_pic);
    return x ? Number(x.duration) : null;
  };
  return { video: hossz('video'), audio: hossz('audio') };
}

export function videoAdat(fajl) {
  const r = futtat('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', fajl]);
  const s = r.kod === 0 ? JSON.parse(r.ki).streams?.[0] : null;
  if (!s) throw new Error(`Nincs videósáv: ${fajl}`);
  const [szam, nevezo] = s.r_frame_rate.split('/').map(Number);
  return { w: s.width, h: s.height, fps: Math.round((nevezo ? szam / nevezo : szam) * 1000) / 1000 };
}

export function hangMeres(fajl) {
  const r = futtat('ffmpeg', ['-hide_banner', '-nostats', '-i', fajl, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-']);
  const j = loudnormJson(r.hiba);
  // a "-inf" (néma hang) -Infinity legyen, ne NaN; az itel mindkettőt hibának veszi
  const szam = (x) => (/^\s*-inf/i.test(String(x)) ? -Infinity : Number(x));
  return j ? { lufs: szam(j.input_i), tp: szam(j.input_tp) } : { lufs: null, tp: null };
}

export function klipEllenoriz(fajl, elvart) {
  const hosszak = savHosszak(fajl);
  // hangsáv nélkül a „nincs hangsáv” elég; hangerő-üzenet ne legyen mellette
  const hang = hosszak.audio === null ? { lufs: undefined, tp: undefined } : hangMeres(fajl);
  const adatok = { ...hosszak, ...hang };
  const hibak = itel(adatok, elvart);
  return { ok: hibak.length === 0, hibak, adatok };
}

// Felirathoz és névkiíráshoz az ffmpeg „ass” szűrője kell (libass). Egyes ffmpeg-buildekből
// (pl. a Homebrew sima ffmpeg-je) hiányzik; ilyenkor a render angol hibával állna le.
export const ASS_HIANY = 'Az ffmpeg felirat-támogatás (libass) nélkül készült. Futtasd a telepítőt: bash telepit-mac.sh (Windows: telepit-windows.ps1).';

export function assSzuroVan(filtersKimenet) {
  return /^\s*\S+\s+ass\s+\S+->\S+/m.test(filtersKimenet);
}

export function ffmpegAssVan(fut = futtat) {
  const r = fut('ffmpeg', ['-hide_banner', '-filters']);
  return r.kod === 0 && assSzuroVan(r.ki);
}
