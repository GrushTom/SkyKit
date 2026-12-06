"""PyInstaller entry point for the packaged Python sidecar (Task 09).

The Tauri shell spawns this executable without arguments; default to the
`serve` subcommand so stdin/stdout are used for the JSON Lines protocol.
"""

from __future__ import annotations

import sys

from sky_backend.cli import main


def run() -> int:
    if len(sys.argv) <= 1:
        sys.argv = [sys.argv[0], "serve"]
    return main()


if __name__ == "__main__":
    raise SystemExit(run())
