import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { szavakBeolvas } from '../skills/youtube-klip/scripts/lib/szavak.mjs';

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

// A YouTube automatikus feliratának stílusa: szavanként <idő><c> szó</c>, a következő cue-ban az előző sor
// ismétlése, és közöttük 10 ms-os ismétlő cue.
const AUTO_VTT = [
  'WEBVTT', 'Kind: captions', 'Language: hu', '',
  '00:00:01.000 --> 00:00:03.500 align:start position:0%', ' ',
  'Jó<00:00:01.500><c> estét</c><00:00:02.000><c> kívánok.</c>', '',
  '00:00:03.500 --> 00:00:03.510 align:start position:0%', 'Jó estét kívánok.', ' ', '',
  '00:00:03.510 --> 00:00:06.000 align:start position:0%', 'Jó estét kívánok.',
  '&gt;&gt;<00:00:04.000><c> Köszönöm</c><00:00:04.500><c> szépen.</c>', '',
  '00:00:06.000 --> 00:00:06.010 align:start position:0%', '&gt;&gt; Köszönöm szépen.', ' ', '',
  '01:00:00.000 --> 01:00:02.000 align:start position:0%', '&gt;&gt; Köszönöm szépen.',
  'Egy<00:00:00.000><c></c><01:00:00.700><c> óra</c><01:00:01.200><c> múlva.</c>', '',
].join('\r\n');

Deno.test('vtt-atirat → szavakBeolvas → fordulok.mjs: a .szavak.txt formátuma végig olvasható (szerződés)', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-vtt-' });
  try {
    const be = `${dir}/felvetel.hu-orig.vtt`;
    Deno.writeTextFileSync(be, '\uFEFF' + AUTO_VTT);
    const r = futCli('vtt-atirat.mjs', be);
    assert.equal(r.kod, 0, r.hiba);
    const szavak = szavakBeolvas(Deno.readTextFileSync(`${dir}/felvetel.hu-orig.szavak.txt`));
    assert.deepEqual(szavak, [
      { t: 1, w: 'Jó' }, { t: 1.5, w: 'estét' }, { t: 2, w: 'kívánok.' },
      { t: 3.51, w: '>>' }, { t: 4, w: 'Köszönöm' }, { t: 4.5, w: 'szépen.' },
      { t: 3600, w: 'Egy' }, { t: 3600.7, w: 'óra' }, { t: 3601.2, w: 'múlva.' },
    ]);
    const f = futCli('fordulok.mjs', `${dir}/felvetel.hu-orig.szavak.txt`);
    assert.equal(f.kod, 0, f.hiba);
    const fordulok = Deno.readTextFileSync(`${dir}/felvetel.hu-orig.fordulok.txt`).trim().split('\n');
    assert.equal(fordulok.length, 3, fordulok.join('\n'));
    assert.match(fordulok[0], /^\s*0:01\s+0:01\s+Jó estét kívánok\.$/);
    assert.match(fordulok[1], /^\s*0:04\s+0:01\s+Köszönöm szépen\.$/);
    assert.match(fordulok[2], /^1:00:00\s+0:01\s+Egy óra múlva\.$/);
  } finally {
    Deno.removeSync(dir, { recursive: true });
  }
});
