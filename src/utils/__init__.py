"""兼容层（迁移过渡期）：旧导入路径 ``utils.*`` 转发到 ``sky_backend.utils.*``。"""

from __future__ import annotations

import sys

from sky_backend.utils import image_utils, validation

_SUBMODULES = {"image_utils": image_utils, "validation": validation}

for _name, _module in _SUBMODULES.items():
    sys.modules[f"{__name__}.{_name}"] = _module
    globals()[_name] = _module

del _name, _module, _SUBMODULES
