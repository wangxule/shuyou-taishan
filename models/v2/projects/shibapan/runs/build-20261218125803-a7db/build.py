# -*- coding: utf-8 -*-
"""泰山十八盘 1:1 三段盘道 M1 样板 — procedural Blender build (Blender 5.2, bpy).

World (layout) coords: +X east, +Y up, +Z south, metres.  Blender build coords: X=east, Z=up, Y=north (=-Z).
GLB exported with export_yup=True -> back to the contract axes exactly (x east, y up, z south).
Type: blender -b --factory-startup -P build.py  (normally via blender_anything_run build).
"""
import bpy, bmesh, math, os, sys, json, time, random
from mathutils import Vector, Quaternion
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
from build_kit import (MB, make_material, obox, bar, add_text_mb, add_text_column, blob, rock,
                       hex_lin, FONT_KAI, FONT_SONG, add_box_uv)
import build_kit as BK

T0 = time.time()
RNG = random.Random(20261218)
WITH = json.load(open(os.path.join(HERE, "route.json"), encoding="utf-8"))
FLIGHTS = WITH["flights"]
LANDINGS = WITH["landings"]
SECTIONS = WITH["sections"]
LANDMARKS = WITH["landmarks"]
STEPS = [st for f in FLIGHTS for st in f["steps"]]

# =====================================================================
# 1. MATERIALS
# =====================================================================
MATDEF = {
    # stone paving / steps
    "step_top_a":   ("#887d69", 0.0, 0.86),
    "step_top_b":   ("#7e7563", 0.0, 0.88),
    "step_top_c":   ("#93876f", 0.0, 0.84),
    "step_top_warm":("#8e8169", 0.0, 0.86),
    "step_riser_a": ("#665f51", 0.0, 0.9),
    "step_riser_b": ("#5b5548", 0.0, 0.92),
    "step_top_dark":("#776f5f", 0.0, 0.9),
    "pave_a":       ("#7a7261", 0.0, 0.88),
    "pave_b":       ("#837965", 0.0, 0.86),
    "pave_c":       ("#6e6657", 0.0, 0.9),
    "pave_warm":    ("#81755f", 0.0, 0.88),
    "pave_dark":    ("#625b4e", 0.0, 0.9),
    # wall / parapet
    "parapet":      ("#827a67", 0.0, 0.86),
    "parapet_dark": ("#6c6556", 0.0, 0.88),
    "coping":       ("#988d76", 0.0, 0.82),
    "coping_dark":  ("#857b67", 0.0, 0.86),
    "stone_trim":   ("#a4987f", 0.0, 0.8),
    "stone_trim_d": ("#7a705e", 0.0, 0.84),
    "stone_base":   ("#665f51", 0.0, 0.88),
    # metal
    "metal_green":  ("#2f4a38", 0.55, 0.46),
    "metal_dark":   ("#2c2e2a", 0.55, 0.5),
    # terrain (vertex-coloured)
    "terrain_vc":   ("#ffffff", 0.0, 0.93),
    # vegetation
    "pine_dark":    ("#142c1d", 0.0, 0.9),
    "pine_mid":     ("#1f3e28", 0.0, 0.9),
    "pine_light":   ("#2e5235", 0.0, 0.88),
    "pine_far":     ("#1a3124", 0.0, 0.92),
    "trunk":        ("#4a3b2c", 0.0, 0.92),
    "autumn_red":   ("#9a4a2a", 0.0, 0.86),
    "autumn_gold":  ("#b07f33", 0.0, 0.85),
    "shrub_green":  ("#2c4428", 0.0, 0.9),
    "shrub_dark":   ("#22361f", 0.0, 0.92),
    # architecture
    "red_wall":     ("#a53628", 0.0, 0.76),
    "red_wall_dark":("#832a20", 0.0, 0.8),
    "red_column":   ("#8d2f24", 0.0, 0.62),
    "roof_gold":    ("#b88a2e", 0.25, 0.38),
    "roof_gold_d":  ("#8c6722", 0.3, 0.42),
    "roof_ridge":   ("#9c7526", 0.3, 0.4),
    "roof_gold_l":  ("#dcb252", 0.25, 0.32),
    "roof_grey":    ("#5d6259", 0.05, 0.62),
    "roof_grey_d":  ("#494d46", 0.05, 0.68),
    "plaque_teal":  ("#1d4b45", 0.0, 0.6),
    "plaque_dark":  ("#1d2f2d", 0.0, 0.7),
    "gold_text":    ("#d9b45c", 0.75, 0.32),
    "gold_trim":    ("#c49c47", 0.65, 0.38),
    "text_red":     ("#a2211c", 0.0, 0.6),
    "inscr_rock":   ("#7b725e", 0.0, 0.9),
    "inscr_rock_d": ("#665e4e", 0.0, 0.92),
    "dark_open":    ("#151816", 0.0, 0.95),
    "window_dark":  ("#1c2422", 0.0, 0.7),
    "ochre_band":   ("#9a7a3a", 0.2, 0.55),
    "blue_band":    ("#2f4f5f", 0.0, 0.62),
    "bronze":       ("#6c5a38", 0.6, 0.45),
    "boulder_a":    ("#756b57", 0.0, 0.9),
    "boulder_b":    ("#867a64", 0.0, 0.88),
    "boulder_c":    ("#5c5443", 0.0, 0.92),
    "seam_dark":    ("#4a473f", 0.0, 0.92),
    "skirt_rock":   ("#474538", 0.0, 0.94),
}

MATS = {}
for _n, _d in MATDEF.items():
    MATS[_n] = make_material(_n, _d[0], _d[1], _d[2], vertex_color=(_n == "terrain_vc"))


# =====================================================================
# 1b. ROUND-2 PBR TEXTURES (embedded in GLB: base colour + normal map)
# =====================================================================
UV_TILE = {
    "step_top_a": 1.9, "step_top_b": 1.9, "step_top_c": 1.9, "step_top_warm": 1.9, "step_top_dark": 1.9,
    "step_riser_a": 1.3, "step_riser_b": 1.3,
    "pave_a": 2.5, "pave_b": 2.5, "pave_c": 2.5, "pave_warm": 2.5, "pave_dark": 2.5,
    "parapet": 1.6, "parapet_dark": 1.6, "coping": 1.2, "coping_dark": 1.2,
    "stone_trim": 1.1, "stone_trim_d": 1.1, "stone_base": 1.3,
    "inscr_rock": 1.25, "inscr_rock_d": 1.25,
    "boulder_a": 4.2, "boulder_b": 4.2, "boulder_c": 4.2,
    "terrain_vc": 9.0, "skirt_rock": 16.0,
    "trunk": 1.35, "red_wall": 2.8, "red_wall_dark": 2.8, "red_column": 1.0,
    "roof_gold": 2.6, "roof_gold_d": 2.6, "roof_ridge": 1.5, "roof_gold_l": 2.6,
    "roof_grey": 2.6, "roof_grey_d": 2.6,
    "metal_green": 0.7, "metal_dark": 0.7,
}
BK.UV_TILE = UV_TILE
TEXDIR = os.path.join(HERE, "textures")
_TEX_CACHE = {}


def _tex(fn, noncolor=False):
    key = (fn, noncolor)
    if key not in _TEX_CACHE:
        im = bpy.data.images.load(os.path.join(TEXDIR, fn), check_existing=True)
        try:
            im.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"
        except Exception:
            pass
        _TEX_CACHE[key] = im
    return _TEX_CACHE[key]


def _apply_tex(mn, base, normal=None, nstr=1.0):
    """Rewire an existing Principled material to use an image base colour + tangent normal map."""
    m = MATS[mn]
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    ti = nt.nodes.new("ShaderNodeTexImage")
    ti.image = _tex(base)
    ti.interpolation = "Linear"
    nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
    if normal:
        ni = nt.nodes.new("ShaderNodeTexImage")
        ni.image = _tex(normal, True)
        ni.interpolation = "Linear"
        nmn = nt.nodes.new("ShaderNodeNormalMap")
        nmn.inputs["Strength"].default_value = float(nstr)
        nt.links.new(ni.outputs["Color"], nmn.inputs["Color"])
        nt.links.new(nmn.outputs["Normal"], bs.inputs["Normal"])


def _build_terrain_material():
    """cliff texture * vertex-colour tint, plus normal map (glTF: baseColorTexture + COLOR_0 + normalTexture)."""
    m = bpy.data.materials.new("terrain_vc")
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = 0.93
    ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = _tex("cliff_base.jpg")
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMixRGB"); mix.blend_type = "MULTIPLY"; mix.inputs[0].default_value = 1.0
    nt.links.new(ti.outputs["Color"], mix.inputs[1])
    nt.links.new(vc.outputs["Color"], mix.inputs[2])
    nt.links.new(mix.outputs[0], bs.inputs["Base Color"])
    ni = nt.nodes.new("ShaderNodeTexImage"); ni.image = _tex("cliff_normal.jpg", True)
    nmn = nt.nodes.new("ShaderNodeNormalMap"); nmn.inputs["Strength"].default_value = 0.0
    nt.links.new(ni.outputs["Color"], nmn.inputs["Color"])
    nt.links.new(nmn.outputs["Normal"], bs.inputs["Normal"])
    MATS["terrain_vc"] = m


# stone family (granite tiles)
for _mn in ("step_top_a", "step_top_b", "step_top_c", "step_top_warm", "step_top_dark", "pave_a", "pave_b", "pave_c",
            "pave_warm", "pave_dark", "parapet", "coping", "stone_trim", "stone_base"):
    _apply_tex(_mn, "granite_base.jpg", "granite_normal.jpg", 1.05)
for _mn in ("step_riser_a", "step_riser_b", "parapet_dark", "coping_dark", "stone_trim_d"):
    _apply_tex(_mn, "granite_dark_base.jpg", "granite_normal.jpg", 1.05)
for _mn in ("inscr_rock", "inscr_rock_d"):
    _apply_tex(_mn, "inscr_base.jpg", "inscr_normal.jpg", 0.9)
for _mn in ("boulder_a", "boulder_b", "boulder_c"):
    _apply_tex(_mn, "cliff_base.jpg", "cliff_normal.jpg", 0.9)
for _mn in ("red_wall", "red_wall_dark"):
    _apply_tex(_mn, "redwall_base.jpg", "redwall_normal.jpg", 0.8)
for _mn in ("red_column",):
    _apply_tex(_mn, "redwall_base.jpg", None)
for _mn in ("roof_gold", "roof_gold_d", "roof_gold_l", "roof_ridge"):
    _apply_tex(_mn, "roofgold_base.jpg", "roofgold_normal.jpg", 0.8)
for _mn in ("roof_grey", "roof_grey_d"):
    _apply_tex(_mn, "roofgrey_base.jpg", "roofgrey_normal.jpg", 0.8)
for _mn in ("metal_green", "metal_dark"):
    _apply_tex(_mn, "metal_base.jpg", "metal_normal.jpg", 0.7)
for _mn in ("trunk",):
    _apply_tex(_mn, "bark_base.jpg", "bark_normal.jpg", 1.3)
for _mn in ("skirt_rock",):
    _apply_tex(_mn, "cliff_base.jpg", "cliff_normal.jpg", 1.0)
_build_terrain_material()

TEX_INFO = {}


def _make_needle_mat(name, pngfile):
    """Alpha-tested needle-spray material (glTF: baseColorTexture + alphaMode MASK)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    im = _tex(pngfile)
    ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = im; ti.interpolation = "Linear"
    nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
    rnd = nt.nodes.new("ShaderNodeMath"); rnd.operation = "ROUND"
    nt.links.new(ti.outputs["Alpha"], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], bs.inputs["Alpha"])
    bs.inputs["Roughness"].default_value = 0.82
    try:
        m.surface_render_method = "DITHERED"
    except Exception:
        pass
    try:
        m.alpha_threshold = 0.45
    except Exception:
        pass
    return m


for _nm, _pf in (("needles_dark", "needle_spray.png"), ("needles_light", "needle_spray_l.png"), ("autumn_spray", "autumn_spray.png")):
    MATS[_nm] = _make_needle_mat(_nm, _pf)


def _make_mist_mat():
    m = bpy.data.materials.new("mist")
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    im = _tex("mist.png")
    ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = im; ti.interpolation = "Linear"
    nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
    nt.links.new(ti.outputs["Alpha"], bs.inputs["Alpha"])
    bs.inputs["Roughness"].default_value = 1.0
    try:
        bs.inputs["Emission Color"].default_value = (0.78, 0.84, 0.9, 1.0)
        bs.inputs["Emission Strength"].default_value = 0.55
    except Exception:
        pass
    try:
        m.surface_render_method = "BLENDED"
    except Exception:
        pass
    try:
        m.blend_method = "BLEND"
    except Exception:
        pass
    return m


MATS["mist"] = _make_mist_mat()


def new_coll(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


# =====================================================================
# 2. ROUTE SAMPLING HELPERS
# =====================================================================
def _ang(h):
    return h - 360.0 if h > 180.0 else h


# station table: s, x, z, y, heading(deg, unwrapped), width
_sta = []
for _f in FLIGHTS:
    for _st in _f["steps"]:
        _sta.append((_st["s0"], _st["x0"], _st["z0"], _st["y0"], _ang(_st["heading"]), 0.0))
for _ld in LANDINGS:
    for _p in _ld["path"]:
        _sta.append((_p["s"], _p["x"], _p["z"], _p["y"], _ang(_p["heading"]), 0.0))
_last = FLIGHTS[-1]["steps"][-1]
_sta.append((_last["s1"], _last["x1"], _last["z1"], _last["y1"], _ang(_last["heading"]), 0.0))
_sta.sort(key=lambda t: t[0])
# dedupe by s (keep the first occurrence after sort; both should agree)
_ded = []
for _t in _sta:
    if _ded and abs(_t[0] - _ded[-1][0]) < 1e-4:
        continue
    _ded.append(_t)
_sta = _ded
SA = np.array([t[0] for t in _sta], dtype=np.float64)
SX = np.array([t[1] for t in _sta], dtype=np.float64)
SZ = np.array([t[2] for t in _sta], dtype=np.float64)
SY = np.array([t[3] for t in _sta], dtype=np.float64)
SH = np.array([t[4] for t in _sta], dtype=np.float64)


def _base_width(s):
    s = np.clip(s, 0.0, 800.0)
    w = np.zeros_like(np.asarray(s, dtype=np.float64))
    for sec in SECTIONS:
        a, b = sec["s0"], sec["s1"]
        t = np.clip((s - a) / max(1e-6, b - a), 0.0, 1.0)
        seg = sec["widthStartM"] + (sec["widthEndM"] - sec["widthStartM"]) * t
        m = (s >= a - 1e-6) & (s <= b + 1e-6)
        w = np.where(m, seg, w)
    return w


def width_fn(s):
    """Path width (m) at station s, with platform widening at 龙门/升仙坊/南天门 + subtle landing bulges."""
    arr = np.atleast_1d(np.asarray(s, dtype=np.float64))
    w = _base_width(arr).copy()
    # platform widenings
    for sa, sb, amp, power in ((314.8, 349.85, 0.9, 1.5), (642.9, 649.85, 0.45, 1.2), (793.65, 799.85, 9.0, 1.5)):
        u = np.clip((arr - sa) / (sb - sa), 0, 1)
        m = (arr >= sa) & (arr <= sb)
        w = np.where(m, w + amp * u ** power, w)
    # gentle bulge at every landing (max 0.18 m mid-landing)
    for ld in LANDINGS:
        a, b = ld["s0"], ld["s1"]
        u = np.clip((arr - a) / max(1e-6, b - a), 0, 1)
        m = (arr >= a) & (arr <= b)
        w = np.where(m, w + 0.16 * np.sin(np.pi * u) ** 2, w)
    return float(w[0]) if np.ndim(s) == 0 else w


def station(s):
    """Interpolated centreline station: (x, z, y, heading_deg, width)."""
    s = float(np.clip(s, 0.0, 800.0))
    x = np.interp(s, SA, SX); z = np.interp(s, SA, SZ); y = np.interp(s, SA, SY)
    hd = np.interp(s, SA, SH)
    return float(x), float(z), float(y), float(hd), width_fn(s)


def fwd_right(hddeg):
    a = math.radians(hddeg)
    return (math.sin(a), -math.cos(a)), (math.cos(a), math.sin(a))


def move_xy(x, z, hddeg, du_fwd=0.0, du_right=0.0):
    f, r = fwd_right(hddeg)
    return x + f[0] * du_fwd + r[0] * du_right, z + f[1] * du_fwd + r[1] * du_right


# =====================================================================
# 3. STAIRS  (1633 individual treads & risers)
# =====================================================================
def build_stairs(coll):
    sec_mb = {s["id"]: MB("Stairs_" + {"man18": "Man18", "mid18": "Mid18", "tight18": "Tight18"}[s["id"]]) for s in SECTIONS}
    top_mats = ["step_top_a", "step_top_b", "step_top_c", "step_top_warm"]
    top_w = [0.34, 0.30, 0.18, 0.18]
    ris_mats = ["step_riser_a", "step_riser_b"]
    for fl in FLIGHTS:
        mb = sec_mb[fl["section"]]
        hd = _ang(fl["heading"])
        f, r = fwd_right(hd)
        for st in fl["steps"]:
            x0, z0, x1, z1, y0, y1 = st["x0"], st["z0"], st["x1"], st["z1"], st["y0"], st["y1"]
            w = width_fn(st["s0"] + st["tread"] * 0.5)
            hw = w * 0.5
            # irregular slab split across the stair width
            nsl = max(3, int(round(w / 1.05)))
            wts = [RNG.uniform(0.72, 1.28) for _ in range(nsl)]
            sw = sum(wts)
            edges = [-hw]
            acc = 0.0
            for ww in wts[:-1]:
                acc += ww / sw * w
                edges.append(-hw + acc)
            edges.append(hw)
            for k in range(nsl):
                a, b = edges[k], edges[k + 1]
                dy = RNG.uniform(-0.004, 0.004)
                tmat = RNG.choices(top_mats, weights=top_w, k=1)[0]
                rmat = RNG.choice(ris_mats)
                # tread top quad (front-left, front-right, back-right, back-left)
                pfl = (x0 + a * r[0], y1 + dy, z0 + a * r[1])
                pfr = (x0 + b * r[0], y1 + dy, z0 + b * r[1])
                pbr = (x1 + b * r[0], y1 + dy, z1 + b * r[1])
                pbl = (x1 + a * r[0], y1 + dy, z1 + a * r[1])
                mb.quad(pfl, pfr, pbr, pbl, tmat, smooth=False)
                # riser quad at the front (s0) plane
                b0l = (x0 + a * r[0], y0, z0 + a * r[1])
                b0r = (x0 + b * r[0], y0, z0 + b * r[1])
                t0r = (x0 + b * r[0], y1, z0 + b * r[1])
                t0l = (x0 + a * r[0], y1, z0 + a * r[1])
                mb.quad(b0l, b0r, t0r, t0l, rmat, smooth=False)
                # tiny nosing lip (front top edge) so the tread catches light
                if st["tread"] > 0.12:
                    lip = 0.045
                    q0 = (x0 - f[0] * 0.012 + a * r[0], y1 + 0.004 + dy, z0 - f[1] * 0.012 + a * r[1])
                    q1 = (x0 - f[0] * 0.012 + b * r[0], y1 + 0.004 + dy, z0 - f[1] * 0.012 + b * r[1])
                    q2 = (x0 + f[0] * lip + b * r[0], y1 + 0.004 + dy, z0 + f[1] * lip + b * r[1])
                    q3 = (x0 + f[0] * lip + a * r[0], y1 + 0.004 + dy, z0 + f[1] * lip + a * r[1])
                    mb.quad(q0, q1, q2, q3, "step_top_c", smooth=False)
    obs = []
    for sid, mb in sec_mb.items():
        obs.append(mb.finalize(coll, MATS))
    return obs


# =====================================================================
# 4. LANDINGS / TERRACES (paved)
# =====================================================================
LAND_MATS = ["pave_a", "pave_b", "pave_c", "pave_warm", "pave_dark"]
LAND_W = [0.32, 0.24, 0.18, 0.18, 0.08]


def build_landings(coll):
    mb = MB("Landings_and_Terraces")
    step_edges = []  # for possible later use
    for ld in LANDINGS:
        path = ld["path"]
        for i in range(len(path) - 1):
            p0, p1 = path[i], path[i + 1]
            s0, s1 = p0["s"], p1["s"]
            w0 = width_fn(s0); w1 = width_fn(s1)
            nc = max(3, int(round(max(w0, w1) / 1.15)))
            h0, h1 = _ang(p0["heading"]), _ang(p1["heading"])
            _, r0 = fwd_right(h0); _, r1 = fwd_right(h1)
            for j in range(nc):
                u0 = -0.5 + j / nc; u1 = -0.5 + (j + 1) / nc
                a0, b0 = u0 * w0, u1 * w0
                a1, b1 = u0 * w1, u1 * w1
                jy = RNG.uniform(-0.004, 0.004)
                pa = (p0["x"] + a0 * r0[0], p0["y"] + jy, p0["z"] + a0 * r0[1])
                pb = (p0["x"] + b0 * r0[0], p0["y"] + jy, p0["z"] + b0 * r0[1])
                pc = (p1["x"] + b1 * r1[0], p1["y"] + jy, p1["z"] + b1 * r1[1])
                pd = (p1["x"] + a1 * r1[0], p1["y"] + jy, p1["z"] + a1 * r1[1])
                mb.quad(pa, pb, pc, pd, RNG.choices(LAND_MATS, weights=LAND_W, k=1)[0], smooth=False)
    return mb.finalize(coll, MATS)


print("[kit] route arrays ready %.1fs" % (time.time() - T0))


# =====================================================================
# 6. FRAMES + SMALL HELPERS
# =====================================================================
class Frame:
    def __init__(self, x, y, z, hd):
        self.x, self.y, self.z = float(x), float(y), float(z)
        a = math.radians(hd)
        self.f = (math.sin(a), -math.cos(a))
        self.r = (math.cos(a), math.sin(a))

    def p(self, u, v, w=0.0):
        return (self.x + self.r[0] * u + self.f[0] * w,
                self.y + v,
                self.z + self.r[1] * u + self.f[1] * w)

    def ux(self):
        return (self.r[0], 0.0, self.r[1])

    def uy(self):
        return (0.0, 1.0, 0.0)

    def uz(self):
        return (self.f[0], 0.0, self.f[1])


def gate_frame():
    return Frame(GATE["x"], GATE["y"], GATE["z"], _last_hd)


def arch_frame():
    s = 648.5
    x, z, y, hd, w = station(s)
    return Frame(x, y, z, hd), s


def add_pyramid(mb, c, ux, uy, uz, half, h, mat):
    """4-sided pyramid cap: square base half at c, apex at c + uy*h."""
    corners = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        corners.append((c[0] + ux[0] * half * sx + uz[0] * half * sz,
                        c[1] + ux[1] * half * sx + uz[1] * half * sz,
                        c[2] + ux[2] * half * sx + uz[2] * half * sz))
    apex = (c[0] + uy[0] * h, c[1] + uy[1] * h, c[2] + uy[2] * h)
    for i in range(4):
        mb.tri(corners[i], corners[(i + 1) % 4], apex, mat)


def add_frustum(mb, c, ux, uy, uz, a0, a1, h, mat):
    """Square tapered shaft from c (half a0) to c+uy*h (half a1)."""
    b = []
    t = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b.append((c[0] + ux[0] * a0 * sx + uz[0] * a0 * sz,
                  c[1] + ux[1] * a0 * sx + uz[1] * a0 * sz,
                  c[2] + ux[2] * a0 * sx + uz[2] * a0 * sz))
        t.append((c[0] + uy[0] * h + ux[0] * a1 * sx + uz[0] * a1 * sz,
                  c[1] + uy[1] * h + ux[1] * a1 * sx + uz[1] * a1 * sz,
                  c[2] + uy[2] * h + ux[2] * a1 * sx + uz[2] * a1 * sz))
    for i in range(4):
        j = (i + 1) % 4
        mb.quad(b[i], b[j], t[j], t[i], mat)
    mb.quad(t[0], t[1], t[2], t[3], mat)


def add_arch_panel(mb, P, u0, v0, wdt, hgt, wcoord, mat):
    """Flat arch-shaped dark panel on a gate-face plane (P(u,v,w) returns world)."""
    hw = wdt * 0.5
    spring = hgt - hw
    n = 10
    pts = [P(u0 - hw, v0, wcoord), P(u0 + hw, v0, wcoord), P(u0 + hw, v0 + spring, wcoord)]
    for i in range(1, n):
        a = math.pi * i / n
        pts.append(P(u0 + hw * math.cos(a), v0 + spring + hw * math.sin(a), wcoord))
    pts.append(P(u0 - hw, v0 + spring, wcoord))
    cx = u0
    cy = v0 + spring * 0.55
    cpt = P(cx, cy, wcoord)
    for i in range(len(pts)):
        mb.tri(cpt, pts[i], pts[(i + 1) % len(pts)], mat)


# =====================================================================
# 7. BALUSTRADE — stone parapet + posts + green iron handrail
# =====================================================================
def build_balustrade(coll):
    mb = MB("Balustrade_Stone")
    mr = MB("Balustrade_Handrail")
    S = np.arange(0.0, 799.3, 1.4)
    vals = np.array([station(float(s)) for s in S])
    X, Z, Y, HD, W = vals[:, 0], vals[:, 1], vals[:, 2], vals[:, 3], vals[:, 4]
    n = len(S)

    def lp(i, side, o):
        a = math.radians(float(HD[i]))
        return X[i] + side * o * math.cos(a), Z[i] + side * o * math.sin(a)

    for side in (-1, 1):
        for i in range(n - 1):
            w0 = max(float(W[i]), 2.5)
            w1 = max(float(W[i + 1]), 2.5)
            oi0, oi1 = w0 / 2 + 0.02, w1 / 2 + 0.02
            oo0, oo1 = w0 / 2 + 0.34, w1 / 2 + 0.34
            xi0, zi0 = lp(i, side, oi0); xi1, zi1 = lp(i + 1, side, oi1)
            xo0, zo0 = lp(i, side, oo0); xo1, zo1 = lp(i + 1, side, oo1)
            y0 = float(Y[i]); y1 = float(Y[i + 1])
            p_ib0 = (xi0, y0 - 0.35, zi0); p_ib1 = (xi1, y1 - 0.35, zi1)
            p_it0 = (xi0, y0 + 0.50, zi0); p_it1 = (xi1, y1 + 0.50, zi1)
            p_ot0 = (xo0, y0 + 0.50, zo0); p_ot1 = (xo1, y1 + 0.50, zo1)
            p_ob0 = (xo0, y0 - 0.35, zo0); p_ob1 = (xo1, y1 - 0.35, zo1)
            mb.quad(p_ib0, p_ib1, p_it1, p_it0, "parapet" if (i // 3) % 3 else "parapet_dark")
            mb.quad(p_it0, p_it1, p_ot1, p_ot0, "coping")
            mb.quad(p_ot0, p_ot1, p_ob1, p_ob0, "parapet_dark")
            ci0 = w0 / 2 - 0.05; ci1 = w1 / 2 - 0.05
            co0 = w0 / 2 + 0.42; co1 = w1 / 2 + 0.42
            cxi0, czi0 = lp(i, side, ci0); cxi1, czi1 = lp(i + 1, side, ci1)
            cxo0, czo0 = lp(i, side, co0); cxo1, czo1 = lp(i + 1, side, co1)
            q_ib0 = (cxi0, y0 + 0.50, czi0); q_ib1 = (cxi1, y1 + 0.50, czi1)
            q_it0 = (cxi0, y0 + 0.62, czi0); q_it1 = (cxi1, y1 + 0.62, czi1)
            q_ot0 = (cxo0, y0 + 0.62, czo0); q_ot1 = (cxo1, y1 + 0.62, czo1)
            q_ob0 = (cxo0, y0 + 0.50, czo0); q_ob1 = (cxo1, y1 + 0.50, czo1)
            mb.quad(q_ib0, q_ib1, q_it1, q_it0, "coping_dark")
            mb.quad(q_it0, q_it1, q_ot1, q_ot0, "coping")
            mb.quad(q_ot0, q_ot1, q_ob1, q_ob0, "coping_dark")

        post_s = np.arange(1.4, 798.0, 2.9)
        rail_pts = []
        for s in post_s:
            x, z, y, hd, w = station(float(s))
            a = math.radians(hd)
            rx, rz = math.cos(a), math.sin(a)
            fx, fz = math.sin(a), -math.cos(a)
            o = w / 2 + 0.18
            px = x + side * o * rx; pz = z + side * o * rz
            ux = (rx, 0.0, rz); uz = (fx, 0.0, fz)
            obox(mb, (px, y + 0.70, pz), ux, (0, 1, 0), uz, 0.135, 0.22, 0.135, "coping")
            obox(mb, (px, y + 0.94, pz), ux, (0, 1, 0), uz, 0.17, 0.045, 0.17, "stone_trim")
            add_pyramid(mb, (px, y + 0.985, pz), ux, (0, 1, 0), uz, 0.175, 0.24, "coping")
            bar(mr, (px, y + 0.60, pz), (px, y + 1.02, pz), 0.024, "metal_green", sides=4)
            rail_pts.append((px, y + 1.02, pz))
        for i in range(len(rail_pts) - 1):
            bar(mr, rail_pts[i], rail_pts[i + 1], 0.034, "metal_green", sides=5)
    mb.finalize(coll, MATS)
    mr.finalize(coll, MATS)



# =====================================================================
# 8. VEGETATION — pines, shrubs, autumn accents
# =====================================================================
def _scatter_xz(entries):
    xs = np.empty(len(entries)); zs = np.empty(len(entries))
    for i, (s, side, de) in enumerate(entries):
        x, z, y, hd, w = station(s)
        a = math.radians(hd)
        xs[i] = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zs[i] = z + side * math.sin(a) * (w / 2 + 1.15 + de)
    yy, _, _ = terrain_field(xs, zs)
    return xs, zs, yy


class NeedleBuilder:
    """Alpha-tested pine-needle card builder (full-texture UVs)."""
    def __init__(self):
        self.verts = []; self.faces = []; self.uvs = []; self.mats = []

    def quad(self, a, b, c, d, mat):
        i = len(self.verts)
        self.verts.extend([a, b, c, d])
        self.faces.append((i, i + 1, i + 2, i + 3))
        self.uvs.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        self.mats.append(mat)

    def finalize(self, coll, mats):
        me = bpy.data.meshes.new("Vegetation_Needles")
        bv = [(p[0], -p[2], p[1]) for p in self.verts]
        me.from_pydata(bv, [], [list(f) for f in self.faces])
        names = []
        for mn in self.mats:
            if mn not in names:
                names.append(mn)
        for mn in names:
            me.materials.append(mats[mn])
        mi = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set("material_index", [mi[m] for m in self.mats])
        me.polygons.foreach_set("use_smooth", [False] * len(me.polygons))
        uvl = me.uv_layers.new(name="UVMap")
        uvl.data.foreach_set("uv", [c for uv in self.uvs for c in uv])
        me.update()
        ob = bpy.data.objects.new("Vegetation_Needles", me)
        coll.objects.link(ob)
        return ob


def add_cross_spray(nb, cx, cy, cz, size, yaw, mat, tilt=0.18):
    """Two crossed upright needle-spray cards (alpha-tested) anchored at a branch point."""
    w = size * 0.40
    e1x, e1z = math.cos(yaw), math.sin(yaw)
    e2x, e2z = -math.sin(yaw), math.cos(yaw)
    for ex, ez in ((e1x, e1z), (e2x, e2z)):
        a = (cx - ex * w, cy, cz - ez * w)
        b = (cx + ex * w, cy, cz + ez * w)
        c = (cx + ex * w + ex * tilt * size, cy + size, cz + ez * w + ez * tilt * size)
        d = (cx - ex * w + ex * tilt * size, cy + size, cz - ez * w + ez * tilt * size)
        nb.quad(a, b, c, d, mat)


def add_pine(mb, nb, x, y, z, h, rng, light=False):
    """Pine: tapered trunk, radiating branches, twigs + crossed alpha needle-spray cards."""
    base = y - 0.3
    leanx = rng.uniform(-0.14, 0.14) * h
    leanz = rng.uniform(-0.14, 0.14) * h
    npts = 5
    tp = []
    for i in range(npts):
        t = i / (npts - 1)
        tp.append((x + leanx * t + rng.uniform(-0.04, 0.04), base + h * 0.98 * t, z + leanz * t + rng.uniform(-0.04, 0.04)))
    for i in range(npts - 1):
        r = (0.085 * h * (1.0 - 0.78 * i / (npts - 1))) + 0.035
        bar(mb, tp[i], tp[i + 1], r, "trunk", sides=5)
    # top leader sprays
    top = tp[-1]
    for k in range(3):
        add_cross_spray(nb, top[0], top[1] - h * 0.26, top[2], h * 0.55, rng.uniform(0, math.pi),
                        "needles_light" if light else "needles_dark")
    nbranch = 8 if h > 5.2 else 6
    for k in range(nbranch):
        t = 0.28 + 0.64 * k / max(1, nbranch - 1)
        ang = k * 2.39996 + rng.uniform(-0.45, 0.45)
        L = h * (0.32 - 0.13 * t) * rng.uniform(0.82, 1.25) + 0.5
        bx0 = x + leanx * t; by0 = base + h * t; bz0 = z + leanz * t
        ex = bx0 + math.cos(ang) * L
        ez = bz0 + math.sin(ang) * L
        ey = by0 + L * rng.uniform(0.16, 0.42)
        mx = (bx0 + ex) * 0.5; my = (by0 + ey) * 0.5 + 0.12; mz = (bz0 + ez) * 0.5
        bar(mb, (bx0, by0, bz0), (mx, my, mz), 0.035 + 0.022 * h * (1 - t), "trunk", sides=4)
        bar(mb, (mx, my, mz), (ex, ey, ez), 0.025 + 0.012 * h * (1 - t), "trunk", sides=4)
        # second-level twigs
        for sw in (-1, 1):
            tw_ang = ang + sw * rng.uniform(0.5, 0.9)
            tl = L * rng.uniform(0.35, 0.55)
            twx = mx + math.cos(tw_ang) * tl; twz = mz + math.sin(tw_ang) * tl; twy = my + tl * 0.3
            bar(mb, (mx, my, mz), (twx, twy, twz), 0.022 + 0.01 * h * (1 - t), "trunk", sides=3)
            sz = (1.35 + 1.05 * (1 - t)) * rng.uniform(0.85, 1.2)
            add_cross_spray(nb, twx, twy - sz * 0.22, twz, sz, rng.uniform(0, math.pi),
                            "needles_light" if (light and rng.random() < 0.6) else
                            ("needles_light" if rng.random() < 0.25 else "needles_dark"))
        for j, tt in enumerate((0.55, 0.78, 1.0)):
            px = bx0 + (ex - bx0) * tt; py = by0 + (ey - by0) * tt; pz = bz0 + (ez - bz0) * tt
            sz = (1.55 + 1.35 * (1 - t)) * rng.uniform(0.85, 1.25) * (0.86 if j == 0 else 1.0)
            add_cross_spray(nb, px, py - sz * 0.22, pz, sz, rng.uniform(0, math.pi),
                            "needles_light" if (rng.random() < 0.22) else "needles_dark")


def add_far_pine(mb, nb, x, y, z, h, rng, mat):
    """Cheap distant pine: single trunk bar + 3 crossed needle cards."""
    base = y - 0.25
    top = (x + rng.uniform(-0.3, 0.3), base + h * 0.96, z + rng.uniform(-0.3, 0.3))
    bar(mb, (x, base, z), top, 0.07 + 0.012 * h, "trunk", sides=4)
    for k in range(3):
        add_cross_spray(nb, x + rng.uniform(-0.3, 0.3), base + h * rng.uniform(0.25, 0.55), z + rng.uniform(-0.3, 0.3),
                        h * rng.uniform(0.78, 1.0), rng.uniform(0, math.pi), mat)


def add_autumn_tree(mb, nb, x, y, z, h, rng):
    base = y - 0.2
    bar(mb, (x, base, z), (x + rng.uniform(-0.4, 0.4), base + h, z + rng.uniform(-0.4, 0.4)), 0.08, "trunk", sides=4)
    for k in range(4):
        sx = x + rng.uniform(-0.9, 0.9); sy = base + h * rng.uniform(0.4, 0.9); sz2 = z + rng.uniform(-0.9, 0.9)
        add_cross_spray(nb, sx, sy, sz2, rng.uniform(1.8, 3.0), rng.uniform(0, math.pi), "autumn_spray", tilt=0.05)


def build_vegetation(coll):
    rng = random.Random(77123)
    mb = MB("Vegetation_Pines")
    ms = MB("Vegetation_Shrubs")
    nb = NeedleBuilder()
    entries = []
    for k in range(150):
        s = rng.uniform(2, 797)
        side = rng.choice((-1, 1))
        de = 1.3 + (rng.random() ** 1.35) * 20.0
        entries.append((s, side, de))
    xs, zs, yy = _scatter_xz(entries)
    for i in range(len(entries)):
        h = rng.uniform(4.2, 9.5)
        add_pine(mb, nb, float(xs[i]), float(yy[i]), float(zs[i]), h, rng, light=(rng.random() < 0.28))

    ent2 = []
    for k in range(260):
        s = rng.uniform(0, 796)
        side = rng.choice((-1, 1))
        de = 10.0 + (rng.random() ** 0.9) * 62.0
        ent2.append((s, side, de))
    x2, z2, y2 = _scatter_xz(ent2)
    for i in range(len(ent2)):
        h = rng.uniform(4.0, 9.0)
        add_far_pine(mb, nb, float(x2[i]), float(y2[i]), float(z2[i]), h, rng,
                     rng.choice(("needles_dark", "needles_dark", "needles_light")))

    ent3 = []
    for k in range(150):
        s = rng.uniform(1, 798)
        side = rng.choice((-1, 1))
        de = 0.9 + rng.random() * 16.0
        ent3.append((s, side, de))
    x3, z3, y3 = _scatter_xz(ent3)
    for i in range(len(ent3)):
        r = rng.uniform(0.5, 1.5)
        mat = rng.choice(("shrub_green", "shrub_dark", "shrub_green", "shrub_dark"))
        blob(ms, (float(x3[i]), float(y3[i]) + r * 0.45, float(z3[i])), r, r * 0.55, r, mat,
             seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)

    ent4 = []
    for k in range(26):
        s = rng.uniform(30, 640)
        side = rng.choice((-1, 1))
        de = 1.6 + rng.random() * 8.0
        ent4.append((s, side, de))
    x4, z4, y4 = _scatter_xz(ent4)
    for i in range(len(ent4)):
        add_autumn_tree(mb, nb, float(x4[i]), float(y4[i]), float(z4[i]), rng.uniform(2.6, 4.6), rng)

    mb.finalize(coll, MATS)
    ms.finalize(coll, MATS)
    nb.finalize(coll, MATS)


# =====================================================================
# 9. BOULDERS & 迎客佛
# =====================================================================
def build_rocks(coll):
    mb = MB("Boulders_Outcrops")
    rng = random.Random(5511)
    bmats = ["boulder_a", "boulder_b", "boulder_c"]
    for k in range(48):
        s = rng.uniform(2, 796); side = rng.choice((-1, 1)); de = rng.uniform(0.2, 11.0)
        x, z, y, hd, w = station(s)
        a = math.radians(hd)
        xx = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zz = z + side * math.sin(a) * (w / 2 + 1.15 + de)
        yy, _, _ = terrain_field(np.array([xx]), np.array([zz]))
        sy = rng.uniform(0.35, 1.5); sx = rng.uniform(0.45, 1.9); sz = rng.uniform(0.4, 1.6)
        rock(mb, (xx, float(yy[0]) - sy * 0.28, zz), (sx, sy, sz), rng.choice(bmats), rng, seg=6, rings=3)
    for (s, side, de, sc) in [(52, 1, 3.0, 2.6), (155, -1, 4.0, 3.0), (250, 1, 3.5, 2.8), (410, -1, 4.5, 3.2),
                               (555, 1, 3.5, 2.8), (612, -1, 3.8, 3.0), (672, 1, 4.0, 3.4), (720, -1, 5.0, 3.2), (760, 1, 4.0, 3.4)]:
        x, z, y, hd, w = station(s); a = math.radians(hd)
        xx = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zz = z + side * math.sin(a) * (w / 2 + 1.15 + de)
        yy, _, _ = terrain_field(np.array([xx]), np.array([zz]))
        rock(mb, (xx, float(yy[0]) + sc * 0.05, zz), (sc * rng.uniform(0.8, 1.1), sc * 0.95, sc * rng.uniform(0.7, 1.0)),
             rng.choice(bmats), rng, seg=7, rings=4)
    s = 707.0; side = -1.0
    x, z, y, hd, w = station(s); a = math.radians(hd)
    bx = x + side * math.cos(a) * (w / 2 + 1.15 + 9.5)
    bz = z + side * math.sin(a) * (w / 2 + 1.15 + 9.5)
    byv, _, _ = terrain_field(np.array([bx]), np.array([bz]))
    by = float(byv[0])
    rock(mb, (bx, by + 2.0, bz), (2.5, 2.6, 2.3), "boulder_a", rng, seg=7, rings=4)
    rock(mb, (bx + 0.4, by + 5.0, bz), (1.45, 1.6, 1.35), "boulder_b", rng, seg=7, rings=4)
    rock(mb, (bx + 0.6, by + 5.15, bz + 1.15), (0.42, 0.5, 0.55), "boulder_c", rng, seg=5, rings=2)
    rock(mb, (bx + 1.2, by + 6.35, bz), (1.0, 0.5, 1.0), "boulder_a", rng, seg=6, rings=3)
    mb.finalize(coll, MATS)



# =====================================================================
# 10. 升仙坊 — two-post single-bay stone archway (2.82 m wide, 4.6 m tall)
# =====================================================================
def build_shengxianfang(coll):
    mb = MB("Shengxianfang_Archway")
    F, s = arch_frame()
    U = F.ux(); UP = F.uy(); FW = F.uz()

    def bx(u0, u1, v0, v1, w0, w1, mat):
        c = F.p((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2)
        obox(mb, c, U, UP, FW, (u1 - u0) / 2, (v1 - v0) / 2, (w1 - w0) / 2, mat)

    # 双层方石基: 基石长1.82 宽0.65 高0.5, two pillars
    for sgn in (-1, 1):
        uc = sgn * 1.085
        bx(uc - 0.42, uc + 0.42, 0.0, 0.22, -1.02, 1.02, "stone_base")
        bx(uc - 0.325, uc + 0.325, 0.22, 0.50, -0.91, 0.91, "stone_trim_d")
        for sw in (-1, 1):
            blob(mb, F.p(uc, 0.66, sw * 0.93), 0.27, 0.30, 0.24, "stone_trim_d", seg=8, rings=3, jitter=0.05, rng=RNG, smooth=True)
            blob(mb, F.p(uc, 0.70, sw * 1.08), 0.16, 0.18, 0.20, "stone_trim", seg=7, rings=2, jitter=0.08, rng=RNG, smooth=True)

    for sgn in (-1, 1):
        uc = sgn * 1.20
        add_frustum(mb, F.p(uc, 0.50, 0.0), U, UP, FW, 0.22, 0.19, 2.45, "inscr_rock")
        bx(uc - 0.24, uc + 0.24, 2.86, 2.98, -0.24, 0.24, "stone_trim_d")

    # 额板 (inscription board) 2.45..3.28
    bx(-1.41, 1.41, 2.45, 3.28, -0.17, 0.17, "inscr_rock")
    bx(-1.41, 1.41, 3.22, 3.28, -0.19, 0.19, "inscr_rock_d")
    bx(-1.41, 1.41, 2.45, 2.51, -0.19, 0.19, "inscr_rock_d")
    # 门楣 / 额枋 / 枋
    bx(-1.45, 1.45, 3.28, 3.56, -0.29, 0.29, "stone_trim_d")
    bx(-1.55, 1.55, 3.56, 3.82, -0.36, 0.36, "stone_trim")
    # 五斗 (five bracket blocks)
    for i, u in enumerate((-1.06, -0.53, 0.0, 0.53, 1.06)):
        bx(u - 0.17, u + 0.17, 3.82, 3.98, -0.20, 0.20, "stone_trim_d")
        bx(u - 0.22, u + 0.22, 3.98, 4.10, -0.26, 0.26, "stone_trim")

    # 石雕庑殿顶 (stone hipped roof), eave 4.10 -> ridge 4.56, top 4.60
    e = 4.10; a_e = 1.80; b_e = 0.78; ridge_half = 0.86; ry = 4.56
    bx(-1.78, 1.78, 4.04, 4.14, -0.76, 0.76, "stone_trim_d")

    def roof_pt(u, w, t, sd):
        if sd == "front":
            uu = u * (1.0 - 0.5 * t); ww = -b_e * (1 - t)
        elif sd == "back":
            uu = u * (1.0 - 0.5 * t); ww = b_e * (1 - t)
        elif sd == "left":
            ww = w * (1.0 - 0.5 * t); uu = -a_e * (1 - t)
        else:
            ww = w * (1.0 - 0.5 * t); uu = a_e * (1 - t)
        yy = e + (ry - e) * t
        return F.p(uu, yy, ww)

    for sd in ("front", "back"):
        nu = 14
        for i in range(nu):
            u0 = -1.0 + 2.0 * i / nu; u1 = -1.0 + 2.0 * (i + 1) / nu
            for j in range(3):
                t0 = j / 3; t1 = (j + 1) / 3
                mb.quad(roof_pt(u0, 0, t0, sd), roof_pt(u1, 0, t0, sd), roof_pt(u1, 0, t1, sd), roof_pt(u0, 0, t1, sd),
                        "stone_trim" if (i % 2 == 0) else "stone_trim_d")
    for sd in ("left", "right"):
        nw = 6
        for i in range(nw):
            w0 = -1.0 + 2.0 * i / nw; w1 = -1.0 + 2.0 * (i + 1) / nw
            for j in range(3):
                t0 = j / 3; t1 = (j + 1) / 3
                mb.quad(roof_pt(0, w0, t0, sd), roof_pt(0, w1, t0, sd), roof_pt(0, w1, t1, sd), roof_pt(0, w0, t1, sd), "stone_trim_d")
    for sd in ("front", "back"):
        for i in range(11):
            u = -0.86 + 1.72 * i / 10
            a0 = roof_pt(u, 0, 0.0, sd); a1 = roof_pt(u * 0.6, 0, 1.0, sd)
            a0 = (a0[0], a0[1] + 0.035, a0[2]); a1 = (a1[0], a1[1] + 0.035, a1[2])
            bar(mb, a0, a1, 0.038, "stone_trim_d", sides=4)
    bar(mb, F.p(-ridge_half, ry + 0.06, 0), F.p(ridge_half, ry + 0.06, 0), 0.075, "stone_trim_d", sides=5)
    for sgn in (-1, 1):
        blob(mb, F.p(sgn * ridge_half, ry + 0.12, 0), 0.16, 0.17, 0.16, "stone_trim_d", seg=6, rings=2, smooth=True)
        bar(mb, F.p(sgn * ridge_half, ry + 0.16, 0), F.p(sgn * (ridge_half + 0.16), ry + 0.34, 0), 0.055, "stone_trim_d", sides=4)
        for sw in (-1, 1):
            bar(mb, F.p(sgn * a_e, e + 0.03, sw * b_e), F.p(sgn * ridge_half, ry + 0.05, 0), 0.05, "stone_trim_d", sides=4)

    for sw in (-1, 1):
        for i in range(9):
            u = -a_e + 2 * a_e * i / 8
            bar(mb, F.p(u, e + 0.015, sw * b_e), F.p(u, e + 0.015, sw * (b_e + 0.12)), 0.07, "stone_trim_d", sides=6)

    # inscription 升仙坊 (traditional right-to-left: 坊 仙 升)
    ax = U; ay = UP; az = (-FW[0], 0.0, -FW[2])
    front_w = -0.185
    for i, ch in enumerate(("坊", "仙", "升")):
        u = -0.66 + i * 0.66
        add_text_mb(mb, ch, 0.42, F.p(u, 2.86, front_w), ax, ay, az, "text_red", extrude=0.02, align="CENTER")
    for sgn in (-1, 1):
        bx(sgn * 1.20 - 0.05, sgn * 1.20 + 0.05, 2.70, 3.04, -0.20, -0.17, "text_red")

    for su in (-1, 1):
        bx(su * 1.85 - 0.11, su * 1.85 + 0.11, 0.0, 0.42, -0.22, 0.22, "stone_base")
        bx(su * 1.85 - 0.15, su * 1.85 + 0.15, 0.42, 0.54, -0.26, 0.26, "stone_trim")

    return mb.finalize(coll, MATS)


# =====================================================================
# 11. 南天门 — gate tower, 摩空阁, wings, 关帝庙
# =====================================================================
def _roof_tile_surface(mb, F, a_e, b_e, eave_v, ridge_v, ridge_half, mat_a, mat_b,
                       nu=28, nt=7, upturn=0.5, corrug=0.05):
    """Hip roof with upturned corners and corrugated tile ridges; ridge runs along u."""
    def P_surf(side, u_or_w, t):
        if side == "front":
            half = a_e + (ridge_half - a_e) * t
            u = u_or_w * half
            w = -b_e * (1 - t)
        elif side == "back":
            half = a_e + (ridge_half - a_e) * t
            u = u_or_w * half
            w = b_e * (1 - t)
        elif side == "left":
            half = b_e * (1 - t)
            w = u_or_w * half
            u = -(a_e + (ridge_half - a_e) * t)
        else:
            half = b_e * (1 - t)
            w = u_or_w * half
            u = (a_e + (ridge_half - a_e) * t)
        yy = eave_v + (ridge_v - eave_v) * (t ** 1.28)
        yy += upturn * (abs(u_or_w) ** 4) * (1 - t) ** 2
        if side in ("front", "back"):
            yy += corrug * (0.5 + 0.5 * math.cos(2 * math.pi * u / 0.34)) * (1 - 0.3 * t)
        return F.p(u, yy, w)

    for side in ("front", "back"):
        for i in range(nu):
            u0 = -1.0 + 2.0 * i / nu; u1 = -1.0 + 2.0 * (i + 1) / nu
            for j in range(nt):
                t0 = j / nt; t1 = (j + 1) / nt
                mb.quad(P_surf(side, u0, t0), P_surf(side, u1, t0), P_surf(side, u1, t1), P_surf(side, u0, t1),
                        mat_a if (i % 2 == 0) else mat_b, smooth=True)
    for side in ("left", "right"):
        for i in range(nu // 2):
            u0 = -1.0 + 2.0 * i / (nu // 2); u1 = -1.0 + 2.0 * (i + 1) / (nu // 2)
            for j in range(nt):
                t0 = j / nt; t1 = (j + 1) / nt
                mb.quad(P_surf(side, u0, t0), P_surf(side, u1, t0), P_surf(side, u1, t1), P_surf(side, u0, t1),
                        mat_b, smooth=True)



def build_nantianmen(coll):
    mb = MB("Nantianmen_GateTower")
    F = gate_frame()
    U = F.ux(); UP = F.uy(); FW = F.uz()

    def bx(u0, u1, v0, v1, w0, w1, mat):
        c = F.p((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2)
        obox(mb, c, U, UP, FW, (u1 - u0) / 2, (v1 - v0) / 2, (w1 - w0) / 2, mat)

    HW = 4.825; HD = 3.13; HT = 4.70
    A = 1.85; SPR = 1.25; B = 2.0

    def ay(u):
        return SPR + B * math.sqrt(max(0.0, 1.0 - (u / A) ** 2))

    narch = 18
    arch_us = [A * math.cos(math.pi * i / narch) for i in range(narch + 1)]

    for wface in (-HD, HD):
        mb.quad(F.p(-HW, 0, wface), F.p(-A, 0, wface), F.p(-A, HT, wface), F.p(-HW, HT, wface), "red_wall")
        mb.quad(F.p(A, 0, wface), F.p(HW, 0, wface), F.p(HW, HT, wface), F.p(A, HT, wface), "red_wall")
        for i in range(narch):
            u0 = arch_us[i]; u1 = arch_us[i + 1]
            y0 = ay(u0); y1 = ay(u1)
            mb.quad(F.p(u0, y0, wface), F.p(u1, y1, wface), F.p(u1, HT, wface), F.p(u0, HT, wface), "red_wall")

    boundary = [(-A, 0.0), (-A, SPR)] + [(arch_us[i], ay(arch_us[i])) for i in range(narch - 1, -1, -1)] + [(A, SPR), (A, 0.0)]
    for i in range(len(boundary) - 1):
        u0, y0 = boundary[i]; u1, y1 = boundary[i + 1]
        mb.quad(F.p(u0, y0, -HD), F.p(u0, y0, HD), F.p(u1, y1, HD), F.p(u1, y1, -HD), "stone_trim_d")
    mb.quad(F.p(-A, 0.02, -HD), F.p(A, 0.02, -HD), F.p(A, 0.02, HD), F.p(-A, 0.02, HD), "pave_a")
    mb.quad(F.p(-HW, 0, -HD), F.p(-HW, 0, HD), F.p(-HW, HT, HD), F.p(-HW, HT, -HD), "red_wall_dark")
    mb.quad(F.p(HW, 0, HD), F.p(HW, 0, -HD), F.p(HW, HT, -HD), F.p(HW, HT, HD), "red_wall_dark")
    mb.quad(F.p(-HW, HT, -HD), F.p(HW, HT, -HD), F.p(HW, HT, HD), F.p(-HW, HT, HD), "pave_c")

    bx(-HW - 0.05, -A - 0.05, 0.0, 0.62, -HD - 0.09, -HD + 0.01, "stone_base")
    bx(A + 0.05, HW + 0.05, 0.0, 0.62, -HD - 0.09, -HD + 0.01, "stone_base")
    bx(-HW - 0.05, -HW + 0.02, 0.0, 0.62, -HD, HD, "stone_base")
    bx(HW - 0.02, HW + 0.05, 0.0, 0.62, -HD, HD, "stone_base")

    wf = -HD - 0.075
    for i in range(narch):
        th0 = math.pi * i / narch; th1 = math.pi * (i + 1) / narch
        a0i = A * math.cos(th0); b0i = SPR + B * math.sin(th0)
        a1i = A * math.cos(th1); b1i = SPR + B * math.sin(th1)
        a0o = (A + 0.42) * math.cos(th0); b0o = SPR + (B + 0.42) * math.sin(th0)
        a1o = (A + 0.42) * math.cos(th1); b1o = SPR + (B + 0.42) * math.sin(th1)
        mm = "stone_trim" if i % 2 == 0 else "stone_trim_d"
        mb.quad(F.p(a0i, b0i, wf), F.p(a1i, b1i, wf), F.p(a1o, b1o, wf), F.p(a0o, b0o, wf), mm)
    for sgn in (-1, 1):
        ua = sgn * A; ub = sgn * (A + 0.42)
        bx(min(ua, ub), max(ua, ub), 0.0, SPR, -HD - 0.09, -HD + 0.01, "stone_trim")
    bx(-0.30, 0.30, SPR + B - 0.02, SPR + B + 0.46, -HD - 0.11, -HD + 0.01, "stone_trim")

    bx(-HW - 0.36, HW + 0.36, 4.46, 4.72, -HD - 0.36, HD + 0.36, "stone_trim_d")
    bx(-HW - 0.44, HW + 0.44, 4.68, 4.80, -HD - 0.44, HD + 0.44, "stone_trim")
    TOP = 4.80

    # 南天门 plaque
    obox(mb, F.p(0, 3.99, -HD - 0.15), U, UP, FW, 0.98, 0.39, 0.05, "gold_trim")
    obox(mb, F.p(0, 3.99, -HD - 0.20), U, UP, FW, 0.90, 0.31, 0.045, "plaque_teal")
    ax = U; ayv = UP; az = (-FW[0], 0.0, -FW[2])
    # 南天門匾額：傳統右起橫讀 -> 畫面自左至右為 門 天 南（nantianmen-4 照片）
    for i, ch in enumerate("門天南"):
        add_text_mb(mb, ch, 0.47, F.p(-0.58 + i * 0.58, 3.99, -HD - 0.26), ax, ayv, az, "gold_text", extrude=0.018)

    # couplets
    couplet_r = "門闢九霄仰步三天勝跡"
    couplet_l = "階崇萬級俯臨千嶂奇觀"
    for sgn, txt in ((1, couplet_r), (-1, couplet_l)):
        u = sgn * 2.62
        obox(mb, F.p(u, 2.30, -HD - 0.13), U, UP, FW, 0.20, 1.32, 0.04, "gold_trim")
        obox(mb, F.p(u, 2.30, -HD - 0.17), U, UP, FW, 0.165, 1.28, 0.04, "plaque_teal")
        for i, ch in enumerate(txt):
            oy = 3.40 - i * 0.245
            add_text_mb(mb, ch, 0.205, F.p(u, oy, -HD - 0.215), ax, ayv, az, "gold_text", extrude=0.012)

    # ---- 摩空阁 ----
    BOT = TOP; WTOP = 7.50
    bx(-4.215, 4.215, BOT, WTOP, -2.60, 2.60, "red_wall")
    bx(-4.26, 4.26, BOT, BOT + 0.26, -2.64, 2.64, "stone_base")
    for u in (-4.05, -1.45, 1.45, 4.05):
        for ww in (-2.56, 2.56):
            bx(u - 0.16, u + 0.16, BOT + 0.26, WTOP + 0.02, ww - 0.16, ww + 0.16, "red_column")
    fw_face = -2.605
    add_arch_panel(mb, F.p, 0.0, BOT + 0.26, 1.32, 1.95, fw_face, "dark_open")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 2.72, BOT + 0.96, 0.78, 1.35, fw_face, "window_dark")
    bx(-4.10, 4.10, WTOP - 0.34, WTOP - 0.18, -2.63, -2.59, "ochre_band")
    obox(mb, F.p(0, BOT + 3.35, -2.66), U, UP, FW, 0.52, 0.19, 0.035, "gold_trim")
    obox(mb, F.p(0, BOT + 3.35, -2.69), U, UP, FW, 0.46, 0.145, 0.035, "plaque_teal")
    for i, ch in enumerate("閣空摩"):
        add_text_mb(mb, ch, 0.215, F.p(-0.30 + i * 0.30, BOT + 3.35, -2.73), ax, ayv, az, "gold_text", extrude=0.012)

    eave_low_y = 7.28; eave_hi_y = 7.86

    def skirt_pt(side, t, tt):
        a = 5.45 + (4.30 - 5.45) * tt
        b = 3.85 + (2.70 - 3.85) * tt
        y = eave_low_y + (eave_hi_y - eave_low_y) * (tt ** 1.2)
        if side == "front":
            u = t * a; w = -b
        elif side == "back":
            u = t * a; w = b
        elif side == "left":
            w = t * b; u = -a
        else:
            w = t * b; u = a
        return F.p(u, y + 0.34 * (abs(t) ** 4) * (1 - tt) ** 2, w)

    for side in ("front", "back"):
        ns = 24
        for i in range(ns):
            t0 = -1 + 2 * i / ns; t1 = -1 + 2 * (i + 1) / ns
            for j in range(3):
                tt0 = j / 3; tt1 = (j + 1) / 3
                mb.quad(skirt_pt(side, t0, tt0), skirt_pt(side, t1, tt0), skirt_pt(side, t1, tt1), skirt_pt(side, t0, tt1),
                        "roof_gold" if i % 2 == 0 else "roof_gold_d", smooth=True)
    for side in ("left", "right"):
        ns = 14
        for i in range(ns):
            t0 = -1 + 2 * i / ns; t1 = -1 + 2 * (i + 1) / ns
            for j in range(3):
                tt0 = j / 3; tt1 = (j + 1) / 3
                mb.quad(skirt_pt(side, t0, tt0), skirt_pt(side, t1, tt0), skirt_pt(side, t1, tt1), skirt_pt(side, t0, tt1),
                        "roof_gold_d", smooth=True)

    bx(-3.95, 3.95, 7.86, 8.62, -2.25, 2.25, "red_wall")
    bx(-3.98, 3.98, 8.36, 8.52, -2.28, 2.28, "ochre_band")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 2.0, 8.02, 0.62, 0.72, -2.27, "window_dark")
    add_arch_panel(mb, F.p, 0.0, 8.02, 0.62, 0.72, -2.27, "window_dark")

    m_eave = 8.60; m_ridge = 10.02
    _roof_tile_surface(mb, F, 4.75, 2.95, m_eave, m_ridge, 2.05, "roof_gold", "roof_gold_d", nu=32, nt=7, upturn=0.55, corrug=0.055)
    bar(mb, F.p(-2.05, m_ridge + 0.06, 0), F.p(2.05, m_ridge + 0.06, 0), 0.085, "roof_ridge", sides=5)
    for sgn in (-1, 1):
        blob(mb, F.p(sgn * 2.05, m_ridge + 0.13, 0), 0.17, 0.19, 0.17, "roof_ridge", seg=6, rings=2, smooth=True)
        bar(mb, F.p(sgn * 2.05, m_ridge + 0.15, 0), F.p(sgn * 2.24, m_ridge + 0.43, 0), 0.055, "roof_ridge", sides=4)
        for sw in (-1, 1):
            bar(mb, F.p(sgn * 4.75, m_eave + 0.03, sw * 2.95), F.p(sgn * 2.05, m_ridge + 0.05, 0), 0.055, "roof_ridge", sides=4)
    for su in (-1, 1):
        for sw in (-1, 1):
            bar(mb, F.p(su * 5.45, eave_low_y + 0.05, sw * 3.85), F.p(su * 4.30, eave_hi_y + 0.03, sw * 2.70), 0.05, "roof_ridge", sides=4)

    # --- round eave tile ends (瓦當) along front/back eaves of main + lower roofs ---
    for (aa, bb, yy, rr, nn) in ((4.75, 2.95, m_eave + 0.01, 0.105, 26), (5.45, 3.85, eave_low_y + 0.02, 0.095, 28)):
        for sw in (-1, 1):
            for i in range(nn):
                u = -aa + 2 * aa * i / (nn - 1)
                c0 = F.p(u, yy, sw * bb)
                c1 = F.p(u, yy, sw * (bb + 0.16))
                bar(mb, c0, c1, rr, "roof_ridge", sides=6)
    # --- dougong bracket band (斗拱) under the main upper eave and the lower eave (front) ---
    for i in range(18):
        u = -3.85 + i * 0.455
        bx(u - 0.13, u + 0.13, 8.26, 8.46, -2.62, -2.28, "blue_band")
        bx(u - 0.19, u + 0.19, 8.46, 8.585, -2.73, -2.24, "gold_trim")
        bx(u - 0.16, u + 0.16, 8.14, 8.26, -2.56, -2.30, "ochre_band")
    for i in range(20):
        u = -4.5 + i * 0.474
        bx(u - 0.14, u + 0.14, 7.34, 7.54, -2.64, -2.30, "blue_band")
        bx(u - 0.20, u + 0.20, 7.54, 7.67, -2.76, -2.27, "gold_trim")

    for u in np.arange(-4.8, 4.81, 1.2):
        bx(float(u) - 0.6, float(u) + 0.6, TOP, TOP + 0.28, -HD - 0.42, -HD - 0.26, "stone_trim_d")
    for sgn in (-1, 1):
        bx(sgn * 2.05 - 0.08, sgn * 2.05 + 0.08, 9.25, m_ridge + 0.02, -0.9, 0.9, "red_wall_dark")

    # flanking wing walls
    for sgn in (-1, 1):
        u0 = sgn * 4.98; u1 = sgn * 15.8
        uw0, uw1 = min(u0, u1), max(u0, u1)
        bx(uw0, uw1, 0.0, 3.15, -HD, -HD + 1.15, "red_wall")
        bx(uw0, uw1, 3.15, 3.30, -HD - 0.08, -HD + 1.23, "stone_trim_d")
        for k in range(8):
            uu = uw0 + 0.6 + k * 1.25
            bx(uu, uu + 0.62, 3.30, 3.72, -HD + 0.05, -HD + 0.62, "red_wall")
            bx(uu - 0.03, uu + 0.65, 3.72, 3.80, -HD + 0.02, -HD + 0.65, "stone_trim_d")
        bx(uw0, uw1, 0.0, 0.55, -HD - 0.07, -HD + 0.02, "stone_base")
        bx(uw1 - 0.5 if sgn > 0 else uw0, uw1 if sgn > 0 else uw0 + 0.5, 0.0, 3.5, -HD - 0.1, -HD + 1.25, "red_wall_dark")



    # ================= 关帝庙 behind the gate =================
    g_w = 11.7; g_d = 9.6
    gw0 = 3.13 + 4.5
    gwc = gw0 + g_d / 2
    bx(-g_w / 2 - 0.9, g_w / 2 + 0.9, 0.0, 0.55, gw0 - 1.0, gw0 + g_d + 1.0, "stone_base")
    bx(-g_w / 2 - 0.3, g_w / 2 + 0.3, 0.55, 0.70, gw0 - 0.4, gw0 + g_d + 0.4, "pave_b")
    bx(-g_w / 2, g_w / 2, 0.70, 5.30, gw0, gw0 + g_d, "red_wall")
    for u in (-5.0, -1.7, 1.7, 5.0):
        add_frustum(mb, F.p(u, 0.70, gw0 - 0.35), U, UP, FW, 0.19, 0.17, 4.4, "red_column")
    add_arch_panel(mb, F.p, 0.0, 0.75, 1.75, 2.6, gw0 - 0.06, "dark_open")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 3.3, 1.9, 0.95, 1.5, gw0 - 0.06, "window_dark")
    eave_v = 5.22; ridge_v = 7.25
    half_d = g_d / 2 + 1.35
    for sd, sw in (("front", -1), ("back", 1)):
        nu = 26
        for i in range(nu):
            u0 = -g_w / 2 - 1.1 + (g_w + 2.2) * i / nu
            u1 = -g_w / 2 - 1.1 + (g_w + 2.2) * (i + 1) / nu
            for j in range(4):
                t0 = j / 4; t1 = (j + 1) / 4
                p00 = F.p(u0, eave_v + (ridge_v - eave_v) * (t0 ** 1.15), gwc + sw * half_d * (1 - t0))
                p10 = F.p(u1, eave_v + (ridge_v - eave_v) * (t0 ** 1.15), gwc + sw * half_d * (1 - t0))
                p11 = F.p(u1, eave_v + (ridge_v - eave_v) * (t1 ** 1.15), gwc + sw * half_d * (1 - t1))
                p01 = F.p(u0, eave_v + (ridge_v - eave_v) * (t1 ** 1.15), gwc + sw * half_d * (1 - t1))
                mb.quad(p00, p10, p11, p01, "roof_grey" if i % 2 == 0 else "roof_grey_d", smooth=True)
    for sgn in (-1, 1):
        ue = sgn * (g_w / 2)
        mb.tri(F.p(ue, eave_v, gwc - half_d), F.p(ue, eave_v, gwc + half_d), F.p(ue, ridge_v, gwc), "red_wall_dark")
    bar(mb, F.p(-g_w / 2 - 0.5, ridge_v + 0.08, gwc), F.p(g_w / 2 + 0.5, ridge_v + 0.08, gwc), 0.09, "roof_grey_d", sides=4)

    ob = mb.finalize(coll, MATS)

    # ---------- summit terrace paving + edge balustrade ----------
    tp = MB("Nantianmen_Terrace")
    rng = random.Random(6001)
    nu = 20; nw = 22
    for i in range(nu):
        u0 = -17.0 + 34.0 * i / nu; u1 = -17.0 + 34.0 * (i + 1) / nu
        for j in range(nw):
            w0 = -0.2 + 36.2 * j / nw; w1 = -0.2 + 36.2 * (j + 1) / nw
            c00 = F.p(u0, 0.02, w0); c10 = F.p(u1, 0.02, w0); c11 = F.p(u1, 0.02, w1); c01 = F.p(u0, 0.02, w1)
            tp.quad(c00, c10, c11, c01, rng.choice(("pave_a", "pave_b", "pave_c", "pave_warm", "pave_dark")), smooth=False)

    def edge_bal(u0, u1):
        n = 8
        for k in range(n):
            ua = u0 + (u1 - u0) * k / n; ub = u0 + (u1 - u0) * (k + 1) / n
            tp.quad(F.p(ua, 0.0, 0.22), F.p(ub, 0.0, 0.22), F.p(ub, 0.55, 0.22), F.p(ua, 0.55, 0.22), "parapet")
            tp.quad(F.p(ua, 0.55, 0.22), F.p(ub, 0.55, 0.22), F.p(ub, 0.55, 0.52), F.p(ua, 0.55, 0.52), "coping")
            tp.quad(F.p(ua, 0.55, 0.52), F.p(ub, 0.55, 0.52), F.p(ub, 0.0, 0.52), F.p(ua, 0.0, 0.52), "parapet_dark")
            if k > 0:
                c = F.p(ua, 0.75, 0.37)
                obox(tp, c, U, UP, FW, 0.15, 0.22, 0.16, "coping")
                add_pyramid(tp, F.p(ua, 0.98, 0.37), U, UP, FW, 0.17, 0.2, "coping")
    edge_bal(-17.0, -6.3)
    edge_bal(6.3, 17.0)
    for sgn in (-1, 1):
        u0 = sgn * 17.0
        tp.quad(F.p(u0 - 0.2, 0.0, 0.2), F.p(u0 - 0.2, 0.0, 36.0), F.p(u0 - 0.2, 0.55, 36.0), F.p(u0 - 0.2, 0.55, 0.2), "parapet")
        tp.quad(F.p(u0 - 0.2, 0.55, 0.2), F.p(u0 - 0.2, 0.55, 36.0), F.p(u0 + 0.15, 0.55, 36.0), F.p(u0 + 0.15, 0.55, 0.2), "coping")
        tp.quad(F.p(u0 + 0.15, 0.55, 0.2), F.p(u0 + 0.15, 0.55, 36.0), F.p(u0 + 0.15, 0.0, 36.0), F.p(u0 + 0.15, 0.0, 0.2), "parapet_dark")
        for k in range(12):
            c = F.p(u0, 0.72, 1.5 + k * 2.9)
            obox(tp, c, U, UP, FW, 0.16, 0.22, 0.15, "coping")
            add_pyramid(tp, F.p(u0, 0.95, 1.5 + k * 2.9), U, UP, FW, 0.18, 0.2, "coping")
    tp.finalize(coll, MATS)
    return ob



# =====================================================================
# 12. INSCRIPTIONS + STELES
# =====================================================================
def _inscription_axes(side, hd):
    a = math.radians(hd)
    fx, fz = math.sin(a), -math.cos(a)
    rx, rz = math.cos(a), math.sin(a)
    if side > 0:   # east cliff: viewer faces east; text reads left->right = -forward
        ax = (-fx, 0.0, -fz); az = (-rx, 0.0, -rz)
    else:
        ax = (fx, 0.0, fz); az = (rx, 0.0, rz)
    return ax, (0.0, 1.0, 0.0), az


def add_inscription(mb, s, side, text, char_size, y0, H, W, step=None, orientation="v",
                    small=None, front_de=0.55, slab_depth=0.5, mat="inscr_rock"):
    """Dressed stone slab facing the path with carved red characters."""
    x, z, y, hd, w = station(s)
    ax, ay, az = _inscription_axes(side, hd)
    a = math.radians(hd); rx, rz = math.cos(a), math.sin(a)
    cx = x + side * (w / 2 + front_de) * rx
    cz = z + side * (w / 2 + front_de) * rz
    bx0, by0, bz0 = cx, y + y0, cz

    def P(du, dv, dd=0.0):
        return (bx0 + ax[0] * du - az[0] * dd, by0 + dv, bz0 + ax[2] * du - az[2] * dd)

    mb.quad(P(-W / 2, 0), P(W / 2, 0), P(W / 2, H), P(-W / 2, H), mat)
    for sd in (-1, 1):
        mb.quad(P(sd * W / 2, 0), P(sd * W / 2, 0, slab_depth), P(sd * W / 2, H, slab_depth), P(sd * W / 2, H), "inscr_rock_d")
    mb.quad(P(-W / 2, H), P(W / 2, H), P(W / 2, H, slab_depth), P(-W / 2, H, slab_depth), "inscr_rock_d")
    mb.quad(P(-W / 2 - 0.06, H - 0.08), P(W / 2 + 0.06, H - 0.08), P(W / 2 + 0.06, H + 0.04), P(-W / 2 - 0.06, H + 0.04), "inscr_rock_d")

    n = len(text)
    if orientation == "v":
        if step is None:
            step = char_size * 1.07
        total = step * (n - 1)
        midv = H * 0.5 + (0.0 if small is None else -0.12 * H)
        for i, ch in enumerate(text):
            dv = midv + total / 2 - i * step
            o = P(0.0, dv, -0.02)
            add_text_mb(mb, ch, char_size, o, ax, ay, az, "text_red", extrude=0.02)
    else:
        if step is None:
            step = char_size * 1.08
        total = step * (n - 1)
        for i, ch in enumerate(text):
            du = -total / 2 + i * step
            o = P(du, H * 0.5, -0.02)
            add_text_mb(mb, ch, char_size, o, ax, ay, az, "text_red", extrude=0.02)
    if small:
        add_text_mb(mb, small, 0.145, P(0, 0.30, -0.02), ax, ay, az, "text_red", extrude=0.01)


def build_inscriptions(coll):
    """Round-2 audit-corrected cliff inscriptions: traditional glyphs, sites from 泰山石刻 registry
    (distances from 升仙坊 s=649.85 / 南天门 s=799.85; see research/v2/inscriptions.md).
    Provenance: research/v2/inscriptions.md + research/v2/shibapan-model.md."""
    mb = MB("Inscriptions_Cliff")
    # (s, side, text, char_size, y0, H, W)
    add_inscription(mb, 642.0, 1, "天門雲梯", 0.74, 0.95, 4.1, 1.35)           # 升仙坊東南約10m（蕭嫻 1983）
    add_inscription(mb, 637.0, 1, "絕頂雲峰", 0.62, 0.95, 3.4, 1.15)           # 升仙坊東南約10m
    add_inscription(mb, 639.5, -1, "天地交泰", 0.60, 0.95, 3.35, 1.15)          # 升仙坊西約10m
    add_inscription(mb, 631.0, -1, "層崖空谷", 0.70, 0.95, 3.95, 1.30)          # 升仙坊南約19m（蘇進）
    add_inscription(mb, 629.0, 1, "東皇天路", 0.62, 0.95, 3.4, 1.15)           # 升仙坊南約20m
    add_inscription(mb, 620.5, 1, "崧高峻極", 0.62, 0.95, 3.4, 1.15)           # 升仙坊東南約30m
    add_inscription(mb, 614.0, 1, "神功利濟", 0.60, 0.95, 3.35, 1.15)          # 升仙坊東南約36m
    add_inscription(mb, 600.0, 1, "天門長嘯", 0.70, 0.95, 3.95, 1.30)          # 升仙坊南約50m（side estimated）
    add_inscription(mb, 650.5, 1, "神貺崇朝", 0.60, 0.95, 3.35, 1.15)          # 升仙坊東約6m
    add_inscription(mb, 653.5, 1, "唯天為大", 0.62, 0.95, 3.4, 1.15)           # 升仙坊東約7m
    add_inscription(mb, 656.5, 1, "知止觀止", 0.60, 0.95, 3.35, 1.15)          # 升仙坊北約7m
    add_inscription(mb, 659.0, 1, "飛龍岩", 0.80, 0.95, 3.55, 1.25)            # 升仙坊北約9m
    add_inscription(mb, 662.0, -1, "翔鳳嶺", 0.80, 0.95, 3.55, 1.25)           # 升仙坊北約12m
    add_inscription(mb, 680.0, -1, "如登天", 0.74, 0.95, 3.4, 1.35)            # 升仙坊北約30m 盤道西側；《泰山志》作“如登天際”（存異）
    add_inscription(mb, 341.5, -1, "龍門", 1.95, 0.75, 5.0, 2.6,
                    small="清道光年間 魏祥摹刻")                              # 龍門坊西南約8m 西岩；清道光魏祥摹刻
    # 注：未经证据确证的“十八盘/龙门坊遗址/升仙坊明建/乾隆末年改建盘道”石碑已移除（见 research/v2/inscriptions.md）
    mb.finalize(coll, MATS)


# =====================================================================
# 13. BACKDROP FOOTHILLS + BLOCK SKIRT (grounded overview)
# =====================================================================
def build_backdrop(coll):
    xs = np.arange(-400.0, 400.01, 20.0)
    zs = np.arange(-500.0, 500.01, 20.0)
    BX, BZ = np.meshgrid(xs, zs)
    dx = np.maximum(0.0, np.abs(BX) - 122.0)
    dz = np.maximum(0.0, np.maximum(BZ - 405.0, -452.0 - BZ))
    d = np.sqrt(dx * dx + dz * dz)
    n1 = _fbm(BX * 0.0035 + 11.0, BZ * 0.0035 - 3.0, 4, seed=41.3)
    n2 = _fbm(BX * 0.011 - 5.0, BZ * 0.011 + 8.0, 3, seed=46.1)
    n3 = _fbm(BX * 0.03 + 2.0, BZ * 0.03 - 7.0, 2, seed=51.7)
    y = -22.0 + (1.0 - np.exp(-d / 140.0)) * (65.0 + 90.0 * (n1 - 0.35)) + (18.0 * n2 + 5.0 * n3) * np.clip(d / 60.0, 0, 1)
    for (px, pz, ph, pr) in [(300, -260, 90, 160), (-320, -40, 70, 150), (260, 200, 60, 130), (-280, 300, 50, 140), (0, -540, 110, 180), (120, 480, 55, 150)]:
        y = y + ph * np.exp(-(((BX - px) ** 2 + (BZ - pz) ** 2) / (pr * pr)))
    y = np.maximum(y, -24.0)
    g1 = np.array(hex_lin("#2f3d2c")); g2 = np.array(hex_lin("#46543a")); rk = np.array(hex_lin("#6c6350"))
    tf = np.clip((n2 - 0.35) * 2.6, 0, 1)
    # tint only (multiplied with cliff texture): medium-bright, slightly green
    tb = 0.52 + 0.24 * tf
    col = np.stack([tb * 0.90, tb * 1.0, tb * 0.82], axis=-1)
    rf = np.clip((n3 - 0.57) * 3.5, 0, 1) * 0.5
    col = col * (1 - rf[:, :, None]) + 0.82 * rf[:, :, None]
    nz, nx = y.shape
    verts = [(float(BX[j, i]), -float(BZ[j, i]), float(y[j, i])) for j in range(nz) for i in range(nx)]
    faces = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            aa = j * nx + i; bb = j * nx + i + 1; cc = (j + 1) * nx + i + 1; dd = (j + 1) * nx + i
            faces.append((aa, bb, cc, dd))
    me = bpy.data.meshes.new("Backdrop_Foothills")
    me.from_pydata(verts, [], faces)
    me.materials.append(MATS["terrain_vc"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    _uvl = me.uv_layers.new(name="UVMap")
    _vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", _vi)
    _bx = np.asarray(BX, dtype=np.float32).ravel(); _bz = np.asarray(BZ, dtype=np.float32).ravel()
    _uv = np.empty((len(_vi), 2), dtype=np.float32)
    _uv[:, 0] = _bx[_vi] / 16.0; _uv[:, 1] = _bz[_vi] / 16.0
    _uvl.data.foreach_set("uv", _uv.ravel())
    att = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    ccolor = np.zeros((nz * nx, 4), dtype=np.float32)
    ccolor[:, :3] = col.reshape(-1, 3); ccolor[:, 3] = 1.0
    att.data.foreach_set("color", ccolor.ravel())
    try:
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new("Backdrop_Foothills", me)
    coll.objects.link(ob)
    return ob


def build_skirt(coll, tinfo):
    _ob, tinfo = tinfo
    XX, ZZ, Y, COL, info = tinfo
    mb = MB("Terrain_Block_Skirt")
    nz, nx = Y.shape
    bot = -32.0
    for i in range(nx - 1):
        for j in (0, nz - 1):
            x0 = float(XX[j, i]); z0 = float(ZZ[j, i]); y0 = float(Y[j, i])
            x1 = float(XX[j, i + 1]); z1 = float(ZZ[j, i + 1]); y1 = float(Y[j, i + 1])
            mb.quad((x0, y0, z0), (x1, y1, z1), (x1, bot, z1), (x0, bot, z0), "skirt_rock")
    for j in range(nz - 1):
        for i in (0, nx - 1):
            x0 = float(XX[j, i]); z0 = float(ZZ[j, i]); y0 = float(Y[j, i])
            x1 = float(XX[j + 1, i]); z1 = float(ZZ[j + 1, i]); y1 = float(Y[j + 1, i])
            mb.quad((x0, y0, z0), (x1, y1, z1), (x1, bot, z1), (x0, bot, z0), "skirt_rock")
    mb.finalize(coll, MATS)


def build_mist(coll):
    """Soft mist banks + low cloud sea: alpha-blended quads (glTF alphaMode BLEND)."""
    mb = MB("Mist_Layers")
    rng = random.Random(31337)

    def cloud_quad(x0, x1, y0, y1, z0, z1, flip=False):
        if flip:
            a = (x0, y0, z0); b = (x1, y0, z0); c = (x1, y1, z0); d = (x0, y1, z0)
        else:
            a = (x0, y0, z0); b = (x1, y0, z0); c = (x1, y1, z0); d = (x0, y1, z0)
        mb.quad(a, b, c, d, "mist")

    # vertical mist banks across the gorge (perpendicular to the climb), facing down-valley
    for (s, hgt, halfw, lift) in ((560, 26, 34, 2), (618, 30, 36, 2), (676, 34, 40, 2), (724, 36, 42, 2), (762, 38, 46, 1)):
        x, z, y, hd, w = station(s)
        a = math.radians(hd)
        tx, tz = math.cos(a), math.sin(a)   # right
        fx, fz = math.sin(a), -math.cos(a)  # forward
        # build a gently billowed 2-quad strip
        for k, (u0, u1) in enumerate(((-halfw, -halfw * 0.1), (-halfw * 0.1, halfw))):
            pa = (x + tx * u0, y + lift, z + tz * u0)
            pb = (x + tx * u1, y + lift, z + tz * u1)
            pc = (x + tx * u1, y + lift + hgt, z + tz * u1)
            pd = (x + tx * u0, y + lift + hgt, z + tz * u0)
            mb.quad(pa, pb, pc, pd, "mist")

    # low cloud sea: broad nearly-horizontal sheets floating in the lower valley
    for (yc, zc, hw, hl, amp) in ((70, 170, 90, 70, 0.01), (95, 80, 100, 80, 0.008), (120, -20, 90, 70, 0.01), (150, -140, 80, 60, 0.012)):
        for (dx, dz) in ((-hw * 0.5, 0), (hw * 0.2, -hl * 0.4)):
            a = (dx - hw, yc + amp * 30, zc + dz)
            b = (dx + hw, yc - amp * 30, zc + dz)
            c = (dx + hw, yc - amp * 30, zc + dz + hl)
            d = (dx - hw, yc + amp * 30, zc + dz + hl)
            mb.quad(a, b, c, d, "mist")
    mb.finalize(coll, MATS)


# === MAIN (partial: first pass) ===
c_stairs = new_coll("Shibapan_Stairs")
c_ground = new_coll("Shibapan_Terrain")
c_arch = new_coll("Shibapan_Architecture")
c_bal = new_coll("Shibapan_Balustrade")
c_inscr = new_coll("Shibapan_Inscriptions")
c_veg = new_coll("Shibapan_Vegetation")

build_stairs(c_stairs)
build_landings(c_stairs)
print("[kit] stairs+landings done %.1fs" % (time.time() - T0))

# =====================================================================
# 5. TERRAIN — V-gorge with 飞龙岩(东) / 翔凤岭(西) cliffs, distance-field height
# =====================================================================
def _vn(x, y, seed=0.0):
    xi = np.floor(x).astype(np.int64); yi = np.floor(y).astype(np.int64)
    xf = x - xi; yf = y - yi
    u = xf * xf * (3 - 2 * xf); v = yf * yf * (3 - 2 * yf)
    def h(i, j):
        z = np.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
        return z - np.floor(z)
    a = h(xi, yi); b = h(xi + 1, yi); c = h(xi, yi + 1); d = h(xi + 1, yi + 1)
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v


def _fbm(x, y, oct=4, seed=0.0, gain=0.5, lac=2.0):
    s = 0.0; amp = 1.0; norm = 0.0; fx = x; fy = y
    for i in range(oct):
        s = s + amp * _vn(fx, fy, seed + i * 3.17)
        norm += amp; fx = fx * lac; fy = fy * lac; amp *= gain
    return s / norm


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# dense centreline samples for nearest-distance queries (every 1.25 m)
CS_S = np.arange(0.0, 800.0001, 1.25)
CS_X = np.interp(CS_S, SA, SX); CS_Z = np.interp(CS_S, SA, SZ)
CS_Y = np.interp(CS_S, SA, SY); CS_W = width_fn(CS_S)


def nearest_path(x, z):
    """Nearest centreline sample -> (dist, s, ypath, width)."""
    x = np.asarray(x, dtype=np.float64).ravel(); z = np.asarray(z, dtype=np.float64).ravel()
    n = x.size; out_d = np.empty(n); out_i = np.empty(n, dtype=np.int64)
    for a in range(0, n, 4096):
        b = min(n, a + 4096)
        dx = x[a:b, None] - CS_X[None, :]; dz = z[a:b, None] - CS_Z[None, :]
        d2 = dx * dx + dz * dz
        ii = np.argmin(d2, axis=1)
        out_i[a:b] = ii; out_d[a:b] = np.sqrt(d2[np.arange(b - a), ii])
    return out_d, CS_S[out_i], CS_Y[out_i], CS_W[out_i]


GATE = LANDMARKS["nantianmen"]
_last_hd = _ang(FLIGHTS[-1]["heading"])
GATE_F, GATE_R = fwd_right(_last_hd)
START = LANDMARKS["kaishan"]
_first_hd = _ang(FLIGHTS[0]["heading"])
START_F, START_R = fwd_right(_first_hd)


def _plateau_mask(x, z):
    """Blend factor 1 inside the 南天门 summit terrace; 0 outside."""
    u = (x - GATE["x"]) * GATE_R[0] + (z - GATE["z"]) * GATE_R[1]
    v = (x - GATE["x"]) * GATE_F[0] + (z - GATE["z"]) * GATE_F[1]
    du = np.maximum(0.0, np.abs(u) - 17.0)
    dv = np.maximum(0.0, np.maximum(-3.8 - v, v - 36.0))
    sd = np.sqrt(du * du + dv * dv)
    return 1.0 - _smooth(0.0, 5.0, sd)


def _apron_mask(x, z):
    """Blend factor 1 inside the 开山 entry apron."""
    u = (x - START["x"]) * START_R[0] + (z - START["z"]) * START_R[1]
    v = (x - START["x"]) * START_F[0] + (z - START["z"]) * START_F[1]
    du = np.maximum(0.0, np.abs(u) - 8.0)
    dv = np.maximum(0.0, np.maximum(-11.0 - v, v - 1.5))
    sd = np.sqrt(du * du + dv * dv)
    return 1.0 - _smooth(0.0, 4.0, sd)


def terrain_field(x, z):
    """Height field + colour for the gorge terrain. x,z arrays (any shape)."""
    shp = np.asarray(x).shape
    xf = np.asarray(x, dtype=np.float64).ravel(); zf = np.asarray(z, dtype=np.float64).ravel()
    d, sn, yp, wn = nearest_path(xf, zf)
    de = np.maximum(0.0, d - wn * 0.5)
    # cliff toe starts 1.15 m beyond the parapet: leaves a narrow side drain
    toe = 1.15
    de2 = np.maximum(0.0, de - toe)
    # ridge height above the path (total cliff height): 55 m at 开山 -> 138 m at 南天门
    H = np.interp(sn, [0.0, 350.0, 650.0, 800.0], [56.0, 92.0, 120.0, 138.0])
    t = np.clip(de2 / 92.0, 0.0, 1.0)
    h = H * np.power(t, 0.78)
    # -- large / medium / fine relief --
    nb = _fbm(xf * 0.0085 + 13.7, zf * 0.0085 - 4.2, 4, seed=1.3)
    nm = _fbm(xf * 0.030 - 2.1, zf * 0.030 + 8.3, 4, seed=4.9)
    nf = _fbm(xf * 0.090 + 5.2, zf * 0.090 + 1.9, 3, seed=9.2)
    ridge_n = 1.0 - np.abs(2.0 * _fbm(xf * 0.022 + 41.0, zf * 0.022 - 17.0, 3, seed=7.7) - 1.0)
    grow = _smooth(0.015, 0.22, t)
    h = h * (1.0 + 0.33 * (nb - 0.5) * grow)
    h = h + (H * 0.17) * (nm - 0.5) * _smooth(0.06, 0.42, t)
    h = h + (H * 0.17) * (ridge_n - 0.55) * _smooth(0.10, 0.45, t)
    h = h + 3.4 * (nf - 0.5) * _smooth(0.03, 0.22, t)
    nff = _fbm(xf * 0.30 + 2.2, zf * 0.30 - 6.4, 2, seed=31.0)
    h = h + 1.6 * (nff - 0.5) * _smooth(0.03, 0.22, t)
    ridge2 = 1.0 - np.abs(2.0 * _fbm(xf * 0.060 - 28.0, zf * 0.060 + 13.5, 3, seed=23.1) - 1.0)
    h = h + (H * 0.12) * (ridge2 - 0.55) * _smooth(0.10, 0.45, t)
    # erosional fluting: narrow gullies along the fall line
    flute = _fbm(xf * 0.055 + zf * 0.012 + 3.1, zf * 0.055 - xf * 0.012 + 9.4, 3, seed=18.3)
    h = h - 0.09 * H * (1.0 - np.abs(2.0 * flute - 1.0)) * _smooth(0.08, 0.4, t)
    # horizontal bedding ledges (strata): wavy terraces in the height field
    strata = np.sin(h * 0.74 + 2.4 * nb + 1.1 * nm)
    h = h + 0.95 * strata * _smooth(0.05, 0.26, t) * (0.55 + 0.45 * np.sin(nm * 11.0 + 1.3))
    h = np.maximum(h, 0.0)
    # fade the outer rim so the block reads as a ridge, not a wall
    xc = np.interp(sn, [0.0, 800.0], [0.0, -1.6])
    rim = 1.0 - 0.45 * _smooth(92.0, 120.0, np.abs(xf - xc))
    h = h * rim
    y = yp + h
    under = (de <= toe)
    y = np.where(under, yp - 0.42, y)
    mg = _plateau_mask(xf, zf)
    y = y * (1 - mg) + 269.93 * mg
    ma = _apron_mask(xf, zf)
    y = y * (1 - ma) + (-0.22) * ma
    # ---- vertex colours: warm grey granite + moss/pine green patches ----
    rock_dark = np.array(hex_lin("#4b4639")); rock_mid = np.array(hex_lin("#746a58")); rock_light = np.array(hex_lin("#a39479"))
    veg_a = np.array(hex_lin("#3d5037")); veg_b = np.array(hex_lin("#5a7048")); dry_c = np.array(hex_lin("#7a7055"))
    t1 = np.clip(0.42 + 1.05 * (nm - 0.5) + 0.55 * (nb - 0.5), 0, 1)
    rock = rock_dark[None, :] * (1 - t1[:, None]) + rock_light[None, :] * t1[:, None]
    rock = 0.42 * rock + 0.58 * rock_mid[None, :]
    # horizontal bedding bands
    band = 0.5 + 0.5 * np.sin(h * 0.74 + 2.4 * nb + 1.1 * nm)
    crack = _fbm(xf * 0.17 + 2.0, zf * 0.17 - 3.3, 2, seed=44.1)
    rock = rock * (0.70 + 0.58 * band[:, None]) * (0.80 + 0.36 * crack[:, None])
    lush = _fbm(xf * 0.019 + 31.0, zf * 0.019 + 17.0, 3, seed=21.7)
    vfac = np.clip((lush - 0.52) * 5.0, 0, 1) * np.clip((36.0 - de2) / 20.0, 0, 1)
    vfac = np.clip(vfac * (0.35 + 0.9 * _fbm(xf * 0.060, zf * 0.060, 2, seed=5.5)), 0, 1)
    vt = np.clip((_fbm(xf * 0.040 + 3.3, zf * 0.040 + 7.1, 2, seed=12.1) - 0.3) * 2.0, 0, 1)
    veg = veg_a[None, :] * (1 - vt[:, None]) + veg_b[None, :] * vt[:, None]
    col = rock * (1 - vfac[:, None]) + veg * vfac[:, None]
    dry = np.clip(1.0 - de2 / 1.8, 0, 1) * 0.40
    col = col * (1 - dry[:, None]) + dry_c[None, :] * dry[:, None]
    pave_c = np.array(hex_lin("#8b8678"))
    col = col * (1 - mg[:, None]) + pave_c[None, :] * mg[:, None]
    col = col * (1 - ma[:, None]) + np.array(hex_lin("#7c7566"))[None, :] * ma[:, None]
    # vertex colour is now mostly a light/dark mask: texture carries the granite+moss colour
    lum = col.mean(axis=1)
    tint = np.clip(0.88 + 0.35 * (lum - 0.12), 0.80, 1.0)
    col = np.stack([tint, tint, tint], axis=1)
    col = np.where(under[:, None], np.array([0.30, 0.30, 0.28])[None, :], col)
    return y.reshape(shp), np.clip(col, 0, 1).reshape(shp + (3,)), dict(de=de.reshape(shp), sn=sn.reshape(shp), yp=yp.reshape(shp), wn=wn.reshape(shp), h=h.reshape(shp))

def build_terrain(coll):
    xs = np.arange(-120.0, 120.01, 2.4)
    zs = np.arange(-450.0, 402.0, 2.4)
    XX, ZZ = np.meshgrid(xs, zs)
    Y, COL, info = terrain_field(XX, ZZ)
    nz, nx = Y.shape
    verts = []
    for j in range(nz):
        for i in range(nx):
            verts.append((float(XX[j, i]), -float(ZZ[j, i]), float(Y[j, i])))
    faces = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i; b = j * nx + i + 1; c = (j + 1) * nx + i + 1; d = (j + 1) * nx + i
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new("Terrain_Gorge_Shibapan")
    me.from_pydata(verts, [], faces)
    me.materials.append(MATS["terrain_vc"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    _uvl = me.uv_layers.new(name="UVMap")
    _vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", _vi)
    _sn = np.asarray(info["sn"], dtype=np.float32).ravel()
    _yy = np.asarray(Y, dtype=np.float32).ravel()
    _uv = np.empty((len(_vi), 2), dtype=np.float32)
    _uv[:, 0] = _sn[_vi] / 12.0
    _uv[:, 1] = _yy[_vi] / 12.0
    _uvl.data.foreach_set("uv", _uv.ravel())
    att = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    cc = np.zeros((nz * nx, 4), dtype=np.float32)
    cc[:, 0:3] = COL.reshape(-1, 3)
    cc[:, 3] = 1.0
    att.data.foreach_set("color", cc.ravel())
    try:
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new("Terrain_Gorge_Shibapan", me)
    coll.objects.link(ob)
    return ob, (XX, ZZ, Y, COL, info)


TERRAIN_INFO = None
# placeholder: terrain call added below after route + helpers

# --- world & sun ---
TERRAIN_INFO = build_terrain(c_ground)
print("[kit] terrain done %.1fs" % (time.time() - T0))
build_backdrop(c_ground)
build_skirt(c_ground, TERRAIN_INFO)
print("[kit] backdrop done %.1fs" % (time.time() - T0))

build_balustrade(c_bal)
print("[kit] balustrade done %.1fs" % (time.time() - T0))
build_shengxianfang(c_arch)
build_nantianmen(c_arch)
print("[kit] gates done %.1fs" % (time.time() - T0))
build_inscriptions(c_inscr)
build_rocks(c_ground)
build_vegetation(c_veg)
print("[kit] vegetation/inscriptions done %.1fs" % (time.time() - T0))

sc = bpy.context.scene
world = bpy.data.worlds.new("World_Shibapan")
sc.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes["Background"]
_sky = nt.nodes.new("ShaderNodeTexSky")
_sky.sky_type = "MULTIPLE_SCATTERING"
_sky.sun_elevation = math.radians(26.0)
_sky.sun_rotation = math.radians(215.0)
_sky.sun_disc = False
_sky.altitude = 1200.0
_sky.air_density = 1.0
_sky.aerosol_density = 1.6
nt.links.new(_sky.outputs["Color"], bg.inputs["Color"])
bg.inputs["Strength"].default_value = 0.30

try:
    _wout = nt.nodes.get("World Output")
    _vsc = nt.nodes.new("ShaderNodeVolumeScatter")
    _vsc.inputs["Color"].default_value = (0.80, 0.86, 0.94, 1.0)
    _vsc.inputs["Density"].default_value = 0.00055
    _vsc.inputs["Anisotropy"].default_value = 0.35
    nt.links.new(_vsc.outputs["Volume"], _wout.inputs["Volume"])
except Exception as _exc:
    print("[world volume] skipped:", _exc)


sun_data = bpy.data.lights.new("Sun_Shibapan", type="SUN")
sun_data.energy = 3.4
sun_data.angle = math.radians(1.5)
sun_data.color = (1.0, 0.915, 0.79)
sun_ob = bpy.data.objects.new("Sun_Shibapan", sun_data)
sc.collection.objects.link(sun_ob)
_ld = Vector((0.42, 0.55, -0.72))
sun_ob.rotation_euler = _ld.to_track_quat("-Z", "Y").to_euler()

sc.render.engine = "BLENDER_EEVEE"
sc.render.film_transparent = False
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
sc.view_settings.exposure = -0.65
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.render.resolution_x = 1600
sc.render.resolution_y = 900
sc.eevee.taa_render_samples = 40
try:
    sc.eevee.use_raytracing = True
except Exception:
    pass

# hero camera placeholder
_cd = bpy.data.cameras.new("HeroCam")
_cd.lens = 32
_co = bpy.data.objects.new("HeroCam", _cd)
sc.collection.objects.link(_co)
_pos = (120.0, 300.0, 520.0)
_tgt = (0.0, 130.0, 0.0)
_pb = Vector((_pos[0], -_pos[2], _pos[1]))
_tb = Vector((_tgt[0], -_tgt[2], _tgt[1]))
_co.location = _pb
_co.rotation_euler = (_tb - _pb).to_track_quat("-Z", "Y").to_euler()
sc.camera = _co

print("[kit] BUILD PHASE1 DONE %.1fs" % (time.time() - T0))