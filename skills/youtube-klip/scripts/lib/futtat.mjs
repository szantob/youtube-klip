import { spawnSync } from 'node:child_process';

export function futtat(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
  if (r.error) throw new Error(`Nem indítható: ${cmd} (${r.error.message}). Betöltötted az env.sh-t, és megvan a program?`);
  return { kod: r.status, ki: r.stdout ?? '', hiba: r.stderr ?? '' };
}
