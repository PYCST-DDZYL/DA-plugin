# Fallback launcher for Windows, used when Windows Script Host (launch.vbs) is
# switched off. Starts the buddy detached and returns at once.
$App = $PSScriptRoot
$Exe = Join-Path $App 'node_modules\electron\dist\electron.exe'
$argList = @("`"$App`"") + ($args | ForEach-Object { "`"$_`"" })
Start-Process -FilePath $Exe -ArgumentList $argList -WorkingDirectory $App
