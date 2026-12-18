#!/usr/bin/env python3
"""Run the complete Taishan terrain pipeline end to end.

  python scripts/terrain/build_all.py                 # fetch (cached) + build + validate
  python scripts/terrain/build_all.py --skip-fetch    # offline rebuild from cache
  python scripts/terrain/build_all.py --refresh-stops # rebuild route/charts only from data/stops.json

Requires: Python 3.12+, Pillow, numpy. Node is optional (JS sample check).
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(script: str, *args: str) -> None:
    cmd = [sys.executable, str(HERE / script), *args]
    print("\n$", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True, cwd=str(HERE.parents[1]))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--skip-fetch", action="store_true", help="do not call fetch_tiles.py")
    ap.add_argument("--refresh-stops", action="store_true",
                    help="only rebuild route-profile + charts + validation (reads data/stops.json if present)")
    args = ap.parse_args()

    if args.refresh_stops:
        run("build_route.py")
        run("make_charts.py")
        run("validate.py")
        return 0

    if not args.skip_fetch:
        run("fetch_tiles.py")
    run("build_terrain.py")
    run("build_peaks.py")
    run("build_route.py")
    run("make_charts.py")
    run("validate.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
