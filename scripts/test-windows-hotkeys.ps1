# Hosted Windows desktop test only: real OS dispatch, not physical keyboard or audio.
param([Parameter(Mandatory)][int]$ProcessId, [ValidateSet('default','alternate')][string]$Profile='default')
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:OS -ne 'Windows_NT') { throw 'Requires disposable hosted Windows runner.' }
if (-not ('VoiceHotkeyProbe' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class VoiceHotkeyProbe {
  public delegate bool EnumProc(IntPtr hwnd, IntPtr lparam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lparam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static bool InputDesktop() {
    IntPtr desktop=OpenInputDesktop(0,false,0x0100);
    if(desktop==IntPtr.Zero) return false;
    CloseDesktop(desktop); return true;
  }
  public static bool Visible(int pid,string title) {
    bool result=false;
    EnumWindows(delegate(IntPtr w,IntPtr l) {
      uint owner; GetWindowThreadProcessId(w,out owner);
      if(owner==(uint)pid && IsWindowVisible(w)) {
        StringBuilder text=new StringBuilder(256); GetWindowText(w,text,text.Capacity);
        if(text.ToString()==title) {result=true;return false;}
      }
      return true;
    },IntPtr.Zero); return result;
  }
  public static void Key(byte vk,bool down) { keybd_event(vk,0,down?0u:2u,UIntPtr.Zero); }
}
'@
}
$report = [ordered]@{result='FAIL'; profile=$Profile; talk='NOT_TESTED'; dismiss='NOT_TESTED'; physical_keyboard='NOT_TESTED'; physical_microphone='NOT_TESTED'}
if (-not [Environment]::UserInteractive -or -not [VoiceHotkeyProbe]::InputDesktop()) {
    $report.result = 'BLOCKED'; $report.reason = 'No interactive input desktop available'; return $report
}
function Invoke-Chord([byte]$Key) {
    try {
        [VoiceHotkeyProbe]::Key(0x11,$true)
        [VoiceHotkeyProbe]::Key(0x12,$true)
        [VoiceHotkeyProbe]::Key($Key,$true)
        Start-Sleep -Milliseconds 250
    } finally {
        [VoiceHotkeyProbe]::Key($Key,$false)
        [VoiceHotkeyProbe]::Key(0x12,$false)
        [VoiceHotkeyProbe]::Key(0x11,$false)
    }
}
function Wait-Orb([bool]$Expected) {
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {
        if ([VoiceHotkeyProbe]::Visible($ProcessId,'Local Voice Assistant') -eq $Expected) { return $true }
        Start-Sleep -Milliseconds 100
    } while ([DateTime]::UtcNow -lt $deadline)
    return $false
}
if ([VoiceHotkeyProbe]::Visible($ProcessId,'Local Voice Assistant')) { $report.reason='Orb unexpectedly visible at start'; return $report }
Invoke-Chord $(if ($Profile -eq 'alternate') {0x78} else {0x5A})
if (-not (Wait-Orb $true)) { $report.talk='FAIL'; return $report }
$report.talk='PASS'
Invoke-Chord $(if ($Profile -eq 'alternate') {0x79} else {0x58})
if (-not (Wait-Orb $false)) { $report.dismiss='FAIL'; return $report }
$report.dismiss='PASS'
$report.result='PASS'
return $report
