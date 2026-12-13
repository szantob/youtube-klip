# youtube-klip telepítő Windowsra (winget). Rendszergazdai jog nem kell.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1             hiányzók telepítése
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1 -Frissit    + yt-dlp frissítése
#   powershell -NoProfile -ExecutionPolicy Bypass -File telepit-windows.ps1 -Ellenoriz  csak állapot
#
# Telepít: yt-dlp.yt-dlp, Gyan.FFmpeg (ffmpeg + ffprobe), DenoLand.Deno.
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

function Show-Status {
    $hiany = 0
    foreach ($c in $Csomagok) {
        foreach ($e in $c.Exe) {
            $p = Find-Tool $e
            if ($p) { Write-Host ("  OK       {0}  ->  {1}" -f $e, $p) }
            else    { Write-Host ("  HIÁNYZIK {0}  ({1})" -f $e, $c.Id); $hiany++ }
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

if ($Frissit) {
    Write-Output 'yt-dlp frissítése (winget upgrade)'
    & winget upgrade --id yt-dlp.yt-dlp @wargs
}

Write-Output ''
Write-Output 'Ellenőrzés:'
$ok = $true
foreach ($c in $Csomagok) {
    foreach ($e in $c.Exe) {
        $p = Find-Tool $e
        if (-not $p) { Write-Output ("  HIÁNYZIK  {0}" -f $e); $ok = $false; continue }
        $flag = if ($e -in @('yt-dlp', 'deno')) { '--version' } else { '-version' }
        $v = (& $p $flag 2>&1 | Select-Object -First 1) -as [string]
        if ($v.Length -gt 60) { $v = $v.Substring(0, 60) }
        Write-Output ("  OK  {0}: {1}  ({2})" -f $e, $v, $p)
    }
}
Write-Output ("Kimeneti mappa: {0}" -f $Out)
if ($ok) { Write-Output 'KÉSZ'; exit 0 }
Write-Output 'NEM TELJES. Nézd meg a fenti winget-hibát, és futtasd újra.'
exit 1
