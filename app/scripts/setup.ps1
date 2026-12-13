# DA plugin one-time setup for Windows. Needs nothing but Windows' own PowerShell.
#  1. downloads Electron (the window the buddy lives in), checks its SHA-256
#  2. downloads Live2D Cubism Core (Live2D's own runtime, not kept in the repo)
# Safe to run again: it skips what is already there. Exit code 0 = ready.
$ErrorActionPreference = 'Stop'
# Started from PowerShell 7 (as Antigravity and some terminals run commands),
# Windows PowerShell inherits 7's module path and misses its own cmdlets
# (Get-FileHash, Expand-Archive): point it back at its own modules.
if ($PSVersionTable.PSEdition -eq 'Desktop') {
  $env:PSModulePath = @(
    (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'WindowsPowerShell\Modules'),
    (Join-Path $env:ProgramFiles 'WindowsPowerShell\Modules'),
    (Join-Path $PSHOME 'Modules')
  ) -join ';'
}
$ProgressPreference = 'SilentlyContinue' # the progress bar makes downloads very slow
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Version = '33.4.11'
$Sha256 = @{
  'x64'   = 'f64c8a5a81d9b420b636fdba13e180f49d69f2198e1d86a8b01f858b17a9483c'
  'arm64' = '9de9644304115cce6f7984648bfff72b68b5531cd183416fa138d86e710d591d'
}
$App = Split-Path -Parent $PSScriptRoot
$Dist = Join-Path $App 'node_modules\electron\dist'
$Exe = Join-Path $Dist 'electron.exe'
$Core = Join-Path $App 'vendor\live2dcubismcore.min.js'
$CoreUrl = 'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js'

# Straight to stdout: Write-Output inside a function would become part of its return value.
function Say($m) { [Console]::Out.WriteLine("[DA setup] $m") }

function Get-File($urls, $out) {
  foreach ($u in $urls) {
    try {
      Say "Downloading $u"
      Invoke-WebRequest -Uri $u -OutFile $out -UseBasicParsing -TimeoutSec 600
      return $true
    } catch {
      Say "  failed: $($_.Exception.Message)"
    }
  }
  return $false
}

try {
  if (Test-Path $Exe) {
    Say 'Electron already installed.'
  } else {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
    $name = "electron-v$Version-win32-$arch.zip"
    $zip = Join-Path $env:TEMP "da-plugin-$name"
    $ok = (Test-Path $zip) -and ((Get-FileHash $zip -Algorithm SHA256).Hash -eq $Sha256[$arch])
    if (-not $ok) {
      Say "Downloading Electron $Version ($arch, about 100 MB, once)..."
      # GitHub first, then a mirror that works from mainland China.
      $urls = @(
        "https://github.com/electron/electron/releases/download/v$Version/$name",
        "https://npmmirror.com/mirrors/electron/$Version/$name"
      )
      if ($env:ELECTRON_MIRROR) { $urls = @("$($env:ELECTRON_MIRROR.TrimEnd('/'))/$Version/$name") + $urls }
      if (-not (Get-File $urls $zip)) { throw 'Electron could not be downloaded. Check the network or proxy, then type /DA to try again.' }
      $hash = (Get-FileHash $zip -Algorithm SHA256).Hash
      if ($hash -ne $Sha256[$arch]) {
        Remove-Item $zip -Force
        throw "Electron download is damaged (SHA-256 mismatch). Type /DA to try again."
      }
    }
    Say 'Unpacking Electron...'
    if (Test-Path $Dist) { Remove-Item $Dist -Recurse -Force }
    New-Item -ItemType Directory -Force $Dist | Out-Null
    $tar = Join-Path $env:SystemRoot 'System32\tar.exe' # fast; built into Windows 10 1803+
    if (Test-Path $tar) { & $tar -xf $zip -C $Dist }
    if (-not (Test-Path $Exe)) { Expand-Archive -LiteralPath $zip -DestinationPath $Dist -Force }
    if (-not (Test-Path $Exe)) { throw "Electron could not be unpacked into $Dist." }
    Set-Content -Path (Join-Path $App 'node_modules\electron\path.txt') -Value 'electron.exe' -NoNewline
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Say 'Electron ready.'
  }

  if ((Test-Path $Core) -and ((Get-Item $Core).Length -gt 100000)) {
    Say 'Cubism Core already present.'
  } else {
    New-Item -ItemType Directory -Force (Split-Path $Core) | Out-Null
    $tmp = "$Core.part"
    if (-not (Get-File @($CoreUrl) $tmp)) { throw "Live2D Cubism Core could not be downloaded from $CoreUrl. Type /DA to try again." }
    if ((Get-Item $tmp).Length -lt 100000) { Remove-Item $tmp -Force; throw 'Live2D Cubism Core download looks incomplete. Type /DA to try again.' }
    Move-Item $tmp $Core -Force
    Say 'Cubism Core ready.'
  }
  Say 'Done.'
  exit 0
} catch {
  Say "ERROR: $($_.Exception.Message)"
  exit 1
}
