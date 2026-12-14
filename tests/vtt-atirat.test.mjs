import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SCRIPTS = fileURLToPath(new URL('../skills/youtube-klip/scripts/', import.meta.url));
const futCli = (nev, ...args) => {
  const r = new Deno.Command(Deno.execPath(), { args: ['run', '--allow-read', '--allow-write', `${SCRIPTS}${nev}`, ...args], stdout: 'piped', stderr: 'piped' }).outputSync();
  return { kod: r.code, ki: new TextDecoder().decode(r.stdout), hiba: new TextDecoder().decode(r.stderr) };
};

Deno.test('vtt-atirat.mjs: nem létező fájlra magyar hiba, 2-es kód, nincs angol stack trace', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-vtt-' });
  try {
    const r = futCli('vtt-atirat.mjs', `${dir}/nincs.hu-orig.vtt`);
    assert.equal(r.kod, 2, r.hiba);
    assert.match(r.hiba, /Nem található/);
    assert.doesNotMatch(r.hiba, /NotFound/);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});

Deno.test('vtt-atirat.mjs: szöveg nélküli feliratra 2-es kód, és nem ír üres átiratot', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-vtt-' });
  try {
    const be = `${dir}/felvetel.hu-orig.vtt`;
    Deno.writeTextFileSync(be, 'WEBVTT\nKind: captions\nLanguage: hu\n\n');
    const r = futCli('vtt-atirat.mjs', be);
    assert.equal(r.kod, 2, r.hiba);
    assert.match(r.hiba, /nincs egyetlen szó sem/);
    assert.ok(!existsSync(`${dir}/felvetel.hu-orig.szavak.txt`));
    assert.ok(!existsSync(`${dir}/felvetel.hu-orig.sorok.txt`));
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});
