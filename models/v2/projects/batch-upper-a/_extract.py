import ast, io
src = open(r"D:\project\opensource\shuyou-taishan\models\v2\projects\shibapan\build.py", encoding="utf-8").read()
lines = src.splitlines(keepends=True)
t = ast.parse(src)
want = ["Frame", "add_pyramid", "add_frustum", "add_arch_panel", "NeedleBuilder", "add_cross_spray", "add_pine",
        "add_far_pine", "add_autumn_tree", "build_shengxianfang", "_roof_tile_surface", "build_nantianmen",
        "_inscription_axes", "add_inscription", "_vn", "_fbm", "_smooth"]
parts = []
for n in t.body:
    if isinstance(n, (ast.FunctionDef, ast.ClassDef)) and n.name in want:
        parts.append("".join(lines[n.lineno - 1:n.end_lineno]))
header = """# -*- coding: utf-8 -*-
\"\"\"R2-derived helpers for batch-upper-a (extracted from the approved R2 shibapan build).\"\"\"
import bpy, math, os, sys, json, time, random
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from build_kit import (MB, make_material, obox, bar, add_text_mb, add_text_column, blob, rock, hex_lin, FONT_KAI, FONT_SONG, add_box_uv)
import build_kit as BK

RNG = random.Random(20261218)
STATION_FN = None
def station(s):
    return STATION_FN(s)
GATE = {"x": 0.0, "y": 0.0, "z": 0.0}
_last_hd = 0.0
def gate_frame():
    return Frame(0.0, 0.0, 0.0, 0.0)
def arch_frame():
    return Frame(0.0, 0.0, 0.0, 0.0), 648.5

"""
matblock = "".join(lines[30:261])  # MATDEF .. MATS["mist"]
out = header + "\n" + matblock + "\n\n" + "\n\n".join(parts) + "\n"
open(r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-upper-a\r2lib.py", "w", encoding="utf-8").write(out)
print("written", len(out))
# quick scan for suspicious globals
for name in ["GATE", "station(", "gate_frame", "arch_frame", "MATS", "RNG", "UV_TILE"]:
    print(name, out.count(name))