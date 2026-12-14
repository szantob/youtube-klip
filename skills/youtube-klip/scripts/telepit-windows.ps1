# youtube-klip telepítő Windowsra (winget). Rendszergazdai jog nem kell.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1             hiányzók telepítése
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1 -Frissit    + yt-dlp frissítése
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1 -Ellenoriz  csak állapot
#
# Telepít: yt-dlp.yt-dlp, Gyan.FFmpeg (ffmpeg + ffprobe), DenoLand.Deno.
# Ha a meglévő ffmpeg nem tud feliratot égetni (nincs benne libass), a Gyan.FFmpeg-et akkor is telepíti.
# A futó shell PATH-ja a telepítés után nem frissül; az env.sh ezért külön megkeresi a programokat.

param([switch]$Frissit, [switch]$Ellenoriz)

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$Csomagok = @(
    @{ Id = 'yt-dlp.yt-dlp'; Exe = @('yt-dlp') },
    @{ Id = 'Gyan.FFmpeg';   Exe = @('ffmpeg', 'ffprobe') },
    @{ Id = 'DenoLand.Deno'; Exe = @('deno') }
)
$WingetDir = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet'
$Out = Join-Path $env:USERPROFILE 'Videos\Kivagasok'

function Find-Tool([string]$Name) {
    $cmd = Get-Command "$Name.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
    $helyek = @(
        (Join-Path $WingetDir 'Links'),
        (Join-Path $env:USERPROFILE '.deno\bin')
    )
    if ($env:ProgramFiles) { $helyek += (Join-Path $env:ProgramFiles 'WinGet\Links') }
    foreach ($h in $helyek) {
        $p = Join-Path $h "$Name.exe"
        if (Test-Path $p) { return $p }
    }
    $pk = Join-Path $WingetDir 'Packages'
    if (Test-Path $pk) {
        $hit = Get-ChildItem -Path $pk -Filter "$Name.exe" -Recurse -Depth 4 -File -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if ($hit) { return $hit.FullName }
    }
    return $null
}

# Az az ffmpeg, amelyet az env.sh is használ: elöl a WinGet\Links, utána a PATH (és a többi hely).
function Find-Ffmpeg {
    $l = Join-Path $WingetDir 'Links\ffmpeg.exe'
    if (Test-Path $l) { return $l }
    return Find-Tool 'ffmpeg'
}

# Tud-e az ffmpeg feliratot égetni ('ass' szűrő, libass)?
function Test-Ass([string]$Exe) {
    if (-not $Exe) { return $false }
    try { $f = & $Exe -hide_banner -filters 2>$null | Out-String } catch { return $false }
    return $f -match '(?m)^\s*\S+\s+ass\s+\S+->\S+'
}

function Find-Program([string]$Name) {
    if ($Name -eq 'ffmpeg') { return Find-Ffmpeg }
    return Find-Tool $Name
}

function Show-Status {
    $hiany = 0
    foreach ($c in $Csomagok) {
        foreach ($e in $c.Exe) {
            $p = Find-Program $e
            if (-not $p) { Write-Host ("  HIÁNYZIK {0}  ({1})" -f $e, $c.Id); $hiany++; continue }
            $st = 'OK      '; $as = ''
            if ($e -eq 'ffmpeg') {
                if (Test-Ass $p) { $as = '  felirat (libass): OK' } else { $st = 'NEM JÓ  '; $as = '  felirat (libass): NINCS'; $hiany++ }
            }
            Write-Host ("  {0} {1}  ->  {2}{3}" -f $st, $e, $p, $as)
        }
    }
    return $hiany
}

if ($Ellenoriz) {
    Write-Output 'youtube-klip, Windows:'
    $h = Show-Status
    if ($h -gt 0) { exit 1 } else { exit 0 }
}

$winget = Get-Command winget.exe -ErrorAction SilentlyContinue
if (-not $winget) {
    Write-Output 'HIBA: a winget nem érhető el. Telepítsd a Microsoft Store-ból az „App Installer” (Alkalmazástelepítő) alkalmazást, majd futtasd újra.'
    exit 1
}

Write-Output 'youtube-klip telepítés, Windows'
New-Item -ItemType Directory -Force -Path $Out | Out-Null

$wargs = @('-e', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity')

foreach ($c in $Csomagok) {
    $hianyzik = @($c.Exe | Where-Object { -not (Find-Tool $_) })
    if ($hianyzik.Count -eq 0) { continue }
    Write-Output ("Telepítés: {0} (hiányzik: {1})" -f $c.Id, ($hianyzik -join ', '))
    & winget install --id $c.Id @wargs
    if ($LASTEXITCODE -ne 0) { Write-Output ("  a winget kilépési kódja: {0}" -f $LASTEXITCODE) }
}

# Megvan az ffmpeg, de libass nélkül (nem tud feliratot és névkiírást égetni): a Gyan.FFmpeg tud.
$ff = Find-Ffmpeg
if ($ff -and -not (Test-Ass $ff)) {
    Write-Output ("Az ffmpeg ({0}) libass nélkül készült, nem tud feliratot égetni. Telepítés: Gyan.FFmpeg" -f $ff)
    & winget install --id Gyan.FFmpeg @wargs
    if ($LASTEXITCODE -ne 0) { Write-Output ("  a winget kilépési kódja: {0}" -f $LASTEXITCODE) }
}

if ($Frissit) {
    Write-Output 'yt-dlp frissítése (winget upgrade)'
    & winget upgrade --id yt-dlp.yt-dlp @wargs
}

Write-Output ''
Write-Output 'Ellenőrzés:'
$ok = $true
foreach ($c in $Csomagok) {
    foreach ($e in $c.Exe) {
        $p = Find-Program $e
        if (-not $p) { Write-Output ("  HIÁNYZIK  {0}" -f $e); $ok = $false; continue }
        $flag = if ($e -in @('yt-dlp', 'deno')) { '--version' } else { '-version' }
        $v = (& $p $flag 2>&1 | Select-Object -First 1) -as [string]
        if ($v.Length -gt 60) { $v = $v.Substring(0, 60) }
        $st = 'OK'; $as = ''
        if ($e -eq 'ffmpeg') {
            if (Test-Ass $p) { $as = '  felirat (libass): OK' } else { $st = 'NEM JÓ'; $as = '  felirat (libass): NINCS'; $ok = $false }
        }
        Write-Output ("  {0}  {1}: {2}  ({3}){4}" -f $st, $e, $v, $p, $as)
    }
}
Write-Output ("Kimeneti mappa: {0}" -f $Out)
if ($ok) { Write-Output 'KÉSZ'; exit 0 }
Write-Output 'NEM TELJES. Nézd meg a fenti winget-hibát, és futtasd újra.'
exit 1
