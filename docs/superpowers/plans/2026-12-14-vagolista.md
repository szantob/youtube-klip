# youtube-klip 2.0 – vágólista-alapú összeállítás: megvalósítási terv

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A skill egy JSON-vágólistából kész klipeket állítson össze (több szakasz, áttűnés, borító- és zárókép, égetett felirat, névkiírás, 16:9/9:16/1:1, −16 LUFS), és ellenőrizze őket.

**Architecture:** Egy belépési pont (`klip.mjs`) és kis, jól elhatárolt modulok a `scripts/lib/` alatt. A tiszta modulok (vágólista, idővonal, felirat, szűrőlánc, fordulók) internet és ffmpeg nélkül tesztelhetők; a letöltés és az ellenőrzés hívja a yt-dlp-t, ffmpeg-et, ffprobe-ot. Klipenként: terv → szakaszletöltés (gyorsítótárral) → hangmérés → formátumonként egy ffmpeg-futás → ellenőrzés → áthelyezés.

**Tech Stack:** Deno 2 (Node-kompatibilis `node:` modulokkal, mint a meglévő `vtt-atirat.mjs`), yt-dlp, ffmpeg/ffprobe (libass-szal), `deno test` + `node:assert/strict`.

Spec: `docs/superpowers/specs/2026-12-14-vagolista-design.md`

## Global Constraints

- Csak `node:` beépített modulok; távoli import (jsr:, npm:, https:) nincs, a tesztek internet nélkül futnak.
- Minden felhasználónak szóló üzenet magyar.
- Hangerő: `loudnorm=I=-16:TP=-1.5:LRA=11`, két menetben (`linear=true`), 48 kHz.
- Ellenőrzés: kép- és hanghossz a vártnál legfeljebb ±0,5 mp; integrált hangerő −16 ±1 LUFS; valódi csúcs ≤ −1 dBTP.
- Kódolás: `libx264 -crf 18 -preset veryfast`, `yuv420p`, `aac 192k`, `-movflags +faststart`.
- Felbontás: 16:9 → 1920×1080, 9:16 → 1080×1920, 1:1 → 1080×1080; 1080 sornál kisebb forrásnál arányosan kisebb.
- Fájlnév: `<nev>.mp4`, `<nev>_9x16.mp4`, `<nev>_1x1.mp4`; a névben tilos: `/ \ : * ? " < > |`.
- Áttűnés szakaszok között 0,3 mp; állókép és videó között 0,5 mp.
- Profilok: `~/.youtube-klip/profilok/<azonosító>/` (tesztben a `YK_PROFILOK` környezeti változó felülírja).
- Munkamappa: `$WORK/<videóazonosító>/` (`szakaszok/`, `naplo/`, `elonezet/`, `kesz/`).
- A `klip.mjs` kilépési kódjai: 0 minden OK, 1 valamelyik klip hibás, 2 hibás bemenet.
- Commit-üzenetek vége: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Minden parancs a repó gyökeréből fut, Git Bash-ben, előtte: `source skills/youtube-klip/scripts/env.sh` (ez teszi a PATH-ra az ffmpeg-et és a deno-t).

## Fájlszerkezet

```
deno.json                                   ÚJ  teszt-task
skills/youtube-klip/
  SKILL.md                                  ÁTÍR
  scripts/
    env.sh                                  MÓDOSÍT  hiányellenőrzés a yt-dlp() függvény előtt
    vtt-atirat.mjs                          marad
    fordulok.mjs                            ÚJ  CLI: .szavak.txt → .fordulok.txt
    klip.mjs                                ÚJ  CLI: vágólista → klipek
    lib/
      ido.mjs                               ÚJ  időpontok olvasása/írása
      szavak.mjs                            ÚJ  .szavak.txt beolvasása
      idovonal.mjs                          ÚJ  szakaszok kimeneti ideje, teljes hossz
      vagolista.mjs                         ÚJ  ellenőrzés + profil-összefésülés → terv
      fordulok.mjs                          ÚJ  megszólaláslista
      felirat.mjs                           ÚJ  javítások, feliratblokkok, ASS
      graf.mjs                              ÚJ  ffmpeg-argumentumok (teljes / kep / hang mód)
      futtat.mjs                            ÚJ  külső program futtatása
      ellenorzes.mjs                        ÚJ  ffprobe, loudnorm-mérés, ítélet
      letoltes.mjs                          ÚJ  szakaszletöltés, gyorsítótár, tartalék út
tests/
  ido.test.mjs  vagolista.test.mjs  idovonal.test.mjs  fordulok.test.mjs
  felirat.test.mjs  graf.test.mjs  ellenorzes.test.mjs  letoltes.test.mjs
  env.test.mjs  integracio.test.mjs
README.md                                   ÁTÍR
docs/superpowers/specs/2026-12-14-vagolista-design.md   pontosítás
```

A tesztek a repó gyökerében vannak (`tests/`), nem a skill mappájában, hogy a telepített skillbe ne kerüljenek.

---

### Task 1: Tesztkörnyezet és időpontok (`ido.mjs`)

**Files:**
- Create: `deno.json`
- Create: `skills/youtube-klip/scripts/lib/ido.mjs`
- Test: `tests/ido.test.mjs`

**Interfaces:**
- Produces: `parseIdo(x: string|number) → number` (másodperc, hibánál `NaN`); `formatIdo(sec) → "ó:pp:mm.mmm"`; `assIdo(sec) → "ó:pp:mm.cc"`; `rovidIdo(sec) → "p:mm"` vagy `"ó:pp:mm"`.

- [ ] **Step 1: deno.json**

```json
{
  "tasks": {
    "test": "deno test --allow-read --allow-write --allow-run --allow-env tests/"
  }
}
```

- [ ] **Step 2: A bukó teszt**

`tests/ido.test.mjs`:

```js
import assert from 'node:assert/strict';
import { parseIdo, formatIdo, assIdo, rovidIdo } from '../skills/youtube-klip/scripts/lib/ido.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

Deno.test('parseIdo: ó:pp:mm, pp:mm, mm, szám', () => {
  kozel(parseIdo('1:58:56.2'), 7136.2);
  kozel(parseIdo('2:55'), 175);
  kozel(parseIdo('56.25'), 56.25);
  kozel(parseIdo('00:00:00.900'), 0.9);
  kozel(parseIdo(12.5), 12.5);
});

Deno.test('parseIdo: hibás bemenet → NaN', () => {
  for (const x of ['', 'abc', '1:75:00', '-3', '1::2', null, undefined, -1, {}]) {
    assert.ok(Number.isNaN(parseIdo(x)), String(x));
  }
});

Deno.test('formatIdo', () => {
  assert.equal(formatIdo(7136.2), '1:58:56.200');
  assert.equal(formatIdo(0.6), '0:00:00.600');
  assert.equal(formatIdo(61.05), '0:01:01.050');
});

Deno.test('assIdo', () => {
  assert.equal(assIdo(5.32), '0:00:05.32');
  assert.equal(assIdo(3661.5), '1:01:01.50');
});

Deno.test('rovidIdo', () => {
  assert.equal(rovidIdo(59.9), '0:59');
  assert.equal(rovidIdo(175), '2:55');
  assert.equal(rovidIdo(7136.2), '1:58:56');
});
```

- [ ] **Step 3: Futtasd, bukjon**

Run: `deno task test`
Expected: FAIL – `Module not found ".../lib/ido.mjs"`.

- [ ] **Step 4: Megvalósítás**

`skills/youtube-klip/scripts/lib/ido.mjs`:

```js
// Időpontok: "1:58:56.2", "58:56.2", "56.2" vagy szám → másodperc; és vissza.

export function parseIdo(x) {
  if (typeof x === 'number') return Number.isFinite(x) && x >= 0 ? x : NaN;
  if (typeof x !== 'string') return NaN;
  const s = x.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return NaN;
  const p = s.split(':').map(Number);
  if (p.slice(1).some((v) => v >= 60)) return NaN;
  return p.reduce((acc, v) => acc * 60 + v, 0);
}

export function formatIdo(sec) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = (ms % 60000) / 1000;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function assIdo(sec) {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = (cs % 6000) / 100;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function rovidIdo(sec) {
  const t = Math.floor(sec);
  const h = Math.floor(t / 3600);
  const mm = String(Math.floor(t / 60) % 60);
  const ss = String(t % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}
```

- [ ] **Step 5: Futtasd, menjen át**

Run: `deno task test`
Expected: PASS (5 teszt).

- [ ] **Step 6: Commit**

```bash
git add deno.json skills/youtube-klip/scripts/lib/ido.mjs tests/ido.test.mjs
git commit -m "Időpont-segédfüggvények és teszt-task

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `env.sh` jelezze a hiányzó yt-dlp-t

**Files:**
- Modify: `skills/youtube-klip/scripts/env.sh`
- Test: `tests/env.test.mjs`

**Interfaces:** nincs (shell).

- [ ] **Step 1: A bukó teszt**

`tests/env.test.mjs`:

```js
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
```

- [ ] **Step 2: Futtasd, bukjon (Windowson)**

Run: `deno test --allow-all tests/env.test.mjs`
Expected (Windows): FAIL – a stderr-ben a `HIÁNYZIK:` sor nem tartalmazza a `yt-dlp`-t, mert a `command -v` a `yt-dlp()` függvényt találja. macOS-en ez a teszt már most is átmegy; ott nincs függvény.

- [ ] **Step 3: Javítás**

`skills/youtube-klip/scripts/env.sh`: a Windows-ágból vedd ki a függvényt, és helyette jelölőt állíts:

```bash
    # Csőbe írva a yt-dlp a konzol kódlapját használná, és elrontaná az ékezeteket a kiírt címben.
    # A függvényt a hiányellenőrzés UTÁN definiáljuk, különben a `command -v` a függvényt találná meg.
    _yk_utf8=1
```

(Ez a két sor váltja ki a mostani `# Csőbe írva …` megjegyzést és a `yt-dlp() { command yt-dlp --encoding utf-8 "$@"; }` sort.)

A fájl végén az `unset _yk_missing _yk_exe` sor után:

```bash
if [ -n "${_yk_utf8:-}" ]; then
  yt-dlp() { command yt-dlp --encoding utf-8 "$@"; }
fi
unset _yk_utf8
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/env.test.mjs`
Expected: PASS.
Ellenőrzés kézzel is: `source skills/youtube-klip/scripts/env.sh && type yt-dlp` → `yt-dlp is a function` (Windowson), és nincs `HIÁNYZIK` sor.

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/env.sh tests/env.test.mjs
git commit -m "env.sh: Windowson is jelezze a hiányzó yt-dlp-t

A yt-dlp() függvény a hiányellenőrzés előtt jött létre, így a
command -v mindig megtalálta, és a hiány nem derült ki.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Idővonal (`idovonal.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/idovonal.mjs`
- Test: `tests/idovonal.test.mjs`

**Interfaces:**
- Consumes: semmi.
- Produces:
  - `ATTUNES = 0.3`, `KEP_ATTUNES = 0.5`
  - `idovonal(klip) → { elotag, utotag, szakaszok: [{tol, ig, hossz, kezd}], torzs, teljes }`, ahol `klip = { atmenet: 'vagas'|'attunes', szakaszok: [{tol, ig}], borito: null|{mod, hossz}, zaro: null|{mod, hossz} }`. `kezd` = a szakasz kezdete a törzs (borító utáni rész) idejében.

- [ ] **Step 1: A bukó teszt**

`tests/idovonal.test.mjs`:

```js
import assert from 'node:assert/strict';
import { idovonal, ATTUNES, KEP_ATTUNES } from '../skills/youtube-klip/scripts/lib/idovonal.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const klip = (o) => ({ atmenet: 'vagas', borito: null, zaro: null, ...o });

Deno.test('állandók', () => {
  assert.equal(ATTUNES, 0.3);
  assert.equal(KEP_ATTUNES, 0.5);
});

Deno.test('egy szakasz, kiegészítők nélkül', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }] }));
  kozel(tv.torzs, 10); kozel(tv.teljes, 10); kozel(tv.elotag, 0);
  kozel(tv.szakaszok[0].kezd, 0); kozel(tv.szakaszok[0].hossz, 10);
});

Deno.test('két szakasz sima vágással', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 35 }] }));
  kozel(tv.szakaszok[1].kezd, 10); kozel(tv.torzs, 15);
});

Deno.test('két szakasz áttűnéssel: 0,3 mp átfedés', () => {
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  kozel(tv.szakaszok[1].kezd, 9.7); kozel(tv.torzs, 19.7);
});

Deno.test('állóképes borító és zárókép hozzáadódik, a ráúsztatott és az indexkép nem', () => {
  const sz = [{ tol: 0, ig: 10 }];
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'allokep', hossz: 3 }, zaro: { mod: 'allokep', hossz: 2 } })).teljes, 15);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'mindketto', hossz: 3 } })).elotag, 3);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'rausztatva', hossz: 3 }, zaro: { mod: 'rausztatva', hossz: 2 } })).teljes, 10);
  kozel(idovonal(klip({ szakaszok: sz, borito: { mod: 'indexkep', hossz: 3 } })).teljes, 10);
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/idovonal.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/idovonal.mjs`:

```js
// A klip idővonala: hol kezdődik az egyes szakasz a kimenetben, és mennyi a teljes hossz.

export const ATTUNES = 0.3; // szakaszok közötti kép- és hangáttűnés (mp)
export const KEP_ATTUNES = 0.5; // állókép és videó közötti áttűnés (mp)

export function idovonal(klip) {
  const atfedes = klip.atmenet === 'attunes' ? ATTUNES : 0;
  const b = klip.borito, z = klip.zaro;
  const elotag = b && (b.mod === 'allokep' || b.mod === 'mindketto') ? b.hossz : 0;
  const utotag = z && z.mod === 'allokep' ? z.hossz : 0;
  let veg = 0;
  const szakaszok = klip.szakaszok.map((s, i) => {
    const hossz = s.ig - s.tol;
    const kezd = i === 0 ? 0 : veg - atfedes;
    veg = kezd + hossz;
    return { tol: s.tol, ig: s.ig, hossz, kezd };
  });
  return { elotag, utotag, szakaszok, torzs: veg, teljes: elotag + veg + utotag };
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/idovonal.test.mjs`
Expected: PASS (5 teszt).

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/idovonal.mjs tests/idovonal.test.mjs
git commit -m "Idővonal: szakaszok kimeneti ideje és a klip hossza

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Vágólista ellenőrzése és profil-összefésülés (`vagolista.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/vagolista.mjs`
- Test: `tests/vagolista.test.mjs`

**Interfaces:**
- Consumes: `parseIdo` (Task 1), `ATTUNES` (Task 3).
- Produces:
  - `FORMATUMOK: { '16:9'|'9:16'|'1:1': { w, h, utotag, alapMod } }`
  - `youtubeId(url) → string|null`
  - `tervKeszit(vl, { vagolistaDir, profil = null, profilDir = null, letezik = existsSync }) → { terv, hibak: string[] }`; hibánál `terv === null`.
  - `terv = { forras: { tipus: 'youtube'|'helyi', ertek, id }, klipek: Klip[] }`
  - `Klip = { nev, atmenet, szakaszok: [{tol, ig}] (mp), borito: null|{kep (abszolút), mod, hossz}, zaro: null|{kep, mod, hossz}, nevkiiras: null|{nev, titulus, tol, hossz}, felirat: null|{javitasok}, formatumok: [{arany, w, h, utotag, mod: 'illeszt'|'kivagas'|'elmosott', kozep}] }`

- [ ] **Step 1: A bukó teszt**

`tests/vagolista.test.mjs`:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { tervKeszit, youtubeId, FORMATUMOK } from '../skills/youtube-klip/scripts/lib/vagolista.mjs';

const URL1 = 'https://www.youtube.com/watch?v=abcDEF12345';
const opt = { vagolistaDir: path.resolve('/vl'), letezik: () => true };
const egy = (klip, extra = {}) => ({ forras: URL1, klipek: [{ nev: 'a', szakaszok: [{ tol: '1:00', ig: '1:30' }], ...klip }], ...extra });
const hibaval = (vl, minta, o = opt) => {
  const { terv, hibak } = tervKeszit(vl, o);
  assert.equal(terv, null);
  assert.ok(hibak.some((h) => h.includes(minta)), `nincs ilyen hiba: ${minta}\n${hibak.join('\n')}`);
};

Deno.test('youtubeId', () => {
  assert.equal(youtubeId(URL1), 'abcDEF12345');
  assert.equal(youtubeId('https://youtu.be/abc123?t=5'), 'abc123');
  assert.equal(youtubeId('https://www.youtube.com/shorts/xyz'), 'xyz');
  assert.equal(youtubeId('https://www.youtube.com/live/q1'), 'q1');
  assert.equal(youtubeId('https://example.com/'), null);
});

Deno.test('minimális vágólista alapértékekkel', () => {
  const { terv, hibak } = tervKeszit(egy({}), opt);
  assert.deepEqual(hibak, []);
  assert.deepEqual(terv.forras, { tipus: 'youtube', ertek: URL1, id: 'abcDEF12345' });
  const k = terv.klipek[0];
  assert.equal(k.nev, 'a');
  assert.equal(k.atmenet, 'vagas');
  assert.deepEqual(k.szakaszok, [{ tol: 60, ig: 90 }]);
  assert.equal(k.borito, null); assert.equal(k.zaro, null);
  assert.equal(k.nevkiiras, null); assert.equal(k.felirat, null);
  assert.deepEqual(k.formatumok, [{ arany: '16:9', w: 1920, h: 1080, utotag: '', mod: 'illeszt', kozep: 0.5 }]);
});

Deno.test('helyi forrás', () => {
  const { terv } = tervKeszit({ ...egy({}), forras: 'video 1.mp4' }, opt);
  assert.deepEqual(terv.forras, { tipus: 'helyi', ertek: path.resolve('/vl', 'video 1.mp4'), id: 'video_1' });
  hibaval({ ...egy({}), forras: 'nincs.mp4' }, 'nincs ilyen fájl', { ...opt, letezik: () => false });
});

Deno.test('szakaszhibák', () => {
  hibaval(egy({ szakaszok: [{ tol: '1:30', ig: '1:00' }] }), '1. klip, 1. szakasz: az ig nem lehet korábbi a tolnál');
  hibaval(egy({ szakaszok: [{ tol: 'x', ig: '1:00' }] }), 'érvénytelen tol');
  hibaval(egy({ szakaszok: [] }), 'nincs megadva szakasz');
  hibaval(egy({ atmenet: 'attunes', szakaszok: [{ tol: 1, ig: 1.5 }, { tol: 5, ig: 9 }] }), 'áttűnéshez legalább 0.6 mp');
  hibaval(egy({ atmenet: 'csuszas' }), 'ismeretlen atmenet');
});

Deno.test('névhibák', () => {
  hibaval(egy({ nev: 'a/b' }), 'a névben nem lehet');
  hibaval(egy({ nev: '' }), 'hiányzik a nev');
  hibaval({ forras: URL1, klipek: [{ nev: 'x', szakaszok: [{ tol: 0, ig: 1 }] }, { nev: 'x', szakaszok: [{ tol: 0, ig: 1 }] }] }, 'ez a név már szerepel');
  hibaval({ forras: URL1, klipek: [] }, 'a klipek lista üres');
});

Deno.test('borító, zárókép, névkiírás, felirat', () => {
  const { terv, hibak } = tervKeszit(egy({
    borito: { kep: 'b.png' },
    zaro: { kep: '/abs/z.png', mod: 'rausztatva', hossz: 2 },
    nevkiiras: { nev: 'Kovács Anna' },
    felirat: true,
  }), opt);
  assert.deepEqual(hibak, []);
  const k = terv.klipek[0];
  assert.deepEqual(k.borito, { kep: path.resolve('/vl', 'b.png'), mod: 'allokep', hossz: 3 });
  assert.deepEqual(k.zaro, { kep: path.resolve('/abs/z.png'), mod: 'rausztatva', hossz: 2 });
  assert.deepEqual(k.nevkiiras, { nev: 'Kovács Anna', titulus: '', tol: 1, hossz: 5 });
  assert.deepEqual(k.felirat, { javitasok: {} });
});

Deno.test('kiegészítő hibák', () => {
  hibaval(egy({ borito: { kep: 'b.png', mod: 'forgo' } }), 'ismeretlen mod');
  hibaval(egy({ zaro: { kep: 'z.png', mod: 'indexkep' } }), 'ismeretlen mod');
  hibaval(egy({ borito: { kep: 'b.png', mod: 'rausztatva', hossz: 40 } }), 'nem lehet hosszabb a klipnél');
  hibaval(egy({ borito: { kep: 'b.png', hossz: 0.5 } }), 'legalább 1 mp');
  hibaval(egy({ borito: { mod: 'allokep' } }), 'hiányzik a kep');
  hibaval(egy({ borito: { kep: 'b.png' } }), 'nincs ilyen kép', { ...opt, letezik: (p) => !p.endsWith('b.png') });
  hibaval(egy({ nevkiiras: {} }), 'hiányzik a nev');
  hibaval(egy({ felirat: { javitasok: ['x'] } }), 'a javitasok legyen');
});

Deno.test('formátumok', () => {
  const { terv } = tervKeszit(egy({ formatumok: [{ arany: '9:16', kozep: 0.42 }, { arany: '1:1', mod: 'elmosott' }] }), opt);
  assert.deepEqual(terv.klipek[0].formatumok, [
    { arany: '9:16', w: 1080, h: 1920, utotag: '_9x16', mod: 'kivagas', kozep: 0.42 },
    { arany: '1:1', w: 1080, h: 1080, utotag: '_1x1', mod: 'elmosott', kozep: 0.5 },
  ]);
  hibaval(egy({ formatumok: [{ arany: '4:3' }] }), 'ismeretlen arany');
  hibaval(egy({ formatumok: [{ arany: '9:16' }, { arany: '9:16' }] }), 'kétszer szerepel');
  hibaval(egy({ formatumok: [{ arany: '9:16', kozep: 2 }] }), 'a kozep 0 és 1 közötti szám');
  hibaval(egy({ formatumok: [] }), 'legalább egy formátum kell');
  assert.equal(FORMATUMOK['1:1'].utotag, '_1x1');
});

Deno.test('profil: alapértékek, a klip felülírja, null kikapcsol', () => {
  const profil = {
    nev: 'Kovács Anna',
    borito: { kep: 'borito.png' },
    nevkiiras: { titulus: 'országgyűlési képviselő' },
    formatumok: [{ arany: '9:16' }],
  };
  const o = { ...opt, profil, profilDir: path.resolve('/p') };
  const { terv } = tervKeszit(egy({}), o);
  const k = terv.klipek[0];
  assert.equal(k.borito.kep, path.resolve('/p', 'borito.png'));
  assert.deepEqual(k.nevkiiras, { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő', tol: 1, hossz: 5 });
  assert.equal(k.formatumok[0].arany, '9:16');
  const k2 = tervKeszit(egy({ borito: null, formatumok: [{ arany: '16:9' }] }), o).terv.klipek[0];
  assert.equal(k2.borito, null);
  assert.equal(k2.formatumok[0].arany, '16:9');
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/vagolista.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/vagolista.mjs`:

```js
// Vágólista → ellenőrzött, kitöltött terv. Tiszta függvény; a fájl létezését a hívó adja (letezik).

import path from 'node:path';
import { existsSync } from 'node:fs';
import { parseIdo } from './ido.mjs';
import { ATTUNES } from './idovonal.mjs';

export const FORMATUMOK = {
  '16:9': { w: 1920, h: 1080, utotag: '', alapMod: 'illeszt' },
  '9:16': { w: 1080, h: 1920, utotag: '_9x16', alapMod: 'kivagas' },
  '1:1': { w: 1080, h: 1080, utotag: '_1x1', alapMod: 'kivagas' },
};
const BORITO_MODOK = ['allokep', 'rausztatva', 'indexkep', 'mindketto'];
const ZARO_MODOK = ['allokep', 'rausztatva'];
const FORMATUM_MODOK = ['illeszt', 'kivagas', 'elmosott'];
const TILTOTT = /[/\\:*?"<>|]/;

export function youtubeId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1).split('/')[0] || null;
    const v = u.searchParams.get('v');
    if (v) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function tervKeszit(vl, { vagolistaDir, profil = null, profilDir = null, letezik = existsSync } = {}) {
  const hibak = [];
  const hiba = (hely, uzenet) => hibak.push(hely ? `${hely}: ${uzenet}` : uzenet);
  if (!vl || typeof vl !== 'object' || Array.isArray(vl)) return { terv: null, hibak: ['A vágólista nem JSON-objektum.'] };

  let forras = null;
  if (typeof vl.forras !== 'string' || !vl.forras.trim()) hiba('', 'hiányzik a forras');
  else if (/^https?:\/\//i.test(vl.forras)) {
    const id = youtubeId(vl.forras);
    if (id) forras = { tipus: 'youtube', ertek: vl.forras, id };
    else hiba('forras', 'nem ismerem fel a videó azonosítóját a linkben');
  } else {
    const p = path.resolve(vagolistaDir, vl.forras);
    if (letezik(p)) forras = { tipus: 'helyi', ertek: p, id: path.basename(p).replace(/\.[^.]+$/, '').replace(/[^\w.-]/g, '_') };
    else hiba('forras', `nincs ilyen fájl: ${p}`);
  }

  if (!Array.isArray(vl.klipek) || vl.klipek.length === 0) {
    hiba('', 'a klipek lista üres vagy hiányzik');
    return { terv: null, hibak };
  }
  const nevek = new Set();
  const klipek = vl.klipek.map((k, ki) => klipTerv(k, `${ki + 1}. klip`));
  return { terv: hibak.length ? null : { forras, klipek }, hibak };

  // klip mezője felülírja a profilét; a null kikapcsolja
  function mezo(k, kulcs) {
    if (Object.prototype.hasOwnProperty.call(k, kulcs)) return { ertek: k[kulcs], dir: vagolistaDir };
    if (profil && Object.prototype.hasOwnProperty.call(profil, kulcs)) return { ertek: profil[kulcs], dir: profilDir };
    return { ertek: undefined, dir: null };
  }

  function klipTerv(k, hely) {
    if (!k || typeof k !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const nev = k.nev;
    if (typeof nev !== 'string' || !nev.trim()) hiba(hely, 'hiányzik a nev');
    else if (TILTOTT.test(nev)) hiba(hely, `a névben nem lehet / \\ : * ? " < > | karakter: ${nev}`);
    else if (nevek.has(nev)) hiba(hely, `ez a név már szerepel: ${nev}`);
    else nevek.add(nev);

    const atmenet = k.atmenet ?? 'vagas';
    if (!['vagas', 'attunes'].includes(atmenet)) hiba(hely, `ismeretlen atmenet: ${atmenet} (vagas | attunes)`);

    const szakaszok = [];
    if (!Array.isArray(k.szakaszok) || k.szakaszok.length === 0) hiba(hely, 'nincs megadva szakasz');
    else {
      k.szakaszok.forEach((s, si) => {
        const sh = `${hely}, ${si + 1}. szakasz`;
        const tol = parseIdo(s?.tol), ig = parseIdo(s?.ig);
        if (Number.isNaN(tol)) hiba(sh, `érvénytelen tol: ${s?.tol}`);
        if (Number.isNaN(ig)) hiba(sh, `érvénytelen ig: ${s?.ig}`);
        if (Number.isNaN(tol) || Number.isNaN(ig)) return;
        if (ig <= tol) hiba(sh, 'az ig nem lehet korábbi a tolnál');
        else if (atmenet === 'attunes' && ig - tol <= 2 * ATTUNES) hiba(sh, `áttűnéshez legalább ${2 * ATTUNES} mp hosszú szakasz kell`);
        else szakaszok.push({ tol, ig });
      });
    }
    const atfedes = atmenet === 'attunes' ? ATTUNES : 0;
    const torzs = szakaszok.reduce((a, s) => a + s.ig - s.tol, 0) - Math.max(0, szakaszok.length - 1) * atfedes;

    return {
      nev,
      atmenet,
      szakaszok,
      borito: kepBeallitas(mezo(k, 'borito'), `${hely}, borito`, BORITO_MODOK, torzs),
      zaro: kepBeallitas(mezo(k, 'zaro'), `${hely}, zaro`, ZARO_MODOK, torzs),
      nevkiiras: nevBeallitas(mezo(k, 'nevkiiras'), `${hely}, nevkiiras`),
      felirat: feliratBeallitas(mezo(k, 'felirat'), `${hely}, felirat`),
      formatumok: formatumBeallitas(mezo(k, 'formatumok'), `${hely}, formatumok`),
    };
  }

  function kepBeallitas({ ertek, dir }, hely, modok, torzs) {
    if (ertek === undefined || ertek === null) return null;
    if (typeof ertek !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const mod = ertek.mod ?? 'allokep';
    if (!modok.includes(mod)) {
      hiba(hely, `ismeretlen mod: ${mod} (${modok.join(' | ')})`);
      return null;
    }
    const hossz = ertek.hossz ?? 3;
    if (typeof hossz !== 'number' || !(hossz > 0)) {
      hiba(hely, 'a hossz legyen pozitív szám (mp)');
      return null;
    }
    if (mod !== 'indexkep' && hossz < 1) {
      hiba(hely, 'a hossz legalább 1 mp legyen');
      return null;
    }
    if (mod === 'rausztatva' && hossz >= torzs) {
      hiba(hely, 'a ráúsztatott kép nem lehet hosszabb a klipnél');
      return null;
    }
    if (typeof ertek.kep !== 'string' || !ertek.kep) {
      hiba(hely, 'hiányzik a kep');
      return null;
    }
    const kep = path.resolve(dir, ertek.kep);
    if (!letezik(kep)) {
      hiba(hely, `nincs ilyen kép: ${kep}`);
      return null;
    }
    return { kep, mod, hossz };
  }

  function nevBeallitas({ ertek }, hely) {
    if (ertek === undefined || ertek === null) return null;
    if (typeof ertek !== 'object') {
      hiba(hely, 'nem objektum');
      return null;
    }
    const nev = ertek.nev ?? profil?.nev;
    if (typeof nev !== 'string' || !nev.trim()) {
      hiba(hely, 'hiányzik a nev');
      return null;
    }
    const tol = ertek.tol ?? 1, hossz = ertek.hossz ?? 5;
    if (typeof tol !== 'number' || tol < 0 || typeof hossz !== 'number' || !(hossz > 0)) {
      hiba(hely, 'a tol és a hossz nemnegatív, illetve pozitív szám (mp)');
      return null;
    }
    return { nev, titulus: ertek.titulus ?? '', tol, hossz };
  }

  function feliratBeallitas({ ertek }, hely) {
    if (ertek === undefined || ertek === null || ertek === false) return null;
    if (ertek === true) return { javitasok: {} };
    const j = typeof ertek === 'object' ? (ertek.javitasok ?? {}) : null;
    if (!j || typeof j !== 'object' || Array.isArray(j) || Object.values(j).some((v) => typeof v !== 'string')) {
      hiba(hely, 'a javitasok legyen { "rossz": "jó" } alakú');
      return null;
    }
    return { javitasok: { ...j } };
  }

  function formatumBeallitas({ ertek }, hely) {
    const lista = ertek ?? [{ arany: '16:9' }];
    if (!Array.isArray(lista) || lista.length === 0) {
      hiba(hely, 'legalább egy formátum kell');
      return [];
    }
    const latott = new Set();
    return lista.flatMap((f, fi) => {
      const fh = `${hely}, ${fi + 1}.`;
      const alap = FORMATUMOK[f?.arany];
      if (!alap) {
        hiba(fh, `ismeretlen arany: ${f?.arany} (16:9 | 9:16 | 1:1)`);
        return [];
      }
      if (latott.has(f.arany)) {
        hiba(fh, `a(z) ${f.arany} kétszer szerepel`);
        return [];
      }
      latott.add(f.arany);
      const mod = f.mod ?? alap.alapMod;
      if (!FORMATUM_MODOK.includes(mod)) {
        hiba(fh, `ismeretlen mod: ${mod} (${FORMATUM_MODOK.join(' | ')})`);
        return [];
      }
      const kozep = f.kozep ?? 0.5;
      if (typeof kozep !== 'number' || kozep < 0 || kozep > 1) {
        hiba(fh, 'a kozep 0 és 1 közötti szám');
        return [];
      }
      return [{ arany: f.arany, w: alap.w, h: alap.h, utotag: alap.utotag, mod, kozep }];
    });
  }
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/vagolista.test.mjs`
Expected: PASS (9 teszt).

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/vagolista.mjs tests/vagolista.test.mjs
git commit -m "Vágólista ellenőrzése és profil-összefésülés

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Szóidős átirat beolvasása és fordulólista

**Files:**
- Create: `skills/youtube-klip/scripts/lib/szavak.mjs`
- Create: `skills/youtube-klip/scripts/lib/fordulok.mjs`
- Create: `skills/youtube-klip/scripts/fordulok.mjs`
- Test: `tests/fordulok.test.mjs`

**Interfaces:**
- Consumes: `parseIdo`, `rovidIdo` (Task 1).
- Produces:
  - `szavakBeolvas(szoveg) → [{ t: number, w: string }]` (a `vtt-atirat.mjs` `.szavak.txt` formátumából: `hh:mm:ss.fff␣␣szó`)
  - `SZUNET = 2`; `fordulokKeszit(szavak) → [{ kezd, veg, szavak: string[], taps: boolean }]`; `fordulokSzoveg(fordulok) → string`
  - CLI: `deno run --allow-read --allow-write fordulok.mjs <x.szavak.txt>` → `<x>.fordulok.txt`

- [ ] **Step 1: A bukó teszt**

`tests/fordulok.test.mjs`:

```js
import assert from 'node:assert/strict';
import { szavakBeolvas } from '../skills/youtube-klip/scripts/lib/szavak.mjs';
import { fordulokKeszit, fordulokSzoveg } from '../skills/youtube-klip/scripts/lib/fordulok.mjs';

const MINTA = [
  '00:00:00.000  Jó',
  '00:00:00.500  estét.',
  '00:00:01.000  >>',
  '00:00:01.000  Köszönöm',
  '00:00:01.400  szépen.',
  '00:00:05.000  Új',
  '00:00:05.300  mondat.',
  '00:00:06.000  >>',
  '00:00:06.000  [taps]',
  'szemét sor',
].join('\r\n');

Deno.test('szavakBeolvas', () => {
  const sz = szavakBeolvas(MINTA);
  assert.equal(sz.length, 9);
  assert.deepEqual(sz[1], { t: 0.5, w: 'estét.' });
});

Deno.test('fordulók: >>, 2 mp szünet és taps', () => {
  const f = fordulokKeszit(szavakBeolvas(MINTA));
  assert.equal(f.length, 4);
  assert.deepEqual(f[0], { kezd: 0, veg: 0.5, szavak: ['Jó', 'estét.'], taps: false });
  assert.deepEqual(f[1].szavak, ['Köszönöm', 'szépen.']);
  assert.equal(f[2].kezd, 5);
  assert.equal(f[3].taps, true);
});

Deno.test('fordulók szövege: rövidítés hosszú fordulónál', () => {
  const sok = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.4, w: `s${i}` }));
  const sor = fordulokSzoveg(fordulokKeszit(sok)).trim();
  assert.match(sor, /0:00\s+0:08\s+s0 s1 s2 s3 s4 s5 s6 s7 … s14 s15 s16 s17 s18 s19$/);
  const rovid = fordulokSzoveg(fordulokKeszit(szavakBeolvas(MINTA))).split('\n');
  assert.match(rovid[0], /Jó estét\.$/);
  assert.match(rovid[3], /\[taps\]$/);
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/fordulok.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/szavak.mjs`:

```js
// A vtt-atirat.mjs .szavak.txt kimenetének beolvasása: "hh:mm:ss.fff  szó" soronként.

import { parseIdo } from './ido.mjs';

export function szavakBeolvas(szoveg) {
  return szoveg.split(/\r?\n/).flatMap((sor) => {
    const m = sor.match(/^(\d{2}:\d{2}:\d{2}\.\d{3}) {2}(.+)$/);
    return m ? [{ t: parseIdo(m[1]), w: m[2] }] : [];
  });
}
```

`skills/youtube-klip/scripts/lib/fordulok.mjs`:

```js
// Megszólaláslista: új forduló ">>" jelnél és legalább SZUNET mp csend után; a [taps] külön sor.

import { rovidIdo } from './ido.mjs';

export const SZUNET = 2;

export function fordulokKeszit(szavak) {
  const fordulok = [];
  let akt = null, elozo = null;
  for (const sz of szavak) {
    if (sz.w === '[taps]') {
      fordulok.push({ kezd: sz.t, veg: sz.t, szavak: [], taps: true });
      akt = null;
      elozo = sz;
      continue;
    }
    const valtas = sz.w === '>>';
    if (!akt || valtas || (elozo && sz.t - elozo.t >= SZUNET)) {
      akt = { kezd: sz.t, veg: sz.t, szavak: [], taps: false };
      fordulok.push(akt);
    }
    elozo = sz;
    if (valtas) continue;
    if (akt.szavak.length === 0) akt.kezd = sz.t;
    akt.szavak.push(sz.w);
    akt.veg = sz.t;
  }
  return fordulok.filter((f) => f.taps || f.szavak.length > 0);
}

export function fordulokSzoveg(fordulok) {
  return fordulok.map((f) => {
    const ido = rovidIdo(f.kezd).padStart(7);
    if (f.taps) return `${ido}  ${' '.repeat(5)}  [taps]`;
    const hossz = rovidIdo(f.veg - f.kezd + 0.5).padStart(5);
    const sz = f.szavak;
    const szoveg = sz.length <= 14 ? sz.join(' ') : `${sz.slice(0, 8).join(' ')} … ${sz.slice(-6).join(' ')}`;
    return `${ido}  ${hossz}  ${szoveg}`;
  }).join('\n') + '\n';
}
```

`skills/youtube-klip/scripts/fordulok.mjs`:

```js
// Szóidős átirat (.szavak.txt) → tömör megszólaláslista (.fordulok.txt).
//
// Futtatás:  deno run --allow-read --allow-write fordulok.mjs <felvetel.hu-orig.szavak.txt>
// Soronként: kezdet  hossz  első 8 szó … utolsó 6 szó   (a [taps] külön sor)

import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { szavakBeolvas } from './lib/szavak.mjs';
import { fordulokKeszit, fordulokSzoveg } from './lib/fordulok.mjs';

const be = process.argv[2];
if (!be || !be.endsWith('.szavak.txt')) {
  console.error('Használat: deno run --allow-read --allow-write fordulok.mjs <felvetel.szavak.txt>');
  process.exit(2);
}
const fordulok = fordulokKeszit(szavakBeolvas(readFileSync(be, 'utf8')));
const ki = be.replace(/\.szavak\.txt$/, '.fordulok.txt');
writeFileSync(ki, fordulokSzoveg(fordulok), 'utf8');
console.log(`OK  fordulók: ${fordulok.length}`);
console.log(ki);
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/fordulok.test.mjs`
Expected: PASS (3 teszt).
Kézi próba a meglévő átiraton (ha megvan a gépen): `deno run --allow-read --allow-write skills/youtube-klip/scripts/fordulok.mjs "$WORK/felvetel.hu-orig.szavak.txt" && head -20 "$WORK/felvetel.hu-orig.fordulok.txt"` → olvasható sorok, az első `0:00` körül „Jó estét kívánok!”-kal.

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/szavak.mjs skills/youtube-klip/scripts/lib/fordulok.mjs skills/youtube-klip/scripts/fordulok.mjs tests/fordulok.test.mjs
git commit -m "Fordulólista: tömör megszólaláslista az átiratból

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Felirat és névkiírás (`felirat.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/felirat.mjs`
- Test: `tests/felirat.test.mjs`

**Interfaces:**
- Consumes: `assIdo` (Task 1); idővonal-objektum `tv` (Task 3); `Klip.nevkiiras`, formátum `{arany, w, h}` (Task 4); szavak `[{t, w}]` (Task 5).
- Produces:
  - `MAX_SOR = { '16:9': 42, '9:16': 28, '1:1': 28 }`, `MAX_FELIRAT_HOSSZ = 5`
  - `javit(szavak, javitasok) → szavak` (szósorozat-csere, pontos egyezés, a záró írásjel megmarad)
  - `sorokra(szavak: string[], max) → string[]`
  - `feliratok(szavak, tv, arany) → [{ kezd, veg, sorok: string[] }]` (kimeneti időben)
  - `assKeszit({ cuek, nevkiiras, tv, formatum, betu }) → string`
  - `alapBetu(platform = process.platform) → 'Helvetica' | 'Arial'`

- [ ] **Step 1: A bukó teszt**

`tests/felirat.test.mjs`:

```js
import assert from 'node:assert/strict';
import { javit, sorokra, feliratok, assKeszit, alapBetu, MAX_SOR } from '../skills/youtube-klip/scripts/lib/felirat.mjs';
import { idovonal } from '../skills/youtube-klip/scripts/lib/idovonal.mjs';

const kozel = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const klip = (o) => ({ atmenet: 'vagas', borito: null, zaro: null, ...o });

Deno.test('javit: egy- és többszavas csere, írásjel marad', () => {
  const sz = [{ t: 1, w: 'Kovát' }, { t: 2, w: 'Anna.' }, { t: 3, w: 'Kovát,' }, { t: 4, w: 'Kovátné' }];
  assert.deepEqual(javit(sz, { 'Kovát Anna': 'Kovács Anna', Kovát: 'Kovács' }).map((x) => x.w), ['Kovács Anna.', 'Kovács,', 'Kovátné']);
  assert.equal(javit(sz, {}).length, 4);
});

Deno.test('sorokra', () => {
  assert.deepEqual(sorokra(['egy', 'kettő', 'három'], 9), ['egy kettő', 'három']);
  assert.deepEqual(sorokra(['hosszúszó'], 3), ['hosszúszó']);
});

Deno.test('feliratok: borító eltolás, mondatvég, zaj szűrése, szakaszon kívüli szó', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 10, ig: 20 }], borito: { mod: 'allokep', hossz: 3 } }));
  const sz = [
    { t: 9, w: 'kívül' }, { t: 10, w: 'Jó' }, { t: 10.5, w: 'estét' }, { t: 11, w: 'kívánok!' },
    { t: 11.5, w: '>>' }, { t: 12, w: 'Köszönöm' }, { t: 12.5, w: 'szépen.' }, { t: 13, w: '[taps]' },
  ];
  const c = feliratok(sz, tv, '16:9');
  assert.equal(c.length, 2);
  assert.deepEqual(c[0].sorok, ['Jó estét kívánok!']);
  kozel(c[0].kezd, 3); kozel(c[0].veg, 5);
  assert.deepEqual(c[1].sorok, ['Köszönöm szépen.']);
  kozel(c[1].kezd, 5);
});

Deno.test('feliratok: második szakasz áttűnéssel eltolva', () => {
  const tv = idovonal(klip({ atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }] }));
  const c = feliratok([{ t: 30.5, w: 'Második.' }], tv, '16:9');
  kozel(c[0].kezd, 10.2);
});

Deno.test('feliratok: legfeljebb 2 sor és 5 mp', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 60 }] }));
  const sz = Array.from({ length: 100 }, (_, i) => ({ t: i * 0.3, w: `szó${i}` }));
  for (const arany of ['16:9', '9:16']) {
    for (const c of feliratok(sz, tv, arany)) {
      assert.ok(c.sorok.length <= 2);
      assert.ok(c.sorok.every((s) => s.length <= MAX_SOR[arany]));
      assert.ok(c.veg - c.kezd <= 5.3 + 1e-9);
    }
  }
});

Deno.test('assKeszit: fejléc, felirat, névkiírás', () => {
  const tv = idovonal(klip({ szakaszok: [{ tol: 0, ig: 20 }], borito: { mod: 'allokep', hossz: 3 } }));
  const ass = assKeszit({
    cuek: [{ kezd: 3, veg: 5.5, sorok: ['első {sor}', 'második'] }],
    nevkiiras: { nev: 'Kovács Anna', titulus: 'országgyűlési képviselő', tol: 1, hossz: 5 },
    tv, formatum: { arany: '9:16', w: 1080, h: 1920 }, betu: 'Arial',
  });
  assert.match(ass, /PlayResX: 1080\nPlayResY: 1920/);
  assert.match(ass, /Style: Felirat,Arial,49,/);
  assert.match(ass, /Dialogue: 0,0:00:03\.00,0:00:05\.50,Felirat,,0,0,0,,első sor\\Nmásodik/);
  assert.match(ass, /Dialogue: 1,0:00:04\.00,0:00:09\.00,Nev,,0,0,0,,\{\\fad\(300,300\)\}Kovács Anna\\N\{\\b0\\fs39\}országgyűlési képviselő/);
});

Deno.test('alapBetu', () => {
  assert.equal(alapBetu('darwin'), 'Helvetica');
  assert.equal(alapBetu('win32'), 'Arial');
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/felirat.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/felirat.mjs`:

```js
// Égetett felirat és névkiírás: szóidős átirat → feliratblokkok → ASS.

import process from 'node:process';
import { assIdo } from './ido.mjs';

export const MAX_SOR = { '16:9': 42, '9:16': 28, '1:1': 28 };
export const MAX_FELIRAT_HOSSZ = 5;
const ZAJ = /^(>>|\[.*\])$/;
const MONDATVEG = /[.?!…]["”»)]*$/;
const SZUNET = 1.5; // ekkora csend után új felirat kezdődik
const SZO_MAX = 1.0; // egy szó legfeljebb ennyi ideig "tart"

export function alapBetu(platform = process.platform) {
  return platform === 'darwin' ? 'Helvetica' : 'Arial';
}

const kulcs = (w) => w.replace(/[.,!?;:…"„”»«()]+$/u, '');

// Pontos (kis- és nagybetűt megkülönböztető) szósorozat-csere; a hosszabb minta előbb.
export function javit(szavak, javitasok) {
  const szabalyok = Object.entries(javitasok)
    .map(([rossz, jo]) => ({ minta: rossz.split(/\s+/).filter(Boolean), jo }))
    .filter((sz) => sz.minta.length)
    .sort((a, b) => b.minta.length - a.minta.length);
  const ki = [];
  for (let i = 0; i < szavak.length;) {
    const sz = szabalyok.find(({ minta }) => minta.every((m, j) => szavak[i + j] && kulcs(szavak[i + j].w) === m));
    if (sz) {
      const utolso = szavak[i + sz.minta.length - 1].w;
      ki.push({ ...szavak[i], w: sz.jo + utolso.slice(kulcs(utolso).length) });
      i += sz.minta.length;
    } else {
      ki.push(szavak[i]);
      i++;
    }
  }
  return ki;
}

export function sorokra(szavak, max) {
  const sorok = [];
  let sor = '';
  for (const w of szavak) {
    if (sor && (sor + ' ' + w).length > max) {
      sorok.push(sor);
      sor = w;
    } else sor = sor ? `${sor} ${w}` : w;
  }
  if (sor) sorok.push(sor);
  return sorok;
}

export function feliratok(szavak, tv, arany) {
  const max = MAX_SOR[arany];
  const lista = [];
  tv.szakaszok.forEach((s, si) => {
    const benne = szavak.filter((sz) => sz.t >= s.tol && sz.t < s.ig && !ZAJ.test(sz.w));
    benne.forEach((sz, i) => {
      const kov = benne[i + 1];
      const veg = Math.min(kov ? kov.t : sz.t + 0.6, sz.t + SZO_MAX, s.ig);
      const eltol = tv.elotag + s.kezd - s.tol;
      lista.push({ w: sz.w, kezd: sz.t + eltol, veg: veg + eltol, si });
    });
  });

  const blokkok = [];
  let akt = null;
  for (const sz of lista) {
    if (akt) {
      const elso = akt[0], utolso = akt[akt.length - 1];
      const tul = sorokra([...akt.map((x) => x.w), sz.w], max).length > 2;
      if (sz.si !== utolso.si || sz.kezd - utolso.veg > SZUNET || tul || sz.veg - elso.kezd > MAX_FELIRAT_HOSSZ) {
        blokkok.push(akt);
        akt = null;
      }
    }
    if (!akt) akt = [];
    akt.push(sz);
    if (MONDATVEG.test(sz.w)) {
      blokkok.push(akt);
      akt = null;
    }
  }
  if (akt) blokkok.push(akt);

  return blokkok.map((b, i) => {
    const kezd = b[0].kezd;
    let veg = Math.max(b[b.length - 1].veg + 0.3, kezd + 0.8);
    if (blokkok[i + 1]) veg = Math.min(veg, blokkok[i + 1][0].kezd);
    return { kezd, veg, sorok: sorokra(b.map((x) => x.w), max) };
  });
}

const tiszta = (s) => s.replace(/[{}\\]/g, '');

export function assKeszit({ cuek, nevkiiras, tv, formatum, betu }) {
  const { w, h } = formatum;
  const alap = Math.min(w, h);
  const fs = Math.round(alap * 0.045);
  const nevFs = Math.round(alap * 0.05);
  const titFs = Math.round(alap * 0.036);
  const oldal = Math.round(w * 0.05);
  const sorok = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Felirat,${betu},${fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(fs / 16))},0,2,${oldal},${oldal},${Math.round(h * 0.06)},1`,
    `Style: Nev,${betu},${nevFs},&H00FFFFFF,&H00FFFFFF,&H60000000,&H00000000,-1,0,0,0,100,100,0,0,3,${Math.round(nevFs * 0.35)},0,1,${oldal},${oldal},${Math.round(h * 0.2)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...cuek.map((c) => `Dialogue: 0,${assIdo(c.kezd)},${assIdo(c.veg)},Felirat,,0,0,0,,${c.sorok.map(tiszta).join('\\N')}`),
  ];
  if (nevkiiras) {
    const kezd = tv.elotag + nevkiiras.tol;
    const veg = Math.min(kezd + nevkiiras.hossz, tv.elotag + tv.torzs);
    if (veg > kezd) {
      const titulus = nevkiiras.titulus ? `\\N{\\b0\\fs${titFs}}${tiszta(nevkiiras.titulus)}` : '';
      sorok.push(`Dialogue: 1,${assIdo(kezd)},${assIdo(veg)},Nev,,0,0,0,,{\\fad(300,300)}${tiszta(nevkiiras.nev)}${titulus}`);
    }
  }
  return sorok.join('\n') + '\n';
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/felirat.test.mjs`
Expected: PASS (7 teszt). Ha a `feliratok: borító eltolás` teszt `veg` értéke eltér: az első blokk vége `min(max(11+1−10+3+0.3, 3.8), 5) = 5` – ellenőrizd a `SZO_MAX` és a `min` sorrendjét.

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/felirat.mjs tests/felirat.test.mjs
git commit -m "Felirat és névkiírás: javítások, tördelés, ASS

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: ffmpeg-szűrőlánc (`graf.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/graf.mjs`
- Test: `tests/graf.test.mjs`

**Interfaces:**
- Consumes: `idovonal`, `ATTUNES`, `KEP_ATTUNES` (Task 3); `Klip` és formátum (Task 4).
- Produces:
  - `kimenetMeret(formatum, forras: {w, h}) → formatum` (1080 sor alatti forrásnál arányosan kisebb, páros méretek)
  - `kivagasTeglalap(forras: {w, h}, formatum: {w, h, kozep}) → {x, y, w, h}` (forráspixelben, páros w/h)
  - `grafKeszit({ klip, formatum, forras, fps, bemenetek: { szakaszok: string[] }, mod: 'teljes'|'kep'|'hang', mert, assFajl, kimenet, kepIdo }) → string[]` (ffmpeg-argumentumok; `mert` a loudnorm JSON-objektuma, vagy `null` a mérőmenetben)

- [ ] **Step 1: A bukó teszt**

`tests/graf.test.mjs`:

```js
import assert from 'node:assert/strict';
import { grafKeszit, kivagasTeglalap, kimenetMeret } from '../skills/youtube-klip/scripts/lib/graf.mjs';

const F169 = { arany: '16:9', w: 1920, h: 1080, utotag: '', mod: 'illeszt', kozep: 0.5 };
const F916 = { arany: '9:16', w: 1080, h: 1920, utotag: '_9x16', mod: 'kivagas', kozep: 0.5 };
const FORRAS = { w: 1920, h: 1080 };
const MERT = { input_i: '-31.1', input_tp: '-11.4', input_lra: '6.5', input_thresh: '-41.6', target_offset: '0.5' };
const klip = (o) => ({ nev: 'k', atmenet: 'vagas', borito: null, zaro: null, nevkiiras: null, felirat: null, formatumok: [F169], szakaszok: [{ tol: 10, ig: 20 }], ...o });
const graf = (k, o = {}) => grafKeszit({ klip: k, formatum: F169, forras: FORRAS, fps: 25, bemenetek: { szakaszok: k.szakaszok.map((_, i) => `s${i}.mp4`) }, mert: MERT, kimenet: 'ki.mp4', ...o });
const fc = (args) => args[args.indexOf('-filter_complex') + 1];

Deno.test('kivagasTeglalap', () => {
  assert.deepEqual(kivagasTeglalap(FORRAS, F916), { x: 657, y: 0, w: 606, h: 1080 });
  assert.equal(kivagasTeglalap(FORRAS, { ...F916, kozep: 0 }).x, 0);
  assert.equal(kivagasTeglalap(FORRAS, { ...F916, kozep: 1 }).x, 1314);
  assert.deepEqual(kivagasTeglalap(FORRAS, { w: 1080, h: 1080, kozep: 0.5 }), { x: 420, y: 0, w: 1080, h: 1080 });
});

Deno.test('kimenetMeret', () => {
  assert.deepEqual(kimenetMeret(F169, FORRAS), F169);
  const k = kimenetMeret(F916, { w: 1280, h: 720 });
  assert.equal(k.w, 720); assert.equal(k.h, 1280);
});

Deno.test('egy szakasz: méretezés, hosszra vágás, kétmenetes loudnorm, kódolás', () => {
  const a = graf(klip());
  const f = fc(a);
  assert.deepEqual(a.slice(0, 5), ['-hide_banner', '-nostats', '-y', '-i', 's0.mp4']);
  assert.match(f, /\[0:v\]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080/);
  assert.match(f, /trim=duration=10\.000/);
  assert.match(f, /\[0:a\]aresample=48000.*apad=whole_dur=10\.000,atrim=duration=10\.000/);
  assert.match(f, /loudnorm=I=-16:TP=-1\.5:LRA=11:measured_I=-31\.1:.*linear=true,aresample=48000\[aout\]/);
  assert.deepEqual(a.slice(a.indexOf('-map'), a.indexOf('-map') + 4), ['-map', '[v0]', '-map', '[aout]']);
  for (const x of ['libx264', '18', 'veryfast', 'aac', '192k', '+faststart']) assert.ok(a.includes(x), x);
  assert.equal(a.at(-1), 'ki.mp4');
});

Deno.test('két szakasz: concat, illetve xfade + acrossfade', () => {
  const sz = [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }];
  assert.match(fc(graf(klip({ szakaszok: sz }))), /\[v0\]\[a0\]\[v1\]\[a1\]concat=n=2:v=1:a=1\[vt\]\[at\]/);
  const f = fc(graf(klip({ szakaszok: sz, atmenet: 'attunes' })));
  assert.match(f, /\[v0\]\[v1\]xfade=transition=fade:duration=0\.3:offset=9\.700\[vx1\]/);
  assert.match(f, /\[a0\]\[a1\]acrossfade=d=0\.3\[ax1\]/);
});

Deno.test('állóképes borító és zárókép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'allokep', hossz: 3 }, zaro: { kep: 'z.png', mod: 'allokep', hossz: 2 } }));
  const f = fc(a);
  assert.deepEqual(a.slice(5, 13), ['-loop', '1', '-framerate', '25', '-t', '3.000', '-i', 'b.png']);
  assert.match(f, /\[v0\]fade=t=in:st=0:d=0\.5,fade=t=out:st=9\.500:d=0\.5\[vh\]/);
  assert.match(f, /\[1:v\]split.*fade=t=out:st=2\.500:d=0\.5\[vb\]/);
  assert.match(f, /anullsrc=r=48000:cl=stereo,atrim=duration=3\.000/);
  assert.match(f, /\[vb\]\[ab\]\[vh\]\[a0\]\[vz\]\[az\]concat=n=3:v=1:a=1\[vc\]\[ac\]/);
});

Deno.test('ráúsztatott borító és zárókép', () => {
  const f = fc(graf(klip({ borito: { kep: 'b.png', mod: 'rausztatva', hossz: 3 }, zaro: { kep: 'z.png', mod: 'rausztatva', hossz: 2 } })));
  assert.match(f, /format=yuva420p,fade=t=out:st=2\.500:d=0\.5:alpha=1\[br\]/);
  assert.match(f, /\[v0\]\[br\]overlay=0:0:eof_action=pass\[vbr\]/);
  assert.match(f, /fade=t=in:st=0:d=0\.5:alpha=1,setpts=PTS\+8\.000\/TB\[zr\]/);
  assert.doesNotMatch(f, /concat/);
});

Deno.test('indexkép: beágyazott előnézeti kép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'indexkep', hossz: 3 } }));
  assert.ok(a.includes('attached_pic'));
  assert.deepEqual(a.slice(a.indexOf('-map', a.indexOf('[aout]')), a.indexOf('-map', a.indexOf('[aout]')) + 2), ['-map', '1:v']);
  assert.ok(a.includes('-pix_fmt:v:0'));
});

Deno.test('formátumok: kivágás és elmosott háttér', () => {
  assert.match(fc(graf(klip(), { formatum: F916 })), /\[0:v\]crop=606:1080:657:0,scale=1080:1920,setsar=1/);
  const f = fc(graf(klip(), { formatum: { ...F916, mod: 'elmosott' } }));
  assert.match(f, /\[0:v\]split\[k0a\]\[k0b\];\[k0a\]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2/);
});

Deno.test('felirat: ass szűrő a végén', () => {
  assert.match(fc(graf(klip(), { assFajl: 'felirat-0_16x9.ass' })), /\[v0\]ass=felirat-0_16x9\.ass\[vs\]/);
});

Deno.test('hang mód: csak hang, mérés, nincs kép', () => {
  const a = graf(klip({ borito: { kep: 'b.png', mod: 'allokep', hossz: 3 } }), { mod: 'hang', mert: null, formatum: null });
  const f = fc(a);
  assert.ok(!a.includes('b.png'));
  assert.doesNotMatch(f, /scale=|\[v/);
  assert.match(f, /\[ab\]\[a0\]concat=n=2:v=0:a=1\[ac\]/);
  assert.match(f, /loudnorm=I=-16:TP=-1\.5:LRA=11:print_format=json/);
  assert.deepEqual(a.slice(-5), ['-map', '[aout]', '-f', 'null', '-']);
});

Deno.test('kép mód: egy kocka, nincs hang', () => {
  const a = graf(klip(), { mod: 'kep', kepIdo: 2.5, kimenet: 'minta.jpg' });
  assert.doesNotMatch(fc(a), /loudnorm|\[0:a\]/);
  assert.deepEqual(a.slice(-7), ['-map', '[v0]', '-ss', '2.500', '-frames:v', '1', 'minta.jpg']);
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/graf.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/graf.mjs`:

```js
// Terv → ffmpeg-argumentumok. Tiszta függvények; a futtatás a klip.mjs dolga.
//   mod 'teljes': kép + hang → MP4      'kep': egy képkocka (előnézet)      'hang': csak hang, loudnorm-mérés

import { idovonal, ATTUNES, KEP_ATTUNES } from './idovonal.mjs';

const t3 = (x) => x.toFixed(3);
const parosLe = (x) => 2 * Math.floor(x / 2 + 1e-6);
const paros = (x) => Math.max(2, Math.round(x / 2) * 2);

export function kimenetMeret(formatum, forras) {
  if (forras.h >= 1080) return formatum;
  const k = forras.h / 1080;
  return { ...formatum, w: paros(formatum.w * k), h: paros(formatum.h * k) };
}

export function kivagasTeglalap(forras, formatum) {
  const s = Math.max(formatum.w / forras.w, formatum.h / forras.h);
  const w = Math.min(parosLe(formatum.w / s), forras.w);
  const h = Math.min(parosLe(formatum.h / s), forras.h);
  const x = Math.floor(Math.min(Math.max(forras.w * formatum.kozep - w / 2, 0), forras.w - w));
  return { x, y: Math.floor((forras.h - h) / 2), w, h };
}

// be: bemeneti címke, utana: a lánc folytatása (vesszővel kezdődik, címkével végződik), cimke: belső címkék előtagja
function keretSzuro(mod, formatum, forras, be, utana, cimke) {
  const { w: W, h: H } = formatum;
  if (mod === 'illeszt') {
    return `${be}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1${utana}`;
  }
  if (mod === 'kivagas') {
    const r = kivagasTeglalap(forras, formatum);
    return `${be}crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${W}:${H},setsar=1${utana}`;
  }
  const c = cimke;
  return `${be}split[${c}a][${c}b];` +
    `[${c}a]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2[${c}h];` +
    `[${c}b]scale=${W}:${H}:force_original_aspect_ratio=decrease[${c}f];` +
    `[${c}h][${c}f]overlay=(W-w)/2:(H-h)/2,setsar=1${utana}`;
}

export function grafKeszit({ klip, formatum = null, forras = null, fps = 30, bemenetek, mod = 'teljes', mert = null, assFajl = null, kimenet = null, kepIdo = 0 }) {
  const vid = mod !== 'hang', aud = mod !== 'kep';
  const tv = idovonal(klip);
  const n = tv.szakaszok.length;
  const args = ['-hide_banner', '-nostats', '-y'];
  const sz = [];
  bemenetek.szakaszok.forEach((p) => args.push('-i', p));

  let kov = n;
  const kepBe = (p, hossz) => {
    args.push('-loop', '1', '-framerate', String(fps), '-t', t3(hossz), '-i', p);
    return kov++;
  };
  const b = klip.borito, z = klip.zaro;
  const bAllo = !!b && (b.mod === 'allokep' || b.mod === 'mindketto');
  const zAllo = !!z && z.mod === 'allokep';
  const bRa = !!b && b.mod === 'rausztatva';
  const zRa = !!z && z.mod === 'rausztatva';
  const bIndex = !!b && (b.mod === 'indexkep' || b.mod === 'mindketto') && mod === 'teljes';
  const be = {};
  if (vid) {
    if (bAllo) be.bAllo = kepBe(b.kep, b.hossz);
    if (bRa) be.bRa = kepBe(b.kep, b.hossz);
    if (zAllo) be.zAllo = kepBe(z.kep, z.hossz);
    if (zRa) be.zRa = kepBe(z.kep, z.hossz);
    if (bIndex) {
      args.push('-i', b.kep);
      be.index = kov++;
    }
  }
  const kepLanc = `,fps=${fps},format=yuv420p`;

  // 1. szakaszok, pontosan a várt hosszra
  tv.szakaszok.forEach((s, i) => {
    const L = t3(s.hossz);
    if (vid) sz.push(keretSzuro(formatum.mod, formatum, forras, `[${i}:v]`, `${kepLanc},tpad=stop_mode=clone:stop_duration=1,trim=duration=${L},setpts=PTS-STARTPTS[v${i}]`, `k${i}`));
    if (aud) sz.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${L},atrim=duration=${L},asetpts=PTS-STARTPTS[a${i}]`);
  });
  let v = 'v0', a = 'a0';
  const concat = (parok, ki) => {
    const bemenet = parok.map(([x, y]) => (vid ? `[${x}]` : '') + (aud ? `[${y}]` : '')).join('');
    sz.push(`${bemenet}concat=n=${parok.length}:v=${vid ? 1 : 0}:a=${aud ? 1 : 0}${vid ? `[v${ki}]` : ''}${aud ? `[a${ki}]` : ''}`);
    v = `v${ki}`;
    a = `a${ki}`;
  };

  // 2. összefűzés
  if (n > 1 && klip.atmenet === 'attunes') {
    for (let i = 1; i < n; i++) {
      if (vid) sz.push(`[${v}][v${i}]xfade=transition=fade:duration=${ATTUNES}:offset=${t3(tv.szakaszok[i].kezd)}[vx${i}]`);
      if (aud) sz.push(`[${a}][a${i}]acrossfade=d=${ATTUNES}[ax${i}]`);
      v = `vx${i}`;
      a = `ax${i}`;
    }
  } else if (n > 1) concat(tv.szakaszok.map((_, i) => [`v${i}`, `a${i}`]), 't');

  // 3. a törzs képe: halványítás az állóképek felé, ráúsztatott képek
  if (vid) {
    const halv = [];
    if (bAllo) halv.push(`fade=t=in:st=0:d=${KEP_ATTUNES}`);
    if (zAllo) halv.push(`fade=t=out:st=${t3(tv.torzs - KEP_ATTUNES)}:d=${KEP_ATTUNES}`);
    if (halv.length) {
      sz.push(`[${v}]${halv.join(',')}[vh]`);
      v = 'vh';
    }
    if (bRa) {
      sz.push(keretSzuro('elmosott', formatum, null, `[${be.bRa}:v]`, `${kepLanc},format=yuva420p,fade=t=out:st=${t3(b.hossz - KEP_ATTUNES)}:d=${KEP_ATTUNES}:alpha=1[br]`, 'kbr'));
      sz.push(`[${v}][br]overlay=0:0:eof_action=pass[vbr]`);
      v = 'vbr';
    }
    if (zRa) {
      sz.push(keretSzuro('elmosott', formatum, null, `[${be.zRa}:v]`, `${kepLanc},format=yuva420p,fade=t=in:st=0:d=${KEP_ATTUNES}:alpha=1,setpts=PTS+${t3(tv.torzs - z.hossz)}/TB[zr]`, 'kzr'));
      sz.push(`[${v}][zr]overlay=0:0:eof_action=pass[vzr]`);
      v = 'vzr';
    }
  }

  // 4. állóképek a törzs előtt és után, csenddel
  const csend = (hossz, cimke) => `anullsrc=r=48000:cl=stereo,atrim=duration=${t3(hossz)},aformat=sample_fmts=fltp:channel_layouts=stereo[${cimke}]`;
  const reszek = [];
  if (bAllo) {
    if (vid) sz.push(keretSzuro('elmosott', formatum, null, `[${be.bAllo}:v]`, `${kepLanc},fade=t=out:st=${t3(b.hossz - KEP_ATTUNES)}:d=${KEP_ATTUNES}[vb]`, 'kb'));
    if (aud) sz.push(csend(b.hossz, 'ab'));
    reszek.push(['vb', 'ab']);
  }
  reszek.push([v, a]);
  if (zAllo) {
    if (vid) sz.push(keretSzuro('elmosott', formatum, null, `[${be.zAllo}:v]`, `${kepLanc},fade=t=in:st=0:d=${KEP_ATTUNES}[vz]`, 'kz'));
    if (aud) sz.push(csend(z.hossz, 'az'));
    reszek.push(['vz', 'az']);
  }
  if (reszek.length > 1) concat(reszek, 'c');

  // 5. felirat és hangerő
  if (vid && assFajl) {
    sz.push(`[${v}]ass=${assFajl}[vs]`);
    v = 'vs';
  }
  if (aud) {
    const ln = mert
      ? `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${mert.input_i}:measured_TP=${mert.input_tp}:measured_LRA=${mert.input_lra}:measured_thresh=${mert.input_thresh}:offset=${mert.target_offset}:linear=true`
      : 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json';
    sz.push(`[${a}]${ln},aresample=48000[aout]`);
  }

  args.push('-filter_complex', sz.join(';'));
  if (mod === 'hang') args.push('-map', '[aout]', '-f', 'null', '-');
  else if (mod === 'kep') args.push('-map', `[${v}]`, '-ss', t3(kepIdo), '-frames:v', '1', kimenet);
  else {
    args.push('-map', `[${v}]`, '-map', '[aout]');
    if (bIndex) args.push('-map', `${be.index}:v`, '-c:v:1', 'mjpeg', '-disposition:v:1', 'attached_pic');
    args.push('-c:v:0', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt:v:0', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', kimenet);
  }
  return args;
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/graf.test.mjs`
Expected: PASS (11 teszt).

- [ ] **Step 5: Gyors ffmpeg-próba a szűrőlánc szintaxisára**

Generálj próbaforrást, és futtasd a legösszetettebb láncot (borító + két szakasz áttűnéssel + zárókép, 9:16):

```bash
mkdir -p /tmp/yk-graf && cd /tmp/yk-graf
ffmpeg -v error -y -f lavfi -i testsrc2=size=1920x1080:rate=25:duration=12 -f lavfi -i sine=frequency=440:duration=12 -c:v libx264 -preset ultrafast -c:a aac -shortest s.mp4
ffmpeg -v error -y -f lavfi -i color=c=red:s=1280x720 -frames:v 1 b.png
cd - && deno eval "
import { grafKeszit } from './skills/youtube-klip/scripts/lib/graf.mjs';
const k = { atmenet: 'attunes', szakaszok: [{ tol: 0, ig: 5 }, { tol: 6, ig: 11 }], borito: { kep: 'b.png', mod: 'allokep', hossz: 2 }, zaro: { kep: 'b.png', mod: 'rausztatva', hossz: 2 } };
const f = { arany: '9:16', w: 1080, h: 1920, mod: 'kivagas', kozep: 0.5 };
console.log(JSON.stringify(grafKeszit({ klip: k, formatum: f, forras: { w: 1920, h: 1080 }, fps: 25, bemenetek: { szakaszok: ['s.mp4', 's.mp4'] }, mod: 'kep', kepIdo: 3, kimenet: 'proba.jpg' })));
" > /tmp/yk-graf/args.json
cd /tmp/yk-graf && deno eval "const a = JSON.parse(Deno.readTextFileSync('args.json')); const r = new Deno.Command('ffmpeg', { args: a }).outputSync(); console.log(r.code, new TextDecoder().decode(r.stderr).slice(-400));"
```

Expected: `0` és létrejön a `proba.jpg` (1080×1920). Ha az ffmpeg szintaxishibát ad, javítsd a láncot, és írj rá egységtesztet.

- [ ] **Step 6: Commit**

```bash
git add skills/youtube-klip/scripts/lib/graf.mjs tests/graf.test.mjs
git commit -m "Szűrőlánc: szakaszok, áttűnés, borító- és zárókép, formátumok, hangerő

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Futtatás és ellenőrzés (`futtat.mjs`, `ellenorzes.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/futtat.mjs`
- Create: `skills/youtube-klip/scripts/lib/ellenorzes.mjs`
- Test: `tests/ellenorzes.test.mjs`

**Interfaces:**
- Produces:
  - `futtat(cmd, args, opts?) → { kod, ki, hiba }` (stdout → `ki`, stderr → `hiba`)
  - `loudnormJson(stderr) → object|null`
  - `itel({ video, audio, lufs?, tp? }, elvart) → string[]` (hibák; `lufs`/`tp` csak ha nem `undefined`)
  - `savHosszak(fajl) → { video: number|null, audio: number|null }`
  - `videoAdat(fajl) → { w, h, fps }`
  - `hangMeres(fajl) → { lufs: number|null, tp: number|null }`
  - `klipEllenoriz(fajl, elvart) → { ok, hibak, adatok: { video, audio, lufs, tp } }`

- [ ] **Step 1: A bukó teszt**

`tests/ellenorzes.test.mjs`:

```js
import assert from 'node:assert/strict';
import { loudnormJson, itel, savHosszak, videoAdat, klipEllenoriz } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

Deno.test('loudnormJson', () => {
  const stderr = 'valami\n[Parsed_loudnorm_0 @ 0000]\n{\n\t"input_i" : "-31.14",\n\t"input_tp" : "-11.36",\n\t"target_offset" : "0.52"\n}\n';
  assert.deepEqual(loudnormJson(stderr), { input_i: '-31.14', input_tp: '-11.36', target_offset: '0.52' });
  assert.equal(loudnormJson('semmi'), null);
});

Deno.test('itel', () => {
  assert.deepEqual(itel({ video: 10.2, audio: 9.8, lufs: -16.3, tp: -1.2 }, 10), []);
  assert.deepEqual(itel({ video: 10, audio: 10 }, 10), []);
  const h = itel({ video: 10, audio: 8, lufs: -18, tp: -0.5 }, 10);
  assert.equal(h.length, 3);
  assert.ok(h[0].startsWith('a hang 8.00 mp'));
  assert.deepEqual(itel({ video: null, audio: null }, 10), ['nincs képsáv', 'nincs hangsáv']);
});

Deno.test('futtat: nem létező program → érthető hiba', () => {
  assert.throws(() => futtat('nincs-ilyen-program-xyz', []), /Nem indítható: nincs-ilyen-program-xyz/);
});

Deno.test('ffprobe/ffmpeg: generált próbafájl', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-ell-' });
  const f = `${dir}/p.mp4`;
  const r = futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', f]);
  assert.equal(r.kod, 0, r.hiba);
  const h = savHosszak(f);
  assert.ok(Math.abs(h.video - 3) < 0.1 && Math.abs(h.audio - 3) < 0.1, JSON.stringify(h));
  assert.deepEqual(videoAdat(f), { w: 640, h: 360, fps: 25 });
  const e = klipEllenoriz(f, 3);
  assert.equal(typeof e.adatok.lufs, 'number');
  assert.ok(e.hibak.some((x) => x.startsWith('hangerő')), 'a szinuszhang nem -16 LUFS, ezt jelezni kell');
  Deno.removeSync(dir, { recursive: true });
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/ellenorzes.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/futtat.mjs`:

```js
import { spawnSync } from 'node:child_process';

export function futtat(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
  if (r.error) throw new Error(`Nem indítható: ${cmd} (${r.error.message}). Betöltötted az env.sh-t, és megvan a program?`);
  return { kod: r.status, ki: r.stdout ?? '', hiba: r.stderr ?? '' };
}
```

`skills/youtube-klip/scripts/lib/ellenorzes.mjs`:

```js
// Kész fájlok ellenőrzése: sávhosszak (ffprobe) és hangerő (loudnorm-mérés).

import { futtat } from './futtat.mjs';

export const TURES = { hossz: 0.5, lufs: 1, cel: -16, csucs: -1 };

export function loudnormJson(stderr) {
  const m = stderr.match(/\{\s*"input_i"[\s\S]*?\}/);
  return m ? JSON.parse(m[0]) : null;
}

export function itel({ video, audio, lufs, tp }, elvart) {
  const h = [];
  if (video === null) h.push('nincs képsáv');
  else if (Math.abs(video - elvart) > TURES.hossz) h.push(`a kép ${video.toFixed(2)} mp, várt ${elvart.toFixed(2)}`);
  if (audio === null) h.push('nincs hangsáv');
  else if (Math.abs(audio - elvart) > TURES.hossz) h.push(`a hang ${audio.toFixed(2)} mp, várt ${elvart.toFixed(2)}`);
  if (lufs !== undefined) {
    if (lufs === null) h.push('a hangerő nem mérhető');
    else if (Math.abs(lufs - TURES.cel) > TURES.lufs) h.push(`hangerő ${lufs} LUFS (cél −16 ±1)`);
  }
  if (tp !== undefined && tp !== null && tp > TURES.csucs) h.push(`csúcs ${tp} dBTP (legfeljebb −1)`);
  return h;
}

export function savHosszak(fajl) {
  const r = futtat('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration:stream_disposition=attached_pic', '-of', 'json', fajl]);
  if (r.kod !== 0) return { video: null, audio: null };
  const s = JSON.parse(r.ki).streams ?? [];
  const hossz = (tipus) => {
    const x = s.find((y) => y.codec_type === tipus && y.duration !== undefined && !y.disposition?.attached_pic);
    return x ? Number(x.duration) : null;
  };
  return { video: hossz('video'), audio: hossz('audio') };
}

export function videoAdat(fajl) {
  const r = futtat('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', fajl]);
  const s = r.kod === 0 ? JSON.parse(r.ki).streams?.[0] : null;
  if (!s) throw new Error(`Nincs videósáv: ${fajl}`);
  const [szam, nevezo] = s.r_frame_rate.split('/').map(Number);
  return { w: s.width, h: s.height, fps: Math.round((nevezo ? szam / nevezo : szam) * 1000) / 1000 };
}

export function hangMeres(fajl) {
  const r = futtat('ffmpeg', ['-hide_banner', '-nostats', '-i', fajl, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-']);
  const j = loudnormJson(r.hiba);
  return j ? { lufs: Number(j.input_i), tp: Number(j.input_tp) } : { lufs: null, tp: null };
}

export function klipEllenoriz(fajl, elvart) {
  const hosszak = savHosszak(fajl);
  const hang = hosszak.audio === null ? { lufs: null, tp: null } : hangMeres(fajl);
  const adatok = { ...hosszak, ...hang };
  const hibak = itel(adatok, elvart);
  return { ok: hibak.length === 0, hibak, adatok };
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/ellenorzes.test.mjs`
Expected: PASS (4 teszt).

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/futtat.mjs skills/youtube-klip/scripts/lib/ellenorzes.mjs tests/ellenorzes.test.mjs
git commit -m "Ellenőrzés: sávhosszak, hangerő, ítélet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Szakaszletöltés gyorsítótárral és tartalék úttal (`letoltes.mjs`)

**Files:**
- Create: `skills/youtube-klip/scripts/lib/letoltes.mjs`
- Test: `tests/letoltes.test.mjs`

**Interfaces:**
- Consumes: `futtat` (Task 8), `savHosszak`, `itel` (Task 8), `formatIdo` (Task 1), `terv.forras` (Task 4).
- Produces:
  - `youtubeHiba(stderr) → string|null` (magyar teendő, vagy `null`)
  - `szakaszFajl(munkaDir, tol, ig) → string` (`<munkaDir>/szakaszok/<tol>-<ig>.mp4`, 3 tizedessel)
  - `szakaszLetolt(forras, tol, ig, munkaDir, naplo?) → string` (a helyi szakaszfájl útvonala; hibánál kivételt dob)

- [ ] **Step 1: A bukó teszt**

`tests/letoltes.test.mjs`:

```js
import assert from 'node:assert/strict';
import path from 'node:path';
import { statSync } from 'node:fs';
import { youtubeHiba, szakaszFajl, szakaszLetolt } from '../skills/youtube-klip/scripts/lib/letoltes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';
import { savHosszak } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';

Deno.test('youtubeHiba', () => {
  assert.match(youtubeHiba('ERROR: Sign in to confirm you’re not a bot'), /robotellenőrzés/);
  assert.match(youtubeHiba('ERROR: unable to download video data: HTTP Error 403: Forbidden'), /Frissítsd a yt-dlp-t/);
  assert.match(youtubeHiba('WARNING: nsig extraction failed'), /Frissítsd/);
  assert.equal(youtubeHiba('minden rendben'), null);
});

Deno.test('szakaszFajl', () => {
  assert.equal(szakaszFajl('/m', 7136.2, 7245), path.join('/m', 'szakaszok', '7136.200-7245.000.mp4'));
});

Deno.test('helyi forrás: vágás és gyorsítótár', () => {
  const dir = Deno.makeTempDirSync({ prefix: 'yk-let-' });
  const src = path.join(dir, 'src.mp4');
  futtat('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=20',
    '-f', 'lavfi', '-i', 'sine=duration=20', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', src]);
  const forras = { tipus: 'helyi', ertek: src, id: 'src' };
  const f = szakaszLetolt(forras, 5, 12, path.join(dir, 'm'));
  const h = savHosszak(f);
  assert.ok(Math.abs(h.video - 7) < 0.2 && Math.abs(h.audio - 7) < 0.2, JSON.stringify(h));
  const ido = statSync(f).mtimeMs;
  assert.equal(szakaszLetolt(forras, 5, 12, path.join(dir, 'm')), f);
  assert.equal(statSync(f).mtimeMs, ido, 'a meglévő jó szakaszt nem szabad újravágni');
  assert.throws(() => szakaszLetolt(forras, 15, 30, path.join(dir, 'm')), /rövidebb/);
  Deno.removeSync(dir, { recursive: true });
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `deno test --allow-all tests/letoltes.test.mjs`
Expected: FAIL – modul nem található.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/lib/letoltes.mjs`:

```js
// Szakaszok letöltése: yt-dlp szakaszletöltés újracsatlakozással; csonka eredménynél egy újrapróba,
// aztán tartalék út (teljes letöltés + helyi vágás). Helyi forrásnál helyi vágás. A jó szakaszt újrahasznosítja.

import path from 'node:path';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { futtat } from './futtat.mjs';
import { savHosszak, itel } from './ellenorzes.mjs';
import { formatIdo } from './ido.mjs';

const RECONNECT = 'ffmpeg_i:-reconnect 1 -reconnect_streamed 1 -reconnect_on_network_error 1 -reconnect_delay_max 5';
const FORMATUM = ['-f', 'bv*+ba/b', '-S', 'res:1080,vcodec:h264,acodec:aac', '--merge-output-format', 'mp4'];
const utolsoSorok = (s, n = 3) => s.trim().split('\n').slice(-n).join(' | ');

export function youtubeHiba(stderr) {
  if (/Sign in to confirm/i.test(stderr)) {
    return 'A YouTube robotellenőrzést kér. Várj pár percet, és próbáld újra; ha marad, kérdezd meg a felhasználót, használhatók-e a böngésző sütijei (--cookies-from-browser).';
  }
  if (/HTTP Error 403|nsig|challenge|Requested format is not available/i.test(stderr)) {
    return 'A YouTube elutasította a letöltést. Frissítsd a yt-dlp-t (telepítő --frissit / -Frissit), majd próbáld újra.';
  }
  return null;
}

export function szakaszFajl(munkaDir, tol, ig) {
  return path.join(munkaDir, 'szakaszok', `${tol.toFixed(3)}-${ig.toFixed(3)}.mp4`);
}

const jo = (fajl, hossz) => existsSync(fajl) && itel(savHosszak(fajl), hossz).length === 0;

function helyiVagas(forrasFajl, tol, ig, cel) {
  const tmp = cel.replace(/\.mp4$/, '.tmp.mp4');
  const r = futtat('ffmpeg', ['-hide_banner', '-nostats', '-v', 'error', '-y', '-ss', String(tol), '-t', String(ig - tol), '-i', forrasFajl,
    '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  if (r.kod !== 0) throw new Error(`A helyi vágás sikertelen (${formatIdo(tol)}–${formatIdo(ig)}): ${utolsoSorok(r.hiba)}`);
  if (!jo(tmp, ig - tol)) {
    rmSync(tmp, { force: true });
    throw new Error(`A szakasz rövidebb a vártnál (${formatIdo(tol)}–${formatIdo(ig)}): a forrás vége előtt kell lennie.`);
  }
  renameSync(tmp, cel);
}

function ytSzakasz(url, tol, ig, cel) {
  const r = futtat('yt-dlp', ['--no-playlist', ...FORMATUM,
    '--download-sections', `*${formatIdo(tol)}-${formatIdo(ig)}`, '--force-keyframes-at-cuts', '--force-overwrites',
    '--downloader-args', RECONNECT, '-P', path.dirname(cel), '-o', `${path.basename(cel, '.mp4')}.%(ext)s`, url]);
  const yh = youtubeHiba(r.hiba);
  if (yh) throw new Error(yh);
  return r.kod === 0;
}

function ytTeljes(url, munkaDir) {
  const cel = path.join(munkaDir, 'teljes.mp4');
  if (existsSync(cel)) return cel;
  const r = futtat('yt-dlp', ['--no-playlist', ...FORMATUM, '-P', munkaDir, '-o', 'teljes.%(ext)s', url]);
  const yh = youtubeHiba(r.hiba);
  if (yh) throw new Error(yh);
  if (r.kod !== 0 || !existsSync(cel)) throw new Error(`A teljes letöltés sikertelen: ${utolsoSorok(r.hiba)}`);
  return cel;
}

export function szakaszLetolt(forras, tol, ig, munkaDir, naplo = () => {}) {
  mkdirSync(path.join(munkaDir, 'szakaszok'), { recursive: true });
  const cel = szakaszFajl(munkaDir, tol, ig);
  if (jo(cel, ig - tol)) return cel;
  if (forras.tipus === 'helyi') {
    helyiVagas(forras.ertek, tol, ig, cel);
    return cel;
  }
  for (let probal = 1; probal <= 2; probal++) {
    naplo(`Szakasz letöltése (${probal}. próba): ${formatIdo(tol)}–${formatIdo(ig)}`);
    if (ytSzakasz(forras.ertek, tol, ig, cel) && jo(cel, ig - tol)) return cel;
  }
  naplo('A szakaszletöltés csonka maradt; tartalék út: teljes letöltés és helyi vágás (ez hosszabb ideig tart).');
  rmSync(cel, { force: true });
  helyiVagas(ytTeljes(forras.ertek, munkaDir), tol, ig, cel);
  return cel;
}
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `deno test --allow-all tests/letoltes.test.mjs`
Expected: PASS (3 teszt).

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/scripts/lib/letoltes.mjs tests/letoltes.test.mjs
git commit -m "Szakaszletöltés: gyorsítótár, újrapróba, tartalék út

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Belépési pont (`klip.mjs`) és integrációs teszt

**Files:**
- Create: `skills/youtube-klip/scripts/klip.mjs`
- Test: `tests/integracio.test.mjs`

**Interfaces:**
- Consumes: minden korábbi modul: `tervKeszit` (4), `idovonal` (3), `szakaszLetolt` (9), `szavakBeolvas` (5), `javit`/`feliratok`/`assKeszit`/`alapBetu` (6), `grafKeszit`/`kimenetMeret`/`kivagasTeglalap` (7), `videoAdat`/`loudnormJson`/`klipEllenoriz` (8), `futtat` (8).
- Produces: CLI `deno run -A klip.mjs <vagolista.json> [--elonezet]`. Környezet: `OUT`, `WORK` (env.sh), opcionálisan `YK_PROFILOK`. Előnézet: `munka/<id>/elonezet/<nev>_<i>_eleje.jpg`, `<nev>_<i>_vege.jpg`, `<nev><utotag|_16x9>_minta.jpg`. Kilépési kód: 0 / 1 / 2.

- [ ] **Step 1: A bukó integrációs teszt**

`tests/integracio.test.mjs`:

```js
// Teljes út helyi próbavideóval (internet nélkül). ffmpeg kell a PATH-on: előbb `source skills/youtube-klip/scripts/env.sh`.

import assert from 'node:assert/strict';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';

const KLIP = fileURLToPath(new URL('../skills/youtube-klip/scripts/klip.mjs', import.meta.url));
const tmp = Deno.makeTempDirSync({ prefix: 'yk-int-' });
const OUT = path.join(tmp, 'out'), WORK = path.join(tmp, 'work'), PROF = path.join(tmp, 'profilok');
const MUNKA = path.join(WORK, 'forras');

function ff(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}
function probe(fajl) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,duration:stream_disposition=attached_pic', '-of', 'json', fajl], { encoding: 'utf8' });
  return JSON.parse(r.stdout).streams;
}
const ido = (t) => {
  const ms = Math.round(t * 1000);
  const p = (x, n = 2) => String(x).padStart(n, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};
function klip(vlFajl, ...extra) {
  return spawnSync(Deno.execPath(), ['run', '-A', KLIP, vlFajl, ...extra], {
    encoding: 'utf8', env: { ...process.env, OUT, WORK, YK_PROFILOK: PROF },
  });
}

// --- előkészítés ---
ff(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=25:duration=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=60',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', path.join(tmp, 'forras.mp4')]);
ff(['-f', 'lavfi', '-i', 'color=c=red:s=1280x720', '-frames:v', '1', path.join(tmp, 'borito.png')]);
ff(['-f', 'lavfi', '-i', 'color=c=blue:s=800x800', '-frames:v', '1', path.join(tmp, 'zaro.png')]);
mkdirSync(path.join(PROF, 'teszt'), { recursive: true });
copyFileSync(path.join(tmp, 'borito.png'), path.join(PROF, 'teszt', 'borito.png'));
writeFileSync(path.join(PROF, 'teszt', 'profil.json'), JSON.stringify({
  nev: 'Teszt Elek', borito: { kep: 'borito.png', mod: 'allokep', hossz: 2 }, nevkiiras: { titulus: 'próbabábu' },
}));
mkdirSync(MUNKA, { recursive: true });
writeFileSync(path.join(MUNKA, 'felvetel.hu.szavak.txt'),
  Array.from({ length: 120 }, (_, i) => `${ido(i * 0.5)}  szo${i}${i % 8 === 7 ? '.' : ''}`).join('\n') + '\n');

const VL = path.join(tmp, 'vagolista.json');
writeFileSync(VL, JSON.stringify({
  forras: 'forras.mp4',
  profil: 'teszt',
  klipek: [
    { nev: 'egyszeru', borito: null, szakaszok: [{ tol: '0:05', ig: '0:15' }] },
    {
      nev: 'osszetett', atmenet: 'attunes', szakaszok: [{ tol: 10, ig: 20 }, { tol: 30, ig: 40 }],
      zaro: { kep: 'zaro.png', hossz: 2 }, felirat: { javitasok: { szo21: 'Javított' } },
      formatumok: [{ arany: '16:9' }, { arany: '9:16', kozep: 0.3 }, { arany: '1:1', mod: 'elmosott' }],
    },
    { nev: 'rausztatott', szakaszok: [{ tol: 40, ig: 50 }], borito: { kep: 'borito.png', mod: 'rausztatva', hossz: 3 }, zaro: { kep: 'zaro.png', mod: 'rausztatva', hossz: 2 } },
    { nev: 'indexkepes', szakaszok: [{ tol: 50, ig: 55 }], borito: { kep: 'borito.png', mod: 'indexkep' } },
  ],
}));

const SZAKASZ = path.join(MUNKA, 'szakaszok', '10.000-20.000.mp4');
let szakaszIdo = 0;

Deno.test('hibás vágólista: 2-es kód, magyar hibaüzenet, nincs letöltés', () => {
  const rossz = path.join(tmp, 'rossz.json');
  writeFileSync(rossz, JSON.stringify({ forras: 'forras.mp4', klipek: [{ nev: 'x', szakaszok: [{ tol: 20, ig: 10 }] }] }));
  const r = klip(rossz);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /1\. klip, 1\. szakasz: az ig nem lehet korábbi a tolnál/);
});

Deno.test('előnézet: képek, kész klip nélkül', () => {
  const r = klip(VL, '--elonezet');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const el = readdirSync(path.join(MUNKA, 'elonezet'));
  for (const f of ['osszetett_1_eleje.jpg', 'osszetett_2_vege.jpg', 'osszetett_9x16_minta.jpg', 'osszetett_16x9_minta.jpg', 'egyszeru_16x9_minta.jpg']) {
    assert.ok(el.includes(f), `hiányzik: ${f} (${el.join(', ')})`);
  }
  assert.ok(!existsSync(OUT) || readdirSync(OUT).length === 0, 'előnézetben nem készülhet klip');
  szakaszIdo = statSync(SZAKASZ).mtimeMs;
});

Deno.test('összeállítás: minden klip és formátum átmegy az ellenőrzésen', () => {
  const r = klip(VL);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const vart = {
    'egyszeru.mp4': [1920, 1080, 10],
    'osszetett.mp4': [1920, 1080, 23.7],
    'osszetett_9x16.mp4': [1080, 1920, 23.7],
    'osszetett_1x1.mp4': [1080, 1080, 23.7],
    'rausztatott.mp4': [1920, 1080, 10],
    'indexkepes.mp4': [1920, 1080, 5],
  };
  for (const [nev, [w, h, hossz]] of Object.entries(vart)) {
    const s = probe(path.join(OUT, nev));
    const v = s.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic);
    const a = s.find((x) => x.codec_type === 'audio');
    assert.equal(v.width, w, nev); assert.equal(v.height, h, nev);
    assert.ok(Math.abs(Number(v.duration) - hossz) <= 0.5, `${nev}: kép ${v.duration}`);
    assert.ok(Math.abs(Number(a.duration) - hossz) <= 0.5, `${nev}: hang ${a.duration}`);
  }
  assert.ok(probe(path.join(OUT, 'indexkepes.mp4')).some((x) => x.disposition?.attached_pic === 1), 'nincs beágyazott előnézeti kép');
  assert.match(r.stdout, /OK\s+.*osszetett_9x16\.mp4/);
});

Deno.test('gyorsítótár: az előnézetben letöltött szakaszt nem vágja újra', () => {
  assert.equal(statSync(SZAKASZ).mtimeMs, szakaszIdo);
});

Deno.test('takarítás', () => {
  Deno.removeSync(tmp, { recursive: true });
});
```

- [ ] **Step 2: Futtasd, bukjon**

Run: `source skills/youtube-klip/scripts/env.sh && deno test --allow-all tests/integracio.test.mjs`
Expected: FAIL – a `klip.mjs` nem létezik (`Module not found`), a hibás-vágólista tesztben nem 2 a kód.

- [ ] **Step 3: Megvalósítás**

`skills/youtube-klip/scripts/klip.mjs`:

```js
// Vágólista → kész klipek.
//
// Futtatás (env.sh után):  deno run -A "$YK_SCRIPTS/klip.mjs" <vagolista.json> [--elonezet]
//   --elonezet  csak ellenőrző képek a munka/<id>/elonezet/ mappába, klip nem készül
// Kilépési kód: 0 minden OK, 1 valamelyik klip hibás, 2 hibás bemenet.

import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, readdirSync, rmSync } from 'node:fs';
import { tervKeszit } from './lib/vagolista.mjs';
import { idovonal } from './lib/idovonal.mjs';
import { szakaszLetolt } from './lib/letoltes.mjs';
import { szavakBeolvas } from './lib/szavak.mjs';
import { javit, feliratok, assKeszit, alapBetu } from './lib/felirat.mjs';
import { grafKeszit, kimenetMeret, kivagasTeglalap } from './lib/graf.mjs';
import { videoAdat, loudnormJson, klipEllenoriz } from './lib/ellenorzes.mjs';
import { futtat } from './lib/futtat.mjs';

function kilep(kod, uzenetek) {
  for (const u of uzenetek) console.error(u);
  process.exit(kod);
}

const argv = process.argv.slice(2);
const elonezet = argv.includes('--elonezet');
const vlFajl = argv.find((a) => !a.startsWith('--'));
if (!vlFajl) kilep(2, ['Használat: deno run -A klip.mjs <vagolista.json> [--elonezet]']);
const { OUT, WORK } = process.env;
if (!OUT || !WORK) kilep(2, ['Hiányzik az OUT vagy a WORK: előbb töltsd be az env.sh-t.']);

let vl;
try {
  vl = JSON.parse(readFileSync(vlFajl, 'utf8'));
} catch (e) {
  kilep(2, [`A vágólista nem olvasható: ${e.message}`]);
}

let profil = null, profilDir = null;
if (vl.profil) {
  profilDir = path.join(process.env.YK_PROFILOK ?? path.join(os.homedir(), '.youtube-klip', 'profilok'), vl.profil);
  const pf = path.join(profilDir, 'profil.json');
  if (!existsSync(pf)) kilep(2, [`Nincs ilyen profil: ${vl.profil} (${pf})`]);
  try {
    profil = JSON.parse(readFileSync(pf, 'utf8'));
  } catch (e) {
    kilep(2, [`A profil nem olvasható: ${e.message}`]);
  }
}

const { terv, hibak } = tervKeszit(vl, { vagolistaDir: path.dirname(path.resolve(vlFajl)), profil, profilDir });
if (!terv) kilep(2, ['A vágólista hibás:', ...hibak.map((h) => `  - ${h}`)]);

const munkaDir = path.join(WORK, terv.forras.id);
for (const d of ['szakaszok', 'naplo', 'elonezet', 'kesz']) mkdirSync(path.join(munkaDir, d), { recursive: true });
if (!elonezet) mkdirSync(OUT, { recursive: true });

function ffmpeg(args, nev) {
  const r = futtat('ffmpeg', args, { cwd: munkaDir });
  writeFileSync(path.join(munkaDir, 'naplo', `${nev}.log`), `ffmpeg ${args.map((a) => JSON.stringify(a)).join(' ')}\n\n${r.hiba}`, 'utf8');
  if (r.kod !== 0) throw new Error(`ffmpeg-hiba (${nev}), napló: naplo/${nev}.log\n${r.hiba.trim().split('\n').slice(-10).join('\n')}`);
  return r;
}

function szavakFajl() {
  for (const n of ['felvetel.hu-orig.szavak.txt', 'felvetel.hu.szavak.txt']) {
    if (existsSync(path.join(munkaDir, n))) return path.join(munkaDir, n);
  }
  const e = readdirSync(munkaDir).find((n) => n.endsWith('.szavak.txt'));
  return e ? path.join(munkaDir, e) : null;
}

let szavak = null;
function atirat() {
  if (!szavak) {
    const sf = szavakFajl();
    if (!sf) throw new Error('A felirathoz nincs átirat (*.szavak.txt) a munkamappában; előbb a felirat- és átiratlépés kell.');
    szavak = szavakBeolvas(readFileSync(sf, 'utf8'));
  }
  return szavak;
}

function szakaszKepek(klip, forras, bemenetek, tv, kepek) {
  const rajz = klip.formatumok.filter((f) => f.mod === 'kivagas')
    .map((f) => kivagasTeglalap(forras, f))
    .map((r) => `drawbox=x=${r.x}:y=${r.y}:w=${r.w}:h=${r.h}:color=yellow:t=6`);
  const vf = [...rajz, 'scale=960:-2'].join(',');
  bemenetek.szakaszok.forEach((sf, i) => {
    const L = tv.szakaszok[i].hossz;
    for (const [nev, t] of [['eleje', Math.min(0.2, L / 2)], ['vege', Math.max(L - 0.2, 0)]]) {
      const ki = path.join(munkaDir, 'elonezet', `${klip.nev}_${i + 1}_${nev}.jpg`);
      ffmpeg(['-hide_banner', '-nostats', '-y', '-ss', t.toFixed(3), '-i', sf, '-frames:v', '1', '-vf', vf, ki], `elonezet_${klip.nev}_${i + 1}_${nev}`);
      kepek.push(ki);
    }
  });
}

function mintaIdo(klip, tv, cuek) {
  if (klip.nevkiiras) return Math.min(tv.elotag + klip.nevkiiras.tol + 0.6, tv.teljes - 0.1);
  if (cuek.length) return (cuek[0].kezd + cuek[0].veg) / 2;
  return Math.min(tv.elotag + 1, tv.teljes - 0.1);
}

const jelentes = [];
const kepek = [];
terv.klipek.forEach((klip, ki) => {
  try {
    const tv = idovonal(klip);
    const bemenetek = { szakaszok: klip.szakaszok.map((s) => szakaszLetolt(terv.forras, s.tol, s.ig, munkaDir, console.log)) };
    const forras = videoAdat(bemenetek.szakaszok[0]);
    let mert = null;
    if (elonezet) szakaszKepek(klip, forras, bemenetek, tv, kepek);
    else {
      mert = loudnormJson(ffmpeg(grafKeszit({ klip, bemenetek, mod: 'hang' }), `${klip.nev}_hangmeres`).hiba);
      if (!mert) throw new Error('A hangmérés nem adott eredményt.');
    }
    for (const f0 of klip.formatumok) {
      const formatum = kimenetMeret(f0, forras);
      const jel = formatum.utotag || '_16x9';
      const cuek = klip.felirat ? feliratok(javit(atirat(), klip.felirat.javitasok), tv, formatum.arany) : [];
      let assFajl = null;
      if (klip.felirat || klip.nevkiiras) {
        assFajl = `felirat-${ki}${jel}.ass`;
        writeFileSync(path.join(munkaDir, assFajl), assKeszit({ cuek, nevkiiras: klip.nevkiiras, tv, formatum, betu: alapBetu() }), 'utf8');
      }
      const kozos = { klip, formatum, forras, fps: forras.fps, bemenetek, assFajl };
      if (elonezet) {
        const kep = path.join(munkaDir, 'elonezet', `${klip.nev}${jel}_minta.jpg`);
        ffmpeg(grafKeszit({ ...kozos, mod: 'kep', kepIdo: mintaIdo(klip, tv, cuek), kimenet: kep }), `elonezet_${klip.nev}${jel}`);
        kepek.push(kep);
        continue;
      }
      const tmp = path.join(munkaDir, 'kesz', `${klip.nev}${formatum.utotag}.mp4`);
      ffmpeg(grafKeszit({ ...kozos, mod: 'teljes', mert, kimenet: tmp }), `${klip.nev}${jel}`);
      const e = klipEllenoriz(tmp, tv.teljes);
      let fajl = tmp;
      if (e.ok) {
        fajl = path.join(OUT, path.basename(tmp));
        rmSync(fajl, { force: true });
        renameSync(tmp, fajl);
      }
      jelentes.push({ fajl, ...e });
    }
  } catch (err) {
    jelentes.push({ fajl: klip.nev, ok: false, hibak: [err.message], adatok: {} });
  }
});

console.log('');
if (elonezet && kepek.length) {
  console.log('ELŐNÉZET');
  for (const k of kepek) console.log(`  ${k}`);
}
let rossz = 0;
for (const j of jelentes) {
  if (j.ok) {
    const a = j.adatok;
    console.log(`OK    ${j.fajl}  ${a.video.toFixed(1)} mp  ${a.lufs} LUFS  csúcs ${a.tp} dBTP`);
  } else {
    rossz++;
    console.log(`HIBA  ${j.fajl}`);
    for (const h of j.hibak) console.log(`      ${h}`);
  }
}
process.exit(rossz ? 1 : 0);
```

- [ ] **Step 4: Futtasd, menjen át**

Run: `source skills/youtube-klip/scripts/env.sh && deno test --allow-all tests/integracio.test.mjs`
Expected: PASS (5 teszt). Ha valamelyik ffmpeg-futás elbukik, a hibaüzenet megnevezi a naplót: nézd meg a `munka/forras/naplo/*.log` fájlt (a tesztben a `tmp` mappát a takarítás előtt), javítsd a `graf.mjs`-t, és tegyél a hibára egységtesztet a `tests/graf.test.mjs`-be.

- [ ] **Step 5: Teljes tesztkészlet**

Run: `source skills/youtube-klip/scripts/env.sh && deno task test`
Expected: minden teszt PASS.

- [ ] **Step 6: Nézd meg a kimenetet saját szemmel**

Futtasd a tesztet a takarítás nélkül (ideiglenesen kommenteld ki az utolsó `Deno.test`-et), és nyisd meg az `osszetett_9x16.mp4`-et és a `rausztatott.mp4`-et: legyen benne borító, áttűnés, felirat, névkiírás, zárókép; a ráúsztatott képek halványuljanak. Utána állítsd vissza a takarítást.

- [ ] **Step 7: Commit**

```bash
git add skills/youtube-klip/scripts/klip.mjs tests/integracio.test.mjs
git commit -m "klip.mjs: vágólistából kész, ellenőrzött klipek; előnézet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: SKILL.md, README és a spec pontosítása

**Files:**
- Modify: `skills/youtube-klip/SKILL.md` (teljes csere)
- Modify: `README.md` (teljes csere)
- Modify: `docs/superpowers/specs/2026-12-14-vagolista-design.md`

**Interfaces:** nincs kód; a SKILL.md a Task 1–10 CLI-jait írja le pontosan.

- [ ] **Step 1: SKILL.md**

`skills/youtube-klip/SKILL.md` új tartalma:

````markdown
---
name: youtube-klip
description: Kész videó vágása YouTube-felvételből szabad szöveges kérésre – például egy felszólaló hozzászólása egy fórum- vagy ülésfelvételből, borítóval, zárókeppel, égetett felirattal, névkiírással, álló (9:16) vagy négyzetes változatban, egyszerre akár több klip. Akkor használd, ha a felhasználó YouTube-linket ad, és részletet, hozzászólást, beszédet, idézetet, „klipet”, Reelst vagy Shortsot kér belőle időpont, név vagy elhangzott mondat alapján. A szükséges programokat (yt-dlp, ffmpeg, deno) is ez a skill telepíti macOS-en és Windowson.
---

# youtube-klip

A felhasználó laikus. Csak a linket adja meg, és hogy mi kell. **Minden mást te futtatsz, a telepítést is.** Közérthetően, magyarul beszélj: ne parancsokat magyarázz, hanem azt, amit lát (kezdet, vég, első és utolsó mondat, hossz, kiegészítők).

## 0. Minden parancs eleje

A Bash-hívások között a változók nem maradnak meg. **Minden** parancsot így kezdj (a `<SKILL>` helyére a skill mappáját írd, amit betöltéskor a „Base directory for this skill” sorban kapsz):

```bash
source "<SKILL>/scripts/env.sh"
```

Beállítja a `PATH`-t, és ezeket: `OUT` (kész klipek), `WORK` (munkamappa), `YK_SCRIPTS`, `YK_OS` (`mac` | `windows`). Ha programot hiányol („HIÁNYZIK: …”), előbb telepíts.

## Telepítés (első használatkor, vagy ha az env.sh hiányt jelez)

Szólj egy mondatban, hogy telepítesz, és hogy ez pár percig tart.

**macOS** – nem kér jelszót: `bash "<SKILL>/scripts/telepit-mac.sh"`. **A Homebrew-t ne telepítsd** és `sudo`-t ne használj.

**Windows:** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<SKILL>/scripts/telepit-windows.ps1"`

A telepítő a végén `KÉSZ`-t ír. `--ellenoriz` / `-Ellenoriz`: csak állapot; `--frissit` / `-Frissit`: a yt-dlp-t is frissíti.

## 1. Felirat, átirat, fordulólista – videónként egyszer

Az `ID` a link `v=` utáni 11 karaktere (`youtu.be/<ID>`, `/shorts/<ID>`, `/live/<ID>` alakban is).

```bash
source "<SKILL>/scripts/env.sh"
ID=abcDEF12345; D="$WORK/$ID"; mkdir -p "$D"
if ls "$D"/*.fordulok.txt >/dev/null 2>&1; then cat "$D/cim.txt"; echo "(már megvan)"; else
  yt-dlp --no-playlist --skip-download --no-simulate --print "%(title)s | %(duration_string)s" \
    --print-to-file "%(title)s | %(duration_string)s" "$D/cim.txt" \
    --write-auto-subs --sub-langs "hu.*" --sub-format vtt -P "$D" -o felvetel "URL"
  V="$D/felvetel.hu-orig.vtt"; [ -f "$V" ] || V="$D/felvetel.hu.vtt"
  deno run --allow-read --allow-write "$YK_SCRIPTS/vtt-atirat.mjs" "$V"
  deno run --allow-read --allow-write "$YK_SCRIPTS/fordulok.mjs" "${V%.vtt}.szavak.txt"
fi
```

- A videó hosszából dől el, hogy a „2:55” perc:mp vagy óra:perc. 3 órás felvételnél szinte biztosan 2 óra 55 perc; ha nem egyértelmű, kérdezz.
- Ha nincs magyar felirat: mondd meg, és kérj pontos időpontot; felirat és fordulólista ilyenkor nincs.

## 2. Keresés

1. **Először a `.fordulok.txt`-t olvasd** (soronként: kezdet, hossz, első és utolsó szavak; `[taps]` külön sor). Ebből látszik, ki mikor beszél; a bemutatkozásokból („… vagyok”, „megadom a szót …”) írd fel magadnak a neveket.
2. **A pontos vágóponthoz** a `.szavak.txt`-ben grep-pel keress időre (`^02:5[6-9]`), és csak a releváns ablakot olvasd. A `.sorok.txt` mondatonként olvasható.
3. A felirat a neveket elírja („Kovács” → „Kovát”): névre töredékkel, kisbetűsen, több változatban keress.

## 3. Vágópontok

A `.szavak.txt`-ből:

- **kezdet** = a felszólaló első szava − 0,25 mp, de legalább 0,5 mp-cel az előző beszélő utolsó szava után;
- **vég** = az utolsó szava + kb. 1 mp, de legalább 0,1 mp-cel a következő beszélő első szava előtt;
- **taps nélkül.** A felirat ±1–2 mp pontos.

**Legütősebb rész** („a legjobb fél perc”): olvasd el a felszólaló szövegét a `.sorok.txt`-ből, és válassz 30–60 mp-et, ami önmagában érthető, mondat elején kezdődik és mondat végén ér véget, és a legerősebb állítást, konkrét ígéretet vagy kérdést tartalmazza. Adj 1–2 változatot egy-egy mondatos indoklással.

**Több rész egy klipbe** (kérdés + válasz, közbeszólás kihagyása): több `szakasz` egy klipben; ha a vágás zavaró, `"atmenet": "attunes"`.

**Kötegelt kérés** („minden hozzászólást külön”): a fordulólistából gyűjtsd ki a felszólalásokat, és egy vágólistába tedd őket, klipenként egy-egy elemmel.

## 4. Vágólista és előnézet

Írd meg a vágólistát a `$D/vagolista.json` fájlba (Write eszközzel; az útvonalat a `echo "$D"` adja). Mezők:

| Mező | Jelentés |
|---|---|
| `forras` | a YouTube-link (vagy helyi videófájl útvonala) |
| `profil` | opcionális profilazonosító (lásd Profilok) |
| `klipek[].nev` | fájlnév kiterjesztés nélkül, pl. `Kovacs_Anna`; tilos: `/ \ : * ? " < > |` |
| `klipek[].szakaszok` | `[{ "tol": "2:57:11.4", "ig": "2:58:12.0" }, …]` |
| `klipek[].atmenet` | `vagas` (alap) vagy `attunes` (0,3 mp) |
| `klipek[].borito` | `{ "kep": "…", "mod": "allokep" \| "rausztatva" \| "indexkep" \| "mindketto", "hossz": 3 }` |
| `klipek[].zaro` | `{ "kep": "…", "mod": "allokep" \| "rausztatva", "hossz": 3 }` |
| `klipek[].nevkiiras` | `{ "nev": "…", "titulus": "…", "tol": 1, "hossz": 5 }` |
| `klipek[].felirat` | `{ "javitasok": { "Kovát": "Kovács" } }` vagy `true` |
| `klipek[].formatumok` | `[{ "arany": "16:9" }, { "arany": "9:16", "kozep": 0.42 }, { "arany": "1:1", "mod": "elmosott" }]` |

- Hiányzó mező = az a kiegészítő nincs. A hangerő mindig −16 LUFS.
- **Borító és zárókép csak akkor**, ha a felhasználó kéri, vagy a profil tartalmazza. **Ne kérdezz rá, ne ajánld fel.** Ha csak „borítóval” a kérés: `allokep`, 3 mp. Ha a profilban van, de most nem kell: `"borito": null`.
- **Felirat-javítások:** a `.sorok.txt`-ben a klip szakaszait átfutva gyűjtsd ki az elírt neveket és szavakat (pontos egyezés, kis- és nagybetű számít).
- **Álló és négyzetes formátum:** a `kozep` a kivágás közepe a kép szélességében (0–1). Becsüld meg az első előnézeti képről, hol áll a beszélő; ha mozog vagy több ember kell, `"mod": "elmosott"`.

Előnézet:

```bash
source "<SKILL>/scripts/env.sh"
deno run -A "$YK_SCRIPTS/klip.mjs" "$WORK/<ID>/vagolista.json" --elonezet
```

Nézd meg a kiírt képeket (Read eszköz): `<nev>_<i>_eleje/vege.jpg` – a szakaszok nyitó- és zárókockája, sárga keretben a kivágás; `<nev>_<formátum>_minta.jpg` – egy kocka a kész klipből felirattal és névkiírással. Ha a keret rossz, módosítsd a `kozep`-et, és futtasd újra.

**Vágás előtt mutasd meg a felhasználónak**, klipenként: kezdet, vég, első és utolsó mondat, hossz, kiegészítők (borító, zárókép, felirat, névkiírás, formátumok). Álló/négyzetes formátumnál vagy feliratnál a mintaképet is mutasd meg. Több klipnél egy táblázatban. Várd meg, hogy rábólintson.

## 5. Összeállítás

```bash
source "<SKILL>/scripts/env.sh"
deno run -A "$YK_SCRIPTS/klip.mjs" "$WORK/<ID>/vagolista.json"
```

- Három klipnél többre vagy 10 percnél hosszabb anyagra futtasd háttérben, és szólj, hogy dolgozik.
- A végén jelentést ír: `OK  <fájl>  <hossz> mp  <LUFS>  csúcs <dBTP>` vagy `HIBA <fájl>` + ok. A hibás klip a `munka/<ID>/kesz/` mappában marad; a teljes ffmpeg-kimenet a `munka/<ID>/naplo/` mappában van.
- Kilépési kód: 0 minden OK, 1 valamelyik hibás, 2 a vágólista hibás (javítsd, és futtasd újra).
- A szakaszletöltés csonka eredménynél magától újrapróbál, aztán teljes letöltésre és helyi vágásra vált: ez sokáig tarthat, szólj a felhasználónak.

## 6. Finomítás

| A felhasználó mondja | Teendő a vágólistában |
|---|---|
| „hallatszik még a másik” | a szakasz `tol` +0,3 mp |
| „lemaradt az első szó” | `tol` −0,3 mp |
| „a válasz is kell” | `ig` a válasz végére (taps előtt), vagy új szakasz |
| „vedd ki a közbeszólást” | a szakasz kettévágása, `"atmenet": "attunes"` |
| „nagyobb/kisebb legyen a felirat” | jelenleg nem állítható; mondd meg |

Újrafuttatáskor a már letöltött szakaszok nem töltődnek le újra, a kész fájl felülíródik.

## 7. Átadás

```bash
source "<SKILL>/scripts/env.sh"
if [ "$YK_OS" = mac ]; then open "$OUT"; else explorer.exe "$(cygpath -w "$OUT")" || true; fi
```

(Az `explorer.exe` sikeres megnyitásnál is 1-es kóddal lép ki.) Mondd meg a fájlok nevét és hosszát. Végül **kérdezd meg**, törölheted-e a videó munkamappáját (felirat, átirat, szakaszok, esetleg teljes videó). Ha további klipek jöhetnek ugyanabból a videóból, javasold a megtartását. Csak igen válasz után:

```bash
source "<SKILL>/scripts/env.sh"
case "$WORK/<ID>" in */Kivagasok/munka/?*) rm -rf "$WORK/<ID>" ;; esac
```

## Profilok

Profil csak akkor készül, ha a felhasználó kéri („mentsd el Kovács Anna borítóját”). Helye: `~/.youtube-klip/profilok/<azonosító>/` (Windowson `%USERPROFILE%\.youtube-klip\profilok\…`). Az azonosító ékezet nélküli, kötőjeles név, pl. `kovacs-anna`.

```bash
P="$HOME/.youtube-klip/profilok/kovacs-anna"; mkdir -p "$P"
cp "<a felhasználó borítóképe>" "$P/borito.png"
```

`profil.json` (Write eszközzel), csak a megadott mezőkkel:

```json
{
  "nev": "Kovács Anna",
  "borito": { "kep": "borito.png", "mod": "allokep", "hossz": 3 },
  "zaro": { "kep": "zaro.png", "mod": "allokep", "hossz": 3 },
  "nevkiiras": { "titulus": "országgyűlési képviselő" },
  "felirat": { "javitasok": { "Kovát Anna": "Kovács Anna" } },
  "formatumok": [{ "arany": "16:9" }, { "arany": "9:16" }]
}
```

Ha a kérés egy profillal rendelkező személyt említ („Kovács Annának”), írd a vágólistába a `"profil": "kovacs-anna"` sort. A meglévő profilok: `ls ~/.youtube-klip/profilok`.

## Hibák

| Tünet | Teendő |
|---|---|
| `HIÁNYZIK: …` | telepítő |
| `No supported JavaScript runtime` | hiányzik a deno, vagy nincs betöltve az env.sh → telepítő |
| „A YouTube elutasította a letöltést” (403, nsig, challenge) | Mac `bash "<SKILL>/scripts/telepit-mac.sh" --frissit`, Windows `… telepit-windows.ps1 -Frissit` |
| „A YouTube robotellenőrzést kér” | várj pár percet; ha marad, kérdezd meg, használhatod-e a böngésző sütijeit (`--cookies-from-browser firefox` / `chrome` / `edge`) |
| „A vágólista hibás: …” | javítsd a megnevezett mezőt |
| `HIBA … hangerő` vagy `… mp, várt …` | futtasd újra; ha marad, nézd meg a naplót |
| `ffmpeg-hiba (…)` | a megnevezett naplófájl utolsó sorai mondják meg az okot |
| Windows: `Lakoss�gi f�rum` a kiírt címben | nincs betöltve az env.sh |
| macOS: „nem nyitható meg, mert a fejlesztő nem ellenőrizhető” | `xattr -dr com.apple.quarantine ~/.youtube-klip/bin`, majd újra |
````

- [ ] **Step 2: README.md**

`README.md` új tartalma (a telepítési rész változatlan marad, a többi bővül):

````markdown
# youtube-klip – Claude Code skill

YouTube-felvételből szabad szöveges kérésre kész videót vág: például egy felszólaló hozzászólását egy fórumból, borítóval, zárókeppel, égetett felirattal, névkiírással, fekvő, álló (Reels/Shorts) vagy négyzetes változatban, egyszerre akár több klipet. Claude letölti a feliratot, megkeresi a részt, megmutatja a vágópontokat és egy mintaképet, és jóváhagyás után összeállítja a klipeket. Minden klip −16 LUFS hangerőre kerül. **A szükséges programokat is Claude telepíti** az első használatkor.

Működik macOS-en (elsődleges) és Windowson.

## Mi kell hozzá?

- A **Claude asztali alkalmazás** ([claude.ai/download](https://claude.ai/download)) fizetős Claude-előfizetéssel, és abban a **Code** fül (Claude Code).
  A sima Claude-chat nem jó: ott a parancsok egy távoli gépen futnának, nem a sajátodon.
- Windowson ezen felül: winget (a Windows 10/11 része; ha hiányzik, a Microsoft Store-ban „App Installer” néven található) és Git for Windows, amelyet a Claude Code a parancsokhoz használ.

## Telepítés egy mondattal

Nyisd meg a Claude alkalmazásban a **Code** fület, és írd be:

> Telepítsd ezt a skillt a felhasználói skill-mappámba: https://github.com/szantob/youtube-klip

Claude letölti, és bemásolja a helyére (macOS: `~/.claude/skills/youtube-klip`, Windows: `%USERPROFILE%\.claude\skills\youtube-klip`). Utána kezdj új beszélgetést.

**Frissítés:** ugyanez a mondat még egyszer. A mentett profilokat a frissítés nem törli.

Első klipkéréskor Claude feltelepíti a szükséges programokat (yt-dlp, ffmpeg, deno). Ez pár percig tart, **jelszót nem kér**. Közben engedélyt kér a parancsok futtatására: ilyenkor az **Engedélyezés** gombra kell kattintani.

## Használat

Példák, a Code fülön:

- *„Vágd ki Kovács Anna hozzászólását: https://www.youtube.com/watch?v=…”*
- *„Ebből a videóból kell a 2:55-től kb. egy perc, felirattal, Reelsre is.”*
- *„A polgármester kérdése és rá a doktornő válasza egy klipben.”*
- *„Minden hozzászólást külön fájlba.”*
- *„Kovács Anna hozzászólásából a legütősebb fél perc, a szokásos borítóval.”*
- *„Mentsd el Kovács Annának ezt a borítót és ezt a záróképet.”*

Claude vágás előtt megmutatja a kezdetet, a véget, az első és utolsó mondatot, a hosszt és a kiegészítőket, álló változatnál és feliratnál egy mintaképet is. Utána lehet finomítani: „lemaradt az első szó”, „a válasz is kell”, „vedd ki a közbeszólást”. A végén megnyitja a mappát, és rákérdez, törölheti-e a munkafájlokat.

**Borító és zárókép** opcionális: csak akkor kerül a videóba, ha kéred, vagy a profilodban szerepel. Lehet külön állókép a klip előtt/után, ráúsztatott kép az első/utolsó másodpercekben, vagy csak beágyazott előnézeti kép.

**Profil:** személyenként elmenthető a borító, a zárókép, a név, a titulus, a feliratjavítások és az alapformátumok. Helye: `~/.youtube-klip/profilok/` (Windowson `%USERPROFILE%\.youtube-klip\profilok\`).

A kész klipek helye:

| Gép | Mappa |
|---|---|
| macOS | `Filmek/Kivagasok` (`~/Movies/Kivagasok`) |
| Windows | `Videók\Kivagasok` (`%USERPROFILE%\Videos\Kivagasok`) |

## Kézi telepítés

Ha nem Claude-dal telepítenéd: töltsd le a repót (zöld **Code** gomb → **Download ZIP**), csomagold ki, és másold a `skills/youtube-klip` mappát a fenti skill-mappába.

macOS (Terminál, a kicsomagolt mappában):

```bash
mkdir -p ~/.claude/skills && cp -R skills/youtube-klip ~/.claude/skills/
```

Windows (PowerShell, a kicsomagolt mappában):

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills" | Out-Null; Copy-Item -Recurse -Force skills\youtube-klip "$env:USERPROFILE\.claude\skills\"
```

A programok kézzel is telepíthetők:

```bash
bash ~/.claude/skills/youtube-klip/scripts/telepit-mac.sh
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\youtube-klip\scripts\telepit-windows.ps1"
```

| Kapcsoló | Hatás |
|---|---|
| (nincs) | csak a hiányzó programokat telepíti, többször is futtatható |
| `--ellenoriz` / `-Ellenoriz` | csak kiírja, mi van meg |
| `--frissit` / `-Frissit` | a yt-dlp-t is frissíti (ha a YouTube változik, ez kell) |

- **macOS:** ha a Homebrew fent van, `brew install yt-dlp ffmpeg deno`. Ha nincs, a programok a `~/.youtube-klip/bin` mappába kerülnek, közvetlenül a kiadóktól (yt-dlp és deno: GitHub, ffmpeg/ffprobe: ffmpeg.martin-riedl.de). A Homebrew-t szándékosan nem telepíti, mert az rendszergazdai jelszót kér.
- **Windows:** winget-csomagok: `yt-dlp.yt-dlp`, `Gyan.FFmpeg`, `DenoLand.Deno`. Rendszergazdai jog nem kell.

## Felépítés

```
skills/youtube-klip/
  SKILL.md               a lépések Claude-nak
  scripts/
    env.sh               minden parancs elején betöltendő: PATH, OUT, WORK platformonként
    telepit-mac.sh       jelszó nélküli telepítő macOS-re
    telepit-windows.ps1  winget-es telepítő Windowsra
    vtt-atirat.mjs       VTT-felirat → időbélyeges sor- és szólista
    fordulok.mjs         szólista → tömör megszólaláslista
    klip.mjs             vágólista (JSON) → kész, ellenőrzött klipek; --elonezet: ellenőrző képek
    lib/                 a klip.mjs részei (vágólista, idővonal, felirat, szűrőlánc, letöltés, ellenőrzés)
tests/                   deno test (egység- és integrációs tesztek, internet nélkül)
docs/superpowers/        terv és megvalósítási terv
```

## Fejlesztés

```bash
source skills/youtube-klip/scripts/env.sh
deno task test
```

Az integrációs teszt ffmpeg-gel generált próbavideón minden módot végigrenderel; nem kell hozzá YouTube.

## Állapot

- **Windows 11-en végigpróbálva** egy 3 órás fórumfelvételen: telepítés, felirat, átirat, fordulólista, szakaszletöltés, több szakasz áttűnéssel, borító és zárókép, felirat, névkiírás, 9:16 és 1:1, kötegelt kérés, −16 LUFS.
  - A winget nem mindig a `WinGet\Links` mappába tesz linket; az env.sh a `WinGet\Packages` alatti mappát is kezeli.
  - A YouTube szakaszletöltés közben gyakran bontja a kapcsolatot. A letöltés újracsatlakozik, csonka eredménynél újrapróbál, végül teljes letöltésre és helyi vágásra vált.
- **macOS-en még kipróbálatlan.**
- **Későbbre:** arckövetéses kivágás álló formátumhoz; több videóból összeállított klip; állítható feliratméret.
````

Megjegyzés: az „Állapot” első pontját csak a Task 12 sikeres éles próbája után hagyd így; ha valami nem ment át, írd át a valós eredményre.

- [ ] **Step 3: A spec pontosítása**

`docs/superpowers/specs/2026-12-14-vagolista-design.md`:

1. A „3. Felépítés” fájlfájában a `tests/` sort vedd ki a `skills/youtube-klip/` alól, és a blokk után írd: `A tesztek a repó gyökerében, a tests/ mappában vannak, hogy a telepített skillbe ne kerüljenek.`
2. A „Felirat” részben: `- Javítások: szó vagy több szavas kifejezés cseréje, kis- és nagybetűt megtartva.` → `- Javítások: szó vagy több szavas kifejezés pontos (kis- és nagybetűt megkülönböztető) cseréje; a szó végi írásjel megmarad.`
3. Ugyanott: `betűméret a képmagasság ~4,5%-a` → `betűméret a kép rövidebb oldalának ~4,5%-a (álló képen is olvasható marad)`.
4. A fejlécben: `Állapot: jóváhagyásra vár` → `Állapot: jóváhagyva`.

- [ ] **Step 4: Ellenőrzés**

Run: `source skills/youtube-klip/scripts/env.sh && deno task test`
Expected: minden teszt PASS (a dokumentációs változás nem töri el).
Olvasd át a SKILL.md-t: minden parancs a Task 1–10 tényleges CLI-jait használja (`fordulok.mjs`, `klip.mjs`, `--elonezet`), és minden mezőnév egyezik a `vagolista.mjs`-ével.

- [ ] **Step 5: Commit**

```bash
git add skills/youtube-klip/SKILL.md README.md docs/superpowers/specs/2026-12-14-vagolista-design.md
git commit -m "SKILL.md és README: vágólista, előnézet, profilok, kötegelt kérés

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Éles próba Windowson a fórumvideón

**Files:** nincs kódváltozás, kivéve a próbán talált hibák javítását (mindegyikhez egységteszt) és a README „Állapot” részét.

**Interfaces:** a kész skill a `https://www.youtube.com/watch?v=abcDEF12345` videón.

- [ ] **Step 1: Telepítsd a skillt a felhasználói mappába**

```bash
rm -rf "$USERPROFILE/.claude/skills/youtube-klip" && mkdir -p "$USERPROFILE/.claude/skills" && cp -R skills/youtube-klip "$USERPROFILE/.claude/skills/"
```

- [ ] **Step 2: Felirat, átirat, fordulólista (SKILL.md 1. lépés)**

Futtasd a SKILL.md 1. lépésének parancsát `ID=abcDEF12345`-gyel. Expected: `cim.txt` („Lakossági fórum a buszmenetrendről | 2:58:53”), `.sorok.txt`, `.szavak.txt`, `.fordulok.txt`. A fordulólistában Kovács Anna felszólalása `1:58:56` körül egy fordulóként látszik. A második futtatás „(már megvan)”-t ír.

- [ ] **Step 3: A mai két klip a klip.mjs-sel**

`$WORK/abcDEF12345/vagolista.json`:

```json
{
  "forras": "https://www.youtube.com/watch?v=abcDEF12345",
  "klipek": [
    { "nev": "Kovacs_Anna_megnyito", "szakaszok": [{ "tol": "0:00:00.6", "ig": "0:03:41.2" }] },
    { "nev": "Kovacs_Anna_hozzaszolas", "szakaszok": [{ "tol": "1:58:56.2", "ig": "2:03:16.9" }] }
  ]
}
```

Run: `deno run -A "$YK_SCRIPTS/klip.mjs" "$WORK/abcDEF12345/vagolista.json"`
Expected: két `OK` sor, 220,6 és 260,7 mp, mindkettő −16 ±1 LUFS.

- [ ] **Step 4: Összetett klip: két szakasz áttűnéssel, 9:16, felirat, névkiírás**

Kovács Anna hozzászólásából két rész (a 2025-ös vita kihagyásával): `1:58:56.2–2:00:45.0` és `2:02:12.9–2:03:16.9`, `"atmenet": "attunes"`, `"nevkiiras": { "nev": "Kovács Anna", "titulus": "országgyűlési képviselő" }`, `"felirat": true`, `"formatumok": [{ "arany": "16:9" }, { "arany": "9:16" }]`. Futtasd előbb `--elonezet`-tel, nézd meg a képeket, igazítsd a `kozep`-et a beszélőre, aztán élesben. Expected: két `OK` sor; a 9:16-os változatban a beszélő a képen van, a felirat két sorban olvasható.

- [ ] **Step 5: Kötegelt kérés**

A fordulólistából válassz 3–4 hozzászólást (pl. Nagy Péter alpolgármester `2:04:48` körül, Tóth Gábor `2:29:53` körül), egy vágólistában, mindegyik saját klipként. Expected: minden klip `OK`; a már letöltött szakaszok nem töltődnek le újra (a második futtatás jóval gyorsabb).

- [ ] **Step 6: Legütősebb 30 mp**

A SKILL.md 3. lépése szerint válassz 30–60 mp-et Kovács Anna hozzászólásából, és vágd ki 9:16-ban felirattal. Expected: `OK`; mondat elején kezdődik, mondat végén ér véget.

- [ ] **Step 7: Borító- és zárókép-próba**

Készíts két próbaképet (`ffmpeg -f lavfi -i color=c=navy:s=1920x1080 -frames:v 1 borito.png`), és próbáld ki egy rövid klipen az `allokep`, `rausztatva`, `mindketto` módot. Expected: `OK`; a `mindketto` fájlnak van beágyazott előnézeti képe (Windows Intézőben a fájl ikonja a borító).

- [ ] **Step 8: Eredmények rögzítése és commit**

A talált hibákat javítsd (mindegyikhez egységteszt), a README „Állapot” részét igazítsd a valós eredményhez.

```bash
git add -A
git commit -m "Éles próba Windowson: javítások és állapot

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Önellenőrzés (a terv írójától)

**Spec-lefedettség:**

| Spec-követelmény | Task |
|---|---|
| több szakasz, áttűnés | 3, 7, 10 |
| borító/zárókép négy móddal | 4, 7, 10 |
| égetett felirat javításokkal | 6, 10 |
| névkiírás | 6, 10 |
| 9:16 kivágás, 1:1/9:16 elmosott | 7, 10 |
| személyprofil | 4, 10, 11 |
| kötegelt kérés | 10 (több klip), 11 (SKILL.md), 12 |
| legütősebb rész | 11 (SKILL.md), 12 |
| −16 LUFS, csúcs | 7, 8, 10 |
| fordulólista | 5, 11 |
| gyorsítótár | 9, 10, 11 |
| ellenőrző képek | 10 |
| env.sh javítás | 2 |
| hibakezelés (vágólista, YouTube, csonka, ffmpeg, félkész fájl) | 4, 9, 10 |
| tesztek internet nélkül | 1–10 |
| éles próba | 12 |
| kisebb forrás → kisebb kimenet | 7 (`kimenetMeret`), 10 |

**Típusok:** `tervKeszit` → `Klip` (Task 4) mezőit használja az `idovonal` (3), a `feliratok`/`assKeszit` (6), a `grafKeszit` (7) és a `klip.mjs` (10); a formátum `{arany, w, h, utotag, mod, kozep}` mindenhol azonos; a `mert` a loudnorm JSON (stringek) a 7. és 10. taskban.
