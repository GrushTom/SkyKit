"""无 Qt 证明：在子进程中屏蔽 PySide6/PyQt5/PyQt6，后端仍可导入并完成转换。"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BACKEND_SRC = ROOT / "python-backend" / "src"

_NO_QT_SCRIPT = textwrap.dedent(
    r"""
    import importlib.abc
    import json
    import sys
    import tempfile
    from pathlib import Path

    BLOCKED = {"PySide6", "PyQt5", "PyQt6", "shiboken6"}

    class QtBlocker(importlib.abc.MetaPathFinder):
        def find_spec(self, name, path=None, target=None):
            root = name.split(".")[0]
            if root in BLOCKED:
                raise ImportError(f"Qt is blocked in this test: {name}")
            return None

    sys.meta_path.insert(0, QtBlocker())

    import numpy as np
    from PIL import Image

    import sky_backend
    from sky_backend.services import convert_to_directory, inspect_image

    width, height = 512, 256
    x = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
    y = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    array = np.empty((height, width, 3), dtype=np.uint8)
    array[..., 0] = (x * 255.0).astype(np.uint8)
    array[..., 1] = ((1.0 - y) * 200.0 + 30.0).astype(np.uint8)
    array[..., 2] = (
        120.0 + 80.0 * np.sin(x[0] * 6.283 * 2)[None, :] * (1.0 - y)
    ).clip(0, 255).astype(np.uint8)

    work = Path(tempfile.mkdtemp(prefix="sky_backend_noqt_"))
    source = work / "in.png"
    Image.fromarray(array, mode="RGB").save(source)

    info = inspect_image(source)
    result = convert_to_directory(source, work / "out", face_size=256)

    loaded_qt = sorted(m for m in sys.modules if m.split(".")[0] in BLOCKED)
    payload = {
        "backend_version": sky_backend.__version__,
        "kind": info.kind,
        "face_count": len(result.face_paths),
        "sky_size": [result.texture_width, result.texture_height],
        "qt_modules": loaded_qt,
        "ok": True,
    }
    print(json.dumps(payload, ensure_ascii=False))
    """
)


def _run_blocked_qt_script() -> dict:
    env = dict(os.environ)
    env["PYTHONPATH"] = str(BACKEND_SRC)
    env["PYTHONIOENCODING"] = "utf-8"
    completed = subprocess.run(
        [sys.executable, "-c", _NO_QT_SCRIPT],
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=180,
    )
    assert completed.returncode == 0, f"子进程失败：{completed.stderr[-3000:]}"
    lines = [line for line in completed.stdout.splitlines() if line.strip()]
    assert len(lines) == 1, f"期望单行 JSON，实际：{completed.stdout[:500]}"
    return json.loads(lines[0])


def test_backend_runs_without_qt_importable() -> None:
    payload = _run_blocked_qt_script()
    assert payload["ok"] is True
    assert payload["qt_modules"] == [], f"后端不应导入任何 Qt 模块：{payload['qt_modules']}"
    assert payload["kind"] == "equirectangular"
    assert payload["face_count"] == 6
    assert payload["sky_size"] == [768, 512]
    assert payload["backend_version"]


def test_backend_package_import_does_not_touch_qt() -> None:
    """直接 import sky_backend 后也不应拉入 Qt（防止包级 __init__ 误导入）。"""
    script = textwrap.dedent(
        """
        import sys
        import sky_backend
        import sky_backend.services
        blocked = [m for m in sys.modules if m.split(".")[0] in {"PySide6", "PyQt5", "PyQt6"}]
        print("qt:" + ",".join(blocked))
        """
    )
    env = dict(os.environ)
    env["PYTHONPATH"] = str(BACKEND_SRC)
    completed = subprocess.run(
        [sys.executable, "-c", script],
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=120,
    )
    assert completed.returncode == 0, completed.stderr
    assert "qt:" in completed.stdout
    assert completed.stdout.strip() == "qt:", f"不应导入 Qt：{completed.stdout}"
