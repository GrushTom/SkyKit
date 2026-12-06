"""sky_backend 命令行入口。

用途：后端自测、脚本化调用，以及后续 Sidecar 前的「进程可运行性」证明。
约定（与未来 Sidecar 协议一致）：
- **stdout 只输出一行 JSON**（``{"ok": true, "result": ...}`` 或 ``{"ok": false, "error": {...}}``）；
- 所有日志写 stderr；
- 退出码：0 成功、2 失败（``BackendError`` 或未预期异常）。
"""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import logging
import platform
import sys
from pathlib import Path
from typing import Any, Callable

from . import __version__
from .errors import BackendError, translate_image_error
from .models.settings import BLEND_MODES
from .services import (
    build_pack_from_file,
    convert_to_directory,
    crop_to_file,
    export_cts_faces_from_file,
    inspect_image,
    plan_pack_from_file,
    stretch_to_file,
)

logger = logging.getLogger("sky_backend")


def _split_box(text: str) -> tuple[int, int, int, int]:
    parts = [piece.strip() for piece in text.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError("选区格式应为 left,top,right,bottom")
    try:
        return tuple(int(piece) for piece in parts)  # type: ignore[return-value]
    except ValueError as exc:
        raise argparse.ArgumentTypeError("选区必须是四个整数") from exc


def _split_size(text: str) -> tuple[int, int]:
    normalized = text.lower().replace("×", "x")
    if "x" not in normalized:
        raise argparse.ArgumentTypeError("尺寸格式应为 宽x高，例如 512x512")
    width_text, height_text = normalized.split("x", 1)
    try:
        return int(width_text), int(height_text)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("尺寸必须是两个整数") from exc


def _parse_sky_json(text: str | None) -> dict[str, Any] | None:
    if not text:
        return None
    try:
        value = json.loads(text)
    except json.JSONDecodeError as exc:
        raise argparse.ArgumentTypeError(f"--sky-json 不是合法 JSON：{exc}") from exc
    if not isinstance(value, dict):
        raise argparse.ArgumentTypeError("--sky-json 必须是 JSON 对象")
    return value


def _merge_sky(args: argparse.Namespace) -> dict[str, Any] | None:
    """把命令行天空参数与 ``--sky-json`` 合并（显式参数优先）。"""
    sky = _parse_sky_json(getattr(args, "sky_json", None))
    merged = dict(sky or {})
    if getattr(args, "blend", None):
        merged["blend"] = args.blend
    if getattr(args, "rotate", None) is not None:
        merged["rotate"] = args.rotate
    if getattr(args, "speed", None) is not None:
        merged["speed"] = args.speed
    if getattr(args, "use_fade", None) is not None:
        merged["use_fade"] = args.use_fade
    return merged or None


def _health(_: argparse.Namespace) -> dict[str, Any]:
    dependencies: dict[str, str] = {}
    for name in ("Pillow", "numpy"):
        try:
            dependencies[name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:  # pragma: no cover
            dependencies[name] = "missing"
    return {
        "service": "sky_backend",
        "version": __version__,
        "python": platform.python_version(),
        "platform": platform.platform(),
        "dependencies": dependencies,
        "qt_required": False,
    }


def _inspect(args: argparse.Namespace) -> dict[str, Any]:
    return inspect_image(args.input).to_dict()


def _convert(args: argparse.Namespace) -> dict[str, Any]:
    return convert_to_directory(
        args.input,
        args.output,
        kind=args.kind,
        face_size=args.face_size,
        write_sky=args.write_sky,
        write_faces=args.write_faces,
        progress=_progress_logger(),
    ).to_dict()


def _plan(args: argparse.Namespace) -> dict[str, Any]:
    return plan_pack_from_file(
        args.input,
        args.output,
        kind=args.kind,
        face_size=args.face_size,
        pack_name=args.pack_name,
        mc_version=args.mc_version,
        source_stem=args.source_stem,
        export_zip=args.zip,
        export_faces=args.faces,
        export_sky_png=args.sky_png,
        sky=_merge_sky(args),
    ).to_dict()


def _build(args: argparse.Namespace) -> dict[str, Any]:
    return build_pack_from_file(
        args.input,
        args.output,
        kind=args.kind,
        face_size=args.face_size,
        pack_name=args.pack_name,
        mc_version=args.mc_version,
        source_stem=args.source_stem,
        export_zip=args.zip,
        export_faces=args.faces,
        export_sky_png=args.sky_png,
        sky=_merge_sky(args),
        progress=_progress_logger(),
    ).to_dict()


def _cts(args: argparse.Namespace) -> dict[str, Any]:
    return export_cts_faces_from_file(
        args.input,
        args.output,
        kind=args.kind,
        face_size=args.face_size,
        source_stem=args.source_stem,
    ).to_dict()


def _adjust(args: argparse.Namespace) -> dict[str, Any]:
    if args.mode == "crop":
        if args.box is None:
            raise argparse.ArgumentTypeError("crop 模式需要 --box left,top,right,bottom")
        return crop_to_file(
            args.input,
            args.output_file,
            args.box,
            target_size=args.target,
            allow_upscale=args.allow_upscale,
        ).to_dict()
    if args.target is None:
        raise argparse.ArgumentTypeError("stretch 模式需要 --target 宽x高")
    return stretch_to_file(args.input, args.output_file, args.target).to_dict()


def _progress_logger() -> Callable[[int, str], None]:
    def _callback(percent: int, message: str) -> None:
        logger.info("progress %d%% %s", percent, message)

    return _callback


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m sky_backend",
        description="MC 天空材质包 Python Core 命令行（JSON 输出，日志走 stderr）",
    )
    parser.add_argument("--version", action="version", version=f"sky_backend {__version__}")
    parser.add_argument("-v", "--verbose", action="store_true", help="输出调试日志")
    sub = parser.add_subparsers(dest="command", required=True)

    health = sub.add_parser("health", help="输出后端健康信息")
    health.set_defaults(handler=_health)

    inspect = sub.add_parser("inspect", help="分析图片类型/比例/置信度")
    inspect.add_argument("-i", "--input", required=True, help="输入图片路径")
    inspect.set_defaults(handler=_inspect)

    convert = sub.add_parser("convert", help="转换图片并写出 sky.png 与六面 PNG")
    convert.add_argument("-i", "--input", required=True)
    convert.add_argument("-o", "--output", required=True, help="输出目录")
    convert.add_argument("--kind", default="auto", help="auto/equirectangular/cubemap/plain")
    convert.add_argument("--face-size", type=int, default=1024)
    convert.add_argument("--no-sky", dest="write_sky", action="store_false")
    convert.add_argument("--no-faces", dest="write_faces", action="store_false")
    convert.set_defaults(handler=_convert, write_sky=True, write_faces=True)

    plan = sub.add_parser("plan", help="计算资源包输出路径与预估大小（不写盘）")
    _add_pack_args(plan)
    plan.set_defaults(handler=_plan)

    build = sub.add_parser("build", help="生成 OptiFine 资源包（可只保留 ZIP）")
    _add_pack_args(build)
    build.set_defaults(handler=_build)

    cts = sub.add_parser("export-cts", help="按 bottom/top/back/left/front/right 导出六面")
    cts.add_argument("-i", "--input", required=True)
    cts.add_argument("-o", "--output", required=True)
    cts.add_argument("--kind", default="auto")
    cts.add_argument("--face-size", type=int, default=1024)
    cts.add_argument("--source-stem", default=None)
    cts.set_defaults(handler=_cts)

    adjust = sub.add_parser("adjust", help="按选区裁剪或整图拉伸")
    adjust.add_argument("-i", "--input", required=True)
    adjust.add_argument("-o", "--output-file", required=True)
    adjust.add_argument("--mode", choices=("crop", "stretch"), default="crop")
    adjust.add_argument("--box", type=_split_box, default=None)
    adjust.add_argument("--target", type=_split_size, default=None)
    adjust.add_argument("--allow-upscale", action="store_true")
    adjust.set_defaults(handler=_adjust)

    serve = sub.add_parser(
        "serve",
        help="以 JSON Lines 协议在 stdin/stdout 运行 Sidecar 服务（stdout 只允许协议消息）",
    )
    serve.add_argument("--max-workers", type=int, default=2, help="并发任务线程数（默认 2）")
    return parser


def _add_pack_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("-i", "--input", required=True)
    parser.add_argument("-o", "--output", required=True, help="输出根目录")
    parser.add_argument("--kind", default="auto")
    parser.add_argument("--face-size", type=int, default=1024)
    parser.add_argument("--pack-name", default="MySkyPack")
    parser.add_argument("--mc-version", default="1.20.1")
    parser.add_argument("--source-stem", default=None)
    parser.add_argument("--zip", dest="zip", action="store_true", default=True)
    parser.add_argument("--no-zip", dest="zip", action="store_false")
    parser.add_argument("--faces", dest="faces", action="store_true", default=True)
    parser.add_argument("--no-faces", dest="faces", action="store_false")
    parser.add_argument("--sky-png", dest="sky_png", action="store_true", default=True)
    parser.add_argument("--no-sky-png", dest="sky_png", action="store_false")
    parser.add_argument("--blend", choices=BLEND_MODES, default=None)
    parser.add_argument("--rotate", dest="rotate", action="store_true", default=None)
    parser.add_argument("--no-rotate", dest="rotate", action="store_false")
    parser.add_argument("--speed", type=float, default=None)
    parser.add_argument("--use-fade", dest="use_fade", action="store_true", default=None)
    parser.add_argument("--no-fade", dest="use_fade", action="store_false")
    parser.add_argument("--sky-json", default=None, help="天空参数 JSON 覆盖（高级用法）")


def _dispatch(args: argparse.Namespace) -> dict[str, Any]:
    handler = getattr(args, "handler", None)
    if handler is None:  # pragma: no cover - argparse 已保证
        raise BackendError("INVALID_ARGUMENT", "缺少子命令")
    return handler(args)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if getattr(args, "verbose", False) else logging.INFO,
        stream=sys.stderr,
        format="%(levelname)s %(name)s: %(message)s",
    )

    if args.command == "serve":
        # Sidecar 模式：stdout 由协议服务器独占，不走单次 JSON 输出路径。
        from .protocol.server import serve_stdio

        return serve_stdio(
            max_workers=int(getattr(args, "max_workers", 2)),
            log_level=logging.DEBUG if getattr(args, "verbose", False) else logging.INFO,
        )

    try:
        result = _dispatch(args)
    except BackendError as exc:
        logger.error("%s", exc)
        _emit({"ok": False, "error": exc.to_dict()})
        return 2
    except argparse.ArgumentTypeError as exc:
        logger.error("%s", exc)
        _emit({"ok": False, "error": {"code": "INVALID_ARGUMENT", "message": str(exc)}})
        return 2
    except Exception as exc:  # noqa: BLE001 - CLI 兜底，保证 stdout 只有 JSON
        translated = translate_image_error(exc)
        logger.exception("未预期异常：%s", exc)
        _emit({"ok": False, "error": translated.to_dict()})
        return 2

    _emit({"ok": True, "result": result})
    return 0


def _emit(payload: dict[str, Any]) -> None:
    # 单行 JSON；ensure_ascii=False 保留中文（UTF-8 stdout）。
    print(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
