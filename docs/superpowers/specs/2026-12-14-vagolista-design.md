# youtube-klip 2.0: vágólista-alapú összeállítás – terv

Dátum: 2026-12-14 · Állapot: jóváhagyva · Frissítve: 2026-12-15 (a megvalósított viselkedés szerint)

## Cél

Egy online (YouTube) felvételből szabad szöveges kérésre **kész, közzétehető videó** készüljön, a lehető legkevesebb oda-vissza lépéssel. Ma a skill egy szakaszt tud kivágni; ezután több szakaszt, borító- és záróképet, égetett feliratot, névkiírást, álló és négyzetes formátumot, kötegelt kérést és egységes hangerőt is.

Kiinduló tapasztalat (2026-12-14, Windows 11, 3 órás fórumfelvétel): a meglévő skill minden lépése működött, de a megnyitó klip 15 dB-lel halkabb volt, mint a másik, és mindkettő −31 LUFS körül szólt; kézzel kellett −16 LUFS-re hozni. Az `env.sh` nem jelezte, hogy a yt-dlp hiányzik.

## Hatókör

**Benne van:**

| Funkció | Röviden |
|---|---|
| Több szakasz egy klipben | sima vágás vagy 0,3 mp-es áttűnés a szakaszok között |
| Borítókép, zárókép | opcionális; négy mód (lásd lent); magától nem kérdez rá |
| Égetett felirat | a szóidős átiratból, névjavításokkal |
| Névkiírás | név + titulus alul, megadott ideig |
| Álló (9:16) és négyzetes (1:1) változat | alapból fix kivágás a beszélőre, kérésre elmosott háttér |
| Személyprofil | elmentett borító, zárókép, név, titulus, formátumok, feliratjavítások |
| Kötegelt kérés | „minden hozzászólás külön”: sok klip egy jóváhagyással |
| Legütősebb rész | Claude választ ki 30–60 mp-et egy hosszabb részből |
| Hangerő | mindig −16 LUFS; a valódi csúcs célja −1,5 dBTP, elfogadás ≤ −1 dBTP |
| Fordulólista | tömör megszólaláslista, hogy ne kelljen a teljes átiratot olvasni |
| Gyorsítótár | videónként egyszer töltődik le a felirat; letöltött szakasz nem töltődik újra, és a benne (vagy a teljes letöltésben) lévő rész helyben vágódik |
| Ellenőrző képek | nyitó/zárókocka, kivágási keret, feliratminta és a felirat szövege (`<nev>.felirat.txt`) jóváhagyás előtt |
| Hibajavítás | az `env.sh` jelezze a hiányzó yt-dlp-t |

**Kimarad, későbbre:** arckövetéses kivágás (új, nagy függőség kellene); több videóból összeállított klip.

## 1. Folyamat

1. **Kérés.** Link és szabad szöveg. Ha a kérés olyan személyt említ, akinek van profilja, Claude betölti.
2. **Felirat és átirat** a `munka/<videóazonosító>/` mappába; ha már megvan, kimarad.
3. **Fordulólista** (`fordulok.mjs`); Claude ebből nevesíti a beszélőket.
4. **Javaslat.** Klipenként: szakaszok, első és utolsó mondat, hossz, kiegészítők, mellette ellenőrző képek (`klip.mjs --elonezet`). Több klipnél egy táblázat, egy jóváhagyás. Feliratos klipnél a felirat szövegét (`elonezet/<nev>.felirat.txt`) is jóváhagyatja; a javítások a klip `felirat.javitasok` mezőjébe kerülnek, és az előnézet újrafut.
5. **Összeállítás** (`klip.mjs`).
6. **Ellenőrzés és átadás.** Jelentés, mappa megnyitása, kérdés a munkafájlok törléséről.

**Helyek:**

| Mi | Hol |
|---|---|
| Profilok | `~/.youtube-klip/profilok/<azonosító>/` (`profil.json`, `borito.png`, `zaro.png`) |
| Munkafájlok | `$OUT/munka/<videóazonosító>/` (felirat, átirat, fordulólista, `szakaszok/`, egy `vagolista.json` videónként, `elonezet/`, `kesz/` a `kiadott.json`-nal, `naplo/`) |
| Kész klipek | `$OUT` (macOS `~/Movies/Kivagasok`, Windows `%USERPROFILE%\Videos\Kivagasok`) |

A profilok a skill mappáján kívül vannak, így a skill frissítése nem törli őket. Profil csak a felhasználó kifejezett kérésére készül.

## 2. A vágólista

Claude írja a munkamappába; a `klip.mjs` bemenete.

```json
{
  "forras": "https://www.youtube.com/watch?v=abcDEF12345",
  "profil": "kovacs-anna",
  "klipek": [{
    "nev": "Kovacs_Anna_hozzaszolas",
    "szakaszok": [
      { "tol": "1:58:56.2", "ig": "2:00:45.0" },
      { "tol": "2:01:58.0", "ig": "2:03:16.9" }
    ],
    "atmenet": "attunes",
    "borito":  { "kep": "borito.png", "mod": "allokep", "hossz": 3 },
    "zaro":    { "kep": "zaro.png",   "mod": "allokep", "hossz": 3 },
    "nevkiiras": { "nev": "Kovács Anna", "titulus": "országgyűlési képviselő", "tol": 1, "hossz": 5 },
    "felirat": { "javitasok": { "Kovát": "Kovács" } },
    "formatumok": [
      { "arany": "16:9" },
      { "arany": "9:16", "mod": "kivagas", "kozep": 0.42 },
      { "arany": "1:1",  "mod": "elmosott" }
    ]
  }]
}
```

**Szabályok:**

- `forras`: YouTube-URL vagy helyi videófájl útvonala.
- `profil` (opcionális): az alapértékeket adja; a vágólista mezői felülírják. Hiányzó kiegészítő = nincs a klipben. A felső szintű `profil` minden klipre érvényes; a klip saját `profil` mezője (`klipek[].profil`) ezt felülírja, `null` értéke a klipnél kikapcsolja (kötegben így kap csak egy felszólaló profilt).
- Összefésülés egy szint mélyen: a klip `borito`, `zaro`, `nevkiiras` objektuma a profiléval összefésülődik (a klipé az erősebb), `null` kikapcsolja. A `felirat.javitasok` összeadódik (a klipé az erősebb), `"felirat": true` a profil feliratbeállítását veszi át. A `formatumok` lista egészben cserélődik.
- `klipek`: legalább egy klip; mindegyik ugyanabból a forrásból.
- `nev`: fájlnév kiterjesztés nélkül; tiltott karakter: `/ \ : * ? " < > |`.
- `szakaszok`: legalább egy; `tol` < `ig`; időformátum `ó:pp:mm.t`, `pp:mm.t` vagy másodperc. A szakaszok időrendje szabad (fordított sorrend is lehet).
- `atmenet`: `vagas` (alapérték) vagy `attunes` (0,3 mp kép- és hangáttűnés).
- `borito.mod`: `allokep` (külön állókép, 0,5 mp-es áttűnéssel, csend alatta), `rausztatva` (a videó fölött az első `hossz` mp-ben, elhalványulva), `indexkep` (csak beágyazott előnézeti kép), `mindketto` (`allokep` + `indexkep`). Alapérték, ha csak „borítóval” a kérés: `allokep`, 3 mp.
- `zaro.mod`: `allokep` vagy `rausztatva` (az utolsó `hossz` mp-ben).
- Képek: a profil mappájához vagy a vágólistához képest relatív, illetve abszolút útvonal. A kép a formátumhoz igazodik: kitöltés elmosott háttérrel, torzítás nélkül.
- `nevkiiras`: `tol` és `hossz` másodpercben, a klip (borító utáni) elejétől.
- `felirat`: ha a mező jelen van, égetett felirat készül. `javitasok`: szó vagy kifejezés → csere.
- `formatumok`: alapérték `[{"arany":"16:9"}]`. `kozep`: a kivágás közepe a forráskép szélességének arányában (0–1), alapérték 0,5. `mod`: `illeszt` (a teljes kép fekete sávokkal; alapérték 16:9 esetén), `kivagas` (alapérték 9:16 és 1:1 esetén) vagy `elmosott`.
- Kimenet: `<nev>.mp4` (16:9), `<nev>_9x16.mp4`, `<nev>_1x1.mp4`. Azonos nevű régi fájlt csak akkor ír felül, ha ugyanennek a videónak a munkamappája adta ki (lásd **Kiadás és névütközés**).
- `szakaszok`: az `ig` nem lehet később a videó végénél (a `cim.txt`-ben feljegyzett hossz + 1 mp); különben letöltés előtt 2-es kód.
- Felbontás: 16:9 → 1920×1080, 9:16 → 1080×1920, 1:1 → 1080×1080 (kisebb forrásnál a forrás magassága szerint arányosan).

**Profil (`profil.json`)**: ugyanazok a mezők klipszinten (`borito`, `zaro`, `nevkiiras`, `felirat`, `formatumok`), plusz `nev` (megjelenített név). A képútvonalak a profil mappájához képest értendők.

## 3. Felépítés

```
skills/youtube-klip/
  SKILL.md
  scripts/
    env.sh            javítva
    vtt-atirat.mjs    marad
    fordulok.mjs      ÚJ
    klip.mjs          ÚJ belépési pont
    lib/
      vagolista.mjs   beolvasás, ellenőrzés, profil-összefésülés → terv
      letoltes.mjs    szakaszletöltés, gyorsítótár, tartalék út
      felirat.mjs     szóidős átirat → ASS (felirat + névkiírás)
      graf.mjs        terv → ffmpeg-argumentumok formátumonként
      ellenorzes.mjs  ffprobe + loudnorm mérés → jelentés
```

A tesztek a repó gyökerében, a tests/ mappában vannak, hogy a telepített skillbe ne kerüljenek.

### Egységek

| Egység | Bemenet → kimenet | Függ |
|---|---|---|
| `vagolista.mjs` | JSON + profil → normalizált terv (másodpercek, abszolút útvonalak, kitöltött alapértékek) vagy hibalista | – (tiszta) |
| `felirat.mjs` | `.szavak.txt` sorai + szakaszok + javítások + formátum → ASS-szöveg | – (tiszta) |
| `graf.mjs` | terv + bemeneti fájlok + mért hangértékek → ffmpeg-argumentumlista | – (tiszta) |
| `letoltes.mjs` | forrás + szakasz → helyi fájl útvonala | yt-dlp, ffmpeg |
| `ellenorzes.mjs` | fájl + elvárt hossz → `{ok, hibak[], adatok}` | ffprobe, ffmpeg |
| `fordulok.mjs` | `.szavak.txt` → `.fordulok.txt` | – |
| `klip.mjs` | vágólista útvonala, kapcsolók → klipek + jelentés | a fentiek |

### `fordulok.mjs`

Új forduló kezdődik `>>` jelnél, `[taps]`-nál és legalább 4 mp csend után (ezredmásodpercben mérve). A `[taps]` külön sor. Hiányzó vagy szó nélküli bemenetre magyar hibaüzenet, 2-es kód, és nem ír fájlt. Kimenet soronként: `kezdet  hossz  első 8 szó … utolsó 6 szó`. Egy 3 órás felvételből néhány száz rövid sor; Claude ezt olvassa, nem a teljes átiratot.

### `klip.mjs` futása klipenként

1. **Terv** (`vagolista.mjs`). Hiba → magyar üzenet, kilépési kód 2, semmi nem indul el. Szintén 2-es kóddal, letöltés előtt áll meg: a videó vége utáni szakasz (`cim.txt`), a névütközés (lásd lent), és ha felirat vagy névkiírás kell, de a PATH-on lévő ffmpeg-ben nincs `ass` szűrő (libass).
2. **Letöltés** (`letoltes.mjs`). Előbb a gyorsítótár: ha a kért rész egy már letöltött, ellenőrzött, azt tartalmazó szakaszban (a legrövidebb ilyenben) vagy a `teljes.mp4`-ben megvan, helyben, képkockapontosan vágja, nem tölt le. Különben szakaszonként `yt-dlp --download-sections … --force-keyframes-at-cuts` újracsatlakozási kapcsolókkal, a `munka/<id>/szakaszok/<tol>-<ig>.mp4` fájlba; a formátumválasztás a HLS-t (m3u8) részesíti előnyben, mert a DASH-formátumok szakaszletöltésnél gyakran megállnak. Csendőr: ha a yt-dlp 120 mp-ig nem halad (semmit sem ír, vagy csak változatlan állássort; `YK_CSEND_MP` felülírja), vagy a teljes időkorlátot (szakasznál max(600 mp, a hossz 20-szorosa), teljes letöltésnél 600 mp csend és 4 óra) túllépi, a folyamatfát leállítja; szakasznál ez sikertelen próbának számít (újrapróba, majd tartalék út), a teljes letöltésnél a klip hibával áll meg. Ellenőrzi a kép- és hangsáv hosszát; csonka eredménynél egyszer újrapróbál, aztán tartalék út: teljes letöltés (`teljes.mp4`, sosem módosul) és helyi vágás. Helyi `forras` esetén helyi vágás; a munkamappa a fájlnévből készül, felirat és fordulólista ilyenkor nincs.
3. **Hangmérés.** Egy csak hangot tartalmazó első menet ugyanazzal a hangszűrőlánccal (szakaszok, áttűnések, csend az állóképek alatt) `loudnorm` méréssel. Klipenként egyszer.
4. **Összeállítás** formátumonként egy ffmpeg-futás a `graf.mjs` argumentumaival:
   - kép: méretezés → `kivagas` (crop a `kozep` körül) vagy `elmosott` (elmosott, kitöltő háttér + középre illesztett teljes kép) → szakaszok `concat` vagy `xfade` → borító/zárókép állókép `concat`-tal és áttűnéssel → `rausztatva` kép `overlay`-jel → ASS égetése (felirat és névkiírás egy fájlban, két stílussal);
   - hang: `concat` vagy `acrossfade`, csend az állóképek alatt, `loudnorm` a mért értékekkel (`I=-16:TP=-1.5:LRA=11`), 48 kHz;
   - kódolás: `libx264 -crf 18 -preset veryfast`, `aac 192k`, `+faststart`; `indexkep` esetén beágyazott `attached_pic`.
   - A fájl a munkamappába (`kesz/`) készül.
5. **Ellenőrzés** (`ellenorzes.mjs`): kép- és hanghossz a vártnál legfeljebb ±0,5 mp-cel tér el; integrált hangerő −16 ±1 LUFS; valódi csúcs ≤ −1 dBTP. Siker → áthelyezés `$OUT`-ba, és a fájlnév (mérettel és módosítási idővel) a `kesz/kiadott.json`-ba kerül. Hiba → a fájl a munkamappában marad, a jelentés megnevezi az okot. Egy formátum hibája a klip többi formátumát nem állítja meg.
6. **Jelentés** a szabványos kimenetre: formátumonként fájlnév, hossz, hangerő, csúcs, OK/HIBA. Kilépési kód: 0 ha minden OK, 1 ha bármi hibás.

**`--elonezet`**: 1–2. lépés, majd ellenőrző képek a `munka/<id>/elonezet/` mappába: szakaszonként nyitó- és zárókocka, a fekvő képen a 9:16/1:1 kivágási keret, egy kocka feliratmintával és névkiírással. Feliratos klipnél a felirat szövege is: `<nev>.felirat.txt` (fejléc: szakaszok, hossz, névkiírás; utána feliratonként kezdőidő és szöveg), amelyet Claude a végső vágás előtt jóváhagyat. Nem renderel klipet.

### Kiadás és névütközés

A `$OUT` mappa minden videónak közös. A munkamappa `kesz/kiadott.json` fájlja forrásonként külön feljegyzi a forrás azonosítóját (helyi fájlnál útvonal, méret, módosítási idő) és azt, mely fájlokat adta már ki ez a forrás, fájlonként mérettel és módosítási idővel (`{ kiadasok: [{ forras, fajlok }] }`; a korábbi, egyforrású `{ forras, fajlok }` alak is olvasható). Így ha két azonos nevű helyi felvétel felváltva kerül sorra, egyik sem felejti el a sajátját. Egy `$OUT`-beli fájl csak akkor a videó sajátja, ha a feljegyzés ugyanabból a forrásból való (helyi forrásnál a munkamappa a fájlnévből lesz, így két azonos nevű felvétel, pl. a kártyánként ismétlődő `C0001.mp4`, ugyanazt a mappát kapja), és a fájl mérete és módosítási ideje most is a feljegyzett (ha a felhasználó törölte, és másik videó kiadott ugyanilyen nevűt, az már nem a sajátja). A régi, csak neveket tartalmazó lista nem számít. Ha egy kimeneti fájlnév (kis- és nagybetű, valamint az NFC/NFD alak nélkül összevetve) már megvan a `$OUT`-ban, de nem a videó sajátja, a `klip.mjs` (az előnézet is) letöltés előtt 2-es kóddal megáll. Az üzenet nem állítja, hogy a fájl más videóé (a munkamappa azóta törlődhetett, vagy a helyi felvétel máshová kerülhetett): a felhasználót kell megkérdezni, ugyanannak a klipnek az újrakészítése-e; ha igen, és jóváhagyja a régi fájl cseréjét, a régi félretehető vagy törölhető, különben más név kell (pl. dátummal vagy helyszínnel). Közvetlenül az áthelyezés előtt a célfájlt újra megnézi (a render alatt egy másik futás is kiadhatott ugyanilyen nevűt): ha az nem a videó sajátja, a formátum HIBA lesz, és az új, ellenőrzött változat a munkamappa `kesz/` mappájában marad. A saját korábbi fájlt felülírja; ha a régi nem cserélhető (pl. Windowson nyitva van egy lejátszóban), a formátum HIBA lesz, és az új, ellenőrzött változat a munkamappában marad, ezt az üzenet megnevezi.

### Felirat

- Forrás: a szakaszokba eső szavak a `.szavak.txt`-ből; idők átszámítva a klip idejére (borító és áttűnések figyelembevételével).
- Javítások: szó vagy több szavas kifejezés pontos (kis- és nagybetűt megkülönböztető) cseréje; a szó végi írásjel megmarad. Üres csere a szót írásjelestül kihagyja.
- Tördelés: mondatvégnél és legfeljebb 42 karakter/sor (16:9) vagy 28 karakter/sor (9:16, 1:1) után; legfeljebb 2 sor; egy felirat legfeljebb 5 mp.
- `>>` és a szögletes zárójeles zajjelölés (`[taps]`, `[Taps és nevetés]`, legfeljebb 8 szó) nem kerül a feliratba.
- Stílus: fehér, félkövér, fekete körvonal; betűméret a kép rövidebb oldalának ~4,5%-a (álló képen is olvasható marad). Betűtípus: Windows Arial, macOS Helvetica; ha nincs, a libass tartaléka.
- Névkiírás: bal alsó harmad, áttetsző sötét sávon fehér név (nagyobb) és titulus (kisebb), 0,3 mp-es beúszással.

### `env.sh` javítása

A hiányzó programok ellenőrzése a `yt-dlp()` függvény definiálása előtt fut, vagy `type -P`-vel csak futtatható fájlt keres.

### SKILL.md

Rövidebb lesz: telepítés → felirat és átirat → fordulólista → javaslat ellenőrző képekkel → vágólista → `klip.mjs` → átadás. Az egyszerű vágás is a `klip.mjs`-en megy. Bekerül: vágólista-referencia, profilkezelés (csak kérésre), a „legütősebb rész” és a kötegelt kérés menete, a borító/zárókép „ne noszogass” szabálya. A kézi ffmpeg-parancsok kikerülnek; a hibatáblázat marad.

## 4. Hibakezelés

| Helyzet | Viselkedés |
|---|---|
| Hibás vágólista | letöltés előtt megáll; magyar üzenet a hely megnevezésével (pl. „2. klip, 1. szakasz: az ig legyen későbbi a tolnál”) |
| Hiányzó kép vagy profil | ugyanaz, mint fent |
| 403, nsig, challenge | üzenet: frissítés (`telepit-… --frissit`) |
| „Sign in to confirm you're not a bot” | üzenet: várni, majd a felhasználó engedélyével `--cookies-from-browser` |
| Csonka szakasz | egy újrapróba, majd tartalék út |
| Elakadt letöltés (nem halad, vagy túllépi az időkorlátot) | a csendőr leállítja a folyamatfát; szakasznál újrapróba, majd tartalék út; a teljes letöltésnél HIBA, „próbáld újra később” |
| Felirat vagy névkiírás kell, de az ffmpeg-ben nincs libass | letöltés előtt megáll, 2-es kód, a telepítőre utal |
| Azonos nevű kész klip a `$OUT`-ban, amelyet nem ez a munkamappa adott ki | letöltés előtt megáll, 2-es kód; a felhasználót kell megkérdezni (ugyanannak a klipnek az újrakészítése-e: csere csak jóváhagyással, különben más név) |
| A render alatt idegen, azonos nevű klip került a `$OUT`-ba | a formátum HIBA, nem írja felül, az új változat a `kesz/`-ben marad; jóváhagyásra a régi félretehető, és a vágás újrafuttatható (kézi másolást a `kiadott.json` nem jegyez fel) |
| A régi kimenet nem írható felül (nyitva van) | a formátum HIBA, az új változat a munkamappában marad, az üzenet megnevezi |
| ffmpeg-hiba | teljes kimenet a `naplo/` mappába; a jelentésben az utolsó 10 sor |
| Sikertelen ellenőrzés | a klip a munkamappában marad; a jelentés megnevezi az eltérést |

Félkész fájl nem kerül a `$OUT` mappába.

## 5. Tesztelés

- **Egységtesztek** (`deno test`, internet nélkül): `vagolista` (időformátumok, profil-összefésülés, minden hibaüzenet), `felirat` (tördelés, időeltolás több szakasznál és borítónál, javítások, `>>`/`[taps]` szűrése), `graf` (argumentumlisták jellemző vágólistákra), `fordulok` (fordulóhatárok egy kis minta-VTT-n).
- **Integrációs teszt**: ffmpeg-gel generált 60 mp-es próbavideó (`testsrc2` + szinuszhang) helyi forrásként; minden mód végigrenderelve (több szakasz, áttűnés, a négy borítómód, zárókép, felirat, névkiírás, 9:16 kivágás, 1:1 elmosott); az `ellenorzes` minden kimenetre OK.
- **Éles próba Windowson** egy 3 órás fórumvideón: a két meglévő klip a `klip.mjs`-sel; kétszakaszos klip áttűnéssel; 9:16 felirattal és névkiírással; kötegelt kérés 3–4 klippel; „legütősebb 30 mp”.
- **macOS**: kipróbálatlan; a README jelzi.

## Elfogadási feltételek

1. A fenti vágólista-példa minden mezője működik, és az eredmény átmegy az ellenőrzésen.
2. Minden kész klip −16 ±1 LUFS, csúcs ≤ −1 dBTP, sávhossz ±0,5 mp.
3. Ugyanarra a videóra adott második kérés nem tölti le újra a feliratot, és a már letöltött szakaszt sem.
4. Borító- és záróképre a skill nem kérdez rá, ha sem a kérés, sem a profil nem említi.
5. Az `env.sh` jelzi a hiányzó yt-dlp-t Windowson.
6. Az egység- és integrációs tesztek internet nélkül futnak és sikeresek.
