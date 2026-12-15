// A telepítők statikus ellenőrzése (minden platformon), és a Windows-telepítő állapotjelentése (csak Windowson).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const SCRIPTS = fileURLToPath(new URL('../skills/youtube-klip/scripts/', import.meta.url));
const PS1 = path.join(SCRIPTS, 'telepit-windows.ps1');
const MAC = path.join(SCRIPTS, 'telepit-mac.sh');
const olvas = (f) => readFileSync(f, 'utf8');

Deno.test('telepit-windows.ps1: az ffmpeg libass-képességét is nézi, hiányánál a Gyan.FFmpeg-et telepíti', () => {
  const s = olvas(PS1);
  for (const minta of ['-hide_banner -filters', 'winget install --id Gyan.FFmpeg', 'felirat (libass)']) {
    assert.ok(s.includes(minta), `hiányzik a telepit-windows.ps1-ből: ${minta}`);
  }
});

// Egy libass nélküli „ffmpeg” (bármely más program, ami nem listáz ass szűrőt) a PATH elején:
// az -Ellenoriz jelezze, hogy nem tud feliratot égetni.
Deno.test({
  name: 'telepit-windows.ps1 -Ellenoriz: libass nélküli ffmpeg mellett NINCS, 1-es kód',
  ignore: Deno.build.os !== 'windows',
  fn: () => {
    const tmp = Deno.makeTempDirSync({ prefix: 'yk-telepit-' });
    try {
      const bin = path.join(tmp, 'bin');
      mkdirSync(bin);
      const sys = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
      copyFileSync(path.join(sys, 'hostname.exe'), path.join(bin, 'ffmpeg.exe'));
      const env = {
        ...process.env,
        PATH: [bin, sys, path.join(sys, 'WindowsPowerShell', 'v1.0')].join(';'),
        LOCALAPPDATA: tmp,
        USERPROFILE: tmp,
        ProgramFiles: tmp,
      };
      const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-Ellenoriz'],
        { encoding: 'utf8', env });
      const ki = r.stdout + r.stderr;
      assert.match(ki, /ffmpeg.*felirat \(libass\): NINCS/, ki);
      assert.equal(r.status, 1, ki);
      assert.doesNotMatch(ki, /KÉSZ/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  },
});

// A globális HOMEBREW_NO_AUTO_UPDATE mellett a brew a régi, gyorsítótárazott formulából telepítene.
Deno.test('telepit-mac.sh: a yt-dlp brew-telepítése a friss formulából (az auto-update itt be van kapcsolva)', () => {
  const sorok = olvas(MAC).split('\n').filter((s) => /\bbrew (install|upgrade) yt-dlp\b/.test(s));
  assert.ok(sorok.length >= 2, `kevés brew-sor: ${sorok.length}`);
  for (const s of sorok) assert.match(s, /env -u HOMEBREW_NO_AUTO_UPDATE brew /, s);
});

// Elakadt átvitelnél (pl. helyszíni Wi-Fi) a curl magától ne várjon a végtelenségig; a lassú, de haladó
// letöltést viszont ne vágja el (a --max-time minden újrapróbát nulláról kezdene, és mindegyiket elvágná).
Deno.test('telepit-mac.sh: minden curl-hívásnak van sebességkorlátja, teljes időkorlátja nincs', () => {
  const sorok = olvas(MAC).split('\n').filter((s) => /(^|[\s($])curl /.test(s) && !/^\s*#/.test(s));
  assert.ok(sorok.length >= 2, `kevés curl-sor: ${sorok.length}`);
  for (const s of sorok) {
    assert.match(s, /--speed-limit \d+ --speed-time \d+/, s);
    assert.doesNotMatch(s, /--max-time|(^|\s)-m\s/, s);
  }
});

// A Mac-telepítő letöltése nem folytatódik (nincs -C -): egy félbemaradt fájl a következő futásban elölről
// indul. Ha az előtérben futó telepítőt a 600 mp-es Bash-korlát szakítja meg, előtérben újraindítva ugyanott
// szakadna meg újra; háttérben végigér. A SKILL ezért háttérbe küldi az újrafuttatást.
Deno.test('SKILL Telepítés: időkorlát miatti megszakadás után a telepítő háttérben fut újra', () => {
  const skill = olvas(fileURLToPath(new URL('../skills/youtube-klip/SKILL.md', import.meta.url)));
  const telepites = skill.slice(skill.indexOf('## Telepítés'), skill.indexOf('## 1. '));
  assert.ok(!telepites.includes('futtasd újra: a már meglévőt nem tölti le újra.'), 'a régi, feltétlen újrafuttatás maradt');
  assert.match(telepites, /ne indítsd újra előtérben, hanem háttérben/);
  assert.match(telepites, /elölről/);
});
