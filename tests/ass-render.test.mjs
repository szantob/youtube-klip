// Őrteszt: a beégetett felirat és névkiírás tényleg megjelenik a képen. Ha a libass nem talál
// betűtípust (macOS-en a fő kockázat: Helvetica), az ffmpeg hibát sem ad, csak üres marad a kép.
// Fekete képre égetünk fehér szöveget, és a legnagyobb fénysűrűséget (YMAX) mérjük; üres ASS-sel
// alacsonynak kell lennie, ez bizonyítja, hogy a mérés a szöveget látja.

import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { assKeszit, alapBetu } from '../skills/youtube-klip/scripts/lib/felirat.mjs';
import { ffmpegAssVan } from '../skills/youtube-klip/scripts/lib/ellenorzes.mjs';
import { futtat } from '../skills/youtube-klip/scripts/lib/futtat.mjs';

const TV = { elotag: 0, torzs: 2, teljes: 2, utotag: 0, szakaszok: [] };
const FORMATUM = { w: 640, h: 360, arany: '16:9' };
const ass = (cuek, nevkiiras) => assKeszit({ cuek, nevkiiras, tv: TV, formatum: FORMATUM, betu: alapBetu() });

// a t. másodperc képkockájának YMAX-a az ASS beégetése után (cwd = dir, az ass szűrő puszta fájlnevet kap)
function ymax(dir, tartalom, t) {
  writeFileSync(path.join(dir, 'a.ass'), tartalom, 'utf8');
  const r = futtat('ffmpeg', ['-hide_banner', '-nostats', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=2:r=10',
    '-vf', `ass=a.ass,trim=start=${t},signalstats,metadata=print:key=lavfi.signalstats.YMAX`, '-frames:v', '1', '-f', 'null', '-'], { cwd: dir });
  assert.equal(r.kod, 0, r.hiba);
  const m = r.hiba.match(/lavfi\.signalstats\.YMAX=(\d+)/);
  assert.ok(m, `nincs YMAX a kimenetben:\n${r.hiba}`);
  return Number(m[1]);
}

Deno.test({
  name: 'ASS-beégetés: a felirat és a névkiírás látszik a képen',
  ignore: !ffmpegAssVan(),
  fn: () => {
    const dir = Deno.makeTempDirSync({ prefix: 'yk-ass-' });
    try {
      const ures = ymax(dir, ass([], null), 0.5);
      assert.ok(ures < 50, `üres ASS-nél a kép fekete kell legyen (YMAX ${ures})`);
      const felirat = ymax(dir, ass([{ kezd: 0, veg: 2, sorok: ['Árvíztűrő tükörfúrógép'] }], null), 0.5);
      assert.ok(felirat > 200, `a felirat nem látszik (YMAX ${felirat}); van betűtípus a(z) ${alapBetu()} helyett?`);
      // a névkiírás 0,3 mp alatt úszik be, ezért 1 mp-nél mérünk
      const nev = ymax(dir, ass([], { nev: 'Teszt Elek', titulus: 'próbabábu', tol: 0, hossz: 2 }), 1);
      assert.ok(nev > 200, `a névkiírás nem látszik (YMAX ${nev}); van betűtípus a(z) ${alapBetu()} helyett?`);
    } finally {
      Deno.removeSync(dir, { recursive: true });
    }
  },
});
