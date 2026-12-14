// Csendőr: elindít egy programot, továbbadja a kimenetét, és leállítja a teljes folyamatfáját
// (pl. yt-dlp → ffmpeg), ha
//  - az adott ideig nem halad: semmit sem ír (se stdout, se stderr), vagy csak változatlan ffmpeg-állássort
//    ír (az ffmpeg elakadt bemenetnél is ~0,5 mp-enként kiírja a „frame=… size=… time=…” sort, de a time= és
//    a size= nem változik), vagy
//  - a megadott teljes időnél tovább fut (0 = nincs ilyen korlát).
// Használat: <deno run -A> csendor.mjs <csend mp> <teljes időkorlát mp | 0> <program> [argumentumok...]
// Kilépési kód: a programé; ha leállította: 124 (és a stderr utolsó sora a JEL-lel, időtúllépésnél IDO_JEL-lel kezdődik).

import process from 'node:process';
import { spawn, spawnSync } from 'node:child_process';

export const JEL = 'CSENDOR:';
export const IDO_JEL = `${JEL}IDO `;
export const CSEND_KOD = 124;

const ALLAS = /(?:^|\s)(?:frame|size)=/;
const mezo = (sor, nev) => sor.match(new RegExp(`${nev}=\\s*(\\S+)`))?.[1] ?? '';

// Haladásfigyelő: a kimenet darabjairól megmondja, hoztak-e valódi haladást. Az ffmpeg állássora
// (\r-rel lezárva) csak akkor haladás, ha a time= vagy a size= értéke változott; minden más szöveg az.
export function haladasFigyelo() {
  let maradek = '', utolsoAllas = null;
  return (darab) => {
    const reszek = (maradek + darab).split(/[\r\n]/);
    maradek = reszek.pop();
    let halad = false;
    for (const r of reszek) {
      const sor = r.trim();
      if (!sor) continue;
      if (ALLAS.test(sor) && /time=/.test(sor)) {
        const allas = `${mezo(sor, 'time')}|${mezo(sor, 'size')}`;
        if (allas !== utolsoAllas) halad = true;
        utolsoAllas = allas;
      } else {
        halad = true;
      }
    }
    // lezáratlan, nem állássornak induló szöveg (pl. kérdés sorvég nélkül) is jel
    if (maradek.trim() && !/^\s*(?:frame|size)=/.test(maradek)) halad = true;
    if (maradek.length > 65536) maradek = maradek.slice(-4096);
    return halad;
  };
}

function utodok(pid) {
  const r = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' });
  const gyerekek = (r.stdout ?? '').split('\n').map((s) => Number(s.trim())).filter((n) => n > 0);
  return gyerekek.flatMap((g) => [g, ...utodok(g)]);
}

function faLeallit(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  for (const p of [...utodok(pid).reverse(), pid]) {
    try {
      process.kill(p, 'SIGKILL');
    } catch { /* már kilépett */ }
  }
}

if (import.meta.main) {
  const [mp, maxMp, cmd, ...args] = process.argv.slice(2);
  const csendMs = Number(mp) * 1000;
  const gyerek = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let leallitva = false;
  let ora = null, teljesOra = null;
  const leallit = (uzenet) => {
    if (leallitva) return;
    leallitva = true;
    clearTimeout(ora);
    clearTimeout(teljesOra);
    process.stderr.write(`\n${uzenet}\n`);
    faLeallit(gyerek.pid);
    // ha egy unoka mégis nyitva tartaná a kimenetet, akkor se várjunk rá a végtelenségig
    setTimeout(() => process.exit(CSEND_KOD), 5000);
  };
  const ujraindit = () => {
    if (leallitva) return;
    clearTimeout(ora);
    ora = setTimeout(() => leallit(`${JEL} A program ${mp} mp óta nem haladt (nem írt semmit, vagy az ffmpeg állása nem változott); leállítottam (${cmd}).`), csendMs);
  };
  if (Number(maxMp) > 0) {
    teljesOra = setTimeout(() => leallit(`${IDO_JEL}A program ${maxMp} mp alatt nem végzett; leállítottam (${cmd}).`), Number(maxMp) * 1000);
  }
  const figyel = (forras, cel) => {
    const halad = haladasFigyelo(), dek = new TextDecoder();
    forras.on('data', (d) => {
      if (halad(dek.decode(d, { stream: true }))) ujraindit();
      cel.write(d);
    });
  };
  figyel(gyerek.stdout, process.stdout);
  figyel(gyerek.stderr, process.stderr);
  gyerek.on('error', (e) => {
    clearTimeout(ora);
    clearTimeout(teljesOra);
    process.stderr.write(`${JEL}INDITAS ${e.message}\n`);
    process.exit(127);
  });
  gyerek.on('close', (kod) => {
    clearTimeout(ora);
    clearTimeout(teljesOra);
    process.exit(leallitva ? CSEND_KOD : (kod ?? 1));
  });
  ujraindit();
}
