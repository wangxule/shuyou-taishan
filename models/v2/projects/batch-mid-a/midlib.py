# -*- coding: utf-8 -*-
"""Shared PBR materials + procedural geometry helpers for batch-mid-a.
World (layout) coords: +X east, +Y up, +Z south, metres (same contract as the pilots).
Blender build coords: X=east, Z=up, Y=north (=-Z); MB.finalize / export_yup give the contract axes."""
import bpy, math, random, os
import numpy as np
from mathutils import Vector
from build_kit import (MB, obox, bar, add_text_mb, add_text_column, blob, rock,
                       add_box_uv, hex_lin, srgb_to_lin, FONT_KAI, FONT_SONG)
import build_kit as BK

HERE = os.path.dirname(os.path.abspath(__file__))
TEXDIR = os.path.join(HERE, 'textures')

MATS = {}
_TEX = {}

MATDEF = {
    'pave_a': ('#8b8170', 0.0, 0.86), 'pave_b': ('#837a68', 0.0, 0.86), 'pave_c': ('#756c5c', 0.0, 0.88),
    'pave_warm': ('#8c806b', 0.0, 0.85), 'pave_dark': ('#665e50', 0.0, 0.9),
    'stone_trim': ('#a79b84', 0.0, 0.82), 'stone_trim_d': ('#857b6a', 0.0, 0.86),
    'stone_base': ('#6c6455', 0.0, 0.88), 'coping': ('#9d917b', 0.0, 0.82),
    'coping_dark': ('#867c69', 0.0, 0.86), 'parapet': ('#8b8170', 0.0, 0.86),
    'parapet_dark': ('#756c5c', 0.0, 0.88), 'step_top': ('#8c8270', 0.0, 0.84),
    'step_riser': ('#665e51', 0.0, 0.9),
    'inscr_rock': ('#8a816d', 0.0, 0.88), 'inscr_rock_d': ('#716858', 0.0, 0.9),
    'cliff_rock': ('#7a725f', 0.0, 0.92), 'boulder_a': ('#7b715c', 0.0, 0.9),
    'boulder_b': ('#6a6250', 0.0, 0.92), 'boulder_c': ('#8a7d64', 0.0, 0.88),
    'red_wall': ('#a3382a', 0.0, 0.78), 'red_wall_dark': ('#832a20', 0.0, 0.82),
    'red_column': ('#7c2a21', 0.0, 0.66),
    'roof_grey': ('#575c53', 0.05, 0.62), 'roof_grey_d': ('#444940', 0.05, 0.68),
    'roof_ridge': ('#4e5249', 0.05, 0.6),
    'roof_gold': ('#b08631', 0.25, 0.4), 'roof_gold_d': ('#8a6623', 0.3, 0.45),
    'roof_ridge_gold': ('#987526', 0.3, 0.42),
    'wood_dark': ('#4b3a2c', 0.0, 0.78), 'wood_light': ('#7b5b3e', 0.0, 0.7),
    'lattice': ('#3e3025', 0.0, 0.75), 'door_red': ('#7a251e', 0.0, 0.7),
    'metal_green': ('#2f4a38', 0.55, 0.46), 'metal_dark': ('#2c2e2a', 0.55, 0.5),
    'bronze': ('#6b5938', 0.6, 0.45), 'gold_trim': ('#c39b48', 0.65, 0.38),
    'gold_text': ('#e3c067', 0.65, 0.34), 'text_red': ('#b0271d', 0.0, 0.62),
    'text_white': ('#e8e0cc', 0.0, 0.7), 'text_gold': ('#e8c76c', 0.6, 0.34),
    'window_blue': ('#2b6a8f', 0.1, 0.2), 'window_dark': ('#1a2224', 0.0, 0.7),
    'white_wall': ('#d8d1c0', 0.0, 0.82), 'white_trim': ('#e9e3d4', 0.0, 0.7),
    'water': ('#41616a', 0.0, 0.18), 'water_dark': ('#334f55', 0.0, 0.2),
    'cloth_green': ('#2f5d45', 0.0, 0.84), 'cloth_blue': ('#2b5a7a', 0.0, 0.84),
    'cloth_red': ('#8f2d26', 0.0, 0.84),
    'shrub_green': ('#2c4428', 0.0, 0.9), 'shrub_dark': ('#22361f', 0.0, 0.92),
    'skirt_rock': ('#5c5648', 0.0, 0.93),
    'trunk': ('#4a3b2c', 0.0, 0.92),
    'plaque_dark': ('#1d2f2d', 0.0, 0.7), 'plaque_teal': ('#1d4b45', 0.0, 0.6),
}

UV_TILE = {
    'pave_a': 2.6, 'pave_b': 2.6, 'pave_c': 2.6, 'pave_warm': 2.6, 'pave_dark': 2.6,
    'stone_trim': 1.1, 'stone_trim_d': 1.1, 'stone_base': 1.3, 'coping': 1.2, 'coping_dark': 1.2,
    'parapet': 1.6, 'parapet_dark': 1.6, 'step_top': 1.8, 'step_riser': 1.3,
    'inscr_rock': 1.2, 'inscr_rock_d': 1.2, 'cliff_rock': 4.5,
    'boulder_a': 4.0, 'boulder_b': 4.0, 'boulder_c': 4.0,
    'red_wall': 2.8, 'red_wall_dark': 2.8, 'red_column': 1.0,
    'roof_grey': 2.4, 'roof_grey_d': 2.4, 'roof_ridge': 1.4,
    'roof_gold': 2.4, 'roof_gold_d': 2.4, 'roof_ridge_gold': 1.4,
    'wood_dark': 1.2, 'wood_light': 1.1, 'lattice': 1.0, 'door_red': 1.3,
    'metal_green': 0.7, 'metal_dark': 0.7, 'bronze': 0.8, 'gold_trim': 0.6,
    'white_wall': 3.0, 'trunk': 1.35, 'skirt_rock': 12.0, 'terrain_vc': 9.0,
}


def _tex(fn, noncolor=False):
    key = (fn, noncolor)
    if key not in _TEX:
        im = bpy.data.images.load(os.path.join(TEXDIR, fn), check_existing=True)
        try:
            im.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
        except Exception:
            pass
        _TEX[key] = im
    return _TEX[key]


def _apply_tex(mn, base, normal=None, nstr=1.0):
    m = MATS[mn]
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    ti = nt.nodes.new('ShaderNodeTexImage')
    ti.image = _tex(base)
    ti.interpolation = 'Linear'
    nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
    if normal:
        ni = nt.nodes.new('ShaderNodeTexImage')
        ni.image = _tex(normal, True)
        ni.interpolation = 'Linear'
        nmn = nt.nodes.new('ShaderNodeNormalMap')
        nmn.inputs['Strength'].default_value = float(nstr)
        nt.links.new(ni.outputs['Color'], nmn.inputs['Color'])
        nt.links.new(nmn.outputs['Normal'], bs.inputs['Normal'])


def _make_needle_mat(name, pngfile):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    im = _tex(pngfile)
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = im; ti.interpolation = 'Linear'
    nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
    rnd = nt.nodes.new('ShaderNodeMath'); rnd.operation = 'ROUND'
    nt.links.new(ti.outputs['Alpha'], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], bs.inputs['Alpha'])
    bs.inputs['Roughness'].default_value = 0.82
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        pass
    try:
        m.alpha_threshold = 0.45
    except Exception:
        pass
    return m


def _build_terrain_material():
    m = bpy.data.materials.new('terrain_vc')
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = 0.94
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _tex('cliff_base.jpg')
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0
    nt.links.new(ti.outputs['Color'], mix.inputs[1])
    nt.links.new(vc.outputs['Color'], mix.inputs[2])
    nt.links.new(mix.outputs[0], bs.inputs['Base Color'])
    ni = nt.nodes.new('ShaderNodeTexImage'); ni.image = _tex('cliff_normal.jpg', True)
    nmn = nt.nodes.new('ShaderNodeNormalMap'); nmn.inputs['Strength'].default_value = 1.0
    nt.links.new(ni.outputs['Color'], nmn.inputs['Color'])
    nt.links.new(nmn.outputs['Normal'], bs.inputs['Normal'])
    MATS['terrain_vc'] = m


def init_materials():
    """(Re)create the shared material set for one Blender process."""
    MATS.clear()
    _TEX.clear()
    for mn, (hx, met, rough) in MATDEF.items():
        m = bpy.data.materials.new(mn)
        m.use_nodes = True
        m.use_backface_culling = False
        bs = m.node_tree.nodes.get('Principled BSDF')
        col = hex_lin(hx)
        bs.inputs['Base Color'].default_value = (*col, 1.0)
        bs.inputs['Metallic'].default_value = met
        bs.inputs['Roughness'].default_value = rough
        m.diffuse_color = (*[c ** (1 / 2.2) for c in col], 1.0)
        MATS[mn] = m
    for mn in ('pave_a', 'pave_b', 'pave_c', 'pave_warm', 'pave_dark', 'stone_trim', 'stone_base', 'coping',
               'coping_dark', 'parapet', 'parapet_dark', 'step_top'):
        _apply_tex(mn, 'granite_base.jpg', 'granite_normal.jpg', 1.05)
    for mn in ('stone_trim_d', 'parapet_dark', 'step_riser'):
        _apply_tex(mn, 'granite_dark_base.jpg', 'granite_normal.jpg', 1.05)
    for mn in ('inscr_rock', 'inscr_rock_d'):
        _apply_tex(mn, 'inscr_base.jpg', 'inscr_normal.jpg', 0.9)
    for mn in ('cliff_rock', 'boulder_a', 'boulder_b', 'boulder_c', 'skirt_rock'):
        _apply_tex(mn, 'cliff_base.jpg', 'cliff_normal.jpg', 0.95)
    for mn in ('red_wall', 'red_wall_dark'):
        _apply_tex(mn, 'redwall_base.jpg', 'redwall_normal.jpg', 0.8)
    _apply_tex('red_column', 'redwall_base.jpg', None)
    for mn in ('roof_gold', 'roof_gold_d', 'roof_ridge_gold'):
        _apply_tex(mn, 'roofgold_base.jpg', 'roofgold_normal.jpg', 0.8)
    for mn in ('roof_grey', 'roof_grey_d', 'roof_ridge'):
        _apply_tex(mn, 'roofgrey_base.jpg', 'roofgrey_normal.jpg', 0.8)
    for mn in ('metal_green', 'metal_dark', 'bronze'):
        _apply_tex(mn, 'metal_base.jpg', 'metal_normal.jpg', 0.7)
    for mn in ('wood_dark', 'wood_light', 'lattice', 'trunk'):
        _apply_tex(mn, 'bark_base.jpg', 'bark_normal.jpg', 1.2)
    _apply_tex('white_wall', 'granite_warm_base.jpg', 'granite_normal.jpg', 0.4)
    _build_terrain_material()
    for nm, pf in (('needles_dark', 'needle_spray.png'), ('needles_light', 'needle_spray_l.png'), ('autumn_spray', 'autumn_spray.png')):
        MATS[nm] = _make_needle_mat(nm, pf)
    BK.UV_TILE = UV_TILE
    return MATS


# =====================================================================
# local frame: u = right (east when yaw=0), w = front (south when yaw=0)
# rotate by yaw degrees clockwise from south toward east.
# =====================================================================
class Fr:
    __slots__ = ('cx', 'cz', 'c', 's')
    def __init__(self, cx, cz, yaw=0.0):
        self.cx = float(cx); self.cz = float(cz)
        self.c = math.cos(yaw); self.s = math.sin(yaw)
    def p(self, u, y, w):
        return (self.cx + u * self.c + w * self.s, y, self.cz - u * self.s + w * self.c)
    def ux(self): return (self.c, 0.0, -self.s)
    def uz(self): return (self.s, 0.0, self.c)


def bf(mb, fr, u, y, w, hu, hy, hw, mat):
    """Oriented box in a Fr frame (centre at local u, y, w)."""
    c = fr.p(u, y, w)
    obox(mb, c, fr.ux(), (0.0, 1.0, 0.0), fr.uz(), hu, hy, hw, mat)


def inscr_text(mb, text, size, center, fr, ux, uy, uz, mat='text_red', vertical=False, step=None, extrude=0.02):
    """Lay out characters. center=(u,y) in frame (or world x,y,z if fr is None).
    vertical: top-down column. horizontal: left-to-right display order as given."""
    n = len(text)
    if step is None:
        step = size * 1.08
    if fr is not None:
        base = fr.p(center[0], center[1], center[2])
    else:
        base = center
    if vertical:
        for i, ch in enumerate(text):
            dy = step * (n - 1) / 2.0 - i * step
            add_text_mb(mb, ch, size, (base[0] + uy[0] * dy, base[1] + uy[1] * dy, base[2] + uy[2] * dy),
                        ux, uy, uz, mat, extrude=extrude, align='CENTER')
    else:
        for i, ch in enumerate(text):
            du = -step * (n - 1) / 2.0 + i * step
            add_text_mb(mb, ch, size, (base[0] + ux[0] * du, base[1] + ux[1] * du, base[2] + ux[2] * du),
                        ux, uy, uz, mat, extrude=extrude, align='CENTER')


# =====================================================================
# roofs
# =====================================================================
def _tile_ridges(mb, a, b, n, mat, r=0.055, uv='bar'):
    for i in range(n):
        t = (i + 0.5) / n
        p0 = (a[0][0] + (a[1][0] - a[0][0]) * t, a[0][1] + (a[1][1] - a[0][1]) * t, a[0][2] + (a[1][2] - a[0][2]) * t)
        p1 = (b[0][0] + (b[1][0] - b[0][0]) * t, b[0][1] + (b[1][1] - b[0][1]) * t, b[0][2] + (b[1][2] - b[0][2]) * t)
        bar(mb, p0, p1, r, mat, sides=4)


def roof_gable(mb, fr, u0, u1, w0, w1, y_eave, rise, ov=0.6, mat='roof_grey', mat_d='roof_grey_d',
               mat_r='roof_ridge', ridges=14, gable_mat='red_wall', gable=True, wall_top=None):
    """Gable roof (ridge along u). eave overhang ov all round; optional triangular gable walls."""
    uc = (u0 + u1) * 0.5; wc = (w0 + w1) * 0.5
    hw = (u1 - u0) * 0.5 + ov; hd = (w1 - w0) * 0.5 + ov
    yt = y_eave + rise
    P = lambda u, y, w: fr.p(u, y, w)
    for sd in (-1, 1):
        we = wc + sd * hd
        a = P(uc - hw, y_eave, we); b = P(uc + hw, y_eave, we)
        c = P(uc + (u1 - u0) * 0.5, yt, wc); d = P(uc - (u1 - u0) * 0.5, yt, wc)
        if sd > 0:
            mb.quad(a, b, c, d, mat)
        else:
            mb.quad(b, a, d, c, mat)
        # eave fascia board
        e0 = P(uc - hw, y_eave - 0.14, we + sd * 0.0)
        e1 = P(uc + hw, y_eave - 0.14, we + sd * 0.0)
        e2 = P(uc + hw, y_eave, we); e3 = P(uc - hw, y_eave, we)
        mb.quad(e0, e1, e2, e3, mat_d)
        # tile ridge rows
        for i in range(ridges):
            t = (i + 0.5) / ridges
            uu = uc - hw + 2 * hw * t; ub = uc + (uu - uc) * 0.58
            p0 = P(uu, y_eave + 0.07, we + sd * 0.02); p1 = P(ub, yt + 0.07, wc)
            bar(mb, p0, p1, 0.06, mat_d, sides=4)
    # ridge beam + end ornaments
    bar(mb, P(uc - (u1 - u0) * 0.5 - 0.1, yt + 0.07, wc), P(uc + (u1 - u0) * 0.5 + 0.1, yt + 0.07, wc), 0.13, mat_r, sides=5)
    for sd in (-1, 1):
        ue = uc + sd * ((u1 - u0) * 0.5 + 0.08)
        blob(mb, P(ue, yt + 0.22, wc), 0.16, 0.24, 0.16, mat_r, seg=6, rings=2, jitter=0.05, rng=None, smooth=True)
    # gable walls (end triangles) from wall_top to yt
    if gable:
        wy = y_eave if wall_top is None else wall_top
        for sd in (-1, 1):
            ue = u0 if sd < 0 else u1
            a0 = P(ue, wy, w0); a1 = P(ue, wy, w1); ap = P(ue, yt, wc)
            if sd < 0: mb.tri(a0, a1, ap, gable_mat)
            else: mb.tri(a1, a0, ap, gable_mat)


def roof_hip(mb, fr, u0, u1, w0, w1, y_eave, rise, ov=0.7, mat='roof_grey', mat_d='roof_grey_d',
             mat_r='roof_ridge', ridges=16, ridge_frac=0.42, upturn=0.55, horn=1.0):
    """Hipped roof (庑殿, five ridges) with flying eave corners."""
    uc = (u0 + u1) * 0.5; wc = (w0 + w1) * 0.5
    hw = (u1 - u0) * 0.5 + ov; hd = (w1 - w0) * 0.5 + ov
    rg = (u1 - u0) * 0.5 * ridge_frac
    yt = y_eave + rise
    P = lambda u, y, w: fr.p(u, y, w)
    # corners (with slight upturn): 4 eave corners
    C = [P(uc - hw, y_eave + upturn, wc + hd), P(uc + hw, y_eave + upturn, wc + hd),
         P(uc + hw, y_eave + upturn, wc - hd), P(uc - hw, y_eave + upturn, wc - hd)]
    RL = P(uc - rg, yt, wc); RR = P(uc + rg, yt, wc)
    mb.quad(C[0], C[1], RR, RL, mat)      # front
    mb.quad(C[2], C[3], RL, RR, mat)      # back
    mb.quad(C[1], C[2], RR, RR, mat) if False else None
    mb.tri(C[1], C[2], RR, mat)           # right
    mb.tri(C[3], C[0], RL, mat)           # left
    # eave fascia band
    for i in range(4):
        a = C[i]; b = C[(i + 1) % 4]
        mb.quad((a[0], a[1] - 0.16, a[2]), (b[0], b[1] - 0.16, b[2]), b, a, mat_d)
    # tile ridge rows: front/back
    for sd in (-1, 1):
        for i in range(ridges):
            t = (i + 0.5) / ridges
            uu = uc - hw + 2 * hw * t
            uu2 = uu - uc; uu2 = uu2 * (rg / hw) if hw else 0
            p0 = P(uu, y_eave + upturn + 0.07, wc + sd * hd)
            p1 = P(uc + uu2, yt + 0.07, wc)
            bar(mb, p0, p1, 0.06, mat_d, sides=4)
    # side tile rows
    for sd in (-1, 1):
        for i in range(5):
            t = (i + 0.5) / 5
            ww = wc - hd + 2 * hd * t
            ww2 = ww - wc; ww2 = ww2 * ((rg + 0.02) / hd) if hd else 0
            p0 = P(uc + sd * hw, y_eave + upturn + 0.07, ww)
            p1 = P(uc + sd * rg, yt + 0.07, wc + ww2)
            bar(mb, p0, p1, 0.06, mat_d, sides=4)
    # ridge + hip ridges
    bar(mb, RL, RR, 0.14, mat_r, sides=5)
    for i, c in enumerate(C):
        rp = RL if i in (0, 3) else RR
        bar(mb, rp, c, 0.10, mat_r, sides=4)
        # flying corner horn: from corner outward + up
        ou = 1.0 if i in (1, 2) else -1.0; ow = 1.0 if i in (0, 1) else -1.0
        q1 = P(uc + ou * (hw + 0.28 * horn), c[1] + 0.16 * horn, wc + ow * (hd + 0.28 * horn))
        q2 = P(uc + ou * (hw + 0.55 * horn), c[1] + 0.42 * horn, wc + ow * (hd + 0.55 * horn))
        bar(mb, c, q1, 0.085, mat_r, sides=4); bar(mb, q1, q2, 0.06, mat_r, sides=4)
    # ridge end ornaments
    for rp, sd in ((RL, -1), (RR, 1)):
        blob(mb, (rp[0], rp[1] + 0.26, rp[2]), 0.17, 0.27, 0.17, mat_r, seg=6, rings=2, jitter=0.05, rng=None, smooth=True)


def roof_hex(mb, cx, cz, radius, y_eave, rise, mat='roof_grey', mat_d='roof_grey_d', mat_r='roof_ridge',
             sides=6, upturn=0.35, rot=0.0, apex_extra=0.0):
    """Hexagonal pyramidal roof (攒尖) with upturned corners and hip ridges."""
    pts = []
    for i in range(sides):
        a = rot + 2 * math.pi * i / sides
        pts.append((cx + radius * math.sin(a), y_eave + upturn, cz + radius * math.cos(a)))
    apex = (cx, y_eave + rise + apex_extra, cz)
    for i in range(sides):
        a = pts[i]; b = pts[(i + 1) % sides]
        mb.tri(a, b, apex, mat)
        # eave fascia
        mb.quad((a[0], a[1] - 0.12, a[2]), (b[0], b[1] - 0.12, b[2]), b, a, mat_d)
        # hip ridge on this corner (toward apex)
        bar(mb, a, apex, 0.075, mat_r, sides=4)
        # upturned horn
        ox = math.sin(rot + 2 * math.pi * i / sides); oz = math.cos(rot + 2 * math.pi * i / sides)
        q1 = (a[0] + ox * 0.25, a[1] + 0.16, a[2] + oz * 0.25)
        q2 = (a[0] + ox * 0.5, a[1] + 0.42, a[2] + oz * 0.5)
        bar(mb, a, q1, 0.07, mat_r, sides=4); bar(mb, q1, q2, 0.045, mat_r, sides=4)
        # a tile row per face, from eave midpoint to apex
        mx = (a[0] + b[0]) / 2; mz = (a[2] + b[2]) / 2
        bar(mb, (mx, y_eave + upturn + 0.06, mz), (apex[0], apex[1] + 0.06, apex[2]), 0.055, mat_d, sides=4)
    # finial
    bar(mb, (cx, y_eave + rise + apex_extra, cz), (cx, y_eave + rise + apex_extra + 0.55, cz), 0.09, mat_r, sides=6)
    blob(mb, (cx, y_eave + rise + apex_extra + 0.7, cz), 0.17, 0.22, 0.17, mat_r, seg=4, rings=2, jitter=0.02, rng=None, smooth=True)


# =====================================================================
# stairs + balustrade
# =====================================================================
def stairs_run(mb, fr, u0, u1, w0, w1, y0, y1, n, top='step_top', riser='step_riser', side_mat=None):
    """Straight stair flight from (w0,y0) to (w1,y1), n steps, top elevation y1 at w1."""
    for i in range(n):
        t0 = i / n; t1 = (i + 1) / n
        wa = w0 + (w1 - w0) * t0; wb = w0 + (w1 - w0) * t1
        ya = y0 + (y1 - y0) * t0; yb = y0 + (y1 - y0) * t1
        # riser at wa from ya to yb, tread at yb from wa to wb
        mb.quad(fr.p(u0, ya, wa), fr.p(u1, ya, wa), fr.p(u1, yb, wa), fr.p(u0, yb, wa), riser)
        mb.quad(fr.p(u0, yb, wa), fr.p(u1, yb, wa), fr.p(u1, yb, wb), fr.p(u0, yb, wb), top)
    # closing vertical face at the top edge
    yt = y1
    mb.quad(fr.p(u0, yt - max(0.02, abs(y1 - y0) / n), w1), fr.p(u1, yt - max(0.02, abs(y1 - y0) / n), w1), fr.p(u1, yt, w1), fr.p(u0, yt, w1), riser)


def stone_balustrade(mb, pts, base_y=None, post_every=2.6, mat='coping', mat_d='coping_dark', mat_post='stone_trim',
                     rail=True, rail_mat='metal_green', h=0.95, panel=True):
    """Stone parapet along an XYZ polyline (points are floor-level edge points)."""
    if len(pts) < 2: return
    # panels along each segment
    for i in range(len(pts) - 1):
        ax, ay, az = pts[i]; bx, by, bz = pts[i + 1]
        dx = bx - ax; dz = bz - az; L = math.hypot(dx, dz)
        if L < 0.01: continue
        yaw = math.atan2(dx, dz)
        fr = Fr((ax + bx) / 2, (az + bz) / 2, yaw)
        # panel: from y+0.15 to y+h-0.12
        ymid = (ay + by) / 2
        bf(mb, fr, 0, ymid + (h * 0.52), 0, 0.11, h * 0.36, L / 2 + 0.01, mat)
        # coping
        bf(mb, fr, 0, ymid + h - 0.06, 0, 0.16, 0.07, L / 2 + 0.01, mat_d)
        bf(mb, fr, 0, ymid + 0.11, 0, 0.14, 0.06, L / 2 + 0.01, mat_d)
    # posts at regular spacing along total length
    lengths = [math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]) for i in range(len(pts) - 1)]
    total = sum(lengths)
    npost = max(2, int(round(total / post_every)) + 1)
    for k in range(npost):
        d = total * k / (npost - 1)
        acc = 0.0; pi = 0
        for j, L in enumerate(lengths):
            if d <= acc + L or j == len(lengths) - 1:
                pi = j; break
            acc += L
        t = (d - acc) / max(1e-6, lengths[pi])
        px = pts[pi][0] + (pts[pi + 1][0] - pts[pi][0]) * t
        py = pts[pi][1] + (pts[pi + 1][1] - pts[pi][1]) * t
        pz = pts[pi][2] + (pts[pi + 1][2] - pts[pi][2]) * t
        bf(mb, Fr(px, pz, 0), 0, py + h * 0.52 + 0.12, 0, 0.14, h * 0.52 + 0.12, 0.14, mat_post)
        bf(mb, Fr(px, pz, 0), 0, py + h + 0.30, 0, 0.18, 0.06, 0.18, mat)
        blob(mb, (px, py + h + 0.42, pz), 0.13, 0.14, 0.13, mat_post, seg=5, rings=2, jitter=0.03, rng=None, smooth=True)
    if rail:
        for i in range(len(pts) - 1):
            ax, ay, az = pts[i]; bx, by, bz = pts[i + 1]
            bar(mb, (ax, ay + h + 0.2, az), (bx, by + h + 0.2, bz), 0.03, rail_mat, sides=4)


# =====================================================================
# vegetation (alpha-tested needle cards; modelled after shibapan R2)
# =====================================================================
class NeedleBuilder:
    def __init__(self):
        self.verts = []; self.faces = []; self.uvs = []; self.mats = []
    def quad(self, a, b, c, d, mat):
        i = len(self.verts)
        self.verts.extend([a, b, c, d]); self.faces.append((i, i + 1, i + 2, i + 3))
        self.uvs.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]); self.mats.append(mat)
    def finalize(self, coll, mats, name='Vegetation_Needles'):
        me = bpy.data.meshes.new(name)
        bv = [(p[0], -p[2], p[1]) for p in self.verts]
        me.from_pydata(bv, [], [list(f) for f in self.faces])
        names = []
        for mn in self.mats:
            if mn not in names: names.append(mn)
        for mn in names: me.materials.append(mats[mn])
        mi = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [mi[m] for m in self.mats])
        me.polygons.foreach_set('use_smooth', [False] * len(me.polygons))
        uvl = me.uv_layers.new(name='UVMap')
        uvl.data.foreach_set('uv', [c for uv in self.uvs for c in uv])
        me.update()
        ob = bpy.data.objects.new(name, me); coll.objects.link(ob); return ob


def add_cross_spray(nb, cx, cy, cz, size, yaw, mat, tilt=0.18):
    w = size * 0.40
    e1x, e1z = math.cos(yaw), math.sin(yaw)
    e2x, e2z = -math.sin(yaw), math.cos(yaw)
    for ex, ez in ((e1x, e1z), (e2x, e2z)):
        a = (cx - ex * w, cy, cz - ez * w); b = (cx + ex * w, cy, cz + ez * w)
        c = (cx + ex * w + ex * tilt * size, cy + size, cz + ez * w + ez * tilt * size)
        d = (cx - ex * w + ex * tilt * size, cy + size, cz - ez * w + ez * tilt * size)
        nb.quad(a, b, c, d, mat)


def add_pine(mb, nb, x, y, z, h, rng, light=False, bias=None):
    base = y - 0.3
    leanx = rng.uniform(-0.16, 0.16) * h; leanz = rng.uniform(-0.16, 0.16) * h
    if bias is not None:
        leanx += bias[0] * h; leanz += bias[1] * h
    npts = 5; tp = []
    for i in range(npts):
        t = i / (npts - 1)
        tp.append((x + leanx * t + rng.uniform(-0.05, 0.05), base + h * 0.98 * t, z + leanz * t + rng.uniform(-0.05, 0.05)))
    for i in range(npts - 1):
        r = (0.082 * h * (1.0 - 0.78 * i / (npts - 1))) + 0.035
        bar(mb, tp[i], tp[i + 1], r, 'trunk', sides=5)
    top = tp[-1]
    for k in range(3):
        add_cross_spray(nb, top[0], top[1] - h * 0.26, top[2], h * 0.55, rng.uniform(0, math.pi),
                        'needles_light' if light else 'needles_dark')
    nbranch = 8 if h > 5.2 else 6
    for k in range(nbranch):
        t = 0.28 + 0.64 * k / max(1, nbranch - 1)
        ang = k * 2.39996 + rng.uniform(-0.45, 0.45)
        L = h * (0.32 - 0.13 * t) * rng.uniform(0.82, 1.25) + 0.5
        bx0 = x + leanx * t; by0 = base + h * t; bz0 = z + leanz * t
        ex = bx0 + math.cos(ang) * L; ez = bz0 + math.sin(ang) * L; ey = by0 + L * rng.uniform(0.16, 0.42)
        mx = (bx0 + ex) * 0.5; my = (by0 + ey) * 0.5 + 0.12; mz = (bz0 + ez) * 0.5
        bar(mb, (bx0, by0, bz0), (mx, my, mz), 0.035 + 0.022 * h * (1 - t), 'trunk', sides=4)
        bar(mb, (mx, my, mz), (ex, ey, ez), 0.025 + 0.012 * h * (1 - t), 'trunk', sides=4)
        for sw in (-1, 1):
            tw_ang = ang + sw * rng.uniform(0.5, 0.9); tl = L * rng.uniform(0.35, 0.55)
            twx = mx + math.cos(tw_ang) * tl; twz = mz + math.sin(tw_ang) * tl; twy = my + tl * 0.3
            bar(mb, (mx, my, mz), (twx, twy, twz), 0.022 + 0.01 * h * (1 - t), 'trunk', sides=3)
            sz = (1.35 + 1.05 * (1 - t)) * rng.uniform(0.85, 1.2)
            add_cross_spray(nb, twx, twy - sz * 0.22, twz, sz, rng.uniform(0, math.pi),
                            'needles_light' if (light and rng.random() < 0.6) else
                            ('needles_light' if rng.random() < 0.25 else 'needles_dark'))
        for j, tt in enumerate((0.55, 0.78, 1.0)):
            px = bx0 + (ex - bx0) * tt; py = by0 + (ey - by0) * tt; pz = bz0 + (ez - bz0) * tt
            sz = (1.55 + 1.35 * (1 - t)) * rng.uniform(0.85, 1.25) * (0.86 if j == 0 else 1.0)
            add_cross_spray(nb, px, py - sz * 0.22, pz, sz, rng.uniform(0, math.pi),
                            'needles_light' if (rng.random() < 0.22) else 'needles_dark')


def add_far_pine(mb, nb, x, y, z, h, rng, mat='needles_dark'):
    base = y - 0.25
    top = (x + rng.uniform(-0.3, 0.3), base + h * 0.96, z + rng.uniform(-0.3, 0.3))
    bar(mb, (x, base, z), top, 0.07 + 0.012 * h, 'trunk', sides=4)
    for k in range(3):
        add_cross_spray(nb, x + rng.uniform(-0.3, 0.3), base + h * rng.uniform(0.25, 0.55), z + rng.uniform(-0.3, 0.3),
                        h * rng.uniform(0.78, 1.0), rng.uniform(0, math.pi), mat)


def add_autumn_tree(mb, nb, x, y, z, h, rng):
    base = y - 0.2
    bar(mb, (x, base, z), (x + rng.uniform(-0.4, 0.4), base + h, z + rng.uniform(-0.4, 0.4)), 0.08, 'trunk', sides=4)
    for k in range(4):
        add_cross_spray(nb, x + rng.uniform(-0.9, 0.9), base + h * rng.uniform(0.4, 0.9), z + rng.uniform(-0.9, 0.9),
                        rng.uniform(1.8, 3.0), rng.uniform(0, math.pi), 'autumn_spray', tilt=0.05)


def terrain_mesh(name, XX, ZZ, Y, COL, coll, uv_scale=9.0, tile_uv=True):
    """Build a vertex-coloured terrain mesh from numpy arrays (layout coords)."""
    nz, nx = Y.shape
    verts = [(float(XX[j, i]), -float(ZZ[j, i]), float(Y[j, i])) for j in range(nz) for i in range(nx)]
    faces = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i; b = j * nx + i + 1; c = (j + 1) * nx + i + 1; d = (j + 1) * nx + i
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(MATS['terrain_vc'])
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    vi = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', vi)
    u = np.asarray(XX, dtype=np.float32).ravel(); v = np.asarray(ZZ, dtype=np.float32).ravel()
    uv = np.empty((len(vi), 2), dtype=np.float32)
    uv[:, 0] = u[vi] / uv_scale; uv[:, 1] = v[vi] / uv_scale
    uvl.data.foreach_set('uv', uv.ravel())
    att = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    cc = np.zeros((nz * nx, 4), dtype=np.float32); cc[:, :3] = COL.reshape(-1, 3); cc[:, 3] = 1.0
    att.data.foreach_set('color', cc.ravel())
    try:
        me.color_attributes.active_color_index = 0; me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob); return ob


def hash01(*args):
    s = 0.0
    for i, a in enumerate(args):
        s += a * (12.9898 + i * 78.233)
    v = math.sin(s) * 43758.5453
    return v - math.floor(v)



def cyl(mb, cx, cz, y0, y1, r0, mat, seg=10, r1=None, cap=True):
    """Vertical cylinder / frustum from (cx, y0, cz) to (cx, y1, cz)."""
    if r1 is None: r1 = r0
    for i in range(seg):
        a0 = 2 * math.pi * i / seg; a1 = 2 * math.pi * (i + 1) / seg
        p0 = (cx + r0 * math.cos(a0), y0, cz + r0 * math.sin(a0))
        p1 = (cx + r0 * math.cos(a1), y0, cz + r0 * math.sin(a1))
        p2 = (cx + r1 * math.cos(a1), y1, cz + r1 * math.sin(a1))
        p3 = (cx + r1 * math.cos(a0), y1, cz + r1 * math.sin(a0))
        mb.quad(p0, p1, p2, p3, mat)
    if cap:
        top = [(cx + r1 * math.cos(2 * math.pi * i / seg), y1, cz + r1 * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        mb.add(top, mat)
        bot = [(cx + r0 * math.cos(2 * math.pi * i / seg), y0, cz + r0 * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        mb.add(list(reversed(bot)), mat)


def look_at_quat(pos, tgt):
    """Blender-space euler for a camera at pos looking at tgt (blender coords: X=east, Y=north, Z=up)."""
    from mathutils import Vector
    return (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
