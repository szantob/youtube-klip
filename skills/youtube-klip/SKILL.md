---
name: youtube-klip
description: Kész videó vágása YouTube-felvételből szabad szöveges kérésre – például egy felszólaló hozzászólása egy fórum- vagy ülésfelvételből, borítóval, záróképpel, égetett felirattal, névkiírással, álló (9:16) vagy négyzetes változatban, egyszerre akár több klip. Akkor használd, ha a felhasználó YouTube-linket ad, és részletet, hozzászólást, beszédet, idézetet, „klipet”, Reelst vagy Shortsot kér belőle időpont, név vagy elhangzott mondat alapján. A szükséges programokat (yt-dlp, ffmpeg, deno) is ez a skill telepíti macOS-en és Windowson.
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

**macOS** – nem kér jelszót: `bash "<SKILL>/scripts/telepit-mac.sh"`. Az ffmpeg-et, ffprobe-ot és deno-t a `~/.youtube-klip/bin` mappába tölti le, ha hiányzik (ffmpeg-nél: ha nincs, vagy nem tud feliratot égetni, mint a Homebrew-é), a yt-dlp-hez a Homebrew-t használja, ha van. **A Homebrew-t ne telepítsd** és `sudo`-t ne használj: jelszót kérne, amit nem tudsz beírni.

**Windows:** `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<SKILL>/scripts/telepit-windows.ps1"`

A letöltések lassú hálózaton 2 percnél tovább is tarthatnak: a telepítőt **a legnagyobb Bash-időkorláttal (`timeout: 600000`) vagy háttérben** (`run_in_background`) futtasd, és várd meg a végét. Ha mégis megszakad, futtasd újra: a már letöltött programokat nem tölti le újra, a félbemaradt letöltés viszont elölről indul. Ezért ha egy futás az időkorlát miatt szakadt meg, ne indítsd újra előtérben, hanem háttérben (`run_in_background`), különben ugyanott szakadna meg újra.

A telepítő a végén `KÉSZ`-t ír. `--ellenoriz` / `-Ellenoriz`: csak állapot; `--frissit` / `-Frissit`: a yt-dlp-t is frissíti.

## 1. Felirat, átirat, fordulólista – videónként egyszer

Az `ID` a link `v=` utáni 11 karaktere (`youtu.be/<ID>`, `/shorts/<ID>`, `/live/<ID>` alakban is).

```bash
source "<SKILL>/scripts/env.sh"
ID=abcDEF12345; D="$WORK/$ID"; mkdir -p "$D"
if [ -f "$D/felvetel.hu-orig.fordulok.txt" ] || [ -f "$D/felvetel.hu.fordulok.txt" ]; then cat "$D/cim.txt"; echo "(már megvan)"; else
  yt-dlp --no-playlist --skip-download --no-simulate --print "%(title)s | %(duration_string)s" \
    --print-to-file "%(title)s | %(duration_string)s" "$D/cim.txt" \
    --write-auto-subs --sub-langs "hu.*" --sub-format vtt -P "$D" -o felvetel "URL"
  V="$D/felvetel.hu-orig.vtt"; [ -f "$V" ] || V="$D/felvetel.hu.vtt"
  deno run --allow-read --allow-write "$YK_SCRIPTS/vtt-atirat.mjs" "$V"
  deno run --allow-read --allow-write "$YK_SCRIPTS/fordulok.mjs" "${V%.vtt}.szavak.txt"
fi
```

- A videó hosszából dől el, hogy a „2:55” perc:mp vagy óra:perc. 3 órás felvételnél szinte biztosan 2 óra 55 perc; ha nem egyértelmű, kérdezz.
- Ha nincs magyar felirat (a `vtt-atirat.mjs` és a `fordulok.mjs` 2-es kóddal „Nem található” vagy „nincs egyetlen szó sem” hibát ír, és nem készül fájl): mondd meg, és kérj pontos időpontot; felirat és fordulólista ilyenkor nincs.

## 2. Keresés

1. **Először a `.fordulok.txt`-t olvasd** (soronként: kezdet, hossz, első és utolsó szavak; `[taps]` külön sor). Ebből látszik, ki mikor beszél; a bemutatkozásokból („… vagyok”, „megadom a szót …”) írd fel magadnak a neveket.
2. **A pontos vágóponthoz** a `.szavak.txt`-ben grep-pel keress időre (`grep '^02:5[6-9]' …`; a mintát mindig tedd egyszeres idézőjelbe, mert macOS-en a zsh az idézőjel nélküli `[…]`-t és `*`-ot fájlnévmintának veszi, és hibát ad), és csak a releváns ablakot olvasd. A `.sorok.txt` mondatonként olvasható.
3. A felirat a neveket elírja („Kovács” → „Kovát”): névre töredékkel, kisbetűsen, több változatban keress.

## 3. Vágópontok

A `.szavak.txt`-ből:

- **kezdet** = a felszólaló első szava − 0,25 mp, de legalább 0,5 mp-cel az előző beszélő utolsó szava után;
- **vég** = az utolsó szava + kb. 1 mp, de legalább 0,1 mp-cel a következő beszélő első szava előtt;
- **taps nélkül.** A felirat ±1–2 mp pontos.
- Az `ig` ne legyen későbbi a videó hosszánál (a `cim.txt`-ben a `|` utáni érték): a videó vége utáni szakaszra a `klip.mjs` letöltés előtt 2-es kóddal megáll.

**Legütősebb rész** („a legjobb fél perc”): olvasd el a felszólaló szövegét a `.sorok.txt`-ből, és válassz 30–60 mp-et, ami önmagában érthető, mondat elején kezdődik és mondat végén ér véget, és a legerősebb állítást, konkrét ígéretet vagy kérdést tartalmazza. Adj 1–2 változatot egy-egy mondatos indoklással.

**Több rész egy klipbe** (kérdés + válasz, közbeszólás kihagyása): több `szakasz` egy klipben; ha a vágás zavaró, `"atmenet": "attunes"`.

**Kötegelt kérés** („minden hozzászólást külön”): a fordulólistából gyűjtsd ki a felszólalásokat, és egy vágólistába tedd őket, klipenként egy-egy elemmel. Ha a köteg felszólalói közül csak egynek (vagy csak néhánynak) van profilja, a `profil` **a klip** mezőjébe kerüljön (`klipek[].profil`), ne felülre: a felső szintű `profil` a lista minden klipjére érvényes.

## 4. Vágólista és előnézet

Írd meg a vágólistát a `$WORK/<ID>/vagolista.json` fájlba (Write eszközzel; a teljes útvonalat a `source "<SKILL>/scripts/env.sh"; echo "$WORK/<ID>"` adja). Mezők:

| Mező | Jelentés |
|---|---|
| `forras` | a YouTube-link (vagy helyi videófájl útvonala) |
| `profil` | opcionális profilazonosító (lásd Profilok): **minden** klipre érvényes, amelyiknek nincs saját `profil` mezője |
| `klipek[].profil` | a klip saját profilja; `null` = ennek a klipnek nincs profilja |
| `klipek[].nev` | fájlnév kiterjesztés nélkül, pl. `Kovacs_Anna`; tilos: `/ \ : * ? " < > \|` |
| `klipek[].szakaszok` | `[{ "tol": "2:57:11.4", "ig": "2:58:12.0" }, …]` |
| `klipek[].atmenet` | `vagas` (alap) vagy `attunes` (0,3 mp) |
| `klipek[].borito` | `{ "kep": "…", "mod": "allokep" \| "rausztatva" \| "indexkep" \| "mindketto", "hossz": 3 }` |
| `klipek[].zaro` | `{ "kep": "…", "mod": "allokep" \| "rausztatva", "hossz": 3 }` |
| `klipek[].nevkiiras` | `{ "nev": "…", "titulus": "…", "tol": 1, "hossz": 5 }` |
| `klipek[].felirat` | `{ "javitasok": { "Kovát": "Kovács" } }` vagy `true` |
| `klipek[].formatumok` | `[{ "arany": "16:9" }, { "arany": "9:16", "kozep": 0.42 }, { "arany": "1:1", "mod": "elmosott" }]` |

- Hiányzó mező = az a kiegészítő nincs. A hangerő mindig −16 LUFS.
- **Útvonalak** (`kep`, `forras`): abszolút útvonal `~` nélkül (macOS `/Users/…`, Windows `C:/Users/…`; Git Bash-ben a `cygpath -m "<útvonal>"` adja ezt az alakot, a `/c/…` alak nem jó), vagy a vágólista mappájához képest relatív. Profilban a `kep` a profil mappájához képest értendő.
- **Helyi videófájl** forrásnál a munkamappa `$WORK/<fájlnév kiterjesztés nélkül>` (az ékezetes betű, a szóköz és más jelek helyén `_`), a vágólistát is ide írd. Automatikus felirat és fordulólista ilyenkor nincs (az 1. rész csak YouTube-ra való): a vágópontokat a felhasználó adja meg.
- **Név:** a `nev` tartalmazzon a videóra jellemző elemet (dátum vagy helyszín, pl. `Kovacs_Anna_2026-12-forum`), mert a Kivagasok mappa minden videónak közös: egy másik videó azonos nevű klipjét a program nem írja felül, hanem 2-es kóddal megáll.
- Profilnál a klip objektummezői (`borito`, `zaro`, `nevkiiras`) a profiléval összefésülődnek: amit a klip megad, az felülír, a többi a profilból jön (pl. `"nevkiiras": { "tol": 3 }` megtartja a profil titulusát); `null` kikapcsolja. A `felirat.javitasok` is összefésülődik (a klipé a profiléhoz adódik); `"felirat": true` a profil javításait használja. A `formatumok` lista egészben cserélődik: ha a profil két formátumából egyet módosítasz, mindkettőt írd ki.
- **Borító és zárókép csak akkor**, ha a felhasználó kéri, vagy a profil tartalmazza. **Ne kérdezz rá, ne ajánld fel.** Ha csak „borítóval” a kérés: `allokep`, 3 mp. Ha a profilban van, de most nem kell: `"borito": null`.
- **Felirat-javítások:** a `.sorok.txt`-ben a klip szakaszait átfutva gyűjtsd ki az elírt neveket és szavakat (pontos egyezés, kis- és nagybetű számít).
- **Álló és négyzetes formátum:** a `kozep` a kivágás közepe a kép szélességében (0–1). Becsüld meg az első előnézeti képről, hol áll a beszélő; ha mozog vagy több ember kell, `"mod": "elmosott"`. A `mod` értékei: `illeszt` (a teljes kép fekete sávokkal; a 16:9 alapja) | `kivagas` (a 9:16 és az 1:1 alapja) | `elmosott` (a teljes kép elmosott, kitöltő háttér előtt).

Előnézet. Az előnézet tölti le a szakaszokat (kb. 0,5–0,6 mp letöltés a videó minden másodpercére). **Mindig `timeout: 600000`-rel futtasd**; ha több klip van, vagy az új (még le nem töltött) anyag 2 percnél hosszabb, **háttérben** (`run_in_background`), és várd meg a végét; addig szólj a felhasználónak, hogy letölt. Ha egy futás megszakadt, ne indítsd újra előtérben, hanem háttérben.

```bash
source "<SKILL>/scripts/env.sh"
deno run -A "$YK_SCRIPTS/klip.mjs" "$WORK/<ID>/vagolista.json" --elonezet
```

Nézd meg a kiírt képeket (Read eszköz): `<nev>_<i>_eleje/vege.jpg` – a szakaszok nyitó- és zárókockája, sárga keretben a kivágás; `<nev>_<formátum>_minta.jpg` – egy kocka a kész klipből felirattal és névkiírással. Ha a keret rossz, módosítsd a `kozep`-et, és futtasd újra.

**Vágás előtt mutasd meg a felhasználónak**, klipenként: kezdet, vég, első és utolsó mondat, hossz, kiegészítők (borító, zárókép, felirat, névkiírás, formátumok). Álló/négyzetes formátumnál vagy feliratnál a mintaképet is mutasd meg. Több klipnél egy táblázatban. Várd meg, hogy rábólintson.

**Feliratos klipnél a szöveget is hagyasd jóvá** – az automatikus felirat a neveket, helyneveket gyakran félrehallja („Hód mező vásárhelyen” = „Hódmezővásárhelyen”). Az előnézet kiírja: `Felirat szövege: …/elonezet/<nev>.felirat.txt`. Olvasd be (Read eszköz), és másold be a felhasználónak sima szövegként, a fejléc adataival (szakaszok, hossz, névkiírás). Emeld ki a gyanús szavakat (furcsa név, helynév, értelmetlen szókapcsolat), és kérdezd meg: „Ez hangzik el? Van javítanivaló?” Végső vágás csak a rábólintás után.

Ha javít: a klip `felirat.javitasok` mezőjébe írd, kulcsként a `.felirat.txt`-ben látott szósort, a szavak végéről az írásjeleket elhagyva (pl. `{ "Hód mező vásárhelyen": "Hódmezővásárhelyen" }`; pontos egyezés, kis- és nagybetű számít). Üres érték (`{ "öö": "" }`) a szót írásjelestül kihagyja. A klip javításai a profil javításaihoz adódnak (a profilét nem kell bemásolni). Futtasd újra az előnézetet (gyors, a szakaszok megvannak), és mutasd meg a megváltozott sorokat. Ha a felhasználó kéri, a javítás a személy profiljába is kerüljön (`felirat.javitasok`, lásd Profilok).

## 5. Összeállítás

```bash
source "<SKILL>/scripts/env.sh"
deno run -A "$YK_SCRIPTS/klip.mjs" "$WORK/<ID>/vagolista.json"
```

- **Mindig `timeout: 600000`-rel futtasd.** Háttérben (`run_in_background`) fusson, és várd meg a végét, ha egynél több klip vagy egynél több formátum van, vagy az anyag 2 percnél hosszabb; szólj, hogy dolgozik. Ha egy futás megszakadt, ne indítsd újra előtérben, hanem háttérben.
- A végén jelentést ír: `OK  <fájl>  <hossz> mp  <LUFS>  csúcs <dBTP>` vagy `HIBA <fájl>` + ok (formátumonként; egy formátum hibája a többit nem állítja meg). A hibás klip a `munka/<ID>/kesz/` mappában marad; a teljes ffmpeg-kimenet a `munka/<ID>/naplo/` mappában van.
- Kilépési kód: 0 minden OK, 1 valamelyik hibás, 2 a vágólista hibás (javítsd, és futtasd újra).
- A szakaszletöltés csonka eredménynél magától újrapróbál, aztán teljes letöltésre és helyi vágásra vált: ez sokáig tarthat, szólj a felhasználónak. Ha a letöltés 2 percig nem halad (vagy a szakasz hosszához képest túl sokáig tart), a program leállítja és újrapróbál („nem adott jelet” / „nem végzett” a kimenetben).

## 6. Finomítás

| A felhasználó mondja | Teendő a vágólistában |
|---|---|
| „hallatszik még a másik” | a szakasz `tol` +0,3 mp |
| „lemaradt az első szó” | `tol` −0,3 mp |
| „a válasz is kell” | `ig` a válasz végére (taps előtt), vagy új szakasz |
| „vedd ki a közbeszólást” | a szakasz kettévágása, `"atmenet": "attunes"` |
| „nagyobb/kisebb legyen a felirat” | jelenleg nem állítható; mondd meg |

Újrafuttatáskor: ha a módosított szakasz egy már letöltött szakaszon belül van (vagy megvan a teljes videó), a program helyben vágja, nem tölti le újra; ha túlnyúlik rajta (pl. az `ig` későbbre kerül), az egész szakasz újra letöltődik: ilyenkor futtasd háttérben. A kész fájl felülíródik (csak az, amelyiket ez a munkamappa adott ki; ha a munkamappa nem tudja, hogy ő készítette-e, a program 2-es kóddal megáll, lásd Hibák).

## 7. Átadás

```bash
source "<SKILL>/scripts/env.sh"
if [ "$YK_OS" = mac ]; then open "$OUT"; else explorer.exe "$(cygpath -w "$OUT")" || true; fi
```

(Az `explorer.exe` sikeres megnyitásnál is 1-es kóddal lép ki.) Mondd meg a fájlok nevét és hosszát. Végül **kérdezd meg**, törölheted-e a videó munkamappáját (felirat, átirat, szakaszok, esetleg teljes videó). Ha további klipek jöhetnek ugyanabból a videóból, javasold a megtartását. Mondd el azt is: törlés után a program nem ismeri fel, hogy ezeket a klipeket ő készítette, ezért egy későbbi javításuknál vagy új nevet kell adni, vagy a felhasználónak jóvá kell hagynia a régi fájl cseréjét. Csak igen válasz után:

```bash
source "<SKILL>/scripts/env.sh"
case "$WORK/<ID>" in */Kivagasok/munka/?*) rm -rf "$WORK/<ID>" ;; esac
```

Ha a munka közben sütifájl készült (`~/.youtube-klip/cookies.txt`, lásd **Böngészősütik**), javasold a törlését, és kérdezd meg, törölheted-e; igen válasznál töröld a fájlt és a beállítófájlból a `--cookies` sort is (a Böngészősütik 4. pontja szerint).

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

Ha a kérés egy profillal rendelkező személyt említ („Kovács Annának”), írd a vágólistába a `"profil": "kovacs-anna"` sort. Kötegelt listában (több felszólaló) a profilt **a klipbe** írd (`klipek[].profil`), különben a profilos személy neve és borítója minden klipre rákerül. A meglévő profilok: `ls ~/.youtube-klip/profilok`.

## Hibák

| Tünet | Teendő |
|---|---|
| `HIÁNYZIK: …` | telepítő |
| `No supported JavaScript runtime` | hiányzik a deno, vagy nincs betöltve az env.sh → telepítő |
| „A YouTube elutasította a letöltést” (403, nsig, challenge) | Mac `bash "<SKILL>/scripts/telepit-mac.sh" --frissit`, Windows `… telepit-windows.ps1 -Frissit` |
| „A YouTube robotellenőrzést kér” | várj pár percet, és próbáld újra; ha marad, lásd lent: **Böngészősütik** |
| „A vágólista hibás: …” | javítsd a megnevezett mezőt |
| „ez a kimeneti fájlnév már foglalt: …” | a klipnevek kis- és nagybetű nélkül is különbözzenek (Windowson és Macen `Anna.mp4` és `anna.mp4` ugyanaz a fájl) |
| „Már van ilyen nevű kész klip a(z) … mappában: …” (kilépési kód 2) | a munkamappa nem tudja, hogy ő készítette-e a meglévő fájlt: lehet egy másik videó (vagy egy azonos fájlnevű másik helyi felvétel) klipje, de az is lehet, hogy a munkamappát azóta törölték (7. rész), a helyi felvétel máshová került, vagy a fájlt azóta lecserélték. Ne állítsd, hogy másik videóé. **Kérdezd meg a felhasználót**, ugyanennek a klipnek az újrakészítése-e. Ha igen, és kifejezetten jóváhagyja, hogy a régi fájl helyére az új kerüljön: csak ekkor tedd félre (nevezd át, pl. `…_regi.mp4`) vagy töröld a régit, és futtasd újra. Különben adj más nevet (pl. `Kovacs_Anna_2026-12-14` vagy helyszínnel) |
| `HIBA …` „Közben ugyanilyen nevű kész klip került a(z) … mappába … nem írom felül” | a render alatt egy másik vágás (pl. egy háttérben futó másik videóé) ugyanilyen nevű klipet tett a mappába; az nem íródott felül, az új, ellenőrzött változat az üzenetben jelzett helyen (`munka/<ID>/kesz/`) van. Kérdezd meg a felhasználót, melyik maradjon; ha az új, és jóváhagyja a régi cseréjét, csak ekkor tedd félre (nevezd át, pl. `…_regi.mp4`) vagy töröld a régit, és futtasd újra ugyanazt a vágást. Az újat kézzel ne másold át a `kesz/`-ből: azt a munkamappa nem jegyzi fel (`kesz/kiadott.json`), és a klip következő javítása újra jóváhagyást kérne. Ha a régi marad, adj a klipnek más nevet, és futtasd újra |
| „A régi … nem írható felül (valószínűleg nyitva van egy lejátszóban)” | kérd meg a felhasználót, hogy zárja be a klipet a lejátszóban, majd futtasd újra; az új, ellenőrzött változat addig az üzenetben jelzett helyen van (a klip többi formátuma ettől még elkészült) |
| „A klip hangja néma” vagy „a hangsáv néma vagy a hangerő nem mérhető” | a szakasz valószínűleg szünetre vagy rossz időre esik (pl. elírt óra:perc): ne futtasd újra, mert ugyanígy elbukik. Vesd össze a szakasz `tol` és `ig` értékét az átirattal (ott hangzik-e el, amit a klipbe szántál), javítsd a vágólistában, és csak utána futtasd újra |
| `HIBA … hangerő` vagy `… mp, várt …` | futtasd újra; ha marad, nézd meg a naplót |
| `ffmpeg-hiba (…)` | a megnevezett naplófájl utolsó sorai mondják meg az okot |
| „Az ffmpeg felirat-támogatás (libass) nélkül készült” (kilépési kód 2), vagy a naplóban `No such filter: 'ass'` | a PATH-on lévő ffmpeg nem tud feliratot és névkiírást égetni: futtasd a telepítőt (Mac `bash "<SKILL>/scripts/telepit-mac.sh"`, Windows `… telepit-windows.ps1`: libass nélküli ffmpeg mellé a Gyan.FFmpeg-et telepíti), majd újra; ha Windowson a telepítő után is ez marad: `winget install --id Gyan.FFmpeg -e`; ellenőrzés: `ffmpeg -hide_banner -filters \| grep ' ass '` |
| Windows: `Lakoss�gi f�rum` a kiírt címben | nincs betöltve az env.sh |
| macOS: „nem nyitható meg, mert a fejlesztő nem ellenőrizhető” | `xattr -dr com.apple.quarantine ~/.youtube-klip/bin`, majd újra |

### Böngészősütik (ha a YouTube robotellenőrzést kér)

A `klip.mjs` a yt-dlp-t maga indítja, parancssori kapcsolót nem lehet neki átadni. A yt-dlp viszont minden indításkor beolvassa a felhasználói beállítófájlját, ezért a sütik ide kerülnek.

1. **Előbb kérdezd meg a felhasználót**, használhatod-e a böngészője sütijeit (a yt-dlp így a bejelentkezett YouTube-ot látja), és melyik böngészőt használja.
2. Böngésző: **Firefox** az elsőnek ajánlott, macOS-en és Windowson is (nincs vele jelszókérés). Windowson a Chrome és az Edge sütijeit a yt-dlp jellemzően nem tudja kiolvasni; macOS-en a Safariéhoz a terminálnak „Teljes lemezhozzáférés” kellene.
   **Ha macOS-en csak Chrome van:** a Chrome sütijeit minden yt-dlp-indítás a kulcskarikából oldaná fel, és minden letöltés újra jelszót kérne (háttérben futva el is akadna). Ezért a sütiket **egyszer kimented egy fájlba**, előtérben, amíg a felhasználó a gépnél ül. Előtte szólj neki: megjelenik a macOS kulcskarika-ablaka, amely a **security** nevű programot nevezi meg (a Chrome Safe Storage kulcsához kér hozzáférést); ott az **Engedélyezés** gombot kell választania, a „Mindig engedélyez”-t ne, mert az tartósan kiadná a Chrome-ban tárolt jelszavak kulcsát bármely programnak.
3. Írd be a sort a beállítófájlba (ha a fájl már létezik, a meglévő sorok maradjanak). **Firefox** (macOS és Windows):

```bash
source "<SKILL>/scripts/env.sh"
if [ "$YK_OS" = mac ]; then C="${XDG_CONFIG_HOME:-$HOME/.config}/yt-dlp/config"; else C="$(cygpath "$APPDATA")/yt-dlp/config.txt"; fi
mkdir -p "$(dirname "$C")"; printf '%s\n' '--cookies-from-browser firefox' >> "$C"; cat "$C"
```

**Chrome macOS-en** (az `URL` helyére a videó linkje; `timeout: 600000`, előtérben): a sütik a `cookies.txt`-be kerülnek, a beállítófájlba pedig a `--cookies` sor, nem a `--cookies-from-browser`. A yt-dlp a Chrome **összes** sütijét kiírja (minden oldalét, ahová a felhasználó be van jelentkezve: levelező, bank, munkahely), ezért a blokk rögtön kiszűri, és csak a YouTube sütijeit hagyja meg; ha a szűrés nem sikerül, az egész sütifájlt törli, és a beállítófájlhoz nem nyúl. A szűrő sorokat ne hagyd ki:

```bash
source "<SKILL>/scripts/env.sh"
S="$HOME/.youtube-klip/cookies.txt"; mkdir -p "$(dirname "$S")"; umask 077
yt-dlp --no-playlist --cookies-from-browser chrome --cookies "$S" --skip-download "URL"
SZURT=0; if [ -f "$S" ]; then
  if awk 'BEGIN { FS = "\t" } /^# Netscape HTTP Cookie File/ || $1 ~ /^(#HttpOnly_)?\.?([a-z0-9-]+\.)*youtube\.com$/' "$S" > "$S.uj" && mv "$S.uj" "$S"
  then SZURT=1; else SZURT=hiba; echo "A sütik szűrése nem sikerült; a sütifájlt törlöm."; fi; fi
if [ "$SZURT" = 1 ] && grep -q 'youtube\.com' "$S" 2>/dev/null; then chmod 600 "$S"
  C="${XDG_CONFIG_HOME:-$HOME/.config}/yt-dlp/config"; mkdir -p "$(dirname "$C")"
  printf '%s\n' "--cookies \"$S\"" >> "$C"; cat "$C"
else rm -f "$S" "$S.uj"
  if [ "$SZURT" != hiba ]; then echo "Nem készült YouTube-sütifájl (a Chrome-ban be van jelentkezve a YouTube-ra?)."; fi; fi
```

Aztán futtasd újra a megszakadt lépést (háttérben is mehet: a `cookies.txt` olvasása nem kér jelszót).

Ha viszont a kimenetben „A sütik szűrése nem sikerült” áll, a kimentést ne futtasd rögtön újra (újra kulcskarika-ablakot hozna, és ugyanígy elbukna): valószínűleg betelt a lemez, vagy a `~/.youtube-klip` mappa nem írható. Nézd meg a szabad helyet (`df -h ~`) és a mappa jogosultságát (`ls -ld ~/.youtube-klip`), szólj a felhasználónak, és csak a hiba elhárítása után ismételd meg a kimentést.

4. A munka végén (7. rész) kérdezd meg, maradjon-e a beállítás, és ha készült `cookies.txt`, törölheted-e: a bejelentkezett YouTube-fiók sütijei vannak benne, amelyekkel bárki, aki a fájlhoz hozzáfér, a felhasználó nevében használhatja a YouTube-ot (Google-fiókját). Ezért javasold a törlését; legközelebb, ha újra kell, a kimentés megismételhető. Ha nem kell, töröld a sort (a fájl többi sora maradjon), és a sütifájlt:

```bash
source "<SKILL>/scripts/env.sh"
if [ "$YK_OS" = mac ]; then C="${XDG_CONFIG_HOME:-$HOME/.config}/yt-dlp/config"; else C="$(cygpath "$APPDATA")/yt-dlp/config.txt"; fi
grep -v '^--cookies' "$C" > "$C.uj"; mv "$C.uj" "$C"; cat "$C"
rm -f "$HOME/.youtube-klip/cookies.txt"
```
