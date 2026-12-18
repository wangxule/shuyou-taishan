# -*- coding: utf-8 -*-
"""Shared materials, terrain noise, roofs, pines, clouds and render/export for batch-summit-b."""
import bpy, math, os, random, time, json
import numpy as np
from mathutils import Vector
from kit import (MB, obox, box, bar, beam, blob, rock, uv_panel, uv_plane, polyline_balustrade,
                 stone_post, hex_lin, add_text_mb, add_text_column, UV_TILE)

HERE = os.path.dirname(os.path.abspath(__file__))
TEXDIR = os.path.join(HERE, 'textures')
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
GLB_DIR = os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks')
RENDER_DIR = os.path.join(HERE, 'renders')

MATS = {}
_TEX = {}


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


def _tex_material(name, base, normal=None, nstr=1.0, rough=0.86, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metallic
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _tex(base)
    nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
    if normal:
        ni = nt.nodes.new('ShaderNodeTexImage'); ni.image = _tex(normal, True)
        nmn = nt.nodes.new('ShaderNodeNormalMap'); nmn.inputs['Strength'].default_value = nstr
        nt.links.new(ni.outputs['Color'], nmn.inputs['Color'])
        nt.links.new(nmn.outputs['Normal'], bs.inputs['Normal'])
    MATS[name] = m
    return m


def _needle_material(name, pngfile):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _tex(pngfile); ti.interpolation = 'Linear'
    nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
    rnd = nt.nodes.new('ShaderNodeMath'); rnd.operation = 'ROUND'
    nt.links.new(ti.outputs['Alpha'], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], bs.inputs['Alpha'])
    bs.inputs['Roughness'].default_value = 0.82
    try:
        m.surface_render_method = 'DITHERED'
        m.alpha_threshold = 0.45
    except Exception:
        pass
    MATS[name] = m
    return m


def _blend_material(name, pngfile, emission=0.0, tint=(1, 1, 1)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = _tex(pngfile); ti.interpolation = 'Linear'
    nt.links.new(ti.outputs['Color'], bs.inputs['Base Color'])
    nt.links.new(ti.outputs['Alpha'], bs.inputs['Alpha'])
    bs.inputs['Roughness'].default_value = 1.0
    if emission > 0:
        try:
            bs.inputs['Emission Color'].default_value = (0.78, 0.84, 0.9, 1.0)
            bs.inputs['Emission Strength'].default_value = emission
        except Exception:
            pass
    try:
        m.surface_render_method = 'BLENDED'
        m.blend_method = 'BLEND'
    except Exception:
        pass
    MATS[name] = m
    return m


def _terrain_material():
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
    nmn = nt.nodes.new('ShaderNodeNormalMap'); nmn.inputs['Strength'].default_value = 0.9
    nt.links.new(ni.outputs['Color'], nmn.inputs['Color'])
    nt.links.new(nmn.outputs['Normal'], bs.inputs['Normal'])
    MATS['terrain_vc'] = m
    return m


def build_materials():
    spec = {
        'granite': ('granite_base.jpg', 'granite_normal.jpg', 1.05, 0.88, 0.0),
        'granite_dark': ('granite_dark_base.jpg', 'granite_normal.jpg', 1.05, 0.9, 0.0),
        'cliff': ('cliff_base.jpg', 'cliff_normal.jpg', 1.0, 0.94, 0.0),
        'boulder': ('cliff_base.jpg', 'cliff_normal.jpg', 1.0, 0.92, 0.0),
        'roof': ('roofgrey_base.jpg', 'roofgrey_normal.jpg', 0.9, 0.74, 0.0),
        'roof_dark': ('roofgrey_base.jpg', 'roofgrey_normal.jpg', 0.9, 0.8, 0.0),
        'red_wall': ('redwall_base.jpg', 'redwall_normal.jpg', 0.85, 0.82, 0.0),
        'wood': ('wood_base.jpg', 'wood_normal.jpg', 1.0, 0.62, 0.0),
        'gold': ('roofgold_base.jpg', 'roofgold_normal.jpg', 0.8, 0.42, 0.25),
        'metal': ('metal_base.jpg', 'metal_normal.jpg', 0.7, 0.5, 0.55),
        'bark': ('bark_base.jpg', 'bark_normal.jpg', 1.3, 0.9, 0.0),
        'inscr_rock': ('inscr_base.jpg', 'inscr_normal.jpg', 0.9, 0.88, 0.0),
        'wuyue': ('wuyueduzun_base.jpg', 'wuyueduzun_normal.jpg', 1.3, 0.82, 0.0),
        'angtou': ('angtou_base.jpg', 'angtou_normal.jpg', 1.3, 0.82, 0.0),
        'plaque_chixiu': ('plaque_chixiu_base.jpg', 'plaque_chixiu_normal.jpg', 1.1, 0.8, 0.0),
        'plaque_taishanjiding': ('plaque_taishanjiding_base.jpg', 'plaque_taishanjiding_normal.jpg', 1.1, 0.8, 0.0),
        'plaque_chaiwang': ('plaque_chaiwang_base.jpg', 'plaque_chaiwang_normal.jpg', 1.1, 0.58, 0.0),
        'stele_gudengfengtai': ('stele_gudengfengtai_base.jpg', 'stele_gudengfengtai_normal.jpg', 1.2, 0.84, 0.0),
        'stele_yuhuangding': ('stele_yuhuangding_base.jpg', 'stele_yuhuangding_normal.jpg', 1.2, 0.84, 0.0),
        'stele_riguanfeng': ('stele_riguanfeng_base.jpg', 'stele_riguanfeng_normal.jpg', 1.2, 0.84, 0.0),
        'stele_tianxia': ('stele_tianxia_base.jpg', 'stele_tianxia_normal.jpg', 1.2, 0.84, 0.0),
        'stele_gongbei': ('stele_gongbei_base.jpg', 'stele_gongbei_normal.jpg', 1.2, 0.84, 0.0),
        'stele_jiding': ('stele_jiding_base.jpg', 'stele_jiding_normal.jpg', 1.2, 0.84, 0.0),
        'stele_taishanjiding': ('stele_taishanjiding_base.jpg', 'stele_taishanjiding_normal.jpg', 1.2, 0.84, 0.0),
        'stele_xiongzhi': ('stele_xiongzhi_base.jpg', 'stele_xiongzhi_normal.jpg', 1.2, 0.84, 0.0),
        'stele_kongzi': ('stele_kongzi_base.jpg', 'stele_kongzi_normal.jpg', 1.2, 0.84, 0.0),
        'stele_denggao': ('stele_denggao_base.jpg', 'stele_denggao_normal.jpg', 1.2, 0.84, 0.0),
        'stele_jueding': ('stele_jueding_base.jpg', 'stele_jueding_normal.jpg', 1.2, 0.84, 0.0),
        'stele_yangquan': ('stele_yangquan_base.jpg', 'stele_yangquan_normal.jpg', 1.2, 0.84, 0.0),
        'stele_guoran': ('stele_guoran_base.jpg', 'stele_guoran_normal.jpg', 1.2, 0.84, 0.0),
        'stele_jue': ('stele_jue_base.jpg', 'stele_jue_normal.jpg', 1.2, 0.84, 0.0),
        'stele_chuanshi': ('stele_chuanshi_base.jpg', 'stele_chuanshi_normal.jpg', 1.2, 0.84, 0.0),
        'stele_zui': ('stele_zui_base.jpg', 'stele_zui_normal.jpg', 1.2, 0.84, 0.0),
    }
    for name, (b, n, ns, r, me) in spec.items():
        _tex_material(name, b, n, ns, r, me)
    _terrain_material()
    _needle_material('needles_dark', 'needle_spray.png')
    _needle_material('needles_light', 'needle_spray_l.png')
    _needle_material('autumn_spray', 'autumn_spray.png')
    _blend_material('mist', 'mist.png', emission=0.35)
    _blend_material('cloudsea', 'cloudsea.png', emission=0.5)
    _blend_material('sun_glow', 'sun_glow.png', emission=1.6)
    # plain materials
    from kit import make_material
    for nm, hx, met, ro, em in (
        ('ink', '#15110d', 0.0, 0.9, 0.0),
        ('dark', '#201b16', 0.0, 0.95, 0.0),
        ('bronze', '#5a3d22', 0.7, 0.38, 0.0),
        ('bronze_dark', '#3a2a19', 0.7, 0.45, 0.0),
        ('sun', '#ffd9a0', 0.0, 0.8, 5.0),
        ('iron', '#3b3833', 0.35, 0.56, 0.0),
        ('bronze_glow', '#b8874e', 0.35, 0.5, 0.22),
        ('gold_glow', '#d9ab5e', 0.4, 0.4, 0.38),
        ('white_stone', '#d6cebb', 0.0, 0.8, 0.0),
    ):
        MATS[nm] = make_material(nm, hx, met, ro, em)
    UV_TILE.update({
        'granite': 1.7, 'granite_dark': 1.5, 'cliff': 8.0, 'boulder': 3.4,
        'roof': 2.0, 'roof_dark': 2.0, 'red_wall': 2.6, 'wood': 1.2,
        'gold': 1.0, 'metal': 0.9, 'bark': 1.3, 'inscr_rock': 1.3,
        'terrain_vc': 8.0, 'white_stone': 1.5,
    })
    import kit
    kit.UV_TILE.update(UV_TILE)
    return MATS


# ------------------------------------------------------------------ noise
def vnoise2(x, z, seed=0.0):
    x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
    xi = np.floor(x); zi = np.floor(z)
    xf = x - xi; zf = z - zi
    u = xf * xf * (3 - 2 * xf); v = zf * zf * (3 - 2 * zf)
    def h(i, j):
        t = np.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
        return t - np.floor(t)
    a = h(xi, zi); b = h(xi + 1, zi); c = h(xi, zi + 1); d = h(xi + 1, zi + 1)
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v


def fbm2(x, z, freq=0.08, octaves=4, seed=0.0, gain=0.5):
    total = np.zeros_like(np.asarray(x, dtype=np.float64)); amp = 1.0; norm = 0.0; f = freq
    for o in range(octaves):
        total = total + amp * vnoise2(np.asarray(x) * f, np.asarray(z) * f, seed + o * 13.7)
        norm += amp; amp *= gain; f *= 2.0
    return total / norm


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def terrain_grid(xs, zs):
    X, Z = np.meshgrid(np.asarray(xs, dtype=np.float64), np.asarray(zs, dtype=np.float64))
    return X, Z


def make_terrain_object(coll, name, X, Z, Y, COL, mat='terrain_vc', tile=8.0):
    nz, nx = Y.shape
    n = nz * nx
    verts = [(float(X[j, i]), -float(Z[j, i]), float(Y[j, i])) for j in range(nz) for i in range(nx)]
    faces = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i; b = a + 1; c = (j + 1) * nx + i + 1; d = (j + 1) * nx + i
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(MATS[mat])
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', vi)
    ux = X.ravel().astype(np.float32); uz = Z.ravel().astype(np.float32)
    uv = np.empty((len(vi), 2), dtype=np.float32)
    uv[:, 0] = ux[vi] / tile; uv[:, 1] = uz[vi] / tile
    uvl.data.foreach_set('uv', uv.ravel())
    att = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
    cc = np.zeros((n, 4), dtype=np.float32)
    cc[:, 0:3] = COL.reshape(-1, 3)[:, :3]
    cc[:, 3] = 1.0
    att.data.foreach_set('color', cc.ravel())
    try:
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


# ------------------------------------------------------------------ roofs
def _rotf(cx, cz, yaw):
    ca, sa = math.cos(yaw), math.sin(yaw)
    def tf(lx, ly, lz):
        return (cx + lx * ca + lz * sa, ly, cz - lx * sa + lz * ca)
    return tf


def _curved(t, power=0.82):
    return t ** power


def _chiwen(mb, x, y, z, mat, sgn=1.0, yaw=0.0, scale=1.0):
    """Ridge-end ornament (吻兽): curled upright fin approximated by tapering bars."""
    ca, sa = math.cos(yaw), math.sin(yaw)
    def W(lx, ly, lz):
        return (x + lx * ca + lz * sa, y + ly, z - lx * sa + lz * ca)
    sc = scale
    pts = [(0, 0, 0), (0.02 * sgn * sc, 0.34 * sc, 0), (0.10 * sgn * sc, 0.60 * sc, 0), (0.28 * sgn * sc, 0.76 * sc, 0), (0.42 * sgn * sc, 0.70 * sc, 0)]
    rad = [0.17 * sc, 0.15 * sc, 0.115 * sc, 0.085 * sc, 0.055 * sc]
    for i in range(len(pts) - 1):
        bar(mb, W(*pts[i]), W(*pts[i + 1]), rad[i], mat, sides=5)
    blob(mb, W(0.43 * sgn * sc, 0.69 * sc, 0), 0.085 * sc, 0.11 * sc, 0.09 * sc, mat, seg=6, rings=2, smooth=True)


def gable_roof(mb, cx, cz, w, d, eave_y, ridge_y, yaw=0.0, overhang_end=0.55, overhang_side=0.55,
               surface='roof_dark', rib='roof', ridge_mat='iron', gable_mat=None,
               tile_step=0.34, tile_ends=True, chiwen=True):
    """Gable roof (硬山/悬山). Ridge runs along local X; w is building width, d is depth."""
    tf = _rotf(cx, cz, yaw)
    hw = w / 2 + overhang_end; hd = d / 2 + overhang_side
    for sg in (-1, 1):  # +1 south slope, -1 north slope
        # surface in 5 t-strips
        nt_ = 5
        for k in range(nt_):
            t0 = k / nt_; t1 = (k + 1) / nt_
            z0 = sg * hd * t0; z1 = sg * hd * t1
            y0 = eave_y + (ridge_y - eave_y) * (1 - _curved(t0)); y1 = eave_y + (ridge_y - eave_y) * (1 - _curved(t1))
            a = tf(-hw, y0, z0); b = tf(hw, y0, z0); c = tf(hw, y1, z1); dd = tf(-hw, y1, z1)
            mb.quad(a, b, c, dd, surface, False)
        # eave fascia
        f = tf(0, eave_y - 0.02, sg * (hd - 0.01))
        beam(mb, tf(-hw, eave_y - 0.02, sg * hd), tf(hw, eave_y - 0.02, sg * hd), 0.12, 0.22, 'wood', up=(0, 1, 0))
    # tile ribs
    nrow = max(3, int(round(2 * hw / tile_step)))
    for i in range(nrow + 1):
        lx = -hw + 0.10 + (2 * hw - 0.20) * i / nrow
        for sg in (-1, 1):
            prev = None
            for k in range(5):
                t = k / 4
                zz = sg * hd * t
                yy = eave_y + (ridge_y - eave_y) * (1 - _curved(t)) + 0.055
                p = tf(lx, yy, zz)
                if prev is not None:
                    bar(mb, prev, p, 0.060, rib, sides=4, up_hint=(0, 1, 0))
                prev = p
            if tile_ends:
                pe = tf(lx, eave_y + 0.02, sg * (hd + 0.03))
                blob(mb, pe, 0.085, 0.085, 0.06, rib, seg=6, rings=2, smooth=True)
    # ridge
    bar(mb, tf(-hw, ridge_y + 0.10, 0), tf(hw, ridge_y + 0.10, 0), 0.14, ridge_mat, sides=4)
    bar(mb, tf(-hw, ridge_y + 0.24, 0), tf(hw, ridge_y + 0.24, 0), 0.075, ridge_mat, sides=4)
    if chiwen:
        _chiwen(mb, *tf(hw - 0.16, ridge_y + 0.2, 0), ridge_mat, sgn=1.0, yaw=yaw, scale=max(0.55, min(1.25, ridge_y / 5.5)))
        _chiwen(mb, *tf(-hw + 0.16, ridge_y + 0.2, 0), ridge_mat, sgn=-1.0, yaw=yaw, scale=max(0.55, min(1.25, ridge_y / 5.5)))
    # gable walls
    if gable_mat is not None:
        for sg in (-1, 1):
            xg = sg * (w / 2)
            a = tf(xg, eave_y, -d / 2); b = tf(xg, eave_y, d / 2); c = tf(xg, ridge_y - 0.05, 0)
            mb.tri(a, b, c, gable_mat, False)
            mb.tri(b, a, c, gable_mat, False)


def hip_roof(mb, cx, cz, w, d, eave_y, ridge_y, yaw=0.0, overhang=0.55, ridge_frac=0.52,
             surface='roof_dark', rib='roof', ridge_mat='iron', tile_step=0.34, tile_ends=True, chiwen=True):
    """Hipped / 歇山-style roof: main slopes + hip ends, curved slopes, tile ribs, hip ridges."""
    tf = _rotf(cx, cz, yaw)
    hw = w / 2 + overhang; hd = d / 2 + overhang
    rh = max(0.25, hw * ridge_frac)
    def slope_y(t):
        return eave_y + (ridge_y - eave_y) * (1 - _curved(t))
    # main front/back slopes
    for sg in (-1, 1):
        nt_ = 5
        for k in range(nt_):
            t0 = k / nt_; t1 = (k + 1) / nt_
            xx0 = rh + (hw - rh) * t0; xx1 = rh + (hw - rh) * t1
            z0 = sg * hd * t0; z1 = sg * hd * t1
            y0 = slope_y(t0); y1 = slope_y(t1)
            mb.quad(tf(-xx0, y0, z0), tf(xx0, y0, z0), tf(xx1, y1, z1), tf(-xx1, y1, z1), surface, False)
        beam(mb, tf(-hw, eave_y - 0.02, sg * hd), tf(hw, eave_y - 0.02, sg * hd), 0.12, 0.22, 'wood')
    # hip ends
    for sg in (-1, 1):
        nt_ = 5
        for k in range(nt_):
            t0 = k / nt_; t1 = (k + 1) / nt_
            x0 = rh + (hw - rh) * t0; x1 = rh + (hw - rh) * t1
            z0 = hd * t0; z1 = hd * t1
            y0 = slope_y(t0); y1 = slope_y(t1)
            mb.quad(tf(sg * x0, y0, -z0), tf(sg * x1, y1, -z1), tf(sg * x1, y1, z1), tf(sg * x0, y0, z0), surface, False)
        beam(mb, tf(sg * hw, eave_y - 0.02, -hd), tf(sg * hw, eave_y - 0.02, hd), 0.12, 0.22, 'wood')
    # hip ridges
    for sx in (-1, 1):
        for sz in (-1, 1):
            prev = tf(sx * rh, ridge_y + 0.08, 0)
            for k in range(1, 5):
                t = k / 4
                p = tf(sx * (rh + (hw - rh) * t), slope_y(t) + 0.07, sz * hd * t)
                bar(mb, prev, p, 0.085, ridge_mat, sides=4)
                prev = p
            if tile_ends:
                blob(mb, tf(sx * hw, eave_y + 0.04, sz * hd), 0.11, 0.12, 0.11, ridge_mat, seg=6, rings=2, smooth=True)
            for q in range(2):
                tt = 0.62 + q * 0.14
                blob(mb, tf(sx * (rh + (hw - rh) * tt), slope_y(tt) + 0.17, sz * hd * tt), 0.07, 0.11, 0.07, ridge_mat, seg=5, rings=2, smooth=True)
    # ridge
    bar(mb, tf(-rh, ridge_y + 0.10, 0), tf(rh, ridge_y + 0.10, 0), 0.14, ridge_mat, sides=4)
    bar(mb, tf(-rh, ridge_y + 0.24, 0), tf(rh, ridge_y + 0.24, 0), 0.075, ridge_mat, sides=4)
    if chiwen:
        _chiwen(mb, *tf(rh - 0.12, ridge_y + 0.2, 0), ridge_mat, sgn=1.0, yaw=yaw, scale=0.8)
        _chiwen(mb, *tf(-rh + 0.12, ridge_y + 0.2, 0), ridge_mat, sgn=-1.0, yaw=yaw, scale=0.8)
    # tile ribs on main slopes
    nrow = max(3, int(round(2 * hw / tile_step)))
    for i in range(nrow + 1):
        lx = -hw + 0.12 + (2 * hw - 0.24) * i / nrow
        for sg in (-1, 1):
            prev = None
            for k in range(5):
                t = k / 4
                xx = rh + abs(lx) * 0.0  # dummy
                xx = max(rh, abs(lx)) if abs(lx) > rh else abs(lx)
                # slide from ridge to eave: at t, x follows: x = sign(lx) * max(abs(lx), rh), shrinks toward rh at ridge
                xt = math.copysign(rh + (abs(lx) - rh) * t, lx) if abs(lx) > rh else lx
                p = tf(xt, slope_y(t) + 0.055, sg * hd * t)
                if prev is not None:
                    bar(mb, prev, p, 0.060, rib, sides=4, up_hint=(0, 1, 0))
                prev = p
            if tile_ends:
                blob(mb, tf(lx, eave_y + 0.03, sg * (hd + 0.03)), 0.085, 0.085, 0.06, rib, seg=6, rings=2, smooth=True)


def hex_roof(mb, cx, cz, R, eave_y, apex_y, rot=0.0, surface='roof_dark', rib='roof', ridge_mat='iron'):
    """Six-sided pavilion roof (六角亭)."""
    corners = []
    for k in range(6):
        a = rot + k * math.pi / 3 + math.pi / 6
        corners.append((cx + math.cos(a) * R, cz + math.sin(a) * R))
    for k in range(6):
        x0, z0 = corners[k]; x1, z1 = corners[(k + 1) % 6]
        prev = None
        for j in range(1, 7):
            t = j / 6
            y = apex_y - (apex_y - eave_y) * _curved(t)
            p = (cx + (x0 - cx) * t, y, cz + (z0 - cz) * t)
            q = (cx + (x1 - cx) * t, y, cz + (z1 - cz) * t)
            if prev is not None:
                mb.quad(prev[0], prev[1], q, p, surface, False)
            prev = (p, q)
        # hip rib from apex to corner
        prevp = (cx, apex_y + 0.05, cz)
        for j in range(1, 7):
            t = j / 6
            y = apex_y - (apex_y - eave_y) * _curved(t) + 0.06
            pp = (cx + (x0 - cx) * t, y, cz + (z0 - cz) * t)
            bar(mb, prevp, pp, 0.09, ridge_mat, sides=4)
            prevp = pp
        beam(mb, (x0, eave_y - 0.02, z0), (x1, eave_y - 0.02, z1), 0.12, 0.2, 'wood')
        # tile ribs on this face
        for q in (0.3, 0.55, 0.8):
            px = x0 + (x1 - x0) * q; pz = z0 + (z1 - z0) * q
            prevp = None
            for j in range(1, 6):
                t = j / 5
                pp = (cx + (px - cx) * t, apex_y - (apex_y - eave_y) * _curved(t) + 0.05, cz + (pz - cz) * t)
                if prevp is not None:
                    bar(mb, prevp, pp, 0.05, rib, sides=4)
                prevp = pp
    # finial
    bar(mb, (cx, apex_y + 0.02, cz), (cx, apex_y + 0.55, cz), 0.10, ridge_mat, sides=6)
    blob(mb, (cx, apex_y + 0.58, cz), 0.22, 0.22, 0.22, ridge_mat, seg=8, rings=3, smooth=True)
    blob(mb, (cx, apex_y + 0.86, cz), 0.12, 0.16, 0.12, 'gold', seg=7, rings=2, smooth=True)


# ------------------------------------------------------------------ pines
class NeedleBuilder:
    def __init__(self):
        self.verts = []; self.faces = []; self.uvs = []; self.mats = []
    def quad(self, a, b, c, d, mat):
        i = len(self.verts)
        self.verts.extend([a, b, c, d])
        self.faces.append((i, i + 1, i + 2, i + 3))
        self.uvs.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        self.mats.append(mat)
    def finalize(self, coll, mats, name='Vegetation_Needles'):
        me = bpy.data.meshes.new(name)
        bv = [(p[0], -p[2], p[1]) for p in self.verts]
        me.from_pydata(bv, [], [list(f) for f in self.faces])
        names = []
        for mn in self.mats:
            if mn not in names:
                names.append(mn)
        for mn in names:
            me.materials.append(mats[mn])
        mi = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [mi[m] for m in self.mats])
        me.polygons.foreach_set('use_smooth', [False] * len(me.polygons))
        uvl = me.uv_layers.new(name='UVMap')
        uvl.data.foreach_set('uv', [c for uv in self.uvs for c in uv])
        me.update()
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        return ob


def add_cross_spray(nb, cx, cy, cz, size, yaw, mat, tilt=0.18):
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
        bar(mb, tp[i], tp[i + 1], r, 'bark', sides=5)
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
        ex = bx0 + math.cos(ang) * L
        ez = bz0 + math.sin(ang) * L
        ey = by0 + L * rng.uniform(0.16, 0.42)
        mx = (bx0 + ex) * 0.5; my = (by0 + ey) * 0.5 + 0.12; mz = (bz0 + ez) * 0.5
        bar(mb, (bx0, by0, bz0), (mx, my, mz), 0.035 + 0.022 * h * (1 - t), 'bark', sides=4)
        bar(mb, (mx, my, mz), (ex, ey, ez), 0.025 + 0.012 * h * (1 - t), 'bark', sides=4)
        for sw in (-1, 1):
            tw_ang = ang + sw * rng.uniform(0.5, 0.9)
            tl = L * rng.uniform(0.35, 0.55)
            twx = mx + math.cos(tw_ang) * tl; twz = mz + math.sin(tw_ang) * tl; twy = my + tl * 0.3
            bar(mb, (mx, my, mz), (twx, twy, twz), 0.022 + 0.01 * h * (1 - t), 'bark', sides=3)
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
    bar(mb, (x, base, z), top, 0.07 + 0.012 * h, 'bark', sides=4)
    for k in range(3):
        add_cross_spray(nb, x + rng.uniform(-0.3, 0.3), base + h * rng.uniform(0.25, 0.55), z + rng.uniform(-0.3, 0.3),
                        h * rng.uniform(0.78, 1.0), rng.uniform(0, math.pi), mat)


def add_autumn_tree(mb, nb, x, y, z, h, rng):
    base = y - 0.2
    bar(mb, (x, base, z), (x + rng.uniform(-0.4, 0.4), base + h, z + rng.uniform(-0.4, 0.4)), 0.08, 'bark', sides=4)
    for k in range(4):
        sx = x + rng.uniform(-0.9, 0.9); sy = base + h * rng.uniform(0.4, 0.9); sz2 = z + rng.uniform(-0.9, 0.9)
        add_cross_spray(nb, sx, sy, sz2, rng.uniform(1.8, 3.0), rng.uniform(0, math.pi), 'autumn_spray', tilt=0.05)


# ------------------------------------------------------------------ clouds, sun, sky
def add_cloud_sea(mb, cx, cy, cz, sx, sz, rot=0.0, mat='cloudsea', uvscale=(3.0, 3.0)):
    ca, sa = math.cos(rot), math.sin(rot)
    def P(u, v):
        lx = (u - 0.5) * sx; lz = (v - 0.5) * sz
        return (cx + lx * ca + lz * sa, cy, cz - lx * sa + lz * ca)
    us = uvscale[0]; vs = uvscale[1]
    n = 4
    for i in range(n):
        for j in range(n):
            u0 = i / n; u1 = (i + 1) / n; v0 = j / n; v1 = (j + 1) / n
            mb.quad(P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1), mat, False, None,
                    [(u0 * us, v0 * vs), (u1 * us, v0 * vs), (u1 * us, v1 * vs), (u0 * us, v1 * vs)])


def add_mist_sprite(mb, cx, cy, cz, w, h, yaw=0.0, mat='mist'):
    ca, sa = math.cos(yaw), math.sin(yaw)
    r = (w / 2 * ca, 0.0, -w / 2 * sa)
    c = (cx, cy, cz)
    p0 = (c[0] - r[0], c[1] - h / 2, c[2] - r[2])
    p1 = (c[0] + r[0], c[1] - h / 2, c[2] + r[2])
    p2 = (c[0] + r[0], c[1] + h / 2, c[2] + r[2])
    p3 = (c[0] - r[0], c[1] + h / 2, c[2] - r[2])
    mb.quad(p0, p1, p2, p3, mat, False, None, [(0, 0), (1, 0), (1, 1), (0, 1)])


def add_sun_glow(mb, cx, cy, cz, size, mat='sun_glow'):
    """Camera-facing (toward south/west-ish) soft glow billboard; place east or northeast."""
    uv_plane(mb, (cx, cy, cz), (0, 0, 1), (0, 1, 0), size, size, mat)
    uv_plane(mb, (cx, cy, cz), (0, 0, 1), (0, 1, 0), size, size, mat, uvs=((1, 0), (0, 0), (0, 1), (1, 1)))


# ------------------------------------------------------------------ scene utils
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    return sc


def new_coll(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


def setup_world_sun(sun_az=215.0, sun_el=28.0, sun_energy=3.4, exposure=-0.55, altitude=1500.0):
    sc = bpy.context.scene
    world = bpy.data.worlds.new('World_Summit')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation = math.radians(sun_el)
    sky.sun_rotation = math.radians(sun_az)
    sky.sun_disc = False
    sky.altitude = altitude
    sky.air_density = 1.0
    sky.aerosol_density = 1.6
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.30
    sd = bpy.data.lights.new('Sun', type='SUN')
    sd.energy = sun_energy
    sd.angle = math.radians(1.5)
    sd.color = (1.0, 0.915, 0.79)
    so = bpy.data.objects.new('Sun', sd)
    sc.collection.objects.link(so)
    ld = Vector((0.42, 0.55, -0.72)).normalized()
    so.rotation_euler = ld.to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    sc.view_settings.exposure = exposure
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.eevee.taa_render_samples = 20
    try:
        sc.eevee.use_raytracing = True
    except Exception:
        pass
    return sc


def set_camera(cam_def):
    sc = bpy.context.scene
    cd = bpy.data.cameras.new('Cam_' + cam_def['id'])
    cd.sensor_fit = 'VERTICAL'
    cd.sensor_height = 36.0
    cd.lens = 18.0 / math.tan(math.radians(cam_def['fov']) / 2)
    cd.clip_start = 0.1
    cd.clip_end = 5000.0
    co = bpy.data.objects.new('Cam_' + cam_def['id'], cd)
    sc.collection.objects.link(co)
    p = cam_def['position']; t = cam_def['target']
    co.location = (p[0], -p[2], p[1])
    tv = Vector((t[0], -t[2], t[1]))
    co.rotation_euler = (tv - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    return co


def render_cameras(cams, outdir, width=1152, height=648, only=None):
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.resolution_x = width
    sc.render.resolution_y = height
    sc.render.resolution_percentage = 100
    prev = sc.camera
    for cd in cams:
        if only is not None and cd['id'] not in only:
            continue
        co = set_camera(cd)
        sc.camera = co
        sc.render.filepath = os.path.join(outdir, cd['id'] + '.png')
        bpy.ops.render.render(write_still=True)
        print('[render]', cd['id'], '->', sc.render.filepath)
    if prev is not None:
        sc.camera = prev


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True,
                              export_cameras=False, export_lights=False)
    print('[export]', path, os.path.getsize(path))


def glb_stats(path):
    b = open(path, 'rb').read()
    jl = int.from_bytes(b[12:16], 'little')
    j = json.loads(b[20:20 + jl].decode('utf-8'))
    tris = 0
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            if p.get('attributes', {}).get('POSITION') is None:
                continue
            if 'indices' in p:
                tris += j['accessors'][p['indices']]['count'] // 3
            else:
                tris += j['accessors'][p['attributes']['POSITION']]['count'] // 3
    mats = j.get('materials', [])
    st = {
        'bytes': len(b),
        'triangles': tris,
        'vertices': sum(j['accessors'][p['attributes']['POSITION']]['count'] for m in j.get('meshes', []) for p in m.get('primitives', []) if 'POSITION' in p.get('attributes', {})),
        'objects': len([n for n in j.get('nodes', []) if 'mesh' in n]),
        'materials': len(mats),
        'primitives': sum(len(m.get('primitives', [])) for m in j.get('meshes', [])),
        'baseColorTex': sum(1 for m in mats if m.get('pbrMetallicRoughness', {}).get('baseColorTexture')),
        'normalTex': sum(1 for m in mats if m.get('normalTexture')),
        'images': len(j.get('images', [])),
        'externalImages': sum(1 for im in j.get('images', []) if im.get('uri')),
        'alphaMASK': sum(1 for m in mats if m.get('alphaMode') == 'MASK'),
        'alphaBLEND': sum(1 for m in mats if m.get('alphaMode') == 'BLEND'),
    }
    import hashlib
    st['sha256'] = hashlib.sha256(b).hexdigest()
    xs = []; ys = []; zs = []
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            a = j['accessors'][p['attributes']['POSITION']]
            if 'min' in a:
                xs.append(a['min'][0]); ys.append(a['min'][1]); zs.append(a['min'][2])
                xs.append(a['max'][0]); ys.append(a['max'][1]); zs.append(a['max'][2])
    st['bbox'] = {'min': [round(min(xs), 2), round(min(ys), 2), round(min(zs), 2)],
                  'max': [round(max(xs), 2), round(max(ys), 2), round(max(zs), 2)]}
    return st


def finish(site_id, cams, outdir=None, render_only=None):
    """Save blend, export GLB, render cameras, write metrics json."""
    sc = bpy.context.scene
    os.makedirs(RENDER_DIR, exist_ok=True)
    blend = os.path.join(HERE, 'scene_%s.blend' % site_id)
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    glb = os.path.join(GLB_DIR, site_id + '.glb')
    export_glb(glb)
    # render after export (cameras are excluded from glb anyway)
    render_cameras(cams, outdir or os.path.join(RENDER_DIR, site_id), only=render_only)
    st = glb_stats(glb)
    with open(os.path.join(HERE, 'metrics_%s.json' % site_id), 'w', encoding='utf-8') as f:
        json.dump({'id': site_id, 'stats': st, 'cameras': [{'id': c['id'], 'name': c['name'], 'position': c['position'], 'target': c['target'], 'fov': c['fov']} for c in cams]}, f, ensure_ascii=False, indent=2)
    print('[stats]', site_id, json.dumps({k: st[k] for k in ('bytes', 'triangles', 'vertices', 'materials', 'baseColorTex', 'normalTex', 'images', 'externalImages')}))
    return st