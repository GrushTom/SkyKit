# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for the mcSky Python sidecar (Task 09).

Build:
    .venv\\Scripts\\python.exe -m PyInstaller --noconfirm ^
        --distpath python-backend\\dist --workpath python-backend\\build ^
        python-backend\\sky-backend.spec

Output: python-backend/dist/sky-backend/ (onedir, includes sky-backend.exe).
"""

from pathlib import Path

spec_dir = Path(SPECPATH)
project_root = spec_dir.parent

analysis = Analysis(
    [str(spec_dir / "sidecar_entry.py")],
    pathex=[str(spec_dir / "src")],
    binaries=[],
    datas=[],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "matplotlib",
        "scipy",
        "pandas",
        "IPython",
        "jupyter",
        "pytest",
        "setuptools",
        "pip",
    ],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(analysis.pure, analysis.zipped_data, cipher=None)

exe = EXE(
    pyz,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="sky-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=None,
)

collect = COLLECT(
    exe,
    analysis.binaries,
    analysis.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="sky-backend",
)
