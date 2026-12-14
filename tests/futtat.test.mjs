import assert from 'node:assert/strict';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

const DENO = Deno.execPath();

Deno.test('futtat: a csendMp nélküli hívás változatlan', () => {
  const r = futtat(DENO, ['eval', 'console.log("szia"); console.error("hiba"); Deno.exit(3)']);
  assert.equal(r.kod, 3);
  assert.equal(r.ki.trim(), 'szia');
  assert.equal(r.hiba.trim(), 'hiba');
  assert.ok(!r.csend);
});

Deno.test('futtat: a hosszan némán futó programot a csendMp után leállítja', () => {
  const indul = Date.now();
  const r = futtat(DENO, ['eval', 'console.log("indul"); await new Promise((r) => setTimeout(r, 60000));'], { csendMp: 1.5 });
  const eltelt = (Date.now() - indul) / 1000;
  assert.ok(eltelt < 20, `túl sokáig futott: ${eltelt} mp`);
  assert.notEqual(r.kod, 0);
  assert.equal(r.csend, true);
  assert.match(r.ki, /indul/);
  assert.match(r.hiba, /nem írt semmit/);
});

Deno.test('futtat: a folyamatosan író programot a csendMp nem állítja le', () => {
  const kod = 'for (let i = 0; i < 8; i++) { console.error("halad " + i); await new Promise((r) => setTimeout(r, 400)); } console.log("kész");';
  const r = futtat(DENO, ['eval', kod], { csendMp: 1.5 });
  assert.equal(r.kod, 0, r.hiba);
  assert.ok(!r.csend);
  assert.equal(r.ki.trim(), 'kész');
  assert.match(r.hiba, /halad 7/);
});

Deno.test('futtat: csendMp mellett is jelzi, ha a program nem indítható', () => {
  assert.throws(() => futtat('nincs-ilyen-program-xyz', [], { csendMp: 2 }), /Nem indítható/);
});

// Az ffmpeg elakadt bemenetnél is ír ~0,5 mp-enként állássort, de a time= és a size= nem változik.
const allo = (ido) => `frame=   25 fps=0.0 q=-1.0 size=     256KiB time=${ido} bitrate= 838.9kbits/s speed=0x elapsed=0:00:0" + i + ".00    \\r`;

Deno.test('futtat: az ffmpeg változatlan állássorait nem tekinti haladásnak (elakadt letöltés)', () => {
  const kod = 'for (let i = 0; i < 125; i++) { Deno.stderr.writeSync(new TextEncoder().encode("' + allo('00:00:01.00') + '")); await new Promise((r) => setTimeout(r, 200)); }';
  const indul = Date.now();
  const r = futtat(DENO, ['eval', kod], { csendMp: 1.5 });
  const eltelt = (Date.now() - indul) / 1000;
  assert.ok(eltelt < 5, `túl sokáig futott: ${eltelt} mp`);
  assert.equal(r.csend, true);
  assert.notEqual(r.kod, 0);
});

Deno.test('futtat: a haladó ffmpeg-állássorokat (változó time=) haladásnak tekinti', () => {
  const kod = 'for (let i = 0; i < 16; i++) { const t = "00:00:" + String(i).padStart(2, "0") + ".00"; ' +
    'Deno.stderr.writeSync(new TextEncoder().encode("frame=" + i + " fps=0.0 q=-1.0 size=     256KiB time=" + t + " bitrate=1kbits/s speed=1x elapsed=0:00:0" + i + ".00    \\r")); ' +
    'await new Promise((r) => setTimeout(r, 200)); } console.log("kész");';
  const r = futtat(DENO, ['eval', kod], { csendMp: 1.5 });
  assert.equal(r.kod, 0, r.hiba);
  assert.ok(!r.csend);
  assert.equal(r.ki.trim(), 'kész');
});

Deno.test('futtat: a maxMp-nél tovább futó programot akkor is leállítja, ha folyamatosan ír', () => {
  const kod = 'for (let i = 0; i < 125; i++) { console.error("halad " + i); await new Promise((r) => setTimeout(r, 200)); }';
  const indul = Date.now();
  const r = futtat(DENO, ['eval', kod], { csendMp: 5, maxMp: 2 });
  const eltelt = (Date.now() - indul) / 1000;
  assert.ok(eltelt < 20, `túl sokáig futott: ${eltelt} mp`);
  assert.notEqual(r.kod, 0);
  assert.equal(r.tullepes, true);
  assert.ok(!r.csend);
  assert.match(r.hiba, /2 mp alatt nem végzett/);
  assert.doesNotMatch(r.hiba, /CSENDOR/);
});

// Él-e még a folyamat? Unixon a 0-s jel dob, ha nincs ilyen; Windowson a tasklist nem listázza.
function el(pid) {
  if (Deno.build.os === 'windows') {
    const r = new Deno.Command('tasklist', { args: ['/FI', `PID eq ${pid}`, '/NH'], stdout: 'piped', stderr: 'null' }).outputSync();
    return new RegExp(`\\b${pid}\\b`).test(new TextDecoder().decode(r.stdout));
  }
  try {
    Deno.kill(pid, 'SIGCONT');
    return true;
  } catch {
    return false;
  }
}

Deno.test('futtat: a csendőr az unokafolyamatot is leállítja (teljes folyamatfa)', async () => {
  const kod = 'import { spawn } from "node:child_process"; ' +
    'const u = spawn(Deno.execPath(), ["eval", "setTimeout(() => {}, 60000)"], { stdio: "ignore" }); ' +
    'console.log("UNOKA " + u.pid); await new Promise((r) => setTimeout(r, 60000));';
  const indul = Date.now();
  const r = futtat(DENO, ['eval', kod], { csendMp: 1.5 });
  const eltelt = (Date.now() - indul) / 1000;
  const pid = Number(r.ki.match(/UNOKA (\d+)/)?.[1]);
  try {
    assert.ok(pid > 0, `nincs unoka-pid: ${r.ki}`);
    assert.equal(r.csend, true);
    assert.ok(eltelt < 4.5, `túl sokáig futott: ${eltelt} mp (az unoka nyitva tartotta?)`);
    let elo = el(pid);
    for (let i = 0; elo && i < 10; i++) {
      await new Promise((res) => setTimeout(res, 100));
      elo = el(pid);
    }
    assert.ok(!elo, `az unoka (${pid}) életben maradt`);
  } finally {
    if (pid > 0 && el(pid)) {
      try {
        Deno.kill(pid, 'SIGKILL');
      } catch { /* már kilépett */ }
    }
  }
});
