# Puts a new version in place after the app has closed. Started by update.js.
# Only what the new version brings is replaced. If anything goes wrong, everything is put back as it was.
param([Parameter(Mandatory)][string]$Here, [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Version, [Parameter(Mandatory)][string]$Result, [switch]$Start, [string]$Arguments = '', [int]$Wait = 60, [switch]$Launch)
$ErrorActionPreference = 'Stop'
if ($Launch) {
    $q = { param($v) '"' + ($v -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"' }; $line = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ' + (& $q $PSCommandPath)
    foreach ($k in 'Here', 'Name', 'Version', 'Result', 'Arguments') { $v = Get-Variable $k -ValueOnly; if ($v) { $line += " -$k " + (& $q $v) } }; if ($Start) { $line += ' -Start' }
    Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $line -WindowStyle Hidden -WorkingDirectory (Split-Path $PSCommandPath); exit
}
$Here = $Here.TrimEnd('\'); $box = Join-Path $Here '.update'; $new = Join-Path $box "new\$Name"; $old = Join-Path $Here '.old'
$done = New-Object System.Collections.ArrayList; $out = @{ ok = $false; version = $Version; busy = $false; error = '' }
function Move-Patiently([string]$From, [string]$To, [int]$Tries = 20) { # a virus scanner may hold a new file for a moment
    for ($i = 1; ; $i++) { try { if ([IO.Directory]::Exists($From)) { [IO.Directory]::Move($From, $To) } else { [IO.File]::Move($From, $To) }; return } catch { if ($i -ge $Tries) { throw }; Start-Sleep -Milliseconds 250 } }
}
function Test-Running { foreach ($p in Get-Process) { $at = $null; try { $at = $p.Path } catch { }; if ($at -and $at.StartsWith("$Here\", [StringComparison]::OrdinalIgnoreCase)) { return $true } }; $false }
try {
    $until = (Get-Date).AddSeconds($Wait)
    while (Test-Running) { if ((Get-Date) -gt $until) { $out.busy = $true; throw 'The app was still running.' }; Start-Sleep -Milliseconds 200 }
    if (-not [IO.File]::Exists((Join-Path $new "$Name.exe"))) { throw 'The new version is not there.' }
    if ([IO.Directory]::Exists($old)) { [IO.Directory]::Delete($old, $true) }
    [void][IO.Directory]::CreateDirectory($old)
    foreach ($e in [IO.Directory]::GetFileSystemEntries($new)) {
        $n = [IO.Path]::GetFileName($e); $at = Join-Path $Here $n; $step = @{ n = $n; out = $false; in = $false }; [void]$done.Add($step)
        if ([IO.File]::Exists($at) -or [IO.Directory]::Exists($at)) { Move-Patiently $at (Join-Path $old $n); $step.out = $true }
        Move-Patiently $e $at; $step.in = $true
    }
    $out.ok = $true
} catch {
    $out.error = $_.Exception.Message
    for ($i = $done.Count - 1; $i -ge 0; $i--) {
        $s = $done[$i]; $at = Join-Path $Here $s.n
        try { if ($s.in) { Move-Patiently $at (Join-Path $new $s.n) }; if ($s.out) { Move-Patiently (Join-Path $old $s.n) $at 60 } } catch { $out.error += " Not put back: $($s.n)." }
    }
}
[IO.File]::WriteAllText($Result, ($out | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding($false)))
if ($out.ok) { foreach ($d in $old, $box) { try { [IO.Directory]::Delete($d, $true) } catch { } } } # what stays is cleared at the next start
elseif ([IO.Directory]::Exists($old) -and -not [IO.Directory]::GetFileSystemEntries($old).Count) { try { [IO.Directory]::Delete($old) } catch { } }
if ($Start) { $exe = Join-Path $Here "$Name.exe"; if ($Arguments) { Start-Process -FilePath $exe -ArgumentList $Arguments -WorkingDirectory $Here } else { Start-Process -FilePath $exe -WorkingDirectory $Here } }
