import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JEL, IDO_JEL, CSEND_KOD } from './csendor.mjs';

const CSENDOR = fileURLToPath(new URL('./csendor.mjs', import.meta.url));

// opts.csendMp: ha a program ennyi másodpercig nem halad (semmit sem ír, vagy csak változatlan
// ffmpeg-állássort), leállítjuk a teljes folyamatfával; ilyenkor az eredményben csend: true.
// opts.maxMp (csak csendMp mellett): ennyi másodperc után mindenképp leállítjuk; ilyenkor tullepes: true.
// (A spawnSync timeout-ja nem jó erre: csak a közvetlen gyereket állítja le, az unokák árván maradnak.)
// A többi opció a spawnSync-é.
export function futtat(cmd, args, opts = {}) {
  const { csendMp, maxMp, ...spawnOpts } = opts;
  const [exe, exeArgs] = csendMp > 0
    ? [process.execPath, [...(process.versions.deno ? ['run', '-A'] : []), CSENDOR, String(csendMp), String(maxMp > 0 ? maxMp : 0), cmd, ...args]]
    : [cmd, args];
  const r = spawnSync(exe, exeArgs, { encoding: 'utf8', maxBuffer: 1 << 28, ...spawnOpts });
  let hiba = r.stderr ?? '';
  const indulasHiba = csendMp > 0 && r.status === 127 && hiba.match(new RegExp(`${JEL}INDITAS (.*)`));
  if (r.error || indulasHiba) {
    const ok = r.error ? r.error.message : indulasHiba[1].trim();
    throw new Error(`Nem indítható: ${cmd} (${ok}). Betöltötted az env.sh-t, és megvan a program?`);
  }
  const leallitva = csendMp > 0 && r.status === CSEND_KOD && hiba.includes(JEL);
  const tullepes = leallitva && hiba.includes(IDO_JEL);
  if (leallitva) hiba = hiba.replaceAll(IDO_JEL, '').replaceAll(JEL, '').trimEnd() + '\n';
  return { kod: r.status, ki: r.stdout ?? '', hiba, ...(tullepes ? { tullepes: true } : leallitva ? { csend: true } : {}) };
}
