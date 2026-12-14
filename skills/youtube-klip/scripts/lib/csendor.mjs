// Csendőr: elindít egy programot, továbbadja a kimenetét, és ha az adott ideig semmit sem ír
// (se stdout, se stderr), leállítja a teljes folyamatfáját (pl. yt-dlp → ffmpeg).
// Használat: <deno run -A> csendor.mjs <csend másodperc> <program> [argumentumok...]
// Kilépési kód: a programé; ha leállította: 124 (és a stderr utolsó sora a JEL-lel kezdődik).

import process from 'node:process';
import { spawn, spawnSync } from 'node:child_process';

export const JEL = 'CSENDOR:';
export const CSEND_KOD = 124;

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
  const [mp, cmd, ...args] = process.argv.slice(2);
  const csendMs = Number(mp) * 1000;
  const gyerek = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let leallitva = false;
  let ora = null;
  const ujraindit = () => {
    if (leallitva) return;
    clearTimeout(ora);
    ora = setTimeout(() => {
      leallitva = true;
      process.stderr.write(`\n${JEL} A program ${mp} mp óta nem írt semmit; leállítottam (${cmd}).\n`);
      faLeallit(gyerek.pid);
      // ha egy unoka mégis nyitva tartaná a kimenetet, akkor se várjunk rá a végtelenségig
      setTimeout(() => process.exit(CSEND_KOD), 5000);
    }, csendMs);
  };
  gyerek.stdout.on('data', (d) => { ujraindit(); process.stdout.write(d); });
  gyerek.stderr.on('data', (d) => { ujraindit(); process.stderr.write(d); });
  gyerek.on('error', (e) => {
    clearTimeout(ora);
    process.stderr.write(`${JEL}INDITAS ${e.message}\n`);
    process.exit(127);
  });
  gyerek.on('close', (kod) => {
    clearTimeout(ora);
    process.exit(leallitva ? CSEND_KOD : (kod ?? 1));
  });
  ujraindit();
}
