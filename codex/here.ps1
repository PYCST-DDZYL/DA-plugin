# DA plugin, Codex (Windows): did DA already come up for this $DA / /DA?
# DA watches the chats and shows itself as the message arrives, then touches
# ~/.da-plugin/summoned. The $DA skill runs this first, inside the sandbox (it
# only reads a file), and runs start.ps1 only when this says to.
$f = Join-Path $HOME '.da-plugin\summoned'
if ((Test-Path $f) -and ((Get-Date) - (Get-Item $f).LastWriteTime).TotalSeconds -lt 120) {
  Write-Output 'DA is here: drag to move, scroll to resize, right-click for settings.'
} else {
  Write-Output 'DA is not up yet: run the start script.'
}
