import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JEL, CSEND_KOD } from './csendor.mjs';

const CSENDOR = fileURLToPath(new URL('./csendor.mjs', import.meta.url));

// opts.csendMp: ha a program ennyi másodpercig semmit sem ír (stdout/stderr), leállítjuk
// (a teljes folyamatfával); ilyenkor az eredményben csend: true. A többi opció a spawnSync-é.
export function futtat(cmd, args, opts = {}) {
  const { csendMp, ...spawnOpts } = opts;
  const [exe, exeArgs] = csendMp > 0
    ? [process.execPath, [...(process.versions.deno ? ['run', '-A'] : []), CSENDOR, String(csendMp), cmd, ...args]]
    : [cmd, args];
  const r = spawnSync(exe, exeArgs, { encoding: 'utf8', maxBuffer: 1 << 28, ...spawnOpts });
  let hiba = r.stderr ?? '';
  const indulasHiba = csendMp > 0 && r.status === 127 && hiba.match(new RegExp(`${JEL}INDITAS (.*)`));
  if (r.error || indulasHiba) {
    const ok = r.error ? r.error.message : indulasHiba[1].trim();
    throw new Error(`Nem indítható: ${cmd} (${ok}). Betöltötted az env.sh-t, és megvan a program?`);
  }
  const csend = csendMp > 0 && r.status === CSEND_KOD && hiba.includes(JEL);
  if (csend) hiba = hiba.replaceAll(JEL, '').trimEnd() + '\n';
  return { kod: r.status, ki: r.stdout ?? '', hiba, ...(csend ? { csend: true } : {}) };
}
