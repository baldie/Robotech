' Starts the `npm run latest` watcher with no window (#1378). The logon task
' that `npm run latest:install` registers runs this through wscript.exe, which
' itself has no console. Arguments: the node.exe path, then latest.mjs.
Set args = WScript.Arguments
cmd = """" & args(0) & """ """ & args(1) & """"
CreateObject("WScript.Shell").Run cmd, 0, False
