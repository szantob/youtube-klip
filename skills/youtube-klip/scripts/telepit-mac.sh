#!/bin/bash
# youtube-klip telepítő macOS-re. Nem kér jelszót.
#
#   bash telepit-mac.sh            hiányzó programok telepítése (yt-dlp, ffmpeg, ffprobe, deno)
#   bash telepit-mac.sh --frissit  ugyanez, és a yt-dlp frissítése
#   bash telepit-mac.sh --ellenoriz  csak kiírja, mi van meg és mi hiányzik
#
# Ha a Homebrew már fent van: brew install (ahhoz nem kell jelszó).
# Ha nincs: a programok a ~/.youtube-klip/bin mappába kerülnek, közvetlen letöltéssel.
# A Homebrew-t magát NEM telepíti, mert az rendszergazdai jelszót kér.

set -u
MODE="${1:-}"
BIN="$HOME/.youtube-klip/bin"
OUT="$HOME/Movies/Kivagasok"
TOOLS="yt-dlp ffmpeg ffprobe deno"
export PATH="$BIN:/opt/homebrew/bin:/usr/local/bin:$PATH"

say()  { printf '%s\n' "$*"; }
fail() { printf 'HIBA: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

[ "$(uname -s)" = "Darwin" ] || fail "Ez a telepítő macOS-re való."

# Apple Silicon akkor is, ha a shell Rosettában fut.
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then
  ARCH_FF=arm64; ARCH_DENO=aarch64
else
  ARCH_FF=amd64; ARCH_DENO=x86_64
fi

status() {
  local t missing=0
  for t in $TOOLS; do
    if have "$t"; then say "  OK       $t  ->  $(command -v "$t")"
    else say "  HIÁNYZIK $t"; missing=1; fi
  done
  return $missing
}

if [ "$MODE" = "--ellenoriz" ]; then
  say "youtube-klip, macOS ($ARCH_FF):"
  status; exit $?
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/youtube-klip.XXXXXX") || fail "Nem tudok ideiglenes mappát létrehozni."
trap 'rm -rf "$TMP"' EXIT

download() { # url cél
  curl -fsSL --retry 3 --retry-delay 2 --connect-timeout 20 -o "$2" "$1"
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
  path=$(curl -fsSL --connect-timeout 20 "https://ffmpeg.martin-riedl.de/" \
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

missing=""
for t in $TOOLS; do have "$t" || missing="$missing $t"; done

if [ -n "$missing" ]; then
  say "Hiányzik:$missing"
  if have brew; then
    pkgs=""
    for t in $missing; do
      case "$t" in ffprobe) p=ffmpeg ;; *) p="$t" ;; esac
      case " $pkgs " in *" $p "*) ;; *) pkgs="$pkgs $p" ;; esac
    done
    say "Homebrew-val telepítem:$pkgs"
    # shellcheck disable=SC2086
    HOMEBREW_NO_INSTALL_CLEANUP=1 brew install $pkgs || say "A brew install nem sikerült, közvetlen letöltéssel próbálom."
  fi
  for t in $missing; do
    have "$t" && continue
    say "Letöltés: $t -> $BIN"
    install_own "$t" || say "  NEM SIKERÜLT: $t"
  done
  # A curl-lel letöltött fájlon nincs karantén-jelölés; biztonságból törlöm, ha mégis lenne.
  xattr -dr com.apple.quarantine "$BIN" 2>/dev/null || true
fi

if [ "$MODE" = "--frissit" ] && have yt-dlp; then
  ytp=$(command -v yt-dlp)
  say "yt-dlp frissítése ($ytp)"
  if have brew && brew list yt-dlp >/dev/null 2>&1 && [ "$ytp" != "$BIN/yt-dlp" ]; then
    brew upgrade yt-dlp || true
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
  else
    say "  OK  $t: $v"
  fi
done
say "Kimeneti mappa: $OUT"

if [ $ok = 1 ]; then say "KÉSZ"; exit 0; fi
say "NEM TELJES. Ha a Homebrew nincs fent, és a letöltés sem ment, nézd meg az internetkapcsolatot, és futtasd újra."
exit 1
