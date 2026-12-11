# DA plugin, Codex (Windows): bring DA up from inside the sandbox, if it runs.
# Run by the $DA skill first (from Codex, ChatGPT Work or Chat). It only reads:
# a running DA sees this script start and comes up, then writes a note beside
# it (codex/.summoned) and in ~/.da-plugin/summoned. A $DA in a Codex chat may
# have brought DA up already, as the message arrived. Only when no note comes
# does the skill run start.ps1 (outside the sandbox).
$notes = @((Join-Path $PSScriptRoot '.summoned'), (Join-Path $HOME '.da-plugin\summoned'))
function Get-NoteAge {
  $best = [double]::MaxValue
  foreach ($f in $notes) {
    try {
      if (Test-Path -LiteralPath $f) { $best = [Math]::Min($best, ((Get-Date) - (Get-Item -LiteralPath $f).LastWriteTime).TotalSeconds) }
    } catch {}
  }
  $best
}
$here = 'DA is here: drag to move, scroll to resize, right-click for settings.'
if ((Get-NoteAge) -lt 30) { Write-Output $here; exit 0 }
$until = (Get-Date).AddSeconds(3)
while ((Get-Date) -lt $until) {
  Start-Sleep -Milliseconds 200
  if ((Get-NoteAge) -lt 4) { Write-Output $here; exit 0 }
}
Write-Output 'DA is not running: run the start script.'
