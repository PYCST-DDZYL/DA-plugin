' Starts the buddy with no console window and returns at once (Windows).
' Any arguments (e.g. --claude-pid=1234) are passed on to the app.
' A second start is harmless: the app keeps a single instance.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
exe = dir & "\node_modules\electron\dist\electron.exe"
args = ""
For Each a In WScript.Arguments
  args = args & " """ & a & """"
Next
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = dir
sh.Run """" & exe & """ """ & dir & """" & args, 0, False
