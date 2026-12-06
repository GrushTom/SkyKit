"""立方体贴图几何。

本模块是整个转换流程的"方向真相来源"：

- 六个面各自的 (outward, right, down) 基向量，用于把面内像素映射到世界方向；
- sky0.png 的 3x2 网格顺序（见 ``models.settings.FACE_ORDER``）；
- 天空总图合成 / 拆分；
- 接缝检查（比较相邻面共边像素的差异）。

坐标约定（与 Minecraft 一致）：
    +X = 东, +Y = 上, +Z = 南

六个基向量的推导依据是 OptiFine ``CustomSkyLayer.renderSide()`` 的真实渲染代码
（渲染前 glRotatef(90,1,0,0) 与 glRotatef(-90,0,0,1)，并按 4/1/0/5/2/3 的顺序渲染），
推导结果与 OptiFine 官方模板图的标签一致（模板图为同一立方体绕 Y 轴整体旋转 90°），
因此这里采用"实际渲染布局"：
    格子 0=底面, 1=顶面, 2=东面, 3=南面, 4=西面, 5=北面
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Iterable, Sequence

import numpy as np
from PIL import Image

from ..models.settings import (
    FACE_LABELS_ZH,
    FACE_ORDER,
    FACE_SIZES,
    SKY_GRID_COLS,
    SKY_GRID_ROWS,
)
from ..utils.image_utils import (
    ImageError,
    compose_grid,
    ensure_rgb,
    from_numpy_rgb,
    sample_bilinear,
    split_grid,
    to_numpy_rgb,
)

Vec3 = tuple[float, float, float]

#: 每个面的 (outward, right, down) 单位向量。
#: right 对应图片 +u（向右），down 对应图片 +v（向下）。
CUBE_BASIS: dict[str, tuple[Vec3, Vec3, Vec3]] = {
    "bottom": ((0.0, -1.0, 0.0), (0.0, 0.0, -1.0), (1.0, 0.0, 0.0)),
    "top": ((0.0, 1.0, 0.0), (0.0, 0.0, -1.0), (-1.0, 0.0, 0.0)),
    "east": ((1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, -1.0, 0.0)),
    "south": ((0.0, 0.0, 1.0), (-1.0, 0.0, 0.0), (0.0, -1.0, 0.0)),
    "west": ((-1.0, 0.0, 0.0), (0.0, 0.0, -1.0), (0.0, -1.0, 0.0)),
    "north": ((0.0, 0.0, -1.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0)),
}

#: 面名称 -> 朝外向量
OUTWARD: dict[str, np.ndarray] = {
    name: np.array(basis[0], dtype=np.float64) for name, basis in CUBE_BASIS.items()
}
RIGHT: dict[str, np.ndarray] = {
    name: np.array(basis[1], dtype=np.float64) for name, basis in CUBE_BASIS.items()
}
DOWN: dict[str, np.ndarray] = {
    name: np.array(basis[2], dtype=np.float64) for name, basis in CUBE_BASIS.items()
}

#: 朝外向量（元组）-> 面名称，用于接缝检查时找邻居面
_OUT_TO_NAME: dict[tuple[float, float, float], str] = {
    tuple(float(v) for v in OUTWARD[name]): name for name in FACE_ORDER
}

#: 面名称 -> 该面在天空总图中的格子索引
FACE_CELL_INDEX: dict[str, int] = {name: index for index, name in enumerate(FACE_ORDER)}

#: 相邻面的边 -> 邻居面名称（按本模块的基向量关系）
EDGE_NEIGHBOUR_RULE: dict[str, Callable[[str], str]] = {
    "top": lambda face: _name_of(-DOWN[face]),
    "bottom": lambda face: _name_of(DOWN[face]),
    "left": lambda face: _name_of(-RIGHT[face]),
    "right": lambda face: _name_of(RIGHT[face]),
}


def _name_of(vector: np.ndarray) -> str:
    """把方向向量映射为面名称（要求正好是某个面的朝外方向）。"""
    key = tuple(float(round(float(v), 6)) for v in vector)
    try:
        return _OUT_TO_NAME[key]
    except KeyError as exc:  # pragma: no cover - 基向量写错才会走到这里
        raise ValueError(f"无法把方向 {key} 映射到立方体面") from exc


def basis_arrays(face: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """返回某面的 (out, right, down) 浮点数组。"""
    if face not in CUBE_BASIS:
        raise KeyError(f"未知的面：{face}")
    return OUTWARD[face], RIGHT[face], DOWN[face]


def face_directions(
    face: str,
    size: int,
    row_start: int = 0,
    row_end: int | None = None,
) -> np.ndarray:
    """生成某面像素中心对应的世界方向（已归一化）。

    返回形状 (rows, size, 3)，第一维为图片行（向下），第二维为列（向右）。
    row_start / row_end 可只生成一段行，便于大图分块处理、控制内存。
    """
    if size <= 0:
        raise ImageError("面尺寸必须为正数")
    if row_end is None:
        row_end = size
    row_start = max(0, min(size, int(row_start)))
    row_end = max(row_start, min(size, int(row_end)))
    out, right, down = basis_arrays(face)
    coords_x = (np.arange(size, dtype=np.float64) + 0.5) / size * 2.0 - 1.0
    coords_y = (np.arange(row_start, row_end, dtype=np.float64) + 0.5) / size * 2.0 - 1.0
    ss = coords_x[None, :]  # 列 -> u
    tt = coords_y[:, None]  # 行 -> v
    dirs = out[None, None, :] + ss[..., None] * right[None, None, :] + tt[..., None] * down[None, None, :]
    norm = np.linalg.norm(dirs, axis=-1, keepdims=True)
    return dirs / norm


def directions_to_face_uv(directions: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """把世界方向映射到"命中"的立方体面及其面内 uv。

    参数
    ----
    directions: (..., 3) 数组（不必归一化，但不能是零向量）。

    返回
    ----
    (face_index, u, v)：face_index 为 FACE_ORDER 中的索引，u/v 范围 0..1。
    """
    dirs = np.asarray(directions, dtype=np.float64)
    if dirs.shape[-1] != 3:
        raise ValueError("directions 的最后一维必须是 3")
    flat = dirs.reshape(-1, 3)
    norms = np.linalg.norm(flat, axis=-1, keepdims=True)
    if np.any(norms < 1e-12):
        raise ValueError("存在零方向向量")
    unit = flat / norms

    outward_stack = np.stack([OUTWARD[name] for name in FACE_ORDER], axis=0)  # (6,3)
    dots = unit @ outward_stack.T  # (N,6)
    idx = np.argmax(dots, axis=1)  # (N,)

    right_stack = np.stack([RIGHT[name] for name in FACE_ORDER], axis=0)
    down_stack = np.stack([DOWN[name] for name in FACE_ORDER], axis=0)
    chosen_out = outward_stack[idx]
    chosen_right = right_stack[idx]
    chosen_down = down_stack[idx]

    out_dot = np.sum(unit * chosen_out, axis=1)
    u = 0.5 + 0.5 * (np.sum(unit * chosen_right, axis=1) / out_dot)
    v = 0.5 + 0.5 * (np.sum(unit * chosen_down, axis=1) / out_dot)
    u = np.clip(u, 0.0, 1.0)
    v = np.clip(v, 0.0, 1.0)
    return idx.reshape(dirs.shape[:-1]), u.reshape(dirs.shape[:-1]), v.reshape(dirs.shape[:-1])


def face_uv_to_direction(face: str, u: float, v: float) -> np.ndarray:
    """面内归一化坐标 (u, v) -> 单位方向向量（用于测试/调试）。"""
    out, right, down = basis_arrays(face)
    direction = out + (2.0 * float(u) - 1.0) * right + (2.0 * float(v) - 1.0) * down
    return direction / np.linalg.norm(direction)


def compose_sky_texture(faces: dict[str, Image.Image], cell_size: int) -> Image.Image:
    """把六个面按 sky0.png 的 3x2 布局合成为一张总图。

    总图尺寸为 (3*cell_size, 2*cell_size)；传入的面若尺寸不是 cell_size，
    会先缩放（LANCZOS）。
    """
    missing = [name for name in FACE_ORDER if faces.get(name) is None]
    if missing:
        raise ImageError("缺少面图片：" + "、".join(missing))
    ordered = [ensure_rgb(faces[name]) for name in FACE_ORDER]
    return compose_grid(ordered, SKY_GRID_COLS, SKY_GRID_ROWS, cell_size=cell_size)


def split_sky_texture(
    image: Image.Image,
    face_size: int | None = None,
) -> dict[str, Image.Image]:
    """把 sky0.png 样式的总图（3:2）拆回六面。

    face_size 给定时会校验/缩放每个格子到该尺寸（正方形）。
    """
    rgb = ensure_rgb(image)
    width, height = rgb.size
    if width * SKY_GRID_ROWS != height * SKY_GRID_COLS:
        raise ImageError(
            f"天空总图宽高比应为 3:2（3 列 x 2 行），当前为 {width}x{height}"
        )
    cells = split_grid(rgb, SKY_GRID_COLS, SKY_GRID_ROWS)
    faces: dict[str, Image.Image] = {}
    for name, cell in zip(FACE_ORDER, cells):
        if cell.width != cell.height:
            if face_size is None:
                raise ImageError(f"{FACE_LABELS_ZH[name]} 格子不是正方形：{cell.width}x{cell.height}")
        if face_size is not None:
            if cell.size != (face_size, face_size):
                cell = cell.resize((face_size, face_size), Image.Resampling.LANCZOS)
        faces[name] = cell
    return faces


# ---------------------------------------------------------------------------
# 接缝检查
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SeamEdge:
    """一条共边的检查结果。"""

    face_a: str
    edge_a: str
    face_b: str
    mean_diff: float
    max_diff: float
    edge_b: str = ""  #: 邻居面上对应的边（top↔bottom、left↔right）


@dataclass
class SeamReport:
    """整张天空的接缝检查结果。"""

    edges: list[SeamEdge]
    score: float  # 0-100，越高越无缝
    face_size: int

    @property
    def worst(self) -> SeamEdge | None:
        if not self.edges:
            return None
        return max(self.edges, key=lambda edge: edge.mean_diff)

    def summary_zh(self) -> str:
        """面向用户的一段中文总结。"""
        if not self.edges:
            return "没有可检查的接缝。"
        worst = self.worst
        assert worst is not None
        if worst.mean_diff < 2.0:
            level = "很好：相邻面衔接自然，几乎没有可见接缝。"
        elif worst.mean_diff < 6.0:
            level = "良好：存在轻微色差，正常视角下基本看不出接缝。"
        elif worst.mean_diff < 12.0:
            level = "一般：部分边存在可见接缝，可能是原图内容本身不连续。"
        else:
            level = "较差：相邻面差异明显，可能出现黑边或断线，请检查图片布局/类型是否选对。"
        return (
            f"{level}\n"
            f"最差的一条边：{FACE_LABELS_ZH[worst.face_a]}（{_EDGE_LABELS_ZH[worst.edge_a]}）"
            f" ↔ {FACE_LABELS_ZH[worst.face_b]}，平均色差 {worst.mean_diff:.2f}，"
            f"最大色差 {worst.max_diff:.0f}；综合评分 {self.score:.1f}/100。"
        )


_EDGE_LABELS_ZH = {"top": "上边", "bottom": "下边", "left": "左边", "right": "右边"}
_OPPOSITE_EDGE = {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}


def _edge_profiles(face: str, size: int, sample_count: int) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """返回某面四条边上的 (世界方向, 面内 uv) 采样。

    结构：{edge: (directions(N,3), uv(N,2))}；采样点避开四个角，取像素中心。
    """
    out, right, down = basis_arrays(face)
    ts = (np.arange(sample_count, dtype=np.float64) + 0.5) / sample_count
    profiles: dict[str, tuple[np.ndarray, np.ndarray]] = {}
    # 上边 v=0：out - down + t*right
    dirs = out[None, :] - down[None, :] + (2.0 * ts - 1.0)[:, None] * right[None, :]
    profiles["top"] = (_normalize(dirs), np.stack([ts, np.zeros_like(ts)], axis=1))
    # 下边 v=1：out + down + t*right
    dirs = out[None, :] + down[None, :] + (2.0 * ts - 1.0)[:, None] * right[None, :]
    profiles["bottom"] = (_normalize(dirs), np.stack([ts, np.ones_like(ts)], axis=1))
    # 左边 u=0：out - right + t*down
    dirs = out[None, :] - right[None, :] + (2.0 * ts - 1.0)[:, None] * down[None, :]
    profiles["left"] = (_normalize(dirs), np.stack([np.zeros_like(ts), ts], axis=1))
    # 右边 u=1：out + right + t*down
    dirs = out[None, :] + right[None, :] + (2.0 * ts - 1.0)[:, None] * down[None, :]
    profiles["right"] = (_normalize(dirs), np.stack([np.ones_like(ts), ts], axis=1))
    return profiles


def _normalize(vectors: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return vectors / np.maximum(norms, 1e-12)


def check_seams(faces: dict[str, Image.Image]) -> SeamReport:
    """检查六个面共 12 条边的颜色连续性，给出接缝评分。"""
    missing = [name for name in FACE_ORDER if faces.get(name) is None]
    if missing:
        raise ImageError("缺少面图片：" + "、".join(missing))
    arrays = {name: to_numpy_rgb(ensure_rgb(faces[name])) for name in FACE_ORDER}
    sizes = {arrays[name].shape[:2] for name in FACE_ORDER}
    if len(sizes) != 1:
        raise ImageError("六个面尺寸不一致，无法检查接缝")
    size = arrays[FACE_ORDER[0]].shape[0]
    sample_count = max(16, min(size, 128))

    edges: list[SeamEdge] = []
    checked: set[frozenset[str]] = set()
    for face in FACE_ORDER:
        profiles = _edge_profiles(face, size, sample_count)
        for edge_name, (dirs, uv) in profiles.items():
            neighbour = EDGE_NEIGHBOUR_RULE[edge_name](face)
            pair = frozenset((face, neighbour))
            if pair in checked:
                continue  # 每条公共边只检查一次（两个方向各查会重复）
            checked.add(pair)
            # 关键点：直接用「邻居面的基向量」把边界方向换算成邻居面内的 uv，
            # 避免方向恰好落在两个面的分界线上时被 argmax 判回自己。
            nb_u, nb_v = _uv_on_face(dirs, neighbour)
            sampled = sample_bilinear(arrays[neighbour], nb_u, nb_v)

            # 本面边缘像素（取最外一圈像素）
            own = _edge_pixels(arrays[face], edge_name, uv)
            diff = np.abs(own - sampled)
            mean_diff = float(np.mean(diff))
            max_diff = float(np.max(diff))
            edges.append(
                SeamEdge(
                    face_a=face,
                    edge_a=edge_name,
                    face_b=neighbour,
                    mean_diff=mean_diff,
                    max_diff=max_diff,
                    edge_b=_OPPOSITE_EDGE[edge_name],
                )
            )

    mean_of_means = float(np.mean([edge.mean_diff for edge in edges])) if edges else 0.0
    score = max(0.0, min(100.0, 100.0 - mean_of_means * 100.0 / 64.0))
    return SeamReport(edges=edges, score=score, face_size=size)


def _uv_on_face(directions: np.ndarray, face: str) -> tuple[np.ndarray, np.ndarray]:
    """把世界方向换算成指定面内的归一化 uv（不重新挑面）。"""
    out, right, down = basis_arrays(face)
    dirs = _normalize(np.asarray(directions, dtype=np.float64))
    denom = dirs @ out
    if np.any(denom <= 1e-6):
        raise ValueError(f"方向不在 {face} 面的正面半球内，无法换算 uv")
    u = 0.5 + 0.5 * (dirs @ right) / denom
    v = 0.5 + 0.5 * (dirs @ down) / denom
    return np.clip(u, 0.0, 1.0), np.clip(v, 0.0, 1.0)


def _edge_pixels(array: np.ndarray, edge: str, uv: np.ndarray) -> np.ndarray:
    """取边缘最外一圈像素（与 uv 采样点对应）。"""
    h, w = array.shape[:2]
    ts = uv[:, 0] if edge in ("top", "bottom") else uv[:, 1]
    xs = np.clip((ts * w).astype(np.int64), 0, w - 1)
    if edge == "top":
        return array[0, xs]
    if edge == "bottom":
        return array[h - 1, xs]
    if edge == "left":
        return array[xs, 0]
    return array[xs, w - 1]


def face_thumbnail(image: Image.Image, size: int) -> Image.Image:
    """生成面的缩略图（正方形 LANCZOS）。"""
    rgb = ensure_rgb(image)
    return rgb.resize((size, size), Image.Resampling.LANCZOS)
