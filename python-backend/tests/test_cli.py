"""CLI 测试：子进程真实调用 ``python -m sky_backend``，验证 JSON 输出与落盘。"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image

import backend_images as helpers

ROOT = Path(__file__).resolve().parents[2]
BACKEND_SRC = ROOT / "python-backend" / "src"


def _run_cli(args: list[str], cwd: Path) -> tuple[int, dict, str]:
    """运行 CLI，返回 (退出码, 解析后的 JSON, 原始 stderr)。"""
    env = dict(os.environ)
    env["PYTHONPATH"] = str(BACKEND_SRC)
    env["PYTHONIOENCODING"] = "utf-8"
    completed = subprocess.run(
        [sys.executable, "-m", "sky_backend", *args],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=180,
    )
    stdout = completed.stdout.strip()
    assert stdout, f"stdout 为空；stderr={completed.stderr[-2000:]}"
    lines = [line for line in stdout.splitlines() if line.strip()]
    assert len(lines) == 1, f"stdout 应当只有一行 JSON，实际 {len(lines)} 行：{stdout[:500]}"
    return completed.returncode, json.loads(lines[0]), completed.stderr


def test_cli_health(tmp_path: Path) -> None:
    code, payload, _stderr = _run_cli(["health"], tmp_path)
    assert code == 0
    assert payload["ok"] is True
    assert payload["result"]["service"] == "sky_backend"
    assert payload["result"]["qt_required"] is False


def test_cli_inspect_and_convert(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")

    code, payload, _stderr = _run_cli(["inspect", "-i", str(source)], tmp_path)
    assert code == 0 and payload["ok"] is True
    assert payload["result"]["kind"] == "equirectangular"
    assert payload["result"]["width"] == 512

    out = tmp_path / "out"
    code, payload, _stderr = _run_cli(
        ["convert", "-i", str(source), "-o", str(out), "--face-size", "256"], tmp_path
    )
    assert code == 0 and payload["ok"] is True
    assert Path(payload["result"]["sky_path"]).is_file()
    assert len(payload["result"]["face_paths"]) == 6
    with Image.open(payload["result"]["sky_path"]) as sky:
        assert sky.size == (768, 512)


def test_cli_build_without_zip(tmp_path: Path) -> None:
    source = helpers.write_equirect(tmp_path / "in.png")
    out = tmp_path / "packs"
    code, payload, _stderr = _run_cli(
        [
            "build",
            "-i",
            str(source),
            "-o",
            str(out),
            "--face-size",
            "256",
            "--no-zip",
            "--pack-name",
            "CliPack",
        ],
        tmp_path,
    )
    assert code == 0 and payload["ok"] is True
    result = payload["result"]
    assert result["zip_only"] is False
    pack_dir = Path(result["pack_dir"])
    assert pack_dir.is_dir()
    assert (pack_dir / "pack.mcmeta").is_file()


def test_cli_error_is_json_and_exit_code_2(tmp_path: Path) -> None:
    code, payload, _stderr = _run_cli(["inspect", "-i", str(tmp_path / "missing.png")], tmp_path)
    assert code == 2
    assert payload["ok"] is False
    assert payload["error"]["code"] == "FILE_NOT_FOUND"
    assert payload["error"]["message"]
