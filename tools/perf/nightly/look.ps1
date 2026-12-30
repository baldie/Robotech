# What the nightly run (#3865) must know of David's PC, one JSON line a look:
# how long since a key or the mouse, whether a full-screen app is up, how busy
# the graphics card is, and which of Tower's builders are running. It only
# reads. -Every 0 looks once; -KeepAwake stops the PC sleeping while this runs
# (it cannot wake one). It ends when its parent does.
param([int]$Every = 0, [int]$Parent = 0, [switch]$KeepAwake)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Pc {
	[StructLayout(LayoutKind.Sequential)] public struct LastInput { public uint size; public uint at; }
	[DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInput l);
	[DllImport("kernel32.dll")] static extern uint GetTickCount();
	[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
	[DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
	public static uint IdleMs() {
		LastInput l = new LastInput(); l.size = 8;
		if (!GetLastInputInfo(ref l)) throw new Exception("GetLastInputInfo failed");
		return unchecked(GetTickCount() - l.at);
	}
	public static int Screen() { int s; SHQueryUserNotificationState(out s); return s; }
}
"@
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED
if ($KeepAwake) { [void][Pc]::SetThreadExecutionState([uint32]2147483649) }
$builders = @()
$turn = 0
while ($true) {
	# The list of processes is the slow part: every tenth look is enough.
	if ($turn % 10 -eq 0) {
		$builders = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
			Where-Object { $_.CommandLine -match 'local-builder\.mjs"?\s+run\s+(\S+)' } |
			ForEach-Object { if ($_.CommandLine -match 'local-builder\.mjs"?\s+run\s+(\S+)') { $Matches[1] } })
	}
	$turn++
	$gpu = $null
	if ($Every -eq 0) {
		try {
			$gpu = [math]::Round((((Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage').CounterSamples |
				Measure-Object CookedValue -Sum).Sum), 1)
		} catch { }
	}
	[Console]::Out.WriteLine((ConvertTo-Json -Compress @{
		idleMs = [Pc]::IdleMs(); screen = [Pc]::Screen(); gpu = $gpu; builders = @($builders)
	}))
	if ($Every -eq 0) { break }
	if ($Parent -and -not (Get-Process -Id $Parent -ErrorAction SilentlyContinue)) { break }
	Start-Sleep -Milliseconds $Every
}
