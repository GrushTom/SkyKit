<#
.SYNOPSIS
    将 MCSkyPackTool 打包为 Windows 桌面程序（PyInstaller，onedir 目录模式）。

.DESCRIPTION
    在仓库根目录执行：
        powershell -ExecutionPolicy Bypass -File build_exe.ps1

    清理 PyInstaller 缓存后重新打包：
        powershell -ExecutionPolicy Bypass -File build_exe.ps1 -Clean

    前置条件：
        1. 已创建 .venv 并安装 requirements-dev.txt（其中包含 pyinstaller）；
        2. 仓库根目录存在 mcsky.spec（本脚本使用它，不再重复传参）。

    产物：
        dist\MCSkyPackTool\MCSkyPackTool.exe
        分发时需要拷贝整个 dist\MCSkyPackTool 目录，不能只拷 exe。

.NOTES
    脚本使用 UTF-8（带 BOM）保存，便于 Windows PowerShell 5.1 正确显示中文。
#>
[CmdletBinding()]
param(
    # 是否在打包前清理 PyInstaller 的缓存与旧构建目录
    [switch]$Clean
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Write-Step {
    param([string]$Message)
    Write-Host "`n[build] $Message" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host "[ ok ] $Message" -ForegroundColor Green
}

function Write-Tip {
    param([string]$Message)
    Write-Host "[warn] $Message" -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# 1. 确认 spec 存在
# ---------------------------------------------------------------------------
$specPath = Join-Path $PSScriptRoot 'mcsky.spec'
if (-not (Test-Path -LiteralPath $specPath)) {
    throw "未找到打包配置 mcsky.spec。请在项目根目录运行本脚本（当前目录：$PSScriptRoot）。"
}

# ---------------------------------------------------------------------------
# 2. 选择 Python 解释器：优先使用项目内 .venv
# ---------------------------------------------------------------------------
$venvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (Test-Path -LiteralPath $venvPython) {
    $python = $venvPython
    Write-Ok "使用项目虚拟环境：$python"
}
else {
    $pythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if (-not $pythonCmd) {
        throw "未找到 Python。请先安装 Python 3.11+，或在项目根目录创建虚拟环境：python -m venv .venv"
    }
    $python = $pythonCmd.Source
    Write-Tip "未找到 .venv，改用系统 Python：$python"
    Write-Tip "建议先在本目录执行：python -m venv .venv; .venv\Scripts\activate; pip install -r requirements-dev.txt"
}

$pythonVersion = (& $python -c "import sys; print('.'.join(map(str, sys.version_info[:3])))").Trim()
Write-Host "       Python 版本：$pythonVersion"

# ---------------------------------------------------------------------------
# 3. 检查 PyInstaller 是否可用
# ---------------------------------------------------------------------------
Write-Step '检查 PyInstaller'
# 注意：不要直接 `python -c "import PyInstaller"`。
# Windows PowerShell 5.1 会把原生命令的 stderr 当成错误记录，配合
# $ErrorActionPreference='Stop' 会在缺包时直接抛出 NativeCommandError，
# 从而跳过下面这段更友好的中文提示。这里改为无异常探测。
$pyiProbe = ''
try {
    $pyiProbe = (& $python -c "import importlib.util as u; print('yes' if u.find_spec('PyInstaller') else '')" 2>$null)
} catch {
    $pyiProbe = ''
}
if (($LASTEXITCODE -ne 0) -or ("$pyiProbe".Trim() -ne 'yes')) {
    throw @"
当前 Python 环境未安装 PyInstaller，无法打包。
请先执行：
    $python -m pip install -r requirements-dev.txt
"@
}
$pyiVersion = (& $python -c "import PyInstaller; print(PyInstaller.__version__)" 2>$null).Trim()
Write-Ok "PyInstaller $pyiVersion"

# ---------------------------------------------------------------------------
# 4. 调用 PyInstaller 打包
# ---------------------------------------------------------------------------
$pyiArgs = @('-m', 'PyInstaller', '--noconfirm', 'mcsky.spec')
if ($Clean) {
    $pyiArgs += '--clean'
}

Write-Step ("开始打包：python " + ($pyiArgs -join ' '))
& $python @pyiArgs
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller 打包失败（退出码 $LASTEXITCODE），请查看上方日志定位缺失的依赖或资源。"
}

# ---------------------------------------------------------------------------
# 5. 校验产物并给出提示
# ---------------------------------------------------------------------------
$distDir = Join-Path $PSScriptRoot 'dist\MCSkyPackTool'
$exePath = Join-Path $distDir 'MCSkyPackTool.exe'
if (-not (Test-Path -LiteralPath $exePath)) {
    throw "打包流程已结束，但未找到产物：$exePath"
}

$exeSizeMb = [math]::Round((Get-Item -LiteralPath $exePath).Length / 1MB, 1)
Write-Ok "打包成功：$exePath（主程序约 $exeSizeMb MB）"

Write-Host ''
Write-Host '下一步：'
Write-Host "    1. 先在本机运行 $exePath 做一次冒烟测试（导入图片 → 生成材质包）。"
Write-Host "    2. 分发时请压缩整个目录：$distDir"
Write-Host '    3. 目标机器不需要安装 Python，但需要可用的显卡驱动（3D 预览依赖 QtWebEngine/WebGL）。'
