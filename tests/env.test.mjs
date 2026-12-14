import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ENV = fileURLToPath(new URL('../skills/youtube-klip/scripts/env.sh', import.meta.url)).replaceAll('\\', '/');

Deno.test('env.sh: üres PATH mellett jelzi, hogy a yt-dlp hiányzik', () => {
  const ures = Deno.makeTempDirSync({ prefix: 'yk-env-' }).replaceAll('\\', '/');
  const script = [
    'export PATH=/usr/bin:/bin',
    `export HOME="${ures}" LOCALAPPDATA="${ures}" USERPROFILE="${ures}"`,
    'unset PROGRAMFILES',
    `source "${ENV}"`,
  ].join('; ');
  const r = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
  assert.match(r.stderr, /HIÁNYZIK:.*yt-dlp/);
  Deno.removeSync(ures, { recursive: true });
});
