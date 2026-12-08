# SkyKit 界面截图：把窗口摆到固定尺寸/位置，截取客户区（所见即所得）
# 用法： powershell -ExecutionPolicy Bypass -File needed\demo\capture.ps1 -Name imported
param(
  [Parameter(Mandatory = $true)][string]$Name,
  [int]$Width = 1900,
  [int]$Height = 1060,
  [int]$Left = 0,
  [int]$Top = 0
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$proc = Get-Process skykit-desktop -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $proc) { Write-Error "SkyKit 没在运行（找不到 skykit-desktop 进程）"; exit 1 }

$h = $proc.MainWindowHandle
if ($h -eq [IntPtr]::Zero) { Write-Error "找不到 SkyKit 主窗口"; exit 1 }

[Cap]::SetWindowPos($h, [IntPtr]::Zero, $Left, $Top, $Width, $Height, 0x0004 -bor 0x0010) | Out-Null
[Cap]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 1400

$fg = [Cap]::GetForegroundWindow()
[uint32]$fgPid = 0
[Cap]::GetWindowThreadProcessId($fg, [ref]$fgPid) | Out-Null
if ($fgPid -ne $proc.Id) {
  Write-Warning "SkyKit 不在最前（前台 PID=$fgPid，SkyKit PID=$($proc.Id)），截出来可能是别的窗口。"
}

$r = New-Object Cap+RECT
[Cap]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top

$bmp = New-Object System.Drawing.Bitmap($w, $hh)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
$g.Dispose()

$outDir = Join-Path $PSScriptRoot "shots"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$out = Join-Path $outDir "$Name.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()

Write-Output "saved $out ($w x $hh)"
