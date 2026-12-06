# PeerChat — Windows Firewall rules for LAN discovery + peer TLS.
#
# Static helper shipped next to PeerChat.exe (no generated TEMP .ps1).
# Prefer IT/GPO allowlisting when available; this script is for per-user installs.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File Configure-PeerChat-Firewall.ps1 -ExePath "C:\...\PeerChat.exe"
#   Elevate with RunAs when silent netsh fails (Settings → Network, or installer UAC).
#
# Profiles: domain + private only (not public).

param(
    [Parameter(Mandatory = $true)]
    [string]$ExePath,
    [switch]$Quiet
)

$ErrorActionPreference = "Stop"

function Write-Fw([string]$msg) {
    if (-not $Quiet) { Write-Host "  $msg" }
}

if (-not (Test-Path -LiteralPath $ExePath)) {
    Write-Error "PeerChat exe not found: $ExePath"
}

$exe = (Resolve-Path -LiteralPath $ExePath).Path
$profile = "domain,private"

function Invoke-Netsh([string[]]$NetshArgs) {
    $p = Start-Process -FilePath "netsh.exe" -ArgumentList $NetshArgs `
        -WindowStyle Hidden -Wait -PassThru `
        -ErrorAction SilentlyContinue
    return ($null -ne $p -and $p.ExitCode -eq 0)
}

function Test-PeerChatFirewall([string]$exePath) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "netsh.exe"
    $psi.Arguments = "advfirewall firewall show rule name=PeerChat LAN verbose"
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $show = $proc.StandardOutput.ReadToEnd()
    [void]$proc.StandardError.ReadToEnd()
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) { return $false }
    return ($show -match [regex]::Escape($exePath)) -and ($show -match '(?i)Enabled:\s+Yes')
}

Invoke-Netsh @("advfirewall", "firewall", "delete", "rule", "name=PeerChat LAN") | Out-Null
Invoke-Netsh @("advfirewall", "firewall", "delete", "rule", "name=PeerChat Ports") | Out-Null

$ok = $true
foreach ($proto in @("TCP", "UDP")) {
    foreach ($dir in @("in", "out")) {
        if (-not (Invoke-Netsh @(
            "advfirewall", "firewall", "add", "rule",
            "name=PeerChat LAN", "dir=$dir", "action=allow",
            "program=$exe", "protocol=$proto", "profile=$profile", "enable=yes"
        ))) { $ok = $false }
    }
}

if (-not (Invoke-Netsh @(
    "advfirewall", "firewall", "add", "rule", "name=PeerChat Ports",
    "dir=in", "action=allow", "protocol=TCP", "localport=9876-9899",
    "profile=$profile", "enable=yes"
))) { $ok = $false }
if (-not (Invoke-Netsh @(
    "advfirewall", "firewall", "add", "rule", "name=PeerChat Ports",
    "dir=in", "action=allow", "protocol=UDP", "localport=41234",
    "profile=$profile", "enable=yes"
))) { $ok = $false }
if (-not (Invoke-Netsh @(
    "advfirewall", "firewall", "add", "rule", "name=PeerChat Ports",
    "dir=out", "action=allow", "protocol=TCP", "remoteport=9876-9899",
    "profile=$profile", "enable=yes"
))) { $ok = $false }
if (-not (Invoke-Netsh @(
    "advfirewall", "firewall", "add", "rule", "name=PeerChat Ports",
    "dir=out", "action=allow", "protocol=UDP", "remoteport=41234",
    "profile=$profile", "enable=yes"
))) { $ok = $false }

if (Test-PeerChatFirewall $exe) {
    Write-Fw "Firewall: PeerChat LAN + Ports allowed (domain, private)"
    exit 0
}

if (-not $ok) {
    Write-Fw "Firewall: netsh reported failures (may need elevation)"
}
exit 1
