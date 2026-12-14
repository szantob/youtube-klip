# youtube-klip – Claude Code skill

YouTube-felvételből szabad szöveges kérésre kész videót vág: például egy felszólaló hozzászólását egy fórumból, borítóval, záróképpel, égetett felirattal, névkiírással, fekvő, álló (Reels/Shorts) vagy négyzetes változatban, egyszerre akár több klipet. Claude letölti a feliratot, megkeresi a részt, megmutatja a vágópontokat és egy mintaképet, és jóváhagyás után összeállítja a klipeket. Minden klip −16 LUFS hangerőre kerül. **A szükséges programokat is Claude telepíti** az első használatkor.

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

Claude vágás előtt megmutatja a kezdetet, a véget, az első és utolsó mondatot, a hosszt és a kiegészítőket, álló változatnál és feliratnál egy mintaképet is; feliratnál a felirat szövegét is jóváhagyásra mutatja (az automatikus felirat a neveket gyakran félrehallja). Utána lehet finomítani: „lemaradt az első szó”, „a válasz is kell”, „vedd ki a közbeszólást”. A végén megnyitja a mappát, és rákérdez, törölheti-e a munkafájlokat.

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

- **macOS:** az ffmpeg/ffprobe (ffmpeg.martin-riedl.de) és a deno (GitHub) a `~/.youtube-klip/bin` mappába kerül, közvetlenül a kiadóktól, ha hiányzik (az ffmpeg akkor is, ha a meglévő nem tud feliratot égetni: a Homebrew ffmpeg-jében nincs libass). A meglévő, feliratképes ffmpeg-et és a meglévő deno-t megtartja. A yt-dlp Homebrew-val jön, ha az fent van (Apple Silicon, macOS 15+), különben szintén a GitHubról. A Homebrew-t szándékosan nem telepíti, mert az rendszergazdai jelszót kér.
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

- **Windows 11-en végigpróbálva** (2026. 12. 14.) egy 3 órás fórumfelvételen: telepítés, felirat, átirat és fordulólista (7 mp), szakaszletöltés, két szakasz áttűnéssel, borító és zárókép (`allokep`, `rausztatva`, `mindketto` beágyazott előnézeti képpel), égetett felirat, névkiírás, 9:16 kivágás az előnézeti képek alapján igazított `kozep`-pel, a legütősebb perc kiválasztása, kötegelt kérés. Minden klip `OK`, −16 ±0,4 LUFS, csúcs ≤ −1,27 dBTP. Az 1:1 formátum és az `elmosott` mód csak az integrációs tesztben futott.
  - Időigény ezen a gépen: a szakaszletöltés a meghatározó, kb. 0,5–0,7 mp letöltés videóperc-másodpercenként (4 perces hozzászólás ≈ 2,5–3 perc), utána a kódolás formátumonként kb. 15–60 mp. Egy 1 perces 9:16-os, feliratos klip letöltéssel együtt kb. 70 mp; két szakaszos, két formátumú 3 perces klip kb. 5 perc.
  - A gyorsítótár a kért részt egy már letöltött, azt tartalmazó szakaszból (vagy a teljes letöltésből) helyben vágja; ami túlnyúlik a letöltötten, az újra letöltődik.
  - A winget nem mindig a `WinGet\Links` mappába tesz linket; az env.sh a `WinGet\Packages` alatti mappát is kezeli.
  - A YouTube szakaszletöltés közben gyakran bontja a kapcsolatot. A letöltés újracsatlakozik, csonka eredménynél újrapróbál, végül teljes letöltésre és helyi vágásra vált.
- **macOS-en még kipróbálatlan.**
- **Későbbre:** arckövetéses kivágás álló formátumhoz; több videóból összeállított klip; állítható feliratméret.
