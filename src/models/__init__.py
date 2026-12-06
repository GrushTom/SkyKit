"""兼容层（迁移过渡期）：旧导入路径 ``models.*`` 转发到 ``sky_backend.models.*``。"""

from __future__ import annotations

import sys

from sky_backend.models import settings as _settings
from sky_backend.models import *  # noqa: F401,F403
from sky_backend.models.settings import *  # noqa: F401,F403

sys.modules[f"{__name__}.settings"] = _settings
settings = _settings

del _settings
