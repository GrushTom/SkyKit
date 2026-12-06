"""兼容层（迁移过渡期）：旧导入路径 ``core.*`` 转发到 ``sky_backend.core.*``。

权威实现在 ``python-backend/src/sky_backend/core``；本包只做模块别名，
使旧 GUI 与既有测试在迁移期间保持可用。Python Core 自身不导入本包。

注意：这里使用静态 import（而不是 importlib 动态导入），以便 PyInstaller
能静态分析出依赖；打包后的旧 GUI 仍可正常导入。
"""

from __future__ import annotations

import sys

from sky_backend.core import (
    cubemap,
    equirectangular,
    image_adjust,
    image_detector,
    image_loader,
    optifine_converter,
    pack_builder,
)

_SUBMODULES = {
    "cubemap": cubemap,
    "equirectangular": equirectangular,
    "image_adjust": image_adjust,
    "image_detector": image_detector,
    "image_loader": image_loader,
    "optifine_converter": optifine_converter,
    "pack_builder": pack_builder,
}

for _name, _module in _SUBMODULES.items():
    sys.modules[f"{__name__}.{_name}"] = _module
    globals()[_name] = _module

del _name, _module, _SUBMODULES
