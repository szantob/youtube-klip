// YouTube-felirat (.vtt) -> olvasható, időbélyeges átirat.
//
// Két UTF-8 fájlt ír a .vtt mellé:
//   <név>.sorok.txt   egy sor = egy feliratsor a kezdőidejével   (hh:mm:ss.fff  szöveg)
//   <név>.szavak.txt  egy sor = egy szó a kezdőidejével          (hh:mm:ss.fff  szó)
// A YouTube automatikus feliratából kiszűri az ismétlődő sorokat. A ">>" beszélőváltást jelez.
//
// Futtatás:  deno run --allow-read --allow-write vtt-atirat.mjs <felirat.vtt>
//       (vagy: node vtt-atirat.mjs <felirat.vtt>)

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const vtt = process.argv[2];
if (!vtt) {
  console.error('Használat: deno run --allow-read --allow-write vtt-atirat.mjs <felirat.vtt>');
  process.exit(2);
}

const TIME = '(?:\\d+:)?\\d{2}:\\d{2}\\.\\d{3}';
const timingRe = new RegExp(`^(${TIME})\\s+-->\\s+(${TIME})`);
const wordRe = new RegExp(`<(${TIME})><c>(.*?)</c>`, 'g');

const norm = (s) => {
  const p = s.split(':');
  if (p.length === 2) return '00:' + s;
  return `${p[0].padStart(2, '0')}:${p[1]}:${p[2]}`;
};
const secs = (s) => {
  const p = s.split(':');
  return Number(p[0]) * 3600 + Number(p[1]) * 60 + Number(p[2]);
};
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
const clean = (s) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

let text;
try {
  text = readFileSync(vtt, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
} catch {
  console.error(`Nem található vagy nem olvasható: ${vtt}`);
  process.exit(2);
}
const isAuto = text.includes('<c>');
const sorok = [];
const szavak = [];
let last = null;

for (const block of text.split('\n\n')) {
  const lines = block.split('\n');
  const idx = lines.findIndex((l) => timingRe.test(l));
  if (idx < 0) continue;
  const m = lines[idx].match(timingRe);
  const start = norm(m[1]);
  const end = norm(m[2]);
  // A YouTube auto-feliratban a 10 ms-os cue-k csak ismétlések.
  if (secs(end) - secs(start) < 0.05) continue;

  const tl = lines.slice(idx + 1).filter((l) => l.trim() !== '');
  if (tl.length === 0) continue;
  // Auto-feliratnál az utolsó sor az új szöveg, a korábbiak ismétlések.
  const raw = isAuto ? tl[tl.length - 1] : tl.join(' ');
  const plain = clean(raw);
  if (plain === '' || plain === last) continue;
  last = plain;
  sorok.push(`${start}  ${plain}`);

  // Szavak: az első tag előtti rész a cue kezdetekor hangzik el, a többi a saját időbélyegével.
  const ft = raw.indexOf('<');
  const head = ft < 0 ? raw : raw.slice(0, ft);
  const rest = ft < 0 ? '' : raw.slice(ft);
  for (const w of clean(head).split(' ')) if (w) szavak.push(`${start}  ${w}`);
  for (const wm of rest.matchAll(wordRe)) {
    const wt = norm(wm[1]);
    for (const w of clean(wm[2]).split(' ')) if (w) szavak.push(`${wt}  ${w}`);
  }
}

if (!szavak.length) {
  // üres átiratot nem írunk: a fordulólista is üres lenne, és az 1. lépés késznek venné
  console.error(`A feliratban nincs egyetlen szó sem (rossz fájl?): ${vtt}`);
  process.exit(2);
}

const dir = path.dirname(vtt);
const name = path.basename(vtt).replace(/\.vtt$/i, '');
const sorokPath = path.join(dir, `${name}.sorok.txt`);
const szavakPath = path.join(dir, `${name}.szavak.txt`);
writeFileSync(sorokPath, sorok.join('\n') + '\n', 'utf8');
writeFileSync(szavakPath, szavak.join('\n') + '\n', 'utf8');

const lastTime = sorok.length ? sorok[sorok.length - 1].slice(0, 12) : '-';
console.log(`OK  sorok: ${sorok.length}  szavak: ${szavak.length}  utolsó felirat: ${lastTime}  auto: ${isAuto}`);
console.log(sorokPath);
console.log(szavakPath);
