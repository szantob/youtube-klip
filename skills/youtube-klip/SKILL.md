---
name: youtube-klip
description: Részlet kivágása YouTube-videóból MP4-be, például egy felszólaló hozzászólása egy fórum- vagy ülésfelvételből. Akkor használd, ha a felhasználó YouTube-linket ad, és egy részletet, hozzászólást, beszédet vagy idézetet kér kivágni, letölteni vagy „klipet” kér belőle, időpont, név vagy elhangzott mondat alapján. A szükséges programokat (yt-dlp, ffmpeg, deno) is ez a skill telepíti macOS-en és Windowson.
---

# youtube-klip

A felhasználó laikus. Csak a linket adja meg, és hogy mi kell (időpont, név vagy idézet). **Minden mást te futtatsz, a telepítést is.** Közérthetően, magyarul beszélj vele: ne parancsokat magyarázz, hanem azt, amit lát (kezdet, vég, első és utolsó mondat, hossz).

## 0. Minden parancs eleje

A Bash-hívások között a változók nem maradnak meg. **Minden** parancsot így kezdj (a `<SKILL>` helyére a skill mappáját írd, amit betöltéskor a „Base directory for this skill” sorban kapsz):

```bash
source "<SKILL>/scripts/env.sh"
```

Ez beállítja a `PATH`-t és ezeket: `OUT` (kész klipek), `WORK` (munkamappa = `$OUT/munka`), `YK_SCRIPTS`, `YK_OS` (`mac` | `windows`). Ha programot hiányol („HIÁNYZIK: …”), előbb telepíts.

## Telepítés (első használatkor, vagy ha az env.sh hiányt jelez)

Szólj a felhasználónak egy mondatban, hogy telepítesz, és hogy ez pár percig tart.

**macOS** – nem kér jelszót:
```bash
bash "<SKILL>/scripts/telepit-mac.sh"
```
Ha van Homebrew, `brew install`-lal dolgozik, ha nincs, a `~/.youtube-klip/bin` mappába tölt le. **A Homebrew-t ne telepítsd** és `sudo`-t ne használj: jelszót kérne, amit nem tudsz beírni.

**Windows:**
```bash
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<SKILL>/scripts/telepit-windows.ps1"
```
(PowerShell eszközből ugyanez `-File` után a skill útvonalával.) A winget a futó shell PATH-ját nem frissíti; ezt az env.sh oldja meg, újraindítás nem kell.

A telepítő a végén `KÉSZ`-t ír. `--ellenoriz` / `-Ellenoriz` kapcsolóval csak az állapotot mutatja, `--frissit` / `-Frissit` kapcsolóval a yt-dlp-t is frissíti.

## 1. Felirat letöltése (videó nélkül)

```bash
source "<SKILL>/scripts/env.sh"
yt-dlp --no-playlist --skip-download --no-simulate --print "%(title)s | %(duration_string)s" \
  --write-auto-subs --sub-langs "hu.*" --sub-format vtt -P "$WORK" -o felvetel "URL"
ls "$WORK"
```

- Ha van `felvetel.hu-orig.vtt`, azt használd, különben a `felvetel.hu.vtt`-t.
- A videó hosszából dől el, hogy a felhasználó „2:55”-je perc:mp vagy óra:perc. Egy 3 órás felvételnél a „2:55” szinte biztosan 2 óra 55 perc; ha nem egyértelmű, kérdezz rá.
- Ha nincs magyar felirat: mondd meg a felhasználónak, és kérj pontos időpontot (ilyenkor a 3. lépés csak a megadott időkre épül).

## 2. Átirat

```bash
source "<SKILL>/scripts/env.sh"
deno run --allow-read --allow-write "$YK_SCRIPTS/vtt-atirat.mjs" "$WORK/felvetel.hu-orig.vtt"
```

Két fájlt ír a felirat mellé: `.sorok.txt` (feliratsoronként) és `.szavak.txt` (szavanként), mindkettő `hh:mm:ss.fff  szöveg` formában.

- **Ne olvasd be az egészet.** Grep-pel keress időre (`^02:5[6-9]`) vagy névre, és csak a releváns ablakot olvasd.
- A `>>` beszélőváltást jelez.
- A felirat a neveket elírja („Kovács” → „Kovát”), ezért névre töredékkel vagy kisbetűsen, több változatban keress, és figyeld a „megadom a szót …”, „köszönöm” típusú átvezetéseket.

## 3. Vágópontok

A `.szavak.txt`-ből:

- **kezdet** = a felszólaló első szava − 0,25 mp, de legalább 0,5 mp-cel az előző beszélő utolsó szava után;
- **vég** = az utolsó szava + kb. 1 mp, de legalább 0,1 mp-cel a következő beszélő első szava előtt;
- **taps nélkül.**

A felirat ±1–2 mp pontos. **Vágás előtt mutasd meg a felhasználónak:** a kezdetet, a véget, az első és az utolsó mondatot és a hosszt, és várd meg, hogy rábólintson. Ha a kért időszakban más is beszél (levezető, válasz), kérdezd meg, kell-e az is.

Példa (3 órás lakossági fórum, „Kovács Anna hozzászólása”): előző beszélő „van.” 02:57:10.908, „Kovács” 02:57:11.648 → kezdet **2:57:11.4**; „szót.” 02:58:11.710, a következő beszélő „Mindenképpen” 02:58:11.950 → itt a következő beszélő miatt nem lehet +1 mp; a szabály 2:58:11.85-öt adna, a kézi próbán **2:58:12.0** vált be (a felirat szóidői a szó elejét jelölik, és ±1–2 mp pontosak). Ha a levezető rövid válasza is kell: „hozzászólást.” 02:58:14.030, taps 02:58:16.272 → vég **2:58:15.5**.

## 4. Csak a szakasz letöltése (H.264/AAC MP4)

A fájlnév a felszólaló neve legyen, pl. `Kovacs_Anna`. `/ \ : * ? " < > |` ne legyen benne.

```bash
source "<SKILL>/scripts/env.sh"
yt-dlp --no-playlist -f "bv*+ba/b" -S "res:1080,vcodec:h264,acodec:aac" --merge-output-format mp4 \
  --download-sections "*2:57:11.4-2:58:12.0" --force-keyframes-at-cuts --force-overwrites \
  --downloader-args "ffmpeg_i:-reconnect 1 -reconnect_streamed 1 -reconnect_on_network_error 1 -reconnect_delay_max 5" \
  -P "$OUT" -o "Kovacs_Anna.%(ext)s" "URL"
```

A `--downloader-args` nem elhagyható: a YouTube szakaszletöltés közben gyakran bontja a kapcsolatot („IO error: Error number -10054”, „partial file”). Újracsatlakozás nélkül ilyenkor a hangsáv csonka marad, a klip vége néma, a teljes hossz viszont jó. Ez a próbán háromból kétszer előfordult.

**Ellenőrzés:** sávonként nézd meg a hosszt. A videó- és a hangsáv is legyen a vártnál (vég − kezdet) legfeljebb ±0,5 mp-cel eltérő:

```bash
source "<SKILL>/scripts/env.sh"
ffprobe -v error -show_entries stream=codec_type,codec_name,duration -of csv=p=0 "$OUT/Kovacs_Anna.mp4"
```

Jó eredmény: `h264,video,60.6` és `aac,audio,60.6`. Ha nincs `audio` sor, vagy a hang rövidebb, egyszer próbáld újra. Ha akkor sem jó, vagy a letöltés hibával áll le, menj az 5. lépésre.

## 5. Tartalék út: teljes letöltés, helyi vágás

```bash
source "<SKILL>/scripts/env.sh"
yt-dlp --no-playlist -f "bv*+ba/b" -S "res:1080,vcodec:h264,acodec:aac" --merge-output-format mp4 \
  -P "$WORK" -o "teljes.%(ext)s" "URL"
ffmpeg -y -ss 2:57:11.4 -to 2:58:12.0 -i "$WORK/teljes.mp4" -c:v libx264 -crf 18 -preset veryfast \
  -c:a aac -b:a 192k -movflags +faststart "$OUT/Kovacs_Anna.mp4"
```

A `teljes.mp4`-et **soha ne írd felül** és ne módosítsd: minden új vágás belőle készül. Utána ugyanúgy ellenőrizd `ffprobe`-bal mindkét sáv hosszát. Hosszú videónál a teljes letöltés sokáig tart: futtasd háttérben, és szólj a felhasználónak.

## 6. Finomítás

| A felhasználó mondja | Teendő |
|---|---|
| „hallatszik még a másik” | kezdet +0,3 mp |
| „lemaradt az első szó” | kezdet −0,3 mp |
| „a válasz is kell” | vég a következő rész végére (taps előtt) |
| „halkuljon el a végén” | elhalkítás, lásd lent |

Újravágásnál ugyanazzal a névvel dolgozz (`--force-overwrites`, illetve `ffmpeg -y`), hogy ne gyűljenek a változatok.

Elhalkítás az utolsó 0,5 mp-ben (`D` = a klip hossza mp-ben, az ffprobe adja), új fájlba, majd átnevezve:

```bash
source "<SKILL>/scripts/env.sh"
D=61.0; F=$(awk -v d="$D" 'BEGIN { print d - 0.5 }')
ffmpeg -y -i "$OUT/Kovacs_Anna.mp4" -vf "fade=t=out:st=$F:d=0.5" -af "afade=t=out:st=$F:d=0.5" \
  -c:v libx264 -crf 18 -preset veryfast -c:a aac -b:a 192k -movflags +faststart "$WORK/fade.mp4" \
  && mv -f "$WORK/fade.mp4" "$OUT/Kovacs_Anna.mp4"
```

## 7. Átadás

Nyisd meg a mappát, és mondd meg a fájl nevét és hosszát:

```bash
source "<SKILL>/scripts/env.sh"
if [ "$YK_OS" = mac ]; then open "$OUT"; else explorer.exe "$(cygpath -w "$OUT")" || true; fi
```

(Az `explorer.exe` sikeres megnyitásnál is 1-es kóddal lép ki, ez nem hiba.)

Végül **kérdezd meg**, törölheted-e a munkamappát (felirat, átirat, esetleg a teljes videó). Csak igen válasz után:

```bash
source "<SKILL>/scripts/env.sh"
case "$WORK" in */Kivagasok/munka) rm -rf "$WORK" ;; esac
```

## Hibák

| Tünet | Teendő |
|---|---|
| `No supported JavaScript runtime` | Hiányzik a deno, vagy nincs betöltve az env.sh → telepítő. |
| `HTTP Error 403`, `Requested format is not available`, `nsig`/`challenge` hiba | Előbb frissíts: Mac `bash "<SKILL>/scripts/telepit-mac.sh" --frissit`, Windows `… telepit-windows.ps1 -Frissit`. Ha a figyelmeztetés a „challenge solver” hiányát említi, add hozzá: `--remote-components ejs:github`. |
| `Sign in to confirm you're not a bot` | Várj pár percet, próbáld újra. Ha marad: kérdezd meg a felhasználót, használhatod-e a böngészője sütijeit (`--cookies-from-browser firefox` / `chrome` / `edge`). Macen a Chrome ilyenkor jelszót kérhet egy ablakban: ezt a felhasználónak kell jóváhagynia. |
| `Permission denied` íráskor | Mindig legyen `-P "$OUT"` vagy `-P "$WORK"` (rendszergazdai PowerShellből a System32-be írna). |
| A klip vége néma (a hangsáv rövidebb a videónál) | Kimaradt a `--downloader-args … -reconnect …` rész, vagy az újracsatlakozás sem segített → újra, aztán tartalék út. |
| Windows: `Lakoss�gi f�rum` a kiírt címben | Nincs betöltve az env.sh (Windowson az adja a `--encoding utf-8`-at). |
| A klip eleje fekete vagy kimerevedik | Tartalék út (5. lépés): ott pontos, újrakódolt vágás készül. |
| macOS: „nem nyitható meg, mert a fejlesztő nem ellenőrizhető” | `xattr -dr com.apple.quarantine ~/.youtube-klip/bin`, majd újra. |
