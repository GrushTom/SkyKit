# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller 打包配置：MCSkyPackTool（onedir / 目录模式）。

用法（在仓库根目录执行）：
    .venv\\Scripts\\python.exe -m PyInstaller --noconfirm mcsky.spec
或直接运行打包脚本：
    powershell -ExecutionPolicy Bypass -File build_exe.ps1

产物：
    dist/MCSkyPackTool/MCSkyPackTool.exe   ← 双击运行
    dist/MCSkyPackTool/                    ← 整个目录一起分发，不能只拷 exe

为什么用 onedir 而不是 onefile：
    1. QtWebEngine 需要 QtWebEngineProcess.exe、icudtl.dat、*.pak、locales 等大量附属文件，
       onefile 会把它们全部压缩进单个 exe，每次启动都要解压到临时目录，首次启动明显变慢；
    2. onedir 目录结构清晰，预览页面 / 资源缺失时容易排查，杀软误报概率也相对更低；
    3. 本工具是桌面 GUI，分发时本来就是“整个文件夹压缩后发给用户”，onedir 体验足够。
"""

from pathlib import Path

# PyInstaller 执行 spec 时会注入 SPECPATH（spec 所在目录）；
# 直接用 py_compile / 普通 Python 解析时没有该变量，故做兼容处理。
try:
    SPEC_DIR = Path(SPECPATH).resolve()  # noqa: F821  (由 PyInstaller 注入)
except NameError:
    SPEC_DIR = Path.cwd().resolve()

SRC_DIR = SPEC_DIR / "src"
ENTRY_SCRIPT = SRC_DIR / "main.py"

# ---------------------------------------------------------------------------
# 随包资源：assets/preview 下的预览页面，以及可选的 assets/icons
# ---------------------------------------------------------------------------
datas = []
_missing = []


def add_data(rel_path: str, dest_dir: str) -> None:
    """按相对路径添加单个资源文件；文件不存在时记录警告而不是让打包失败。"""
    src = SPEC_DIR / rel_path
    if src.is_file():
        datas.append((str(src), dest_dir))
    else:
        _missing.append(rel_path)


def add_icon_dir(rel_dir: str = "assets/icons") -> None:
    """递归添加图标目录（目录可能不存在或为空，均为合法情况）。"""
    src = SPEC_DIR / rel_dir
    if not src.is_dir():
        _missing.append(rel_dir + "/（目录不存在，跳过）")
        return
    for file_path in sorted(src.rglob("*")):
        if file_path.is_file():
            rel_parent = file_path.parent.relative_to(src).as_posix()
            dest = rel_dir if rel_parent == "." else rel_dir + "/" + rel_parent
            datas.append((str(file_path), dest))


# 3D 预览页面：缺少任何一个文件都会导致预览白屏/黑屏，这里逐一显式声明。
add_data("assets/preview/preview.html", "assets/preview")
add_data("assets/preview/preview.js", "assets/preview")
add_data("assets/preview/preview.css", "assets/preview")
add_data("assets/preview/three.min.js", "assets/preview")
add_icon_dir("assets/icons")

for _item in _missing:
    print("[mcsky.spec] 警告：未找到资源 %s，已跳过" % _item)

# 应用图标（可选）：存在则作为 exe 图标，不存在则使用 PyInstaller 默认图标。
_icon_candidates = [
    SPEC_DIR / "assets" / "icons" / "app.ico",
    SPEC_DIR / "assets" / "icons" / "mcsky.ico",
    SPEC_DIR / "assets" / "icons" / "icon.ico",
    SPEC_DIR / "assets" / "icons" / "app_icon.png",  # PyInstaller 会用 Pillow 自动转 ico
]
APP_ICON = next((str(p) for p in _icon_candidates if p.is_file()), None)

# ---------------------------------------------------------------------------
# Fluent Blue 设计系统：主题 token / SVG 图标等数据文件需要一起打包
# ---------------------------------------------------------------------------
try:
    from PyInstaller.utils.hooks import collect_data_files, collect_submodules

    datas += collect_data_files("fluent_blue")
    _fluent_hidden = collect_submodules("fluent_blue")
except Exception as _exc:  # pragma: no cover - 打包环境异常时不让构建中断
    print("[mcsky.spec] 警告：收集 fluent_blue 资源失败：%s" % _exc)
    _fluent_hidden = []

# ---------------------------------------------------------------------------
# 隐式导入：QtWebEngine 的动态加载在静态分析中无法完全识别
# ---------------------------------------------------------------------------
hiddenimports = [
    "PySide6.QtWebEngineWidgets",
    "PySide6.QtWebEngineCore",
    "PySide6.QtWebChannel",
    # fluent_blue 在 compatibility 层用 importlib 动态加载 QtSvg（图标渲染），
    # PyInstaller 静态分析看不到，必须显式声明，否则打包后启动报
    # ModuleNotFoundError: No module named 'PySide6.QtSvg'。
    "PySide6.QtSvg",
    "PySide6.QtSvgWidgets",
] + _fluent_hidden

# ---------------------------------------------------------------------------
# 排除无关模块，减小体积（只排除确定用不到的重型库，避免误伤 Qt 内部依赖）
# ---------------------------------------------------------------------------
excludes = [
    "tkinter",
    "matplotlib",
    "scipy",
    "pandas",
    "IPython",
    "jupyter",
    "pytest",
    "setuptools",
    "pip",
]

a = Analysis(
    [str(ENTRY_SCRIPT)],
    pathex=[str(SRC_DIR), str(SPEC_DIR)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="MCSkyPackTool",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,  # 不启用 UPX：避免 QtWebEngine 的 DLL 被压缩后加载异常、启动更慢
    console=False,  # GUI 程序，不弹控制台窗口
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=APP_ICON,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="MCSkyPackTool",
)
