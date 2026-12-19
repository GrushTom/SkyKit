"""数据模型与全局常量。

这里的常量是整个工具共享的"契约"：
- FACE_ORDER 决定 sky0.png 中 6 个格子的顺序（左上到右下）。
- MC_VERSIONS 提供 pack.mcmeta 的 pack_format 映射。
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from enum import Enum
from typing import Any

# ---------------------------------------------------------------------------
# 分辨率
# ---------------------------------------------------------------------------

#: 允许的单面分辨率
FACE_SIZES: tuple[int, ...] = (256, 512, 1024, 2048)
DEFAULT_FACE_SIZE = 1024

# ---------------------------------------------------------------------------
# 六个面
# ---------------------------------------------------------------------------

#: sky0.png 中六个格子的顺序（左上 -> 右 -> 下一行左 -> ...）
#: 该顺序依据 OptiFine CustomSkyLayer 的真实渲染代码推导：
#: 格子 0=底面, 1=顶面, 2=东面, 3=南面, 4=西面, 5=北面。
FACE_ORDER: tuple[str, ...] = ("bottom", "top", "east", "south", "west", "north")

#: 面名称 -> 中文名
FACE_LABELS_ZH: dict[str, str] = {
    "bottom": "底面",
    "top": "顶面",
    "east": "东面",
    "south": "南面",
    "west": "西面",
    "north": "北面",
}

#: CubeTheSphere（CTS）的六面方位命名与显示顺序。
#: 用于「按 CTS 方位导出六面图」：文件名形如 ``{原文件名}_{方位名}.png``。
CTS_FACE_ORDER: tuple[str, ...] = ("bottom", "top", "back", "left", "front", "right")

#: 内部面名称 -> CTS 方位名。
#: 依据用户提供的 CTS 源输出与实机验证图（needed/cloud1.png）反推：
#: 同名面不旋转地放进 sky0.png 的对应格子后游戏内显示正确，因此
#: back=东面(+X)、left=南面(+Z)、front=西面(-X)、right=北面(-Z)。
CTS_NAME_FOR_FACE: dict[str, str] = {
    "bottom": "bottom",
    "top": "top",
    "east": "back",
    "south": "left",
    "west": "front",
    "north": "right",
}

#: CTS 方位名 -> 内部面名称
CTS_FACE_FOR_NAME: dict[str, str] = {value: key for key, value in CTS_NAME_FOR_FACE.items()}

#: 天空纹理的网格列数（3 列 x 2 行）
SKY_GRID_COLS = 3
SKY_GRID_ROWS = 2


# ---------------------------------------------------------------------------
# 图片类型
# ---------------------------------------------------------------------------


class ImageKind(str, Enum):
    """用户导入的图片类型。"""

    AUTO = "auto"  # 自动检测（仅用于初始状态 / 用户选择自动）
    EQUIRECTANGULAR = "equirectangular"  # 2:1 等距柱状 360 度全景
    CUBEMAP = "cubemap"  # 3:2 立方体贴图网格
    PLAIN = "plain"  # 普通图片，按 3x2 六等分

    @property
    def label_zh(self) -> str:
        return IMAGE_KIND_LABELS_ZH[self.value]


IMAGE_KIND_LABELS_ZH: dict[str, str] = {
    ImageKind.AUTO.value: "自动检测",
    ImageKind.EQUIRECTANGULAR.value: "360° 全景图 (2:1)",
    ImageKind.CUBEMAP.value: "立方体贴图 (3:2)",
    ImageKind.PLAIN.value: "普通图片 (3×2 六等分)",
}

#: 下拉框的显示顺序
IMAGE_KIND_CHOICES: tuple[ImageKind, ...] = (
    ImageKind.AUTO,
    ImageKind.EQUIRECTANGULAR,
    ImageKind.CUBEMAP,
    ImageKind.PLAIN,
)


# ---------------------------------------------------------------------------
# 天空参数（对应 sky0.properties）
# ---------------------------------------------------------------------------


BLEND_MODES: tuple[str, ...] = (
    "add",
    "subtract",
    "multiply",
    "dodge",
    "burn",
    "screen",
    "replace",
    "overlay",
    "alpha",
)

BLEND_MODE_LABELS_ZH: dict[str, str] = {
    "add": "add（叠加，推荐）",
    "subtract": "subtract（减淡）",
    "multiply": "multiply（正片叠底）",
    "dodge": "dodge（颜色减淡）",
    "burn": "burn（颜色加深）",
    "screen": "screen（滤色）",
    "replace": "replace（替换原版天空）",
    "overlay": "overlay（叠加）",
    "alpha": "alpha（透明混合）",
}

#: 格式：HH:mm
TIME_PATTERN_HINT = "HH:mm"


def validate_time_text(text: str) -> bool:
    """校验 hh:mm 格式的时间文本（0-23:0-59）。"""
    try:
        hh_s, mm_s = text.strip().split(":")
        hh, mm = int(hh_s), int(mm_s)
    except (ValueError, AttributeError):
        return False
    return 0 <= hh <= 23 and 0 <= mm <= 59


@dataclass
class SkyProperties:
    """sky0.properties 的可配置项。"""

    source: str = "./sky0.png"
    blend: str = "add"
    rotate: bool = True
    speed: float = 1.0
    #: 是否启用昼夜淡入淡出。为 False 时写“全天可见”的固定时间（见 sky_properties_text）。
    use_fade: bool = True
    # 注意：OptiFine 的 CustomSkyLayer.isValid() 要求 startFadeIn、endFadeIn、
    # endFadeOut 三项时间存在（startFadeOut 可省略、由其余三项推出），
    # 缺少时会直接判定该天空层无效、游戏中不显示。因此这里始终写四个时间。
    start_fade_in: str = "06:00"
    end_fade_in: str = "07:00"
    start_fade_out: str = "18:00"
    end_fade_out: str = "19:00"

    def validate(self) -> list[str]:
        """返回中文错误信息列表（空列表表示合法）。"""
        issues: list[str] = []
        if self.blend not in BLEND_MODES:
            issues.append(f"无效的 blend 模式：{self.blend}")
        if not (0.0 <= float(self.speed) <= 16.0):
            issues.append("天空旋转速度需在 0 到 16 之间")
        for name, value in (
            ("startFadeIn", self.start_fade_in),
            ("endFadeIn", self.end_fade_in),
            ("startFadeOut", self.start_fade_out),
            ("endFadeOut", self.end_fade_out),
        ):
            if not validate_time_text(value):
                issues.append(f"{name} 时间格式应为 hh:mm，当前为 {value!r}")
        return issues

    def replace(self, **changes: Any) -> "SkyProperties":
        return replace(self, **changes)


# ---------------------------------------------------------------------------
# Minecraft 版本 / pack_format
# ---------------------------------------------------------------------------

#: (MC 版本, 资源包格式主版本, 次版本)，按版本从新到旧排列；末尾单独列出仍被大量
#: 使用的 1.8.9（资源包格式 1，OptiFine 使用 mcpatcher/sky 旧版目录，见 pack_layout_for）。
#: 说明：pack_format 不匹配只会让游戏显示"为旧版本/新版本制作"的提示，
#: OptiFine 读取 sky 目录并不受影响；用户可按自己的版本选择。
#:
#: 自 Minecraft 1.21.9（资源包格式 65）起，官方把格式拆成「主版本.次版本」，
#: 并在 pack.mcmeta 中用 min_format / max_format 取代 pack_format（见
#: MODERN_PACK_FORMAT_SCHEME_MIN 与 pack_builder.build_pack_mcmeta）。
MC_VERSIONS: tuple[tuple[str, int, int], ...] = (
    ("26.3", 97, 1),
    ("26.2", 88, 0),
    ("26.1.2", 84, 0),
    ("26.1.1", 84, 0),
    ("26.1", 84, 0),
    ("1.21.11", 75, 0),
    ("1.21.10", 69, 0),
    ("1.21.9", 69, 0),
    ("1.21.8", 64, 0),
    ("1.21.7", 64, 0),
    ("1.21.6", 63, 0),
    ("1.21.5", 55, 0),
    ("1.21.4", 46, 0),
    ("1.21.3", 42, 0),
    ("1.21.1", 34, 0),
    ("1.20.6", 32, 0),
    ("1.20.4", 22, 0),
    ("1.20.2", 18, 0),
    ("1.20.1", 15, 0),
    ("1.19.4", 13, 0),
    ("1.19.2", 9, 0),
    ("1.18.2", 8, 0),
    ("1.17.1", 7, 0),
    ("1.16.5", 6, 0),
    ("1.15.2", 5, 0),
    ("1.14.4", 4, 0),
    ("1.8.9", 1, 0),
)

DEFAULT_MC_VERSION = "1.20.1"
DEFAULT_PACK_FORMAT = 15


def pack_format_for(version: str) -> int:
    """按 MC 版本查询资源包格式主版本；未知版本返回默认值。"""
    for name, fmt, _minor in MC_VERSIONS:
        if name == version:
            return fmt
    return DEFAULT_PACK_FORMAT


def pack_format_minor_for(version: str) -> int:
    """按 MC 版本查询资源包格式次版本（1.21.9 起才有，旧版本恒为 0）。"""
    for name, _fmt, minor in MC_VERSIONS:
        if name == version:
            return minor
    return 0


def pack_format_label(major: int, minor: int = 0) -> str:
    """人类可读的格式文本：``15`` / ``97.1``。"""
    return f"{int(major)}.{int(minor)}" if minor else str(int(major))


# ---------------------------------------------------------------------------
# 资源包内的天空目录布局（随 Minecraft 版本变化）
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class PackLayout:
    """资源包内天空配置的目录与文件名布局。"""

    #: 相对资源包根目录的天空目录（使用正斜杠）
    sky_dir: str
    #: 天空贴图文件名（3×2 六面总图）
    texture_name: str
    #: 天空参数文件名
    properties_name: str
    #: 中文说明（用于界面/日志提示）
    label_zh: str

    @property
    def texture_relpath(self) -> str:
        return f"{self.sky_dir}/{self.texture_name}"

    @property
    def properties_relpath(self) -> str:
        return f"{self.sky_dir}/{self.properties_name}"


#: Minecraft 1.13+（含 1.14~1.21）使用 OptiFine 现代布局
MODERN_SKY_LAYOUT = PackLayout(
    sky_dir="assets/minecraft/optifine/sky/world0",
    texture_name="sky0.png",
    properties_name="sky0.properties",
    label_zh="OptiFine 现代布局（optifine/sky/world0/sky0.*）",
)

#: Minecraft 1.8.9（及更早的 OptiFine）只扫描 mcpatcher 旧版目录，且编号从 1 开始
LEGACY_SKY_LAYOUT = PackLayout(
    sky_dir="assets/minecraft/mcpatcher/sky/world0",
    texture_name="sky1.png",
    properties_name="sky1.properties",
    label_zh="1.8.9 旧版布局（mcpatcher/sky/world0/sky1.*）",
)

#: 使用旧版 mcpatcher 布局的 Minecraft 版本
LEGACY_LAYOUT_VERSIONS: tuple[str, ...] = ("1.8.9",)


def pack_layout_for(version: str) -> PackLayout:
    """按 Minecraft 版本返回天空目录布局。

    1.8.9 的 OptiFine 只读取 ``assets/minecraft/mcpatcher/sky/world*/
    sky<k>.properties``（k 从 1 开始），不会读取 ``sky0.*``；因此必须分流。
    其余版本使用 ``assets/minecraft/optifine/sky/world0/sky0.*``。
    """
    if version in LEGACY_LAYOUT_VERSIONS:
        return LEGACY_SKY_LAYOUT
    return MODERN_SKY_LAYOUT


# ---------------------------------------------------------------------------
# 打包设置
# ---------------------------------------------------------------------------

DEFAULT_PACK_NAME = "MySkyPack"
DEFAULT_PACK_DESCRIPTION = "由 SkyKit 生成的 OptiFine 自定义天空"


@dataclass
class PackSettings:
    """一次转换 + 导出的全部设置。"""

    # 转换
    kind: ImageKind = ImageKind.AUTO
    face_size: int = DEFAULT_FACE_SIZE
    #: 源图片文件名（不含扩展名），用于导出六面图 ``{source_stem}_{face}.png``。
    source_stem: str = ""

    # 资源包
    pack_name: str = DEFAULT_PACK_NAME
    pack_description: str = DEFAULT_PACK_DESCRIPTION
    mc_version: str = DEFAULT_MC_VERSION
    pack_format: int = DEFAULT_PACK_FORMAT
    #: 资源包格式次版本（仅 1.21.9+ 存在；旧版本恒为 0）
    pack_format_minor: int = 0

    # 天空参数
    sky: SkyProperties = field(default_factory=SkyProperties)

    # 导出
    output_dir: str = ""
    export_zip: bool = True
    export_faces: bool = True
    export_sky_png: bool = True

    def replace(self, **changes: Any) -> "PackSettings":
        return replace(self, **changes)

    def validate(self) -> list[str]:
        """返回中文错误信息列表（空列表表示合法）。"""
        issues: list[str] = []
        if self.face_size not in FACE_SIZES:
            issues.append(f"分辨率必须是 {', '.join(map(str, FACE_SIZES))} 之一")
        if not self.pack_name or not str(self.pack_name).strip():
            issues.append("资源包名称不能为空")
        if len(str(self.pack_name)) > 64:
            issues.append("资源包名称过长（最多 64 个字符）")
        if self.pack_format <= 0:
            issues.append("pack_format 必须为正整数")
        if self.pack_format_minor < 0:
            issues.append("pack_format 次版本不能为负数")
        issues.extend(self.sky.validate())
        return issues

    def sync_pack_format(self) -> "PackSettings":
        """按 mc_version 自动同步 pack_format（就地修改并返回自身）。"""
        self.pack_format = pack_format_for(self.mc_version)
        self.pack_format_minor = pack_format_minor_for(self.mc_version)
        return self

    @property
    def pack_format_text(self) -> str:
        """人类可读的格式文本，例如 ``15`` 或 ``97.1``。"""
        return pack_format_label(self.pack_format, self.pack_format_minor)
