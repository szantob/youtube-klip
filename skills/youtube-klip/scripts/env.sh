# youtube-klip környezet. Minden Bash-parancs elején be kell tölteni:
#
#   source "<skill mappája>/scripts/env.sh"
#
# A Claude Code Bash-hívásai között a változók nem maradnak meg, ezért kell mindig újra.
# Beállítja:
#   PATH        hogy a yt-dlp, ffmpeg, ffprobe és deno megtalálható legyen
#   OUT         ide kerülnek a kész klipek (macOS: ~/Movies/Kivagasok, Windows: %USERPROFILE%\Videos\Kivagasok)
#   WORK        munkamappa ($OUT/munka): felirat, átirat, teljes letöltés
#   YK_SCRIPTS  a skill scripts mappája
#   YK_OS       mac | windows | linux
# Ha valamelyik program hiányzik, kiírja, és a telepítőt kell futtatni.
# bash-ben és zsh-ban (macOS alapértelmezett) is működik.

# Másodszori betöltésnél az előző yt-dlp() függvény (lent) elfedné a hiányzó yt-dlp-t a `command -v` elől.
unset -f yt-dlp 2>/dev/null || true

if [ -n "${ZSH_VERSION:-}" ]; then
  eval 'YK_SCRIPTS=${${(%):-%x}:A:h}'
else
  YK_SCRIPTS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
fi

case "$(uname -s)" in
  Darwin)
    YK_OS=mac
    PATH="$HOME/.youtube-klip/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
    OUT="$HOME/Movies/Kivagasok"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    YK_OS=windows
    # A winget a futó shell PATH-ját nem frissíti. A programok vagy a Links mappában vannak
    # (szimbolikus link), vagy – ha linket nem tud létrehozni – a Packages alatti saját mappájukban.
    _yk_la=$(cygpath -u "$LOCALAPPDATA")
    PATH="$_yk_la/Microsoft/WinGet/Links:$(cygpath -u "$USERPROFILE")/.deno/bin:$PATH"
    if [ -n "${PROGRAMFILES:-}" ]; then
      PATH="$PATH:$(cygpath -u "$PROGRAMFILES")/WinGet/Links"
    fi
    for _yk_exe in yt-dlp ffmpeg ffprobe deno; do
      if ! command -v "$_yk_exe" >/dev/null 2>&1 && [ -d "$_yk_la/Microsoft/WinGet/Packages" ]; then
        _yk_hit=$(find "$_yk_la/Microsoft/WinGet/Packages" -maxdepth 5 -type f -iname "$_yk_exe.exe" 2>/dev/null | head -n 1)
        [ -n "$_yk_hit" ] && PATH="$(dirname "$_yk_hit"):$PATH"
      fi
    done
    unset _yk_la _yk_exe _yk_hit
    # Csőbe írva a yt-dlp a konzol kódlapját használná, és elrontaná az ékezeteket a kiírt címben.
    # A függvényt a hiányellenőrzés UTÁN definiáljuk, különben a `command -v` a függvényt találná meg.
    _yk_utf8=1
    # Vegyes alakú útvonal (C:/Users/...): a Git Bash és a Windows-os programok is értik.
    OUT="$(cygpath -m "$USERPROFILE")/Videos/Kivagasok"
    YK_SCRIPTS=$(cygpath -m "$YK_SCRIPTS")
    ;;
  *)
    YK_OS=linux
    PATH="$HOME/.youtube-klip/bin:$HOME/.local/bin:$HOME/.deno/bin:$PATH"
    OUT="$HOME/Videos/Kivagasok"
    ;;
esac

WORK="$OUT/munka"
export PATH OUT WORK YK_SCRIPTS YK_OS
mkdir -p "$WORK" 2>/dev/null

_yk_missing=""
for _yk_exe in yt-dlp ffmpeg ffprobe deno; do
  command -v "$_yk_exe" >/dev/null 2>&1 || _yk_missing="$_yk_missing $_yk_exe"
done
if [ -n "$_yk_missing" ]; then
  echo "youtube-klip: HIÁNYZIK:$_yk_missing  -> futtasd a telepítőt (lásd SKILL.md, Telepítés)" >&2
fi
unset _yk_missing _yk_exe
if [ -n "${_yk_utf8:-}" ]; then
  yt-dlp() { command yt-dlp --encoding utf-8 "$@"; }
fi
unset _yk_utf8
