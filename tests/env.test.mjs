import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ENV = fileURLToPath(new URL('../skills/youtube-klip/scripts/env.sh', import.meta.url)).replaceAll('\\', '/');

// Csak Windowson: macOS-en az env.sh a HOME-tól függetlenül felveszi a /opt/homebrew/bin-t és
// a /usr/local/bin-t, így egy Homebrew-s yt-dlp miatt a hiány nem látszana.
Deno.test({
  name: 'env.sh: üres PATH mellett jelzi, hogy a yt-dlp hiányzik',
  ignore: Deno.build.os !== 'windows',
  fn: () => {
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
  },
});
