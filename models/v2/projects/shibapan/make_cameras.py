# -*- coding: utf-8 -*-
"""Generate cameras.json (layout cameras for the shibapan pilot) from route.json."""
import json, math, os
HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, "route.json"), encoding="utf-8"))

PTS = []
for f in R["flights"]:
    for st in f["steps"]:
        PTS.append((st["s0"], st["x0"], st["y0"], st["z0"], st["heading"]))
for ld in R["landings"]:
    for p in ld["path"]:
        PTS.append((p["s"], p["x"], p["y"], p["z"], p["heading"]))
last = R["flights"][-1]["steps"][-1]
PTS.append((last["s1"], last["x1"], last["y1"], last["z1"], last["heading"]))
PTS.sort()


def st(s):
    i = min(range(len(PTS)), key=lambda k: abs(PTS[k][0] - s))
    return PTS[i][1], PTS[i][2], PTS[i][3], PTS[i][4]


def width_at(s):
    for sec in R["sections"]:
        if sec["s0"] <= s <= sec["s1"]:
            t = (s - sec["s0"]) / max(1e-6, sec["s1"] - sec["s0"])
            return sec["widthStartM"] + (sec["widthEndM"] - sec["widthStartM"]) * t
    return 3.0


def eye(s, up=1.65, right=0.0, fwd=0.0):
    x, y, z, hd = st(s)
    a = math.radians(hd)
    rx, rz = math.cos(a), math.sin(a)
    fx, fz = math.sin(a), -math.cos(a)
    return [round(x + rx * right + fx * fwd, 2), round(y + up, 2), round(z + rz * right + fz * fwd, 2)]


def mid(s, up=1.65, right=0.0):
    x, y, z, hd = st(s)
    a = math.radians(hd)
    return [round(x + math.cos(a) * right, 2), round(y + up, 2), round(z + math.sin(a) * right, 2)]


def panel_center(s, side, y0, H, front_de=0.55):
    """Centre of a cliff inscription slab (same rule as add_inscription in build.py)."""
    x, y, z, hd = st(s)
    a = math.radians(hd)
    tt = width_at(s) / 2 + front_de
    return [round(x + side * math.cos(a) * tt, 2), round(y + y0 + H / 2, 2), round(z + side * math.sin(a) * tt, 2)]


GATE = R["landmarks"]["nantianmen"]

cams = [
    dict(id="overview", name="十八盘全景 · 东南俯瞰",
         position=[126, 390, 650], target=[-4, 110, -30], fov=56),
    dict(id="kaishan", name="开山 · 慢十八起点",
         position=eye(3), target=mid(55, up=1.9), fov=60),
    dict(id="slow18", name="慢十八 · 盘道",
         position=eye(118), target=mid(178, up=1.8), fov=58),
    dict(id="longmen", name="龙门坊平台",
         position=eye(322, up=1.7), target=mid(372, up=1.7), fov=58),
    dict(id="mid18", name="不紧不慢又十八",
         position=eye(468, up=1.7), target=mid(530, up=1.5), fov=58),
    dict(id="shengxianfang", name="升仙坊 · 紧十八入口",
         position=eye(630, up=1.62), target=mid(648.9, up=2.55), fov=50),
    dict(id="shengxianfang_close", name="升仙坊近景",
         position=eye(641.5, up=1.5), target=mid(648.9, up=2.65), fov=44),
    dict(id="tight18", name="紧十八 · 仰望南天门",
         position=eye(705.8, up=1.65), target=[GATE["x"], GATE["y"] + 5.0, GATE["z"]], fov=46),
    dict(id="nantianmen", name="南天门 · 门前仰望",
         position=eye(781, up=1.65), target=[GATE["x"], GATE["y"] + 4.0, GATE["z"]], fov=52),
    dict(id="nantianmen_close", name="南天门 · 城台与摩空阁",
         position=eye(790, up=1.62), target=[GATE["x"], GATE["y"] + 4.6, GATE["z"]], fov=58),
    dict(id="lookback", name="南天门回望十八盘",
         position=eye(790.5, up=1.7), target=mid(676, up=3.0), fov=55),
    dict(id="downlook", name="紧十八 · 回望来路",
         position=eye(752, up=1.75), target=mid(678, up=2.0), fov=55),
    dict(id="tianmen_yunti", name="题刻 · 天門雲梯（升仙坊东南崖）",
         position=eye(633, up=1.65), target=panel_center(642.0, 1, 0.95, 4.1), fov=46),
    dict(id="ruden_tianji", name="题刻 · 如登天（紧十八西崖）",
         position=eye(671, up=1.65), target=panel_center(680.0, -1, 0.95, 3.4), fov=46),
]
with open(os.path.join(HERE, "cameras.json"), "w", encoding="utf-8") as f:
    json.dump(cams, f, ensure_ascii=False, indent=1)
for c in cams:
    print(c["id"], c["position"], "->", c["target"], c["fov"])
