// Szakaszok letöltése: yt-dlp szakaszletöltés újracsatlakozással; csonka eredménynél egy újrapróba,
// aztán tartalék út (teljes letöltés + helyi vágás). Helyi forrásnál helyi vágás. A jó szakaszt újrahasznosítja,
// és a kért tartományt egy bővebb korábbi szakaszból vagy a teljes letöltésből vágja, ha az már megvan.

import path from 'node:path';
import process from 'node:process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { futtat } from './futtat.mjs';
import { savHosszak, itel } from './ellenorzes.mjs';
import { formatIdo } from './ido.mjs';

const RECONNECT = 'ffmpeg_i:-reconnect 1 -reconnect_streamed 1 -reconnect_on_network_error 1 -reconnect_delay_max 5';
// A spawnSync-ből hívott yt-dlp megkerüli az env.sh függvényét, ezért az --encoding utf-8 itt is kell
// (Windowson csőbe írva különben a konzol kódlapját használná, és elrontaná az ékezeteket).
const YT_ALAP = ['--no-playlist', '--newline', '--encoding', 'utf-8'];
// A '/b' egyfájlos tartalék .webm-et is adhat: a --remux-video mp4 miatt a fájl mindig <név>.mp4.
const FORMATUM = ['-f', 'bv*+ba/b', '-S', 'res:1080,vcodec:h264,acodec:aac', '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
// Szakaszletöltésnél a YouTube DASH-formátumai (pl. 137+140) az ffmpeg-gel gyakran végtelenül állnak;
// az azonos felbontású és kódolású HLS (m3u8, pl. 270+234) megbízható. Ha nincs HLS, a sorrend a többire esik.
const SZAKASZ_FORMATUM = ['-f', 'bv*+ba/b', '-S', 'res:1080,vcodec:h264,proto:m3u8,acodec:aac', '--merge-output-format', 'mp4', '--remux-video', 'mp4'];
// Csendfigyelő: ha a yt-dlp ennyi másodpercig semmit sem ír, leállítjuk (YK_CSEND_MP felülírja).
// A teljes letöltésnél az összefűzés hosszan néma lehet, ezért ott bővebb a keret.
const csendMp = (alap) => Number(process.env.YK_CSEND_MP) > 0 ? Number(process.env.YK_CSEND_MP) : alap;
const SZAKASZ_CSEND = 120, TELJES_CSEND = 600;
// Teljes időkorlát (a csendfigyelőn felül, végső biztosíték): szakasznál legalább 10 perc, hosszú szakasznál
// a hossz 20-szorosa; a teljes letöltésnél 4 óra.
const szakaszMaxMp = (hossz) => Math.max(600, Math.ceil(20 * hossz));
const TELJES_MAX = 4 * 3600;
const utolsoSorok = (s, n = 3) => s.trim().split(/\r?\n/).slice(-n).join(' | ');

// A külső programokat ezen át indítja; a tesztek a yt-dlp helyére csonkot tehetnek.
export const folyamat = { futtat };

export function youtubeHiba(stderr) {
  if (/Sign in to confirm/i.test(stderr)) {
    return 'A YouTube robotellenőrzést kér. Várj pár percet, és próbáld újra; ha marad, kérdezd meg a felhasználót, használhatók-e a böngésző sütijei (--cookies-from-browser).';
  }
  if (/HTTP Error 403|nsig|challenge|Requested format is not available/i.test(stderr)) {
    return 'A YouTube elutasította a letöltést. Frissítsd a yt-dlp-t (telepítő --frissit / -Frissit), majd próbáld újra.';
  }
  return null;
}

// Csak sikertelen futás stderr-jét sorolja be, és a WARNING-sorokat kihagyja: a yt-dlp gyakran ír
// nsig/challenge figyelmeztetést, majd hibátlanul letölt (0-s kilépés); ez nem hiba.
function ytHiba(r) {
  if (r.kod === 0) return null;
  return youtubeHiba(r.hiba.split('\n').filter((sor) => !/^\s*WARNING:/.test(sor)).join('\n'));
}

export function szakaszFajl(munkaDir, tol, ig) {
  return path.join(munkaDir, 'szakaszok', `${tol.toFixed(3)}-${ig.toFixed(3)}.mp4`);
}

const jo = (fajl, hossz) => existsSync(fajl) && itel(savHosszak(fajl), hossz).length === 0;

// Milyen sávok vannak a forrásban (a hosszuktól függetlenül: mkv/webm-nél a sávoknak nincs saját hossza).
function forrasSavok(fajl) {
  const r = folyamat.futtat('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type:stream_disposition=attached_pic', '-of', 'json', fajl]);
  if (r.kod !== 0) return null;
  try {
    const s = (JSON.parse(r.ki).streams ?? []).filter((x) => !x.disposition?.attached_pic);
    return { video: s.some((x) => x.codec_type === 'video'), audio: s.some((x) => x.codec_type === 'audio') };
  } catch {
    return null;
  }
}

// Újrakódolással vág, így képkockapontos. Az eltol csak a hibaüzenetben kiírt időt tolja: gyorsítótárbeli
// szakaszból vágva a tol/ig a szakaszfájlon belüli idő, a felhasználó viszont a forrásbelit ismeri.
function helyiVagas(forrasFajl, tol, ig, cel, eltol = 0) {
  const tmp = cel.replace(/\.mp4$/, '.tmp.mp4');
  const ido = `${formatIdo(tol + eltol)}–${formatIdo(ig + eltol)}`;
  const r = folyamat.futtat('ffmpeg', ['-hide_banner', '-nostats', '-v', 'error', '-y', '-ss', String(tol), '-t', String(ig - tol), '-i', forrasFajl,
    '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp]);
  if (r.kod !== 0) {
    rmSync(tmp, { force: true });
    throw new Error(`A helyi vágás sikertelen (${ido}): ${utolsoSorok(r.hiba)}`);
  }
  const h = itel(savHosszak(tmp), ig - tol);
  if (h.length) {
    rmSync(tmp, { force: true });
    // Ha magából a forrásból hiányzik a kép- vagy a hangsáv, az időkód módosítása nem segít: ezt mondjuk meg.
    const f = forrasSavok(forrasFajl);
    const hiany = f ? [!f.video && 'a forrásban nincs képsáv', !f.audio && 'a forrásban nincs hangsáv'].filter(Boolean) : [];
    if (hiany.length) throw new Error(`A forrásból nem vágható klip (${ido}): ${hiany.join('; ')}. Kép- és hangsávos felvétel kell.`);
    throw new Error(`A szakasz rövidebb a vártnál (${ido}): a forrás vége előtt kell lennie (${h.join('; ')}).`);
  }
  renameSync(tmp, cel);
}

function ytSzakasz(url, tol, ig, cel, naplo) {
  const mp = csendMp(SZAKASZ_CSEND), maxMp = szakaszMaxMp(ig - tol);
  const r = folyamat.futtat('yt-dlp', [...YT_ALAP, ...SZAKASZ_FORMATUM,
    '--download-sections', `*${formatIdo(tol)}-${formatIdo(ig)}`, '--force-keyframes-at-cuts', '--force-overwrites',
    '--downloader-args', RECONNECT, '-P', path.dirname(cel), '-o', `${path.basename(cel, '.mp4')}.%(ext)s`, url], { csendMp: mp, maxMp });
  if (r.csend) {
    naplo(`A yt-dlp ${mp} mp óta nem adott jelet (a letöltés elakadt); leállítottam.`);
    return false;
  }
  if (r.tullepes) {
    naplo(`A yt-dlp ${maxMp} mp alatt nem végzett a szakasszal (a letöltés elakadt); leállítottam.`);
    return false;
  }
  const yh = ytHiba(r);
  if (yh) throw new Error(yh);
  if (r.kod !== 0) naplo(`A yt-dlp hibával állt le (${r.kod}): ${utolsoSorok(r.hiba)}`);
  return r.kod === 0;
}

function ytTeljes(url, munkaDir) {
  const cel = path.join(munkaDir, 'teljes.mp4');
  if (existsSync(cel)) return cel;
  const mp = csendMp(TELJES_CSEND);
  const r = folyamat.futtat('yt-dlp', [...YT_ALAP, ...FORMATUM, '-P', munkaDir, '-o', 'teljes.%(ext)s', url], { csendMp: mp, maxMp: TELJES_MAX });
  if (r.csend) throw new Error(`A teljes letöltés elakadt: a yt-dlp ${mp} mp óta nem adott jelet, leállítottam. Próbáld újra később.`);
  if (r.tullepes) throw new Error(`A teljes letöltés elakadt: a yt-dlp ${TELJES_MAX / 3600} óra alatt sem végzett, leállítottam. Próbáld újra később.`);
  const yh = ytHiba(r);
  if (yh) throw new Error(yh);
  if (r.kod !== 0 || !existsSync(cel)) throw new Error(`A teljes letöltés sikertelen: ${utolsoSorok(r.hiba)}`);
  return cel;
}

// A szakaszfájl neve csak a tol/ig-ből áll, a munkamappa pedig a terv id-jéből (helyi forrásnál a fájlnévből),
// így két azonos nevű helyi fájl, vagy a helyben lecserélt fájl, ugyanazt a mappát kapja. Ezért a szakaszok/
// mellé feljegyezzük a forrás azonosítóját; ha más helyi forrás jön, a régi szakaszokat (és a teljes letöltést) töröljük.
// A kesz/kiadott.json is ezt jegyzi fel (lásd kiadas.mjs).
export function forrasAzonosito(forras) {
  if (forras.tipus !== 'helyi') return { tipus: forras.tipus, id: forras.id ?? forras.ertek };
  try {
    const st = statSync(forras.ertek);
    return { tipus: 'helyi', ertek: forras.ertek, meret: st.size, modositva: st.mtimeMs };
  } catch {
    return { tipus: 'helyi', ertek: forras.ertek };
  }
}

function gyorsitotarForras(forras, munkaDir, naplo) {
  const dir = path.join(munkaDir, 'szakaszok');
  const jel = path.join(dir, 'forras.json');
  const most = JSON.stringify(forrasAzonosito(forras));
  let regi = null;
  try {
    regi = readFileSync(jel, 'utf8');
  } catch { /* még nincs feljegyzés */ }
  if (regi === most) return;
  // Feljegyzés nélküli (régebbi) munkamappa, vagy nem helyi forrás (a mappa neve a videó azonosítója,
  // tehát nem keveredhet): a meglévő szakaszokat és a teljes letöltést megtartjuk, csak feljegyzünk.
  if (regi === null || forras.tipus !== 'helyi') {
    writeFileSync(jel, most, 'utf8');
    return;
  }
  const regiek = readdirSync(dir).filter((n) => n !== 'forras.json');
  if (regiek.length || existsSync(path.join(munkaDir, 'teljes.mp4'))) {
    naplo('A munkamappában korábbi, más forrásból (vagy azóta módosult fájlból) készült szakaszok vannak; ezeket törlöm, és újra elkészítem.');
    for (const n of regiek) rmSync(path.join(dir, n), { recursive: true, force: true });
    rmSync(path.join(munkaDir, 'teljes.mp4'), { force: true });
  }
  writeFileSync(jel, most, 'utf8');
}

// A finomítás (tol/ig ±0,3 mp) új szakasznevet ad; ha a kért tartomány már megvan egy korábbi szakaszban vagy
// a teljes letöltésben, abból vágunk (újrakódolással, képkockapontosan), nem töltünk le újra. A legrövidebb
// fedő szakasz az első; a teljes.mp4 csak utána. Ha a helyi vágás mégsem sikerül, letöltünk.
const SZAKASZ_NEV = /^(\d+\.\d{3})-(\d+\.\d{3})\.mp4$/;
function gyorsitotarbol(munkaDir, tol, ig, cel, naplo) {
  const dir = path.join(munkaDir, 'szakaszok');
  const jeloltek = readdirSync(dir).flatMap((n) => {
    const m = n.match(SZAKASZ_NEV);
    if (!m) return [];
    const a = Number(m[1]), b = Number(m[2]), f = path.join(dir, n);
    return a <= tol + 1e-6 && b >= ig - 1e-6 && f !== cel ? [{ a, b, f }] : [];
  }).sort((x, y) => (x.b - x.a) - (y.b - y.a));
  const proba = (uzenet, ...vagas) => {
    naplo(uzenet);
    try {
      helyiVagas(...vagas);
      return true;
    } catch (e) {
      naplo(`Ez nem sikerült (${e.message}); letöltöm.`);
      return false;
    }
  };
  for (const { a, b, f } of jeloltek) {
    if (!jo(f, b - a)) continue;
    if (proba(`Szakasz a gyorsítótárból (${formatIdo(a)}–${formatIdo(b)})`, f, tol - a, ig - a, cel, a)) return true;
  }
  const teljes = path.join(munkaDir, 'teljes.mp4');
  return existsSync(teljes) && proba('Szakasz a teljes letöltésből', teljes, tol, ig, cel);
}

export function szakaszLetolt(forras, tol, ig, munkaDir, naplo = () => {}) {
  mkdirSync(path.join(munkaDir, 'szakaszok'), { recursive: true });
  gyorsitotarForras(forras, munkaDir, naplo);
  const cel = szakaszFajl(munkaDir, tol, ig);
  if (jo(cel, ig - tol)) return cel;
  if (forras.tipus === 'helyi') {
    helyiVagas(forras.ertek, tol, ig, cel);
    return cel;
  }
  if (gyorsitotarbol(munkaDir, tol, ig, cel, naplo)) return cel;
  for (let probal = 1; probal <= 2; probal++) {
    naplo(`Szakasz letöltése (${probal}. próba): ${formatIdo(tol)}–${formatIdo(ig)}`);
    if (ytSzakasz(forras.ertek, tol, ig, cel, naplo) && jo(cel, ig - tol)) return cel;
  }
  naplo('A szakaszletöltés csonka maradt; tartalék út: teljes letöltés és helyi vágás (ez hosszabb ideig tart).');
  rmSync(cel, { force: true });
  helyiVagas(ytTeljes(forras.ertek, munkaDir), tol, ig, cel);
  return cel;
}
