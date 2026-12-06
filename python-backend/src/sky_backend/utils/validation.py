"""输入校验与路径工具。"""

from __future__ import annotations

import re
from pathlib import Path

from ..models.settings import FACE_ORDER, FACE_SIZES

#: 路径里允许的非法字符（Windows）
_ILLEGAL_NAME_CHARS = '\\/:*?"<>|'
#: 资源包名里禁止的字符（保持跨平台安全，同时允许中文/空格/下划线/短横线）
_PACK_NAME_FORBIDDEN = re.compile(r'[\\/:*?"<>|\x00-\x1f]')


def sanitize_pack_name(name: str) -> str:
    """把用户输入清理成可用于目录名/ZIP 名的资源包名称。"""
    cleaned = _PACK_NAME_FORBIDDEN.sub("", str(name or "")).strip()
    cleaned = cleaned.rstrip(". ")
    if not cleaned:
        cleaned = "MySkyPack"
    return cleaned[:64]


def validate_pack_name(name: str) -> list[str]:
    """校验资源包名称，返回中文错误列表。"""
    issues: list[str] = []
    if not name or not str(name).strip():
        issues.append("资源包名称不能为空")
        return issues
    if len(name) > 64:
        issues.append("资源包名称不能超过 64 个字符")
    bad = _PACK_NAME_FORBIDDEN.findall(name)
    if bad:
        issues.append("资源包名称不能包含这些字符：\\ / : * ? \" < > |")
    if name != name.strip():
        issues.append("资源包名称首尾不能有空格")
    if name.endswith("."):
        issues.append("资源包名称不能以英文句号结尾")
    return issues


def validate_face_size(size: int) -> list[str]:
    """校验单面分辨率。"""
    if size not in FACE_SIZES:
        return [f"分辨率必须是 {', '.join(map(str, FACE_SIZES))} 之一"]
    return []


def validate_output_dir(path: str | Path, *, must_exist: bool = False) -> list[str]:
    """校验输出目录；must_exist=True 时目录必须已存在。"""
    issues: list[str] = []
    try:
        target = Path(path)
    except (TypeError, ValueError):
        return ["输出目录路径无效"]
    if not str(target).strip():
        return ["请先选择输出目录"]
    if target.exists() and not target.is_dir():
        return [f"输出路径已存在且不是文件夹：{target}"]
    if must_exist and not target.is_dir():
        return [f"输出目录不存在：{target}"]
    return issues


def validate_faces_dict(faces: dict, face_size: int | None = None) -> list[str]:
    """校验六个面的图片字典。"""
    issues: list[str] = []
    missing = [name for name in FACE_ORDER if name not in faces or faces[name] is None]
    if missing:
        issues.append("缺少面图片：" + "、".join(missing))
        return issues
    sizes = set()
    for name in FACE_ORDER:
        image = faces[name]
        try:
            w, h = image.size
        except AttributeError:
            issues.append(f"{name} 不是有效的图片对象")
            continue
        sizes.add((w, h))
        if w != h:
            issues.append(f"{name} 不是正方形（{w}x{h}）")
        if face_size is not None and w != face_size:
            issues.append(f"{name} 尺寸 {w}x{h} 与设定分辨率 {face_size} 不一致")
    if len(sizes) > 1:
        issues.append("六个面尺寸不一致")
    return issues


def zip_entry_name(folder_name: str, relative: str) -> str:
    """统一 ZIP 内部路径分隔符为正斜杠。"""
    return f"{folder_name}/{relative}".replace("\\", "/")


def sanitize_file_stem(stem: str, *, fallback: str = "sky") -> str:
    """把源文件名（不含扩展名）清理成可用于导出文件名的前缀。

    用于「按 CTS 方位导出六面图」：``{前缀}_{方位名}.png``。
    去掉 Windows 非法字符、首尾空白与句点，超长截断，空则回退。
    """
    cleaned = _PACK_NAME_FORBIDDEN.sub("", str(stem or "")).strip()
    cleaned = cleaned.rstrip(". ")
    if not cleaned:
        cleaned = fallback
    return cleaned[:100]
