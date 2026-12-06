"""MC 天空材质包工具 —— 程序入口。

用法::

    python src/main.py                 # 直接启动图形界面
    python src/main.py --open 图片.png  # 启动并自动载入指定图片
"""

from __future__ import annotations

import sys
from pathlib import Path

# 以 `python src/main.py` 方式运行时，把 src 目录与 Python Core 后端源码根加入模块搜索路径
# （打包后同样有效）。Python Core 已迁至 python-backend/src/sky_backend，
# 旧 GUI 通过 src/core 等兼容层导入，因此两个根都需要。
SRC_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SRC_DIR.parent
BACKEND_SRC_DIR = PROJECT_ROOT / "python-backend" / "src"
for _path in (str(BACKEND_SRC_DIR), str(SRC_DIR)):
    if _path not in sys.path:
        sys.path.insert(0, _path)


from ui.main_window import APP_TITLE, APP_VERSION, MainWindow, app_icon  # noqa: E402
from ui.theme import ThemeManager  # noqa: E402


def _parse_args(argv: list[str]) -> tuple[list[str], str | None]:
    """解析极简命令行参数：--open/-o 指定启动时载入的图片。"""
    rest: list[str] = [argv[0] if argv else "main.py"]
    open_path: str | None = None
    index = 1
    while index < len(argv):
        arg = argv[index]
        if arg in ("--open", "-o"):
            if index + 1 < len(argv):
                open_path = argv[index + 1]
                index += 2
                continue
            rest.append(arg)
            index += 1
            continue
        if arg.startswith("--open="):
            open_path = arg.split("=", 1)[1]
            index += 1
            continue
        rest.append(arg)
        index += 1
    return rest, open_path


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv if argv is None else argv)
    qt_args, open_path = _parse_args(args)

    from PySide6.QtWidgets import QApplication

    app = QApplication(qt_args)
    app.setApplicationName("MCSkyPackTool")
    app.setApplicationDisplayName(APP_TITLE)
    app.setApplicationVersion(APP_VERSION)
    app.setWindowIcon(app_icon())

    manager = ThemeManager.instance()
    manager.load_state()
    manager.apply_to_app(app)

    window = MainWindow()
    window.show()

    if open_path:
        path = Path(open_path)
        if path.is_file():
            window._start_load(str(path))  # noqa: SLF001 - 启动时载入指定图片
        else:
            window._log(f"找不到指定的图片：{open_path}")  # noqa: SLF001

    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
