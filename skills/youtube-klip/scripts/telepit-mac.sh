#!/bin/bash
# youtube-klip telepítő macOS-re. Nem kér jelszót.
#
#   bash telepit-mac.sh            hiányzó programok telepítése (yt-dlp, ffmpeg, ffprobe, deno)
#   bash telepit-mac.sh --frissit  ugyanez, és a yt-dlp frissítése
#   bash telepit-mac.sh --ellenoriz  csak kiírja, mi van meg és mi hiányzik
#
# ffmpeg és ffprobe: mindig a ~/.youtube-klip/bin mappába kerül (ffmpeg.martin-riedl.de),
#   mert a Homebrew ffmpeg-jében nincs libass, és nélküle nem lehet feliratot égetni.
#   Kivétel: ha a PATH-on elöl lévő ffmpeg már tud feliratot (van benne 'ass' szűrő).
# deno: közvetlen letöltés a GitHubról (a Homebrew régebbi macOS-en forrásból fordítaná).
# yt-dlp: Homebrew-val, ha fent van és van hozzá kész csomag (Apple Silicon, macOS 15+);
#   különben közvetlen letöltés a ~/.youtube-klip/bin mappába.
# A Homebrew-t magát NEM telepíti, mert az rendszergazdai jelszót kér.

set -u
MODE="${1:-}"
BIN="$HOME/.youtube-klip/bin"
OUT="$HOME/Movies/Kivagasok"
TOOLS="yt-dlp ffmpeg ffprobe deno"
export PATH="$BIN:/opt/homebrew/bin:/usr/local/bin:$PATH"
# A brew ne frissítse magát minden hívásnál (lassú, és a telepítő időkorlátba futhat).
export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_ENV_HINTS=1 HOMEBREW_NO_INSTALL_CLEANUP=1

say()  { printf '%s\n' "$*"; }
fail() { printf 'HIBA: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }
# Tud-e a PATH-on elöl lévő ffmpeg feliratot égetni ('ass' szűrő, libass).
ff_ass() { ffmpeg -hide_banner -filters 2>/dev/null | grep -q ' ass '; }

[ "$(uname -s)" = "Darwin" ] || fail "Ez a telepítő macOS-re való."

# Apple Silicon akkor is, ha a shell Rosettában fut.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then
  ARCH_FF=arm64; ARCH_DENO=aarch64
else
  ARCH_FF=amd64; ARCH_DENO=x86_64
fi

# Homebrew csak ott, ahol kész csomagot ad (Apple Silicon, macOS 15+); máshol forrásból fordítana.
brew_ok() {
  local major
  have brew || return 1
  [ "$ARCH_FF" = arm64 ] || return 1
  major=$(sw_vers -productVersion 2>/dev/null | cut -d. -f1)
  case "$major" in ''|*[!0-9]*) return 1 ;; esac
  [ "$major" -ge 15 ]
}

status() {
  local t missing=0
  for t in $TOOLS; do
    if ! have "$t"; then say "  HIÁNYZIK $t"; missing=1
    elif [ "$t" = ffmpeg ] && ! ff_ass; then
      say "  NEM JÓ   $t  ->  $(command -v "$t")  (nincs benne libass: nem tud feliratot égetni)"; missing=1
    else say "  OK       $t  ->  $(command -v "$t")"; fi
  done
  return $missing
}

if [ "$MODE" = "--ellenoriz" ]; then
  say "youtube-klip, macOS ($ARCH_FF):"
  status; exit $?
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/youtube-klip.XXXXXX") || fail "Nem tudok ideiglenes mappát létrehozni."
trap 'rm -rf "$TMP"' EXIT

# Elakadt átvitelnél (30 mp-ig 20 kB/s alatt) a curl feladja, és a --retry újrapróbálja; különben egy
# megakadt kapcsolat a Bash időkorlátjáig, üzenet nélkül várna. Teljes időkorlát (--max-time) szándékosan
# nincs: lassú, de haladó hálózaton a nagy zip minden próbálkozását elvágná. Folytatás (-C -) sincs: az
# újrapróbálás elölről, üres fájlba tölt, így nem keveredhet régi darab az újba. A sikertelen letöltés
# nem-nulla kóddal tér vissza (a && lánc megáll), a csonka zipet pedig az unzip ellenőrzése nem fogadja el.
download() { # url cél
  curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 20 --speed-limit 20000 --speed-time 30 -o "$2" "$1"
}

# Zipből kibontja a megadott nevű programot a BIN mappába (nem fix útvonalon keresi).
install_from_zip() { # zip név
  local dir="$TMP/unzip-$2" found
  rm -rf "$dir"; mkdir -p "$dir"
  unzip -q -o "$1" -d "$dir" || return 1
  found=$(find "$dir" -type f -name "$2" -not -path '*/__MACOSX/*' | head -n 1)
  [ -n "$found" ] || { say "  A zipben nincs '$2' nevű fájl:"; find "$dir" -type f | sed 's/^/    /'; return 1; }
  mv -f "$found" "$BIN/$2" && chmod +x "$BIN/$2"
}

# ffmpeg / ffprobe a martin-riedl.de-ről. Az átirányító cím néha 404-et ad,
# ezért újrapróbál, végül a főoldalról veszi ki a legfrissebb kiadás közvetlen címét.
get_ffbin() { # ffmpeg | ffprobe
  local name="$1" zip="$TMP/$1.zip" i path
  local url="https://ffmpeg.martin-riedl.de/redirect/latest/macos/$ARCH_FF/release/$name.zip"
  for i in 1 2 3 4 5; do
    download "$url" "$zip" && install_from_zip "$zip" "$name" && return 0
    sleep 2
  done
  path=$(curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 20 --speed-limit 20000 --speed-time 30 "https://ffmpeg.martin-riedl.de/" \
    | grep -oE "/download/macos/$ARCH_FF/[0-9]+_[0-9][0-9.]*/$name\.zip" | sort -u | sort -t/ -k5 -n | tail -n 1)
  [ -n "$path" ] || return 1
  say "  (tartalék cím: $path)"
  download "https://ffmpeg.martin-riedl.de$path" "$zip" && install_from_zip "$zip" "$name"
}

install_own() { # program
  case "$1" in
    yt-dlp)
      download "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos" "$TMP/yt-dlp" \
        && mv -f "$TMP/yt-dlp" "$BIN/yt-dlp" && chmod +x "$BIN/yt-dlp" ;;
    ffmpeg|ffprobe)
      get_ffbin "$1" ;;
    deno)
      download "https://github.com/denoland/deno/releases/latest/download/deno-$ARCH_DENO-apple-darwin.zip" "$TMP/deno.zip" \
        && install_from_zip "$TMP/deno.zip" deno ;;
  esac
}

say "youtube-klip telepítés, macOS ($ARCH_FF)"
mkdir -p "$BIN" "$OUT" || fail "Nem tudom létrehozni: $BIN vagy $OUT"

# ffmpeg és ffprobe együtt kerül a BIN mappába, ha a meglévő ffmpeg hiányzik vagy nem tud feliratot.
ff_csere=0
if ! have ffmpeg; then
  ff_csere=1
elif ! ff_ass; then
  ff_csere=1
  say "Az ffmpeg ($(command -v ffmpeg)) libass nélkül készült, nem tud feliratot égetni."
  say "Saját ffmpeg-et és ffprobe-ot teszek ide: $BIN (ez kerül előre a PATH-on)."
fi

missing=""
for t in $TOOLS; do
  case "$t" in
    ffmpeg|ffprobe) if [ $ff_csere = 1 ] || ! have "$t"; then missing="$missing $t"; fi ;;
    *) have "$t" || missing="$missing $t" ;;
  esac
done

if [ -n "$missing" ]; then
  say "Hiányzik:$missing"
  case " $missing " in
    *" yt-dlp "*)
      if brew_ok; then
        say "Homebrew-val telepítem: yt-dlp"
        # Itt kell a brew önfrissítése, különben egy régi, gyorsítótárazott formulából telepítene.
        env -u HOMEBREW_NO_AUTO_UPDATE brew install yt-dlp || say "A brew install nem sikerült, közvetlen letöltéssel próbálom."
      fi ;;
  esac
  for t in $missing; do
    # ffmpeg/ffprobe mindig a saját mappába; a többi csak, ha még mindig nincs meg.
    case "$t" in ffmpeg|ffprobe) ;; *) have "$t" && continue ;; esac
    say "Letöltés: $t -> $BIN"
    install_own "$t" || say "  NEM SIKERÜLT: $t"
  done
fi
# A curl-lel letöltött fájlon nincs karantén-jelölés; biztonságból törlöm, ha mégis lenne
# (a BIN mappa minden fájljáról, így az ffmpeg/ffprobe/deno/yt-dlp-ről is).
xattr -dr com.apple.quarantine "$BIN" 2>/dev/null || true

if [ "$MODE" = "--frissit" ] && have yt-dlp; then
  ytp=$(command -v yt-dlp)
  say "yt-dlp frissítése ($ytp)"
  if have brew && brew list yt-dlp >/dev/null 2>&1 && [ "$ytp" != "$BIN/yt-dlp" ]; then
    # Itt kell a brew önfrissítése, különben nem tudna az újabb yt-dlp-ről.
    env -u HOMEBREW_NO_AUTO_UPDATE brew upgrade yt-dlp || true
  else
    yt-dlp -U || true
  fi
fi

say ""
say "Ellenőrzés:"
ok=1
for t in $TOOLS; do
  if ! have "$t"; then say "  HIÁNYZIK  $t"; ok=0; continue; fi
  case "$t" in
    yt-dlp) v=$(yt-dlp --version 2>&1 | head -n 1) ;;
    deno)   v=$(deno --version 2>&1 | head -n 1) ;;
    *)      v=$("$t" -version 2>&1 | head -n 1 | cut -c1-60) ;;
  esac
  if [ -z "$v" ] || printf '%s' "$v" | grep -qiE 'killed|cannot be opened|bad CPU'; then
    say "  NEM INDUL $t ($(command -v "$t")): $v"; ok=0
  elif [ "$t" = ffmpeg ] && ! ff_ass; then
    say "  NEM JÓ  ffmpeg ($(command -v ffmpeg)): nincs benne libass, a felirat és a névkiírás nem fog menni"; ok=0
  else
    say "  OK  $t: $v"
  fi
done
say "Kimeneti mappa: $OUT"

if [ $ok = 1 ]; then say "KÉSZ"; exit 0; fi
say "NEM TELJES. Nézd meg az internetkapcsolatot, és futtasd újra (többször is futtatható)."
exit 1
