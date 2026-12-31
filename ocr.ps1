# Reads text from an image with Windows' built-in OCR, and finds the game's window.
# It never opens, reads or changes the game's process or files.
# Input frames: 1 byte command, 4 byte length, payload. 'O' = read this JPEG, 'F' = find the game window,
# 'S' = look at one column of the real screen (x, y, height) and tell how much of it is the panel's yellow edge,
# 'G' = go back to this window (8 byte handle), the same as clicking it in the taskbar. Only used after the full map closed.
param([string]$ProcessName = 'Endfield')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Drawing
[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
[StructLayout(LayoutKind.Sequential)] public struct Cursor { public int Size, Flags; public IntPtr Handle; public int X, Y; }
[DllImport("user32.dll")] public static extern bool GetCursorInfo(ref Cursor c);
'@
[void][Win.Api]::SetProcessDPIAware()
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Operation($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(-1); $t.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'en-US'))
$in = [Console]::OpenStandardInput()
function Read-Exact([int]$n) {
    $b = New-Object byte[] $n; $o = 0
    while ($o -lt $n) { $r = $in.Read($b, $o, $n - $o); if ($r -le 0) { exit 0 }; $o += $r }
    , $b
}
[Console]::Out.WriteLine((@{ ready = ($null -ne $engine) } | ConvertTo-Json -Compress))
while ($true) {
    $head = Read-Exact 5
    $len = [BitConverter]::ToInt32($head, 1)
    $data = if ($len -gt 0) { Read-Exact $len } else { $null }
    try {
        if ([char]$head[0] -eq 'F') {
            $p = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
            if ($p) { $h = $p.MainWindowHandle; $w = New-Object Win.Api+Rect; [void][Win.Api]::GetWindowRect($h, [ref]$w); $c = New-Object Win.Api+Cursor; $c.Size = [Runtime.InteropServices.Marshal]::SizeOf($c); [void][Win.Api]::GetCursorInfo([ref]$c); $r = @{ hwnd = [string]$h; cursor = ($c.Flags -band 1) -eq 1; x = $w.L; y = $w.T; width = $w.R - $w.L; height = $w.B - $w.T; front = ([Win.Api]::GetForegroundWindow() -eq $h); minimized = [Win.Api]::IsIconic($h) } }
            else { $r = @{ hwnd = $null } }
        }
        elseif ([char]$head[0] -eq 'G') { $r = @{ went = [Win.Api]::SetForegroundWindow([IntPtr][BitConverter]::ToInt64($data, 0)) } }
        elseif ([char]$head[0] -eq 'S') {
            $n = [BitConverter]::ToInt32($data, 8); $b = New-Object Drawing.Bitmap 1, $n; $g = [Drawing.Graphics]::FromImage($b); $hit = 0; $all = 0
            $g.CopyFromScreen([BitConverter]::ToInt32($data, 0) + 1, [BitConverter]::ToInt32($data, 4), 0, 0, $b.Size)
            for ($i = 6; $i -lt $n; $i += 12) { $c = $b.GetPixel(0, $i); $all++; if ($c.R -gt 190 -and $c.G -gt 170 -and $c.B -lt 100) { $hit++ } }
            $g.Dispose(); $b.Dispose(); $r = @{ edge = $hit / $all }
        }
        else {
            $ms = New-Object System.IO.MemoryStream(, $data)
            $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
            $dec = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
            $bmp = Wait-Operation ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
            $res = Wait-Operation ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
            $r = @{ lines = @($res.Lines | ForEach-Object { $word = $_.Words | Select-Object -First 1; @{ t = $_.Text; y = [int]$word.BoundingRect.Y } }) }
            $bmp.Dispose()
            $ms.Dispose()
        }
    }
    catch { $r = @{ error = $_.Exception.Message } }
    [Console]::Out.WriteLine(($r | ConvertTo-Json -Compress -Depth 4))
}
