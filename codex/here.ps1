# DA plugin, Codex (Windows): did DA already come up for this $DA / /DA?
# DA watches the chats and shows itself as the message arrives, then writes a
# note beside this script (codex/.summoned) and in ~/.da-plugin/summoned. The
# $DA skill runs this first, inside the sandbox (it only reads a file), and
# runs start.ps1 only when this says to.
$fresh = $false
foreach ($f in @((Join-Path $PSScriptRoot '.summoned'), (Join-Path $HOME '.da-plugin\summoned'))) {
  try {
    if ((Test-Path -LiteralPath $f) -and ((Get-Date) - (Get-Item -LiteralPath $f).LastWriteTime).TotalSeconds -lt 120) { $fresh = $true }
  } catch {}
}
if ($fresh) {
  Write-Output 'DA is here: drag to move, scroll to resize, right-click for settings.'
} else {
  Write-Output 'DA is not up yet: run the start script.'
}
