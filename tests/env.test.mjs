import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import process from 'node:process';

const SCRIPTS = fileURLToPath(new URL('../skills/youtube-klip/scripts/', import.meta.url));
const ENV = fileURLToPath(new URL('../skills/youtube-klip/scripts/env.sh', import.meta.url)).replaceAll('\\', '/');
const perjel = (p) => p.replaceAll('\\', '/').replace(/\/$/, '');
const azonos = (a, b) => (Deno.build.os === 'windows' ? perjel(a).toLowerCase() === perjel(b).toLowerCase() : perjel(a) === perjel(b));

function ideiglenes(fn) {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-env-' });
  try {
    return fn(dir);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
}

// bash mindig; zsh (a macOS alapértelmezett shellje), ha van.
const SHELLEK = ['bash', ...(spawnSync('bash', ['-c', 'command -v zsh'], { encoding: 'utf8' }).status === 0 ? ['zsh'] : [])];

for (const sh of SHELLEK) {
  Deno.test(`env.sh ${sh}-ben: beállítja a YK_SCRIPTS-et, OUT-ot, WORK-öt, PATH-t`, () => {
    ideiglenes((home) => {
      const env = { ...process.env, HOME: home, USERPROFILE: home };
      const script = `source "${ENV}"; printf '%s\\n' "$YK_SCRIPTS" "$OUT" "$WORK" "$YK_OS" "$PATH"; echo VEGE`;
      const r = spawnSync(sh, ['-c', script], { encoding: 'utf8', env });
      const sorok = r.stdout.split(/\r?\n/);
      assert.equal(sorok[5], 'VEGE', `${sh} kimenete:\n${r.stdout}\n${r.stderr}`);
      const [ykScripts, out, work, ykOs, pathVal] = sorok;
      assert.ok(azonos(realpathSync(ykScripts), realpathSync(SCRIPTS)), `YK_SCRIPTS: ${ykScripts}`);
      assert.ok(existsSync(work), `nincs WORK: ${work}`);
      assert.ok(azonos(work, `${out}/munka`), `WORK: ${work}`);
      if (Deno.build.os === 'darwin') {
        assert.equal(ykOs, 'mac');
        assert.equal(out, `${home}/Movies/Kivagasok`);
        assert.ok(pathVal.startsWith(`${home}/.youtube-klip/bin:`), `PATH: ${pathVal}`);
      } else if (Deno.build.os === 'windows') {
        assert.equal(ykOs, 'windows');
        assert.ok(azonos(out, `${home}/Videos/Kivagasok`), `OUT: ${out}`);
      } else {
        assert.equal(ykOs, 'linux');
        assert.equal(out, `${home}/Videos/Kivagasok`);
        assert.ok(pathVal.startsWith(`${home}/.youtube-klip/bin:`), `PATH: ${pathVal}`);
      }
    });
  });
}

// Csak Windowson: macOS-en az env.sh a HOME-tól függetlenül felveszi a /opt/homebrew/bin-t és
// a /usr/local/bin-t, így egy Homebrew-s yt-dlp miatt a hiány nem látszana.
Deno.test({
  name: 'env.sh: üres PATH mellett jelzi, hogy a yt-dlp hiányzik',
  ignore: Deno.build.os !== 'windows',
  fn: () => {
    ideiglenes((dir) => {
      const ures = dir.replaceAll('\\', '/');
      const script = [
        'export PATH=/usr/bin:/bin',
        `export HOME="${ures}" LOCALAPPDATA="${ures}" USERPROFILE="${ures}"`,
        'unset PROGRAMFILES',
        `source "${ENV}"`,
      ].join('; ');
      const r = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
      assert.match(r.stderr, /HIÁNYZIK:.*yt-dlp/);
    });
  },
});

// Windowson az env.sh egy yt-dlp() függvényt definiál; másodszori betöltéskor ez nem fedheti el a hiányt.
Deno.test({
  name: 'env.sh: kétszer betöltve is jelzi, hogy a yt-dlp hiányzik',
  ignore: Deno.build.os !== 'windows',
  fn: () => {
    ideiglenes((dir) => {
      const ures = dir.replaceAll('\\', '/');
      const script = [
        'export PATH=/usr/bin:/bin',
        `export HOME="${ures}" LOCALAPPDATA="${ures}" USERPROFILE="${ures}"`,
        'unset PROGRAMFILES',
        `source "${ENV}" 2>/dev/null`,
        `source "${ENV}"`,
      ].join('; ');
      const r = spawnSync('bash', ['-c', script], { encoding: 'utf8' });
      assert.match(r.stderr, /HIÁNYZIK:.*yt-dlp/);
    });
  },
});
