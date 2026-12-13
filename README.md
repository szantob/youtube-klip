# youtube-klip – Claude Code skill

YouTube-videóból kivág egy részletet (tipikusan egy felszólaló hozzászólását), és MP4-ben adja át. Csak a linket kell megadni, és azt, hogy mi kell: időpontot, nevet vagy egy elhangzott mondatot. Claude letölti a feliratot, megkeresi a részt, megmutatja a vágópontokat, és jóváhagyás után kivágja. **A szükséges programokat is Claude telepíti** az első használatkor.

Működik macOS-en (elsődleges) és Windowson.

## Mi kell hozzá?

- A **Claude asztali alkalmazás** ([claude.ai/download](https://claude.ai/download)) fizetős Claude-előfizetéssel, és abban a **Code** fül (Claude Code).
  A sima Claude-chat nem jó: ott a parancsok egy távoli gépen futnának, nem a sajátodon.
- Windowson ezen felül: winget (a Windows 10/11 része; ha hiányzik, a Microsoft Store-ban „App Installer” néven található) és Git for Windows, amelyet a Claude Code a parancsokhoz használ.

## Telepítés egy mondattal

Nyisd meg a Claude alkalmazásban a **Code** fület, és írd be:

> Telepítsd ezt a skillt a felhasználói skill-mappámba: https://github.com/szantob/youtube-klip

Claude letölti, és bemásolja a helyére (macOS: `~/.claude/skills/youtube-klip`, Windows: `%USERPROFILE%\.claude\skills\youtube-klip`). Utána kezdj új beszélgetést.

**Frissítés:** ugyanez a mondat még egyszer.

Első klipkéréskor Claude feltelepíti a szükséges programokat (yt-dlp, ffmpeg, deno). Ez pár percig tart, **jelszót nem kér**. Közben engedélyt kér a parancsok futtatására: ilyenkor az **Engedélyezés** gombra kell kattintani.

## Használat

Példák, a Code fülön:

- *„Vágd ki Kovács Anna hozzászólását: https://www.youtube.com/watch?v=…”*
- *„Ebből a videóból kell a 2:55-től kb. egy perc: https://www.youtube.com/watch?v=…”*
- *„Azt a részt kérem, ahol elhangzik, hogy »a buszmenetrend«.”*

Claude vágás előtt megmutatja a kezdetet, a véget, az első és utolsó mondatot és a hosszt. Utána lehet finomítani: „lemaradt az első szó”, „a válasz is kell”, „halkuljon el a végén”. A végén megnyitja a mappát, és rákérdez, törölheti-e a munkafájlokat.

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
  SKILL.md                    a lépések Claude-nak (felirat → átirat → vágópontok → letöltés → átadás)
  scripts/
    env.sh                    minden parancs elején betöltendő: PATH, OUT, WORK platformonként
    vtt-atirat.mjs            VTT-felirat → időbélyeges sor- és szólista (deno/node)
    telepit-mac.sh            jelszó nélküli telepítő macOS-re
    telepit-windows.ps1       winget-es telepítő Windowsra
```

## Állapot

- **Windows 11-en végigpróbálva** egy 3 órás felvételen: telepítés, felirat, átirat, szakaszletöltés (1 perces klip 1080p H.264 + AAC-ben, kb. 1 perc alatt).
  - A winget nem mindig a `WinGet\Links` mappába tesz linket; ha nincs rá joga, a `WinGet\Packages` alatti mappát veszi fel a PATH-ra. Az env.sh mindkettőt kezeli.
  - A YouTube szakaszletöltés közben gyakran bontja a kapcsolatot. Ezért a letöltés `-reconnect` kapcsolókat kap, az ellenőrzés pedig külön nézi a kép és a hang hosszát (különben a klip vége néma maradhat).
- **macOS-en még kipróbálatlan.** A letöltési címek élnek. A martin-riedl átirányító címe időnként 404-et ad, ezért a telepítő újrapróbál, és tartalékként a főoldalról veszi ki a legfrissebb kiadás közvetlen címét. A programot a zipben `find`-dal keresi, nem fix útvonalon.
