"""26 stop models for the Hongmen route sandbox (procedural, low-poly, world units)."""
import math, random
import bpy
import geo
from geo import box, boxc, cyl, cone, sphere, rock, hip, gable, roof, bar, rod, arch_wall, quad

FONTS = {
    'xing': 'C:/Windows/Fonts/STXINGKA.TTF',
    'li': 'C:/Windows/Fonts/STLITI.TTF',
    'kai': 'C:/Windows/Fonts/simkai.ttf',
    'song': 'C:/Windows/Fonts/STSONG.TTF',
}
_font_cache = {}
_text_cache = {}


def _text_geo(body, fontkey, res=1):
    key = (body, fontkey, res)
    if key in _text_cache: return _text_cache[key]
    if fontkey not in _font_cache:
        _font_cache[fontkey] = bpy.data.fonts.load(FONTS[fontkey])
    font = _font_cache[fontkey]
    cu = bpy.data.curves.new('_ba_text', 'FONT')
    cu.body = body; cu.font = font; cu.size = 1.0; cu.resolution_u = res; cu.extrude = 0.0
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    ob = bpy.data.objects.new('_ba_text', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    vs = [(v.co.x, v.co.y, v.co.z) for v in me.vertices]
    fs = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    xs = [v[0] for v in vs]; ys = [v[1] for v in vs]
    cx = (min(xs) + max(xs)) / 2.0; cy = (min(ys) + max(ys)) / 2.0
    if not xs or not ys:
        _text_cache[key] = ([], [], (1.0, 1.0)); return _text_cache[key]
    hgt = max(ys) - min(ys)
    _text_cache[key] = (vs, fs, (max(xs) - min(xs), hgt, cx, cy))
    return _text_cache[key]


def add_text(A, mat, body, cx, cy, cz, h, font='kai', plane='south', yaw=0.0, res=1, basis=None):
    vs, fs, (w0, h0, mx, my) = _text_geo(body, font, res)
    if not vs: return
    s = h / max(h0, 1e-6)
    if basis is not None:
        U, V, N = basis
    out = []
    ca = math.cos(math.radians(yaw)); sa = math.sin(math.radians(yaw))
    for (x, y, z) in vs:
        u = (x - mx) * s; v = (y - my) * s; w = z * s
        if basis is not None:
            out.append((cx + U[0]*u + V[0]*v + N[0]*w, cy + U[1]*u + V[1]*v + N[1]*w, cz + U[2]*u + V[2]*v + N[2]*w))
        elif plane == 'south':
            wx = u*ca + w*sa; wz = -u*sa + w*ca
            out.append((cx + wx, cy + v, cz + wz))
        else:  # flat on ground, reads from the south
            wx = u; wy = w; wz = -v
            out.append((cx + wx*ca + wz*sa, cy + wy, cz - wx*sa + wz*ca))
    A.add(mat, out, [tuple(f) for f in fs])


def plaque(A, text, cx, cy, cz, h=0.13, mat='gold', font='xing', w=None, bg=True):
    bw = w or (h * (len(text) * 1.05 + 0.5))
    if bg:
        box(A, 'ink', cx, cy - h*0.72, cz - 0.012, bw, h*1.44, 0.03)
        box(A, 'gold_deep', cx, cy + h*0.68, cz - 0.005, bw + 0.03, 0.018, 0.035)
        box(A, 'gold_deep', cx, cy - h*0.73, cz - 0.005, bw + 0.03, 0.018, 0.035)
    add_text(A, mat, text, cx, cy, cz + 0.008, h, font=font)


def lantern(A, cx, cy, cz, r=0.05):
    sphere(A, 'lantern', cx, cy, cz, r, r*1.15, r, seg=6, rings=3)
    box(A, 'gold', cx, cy + r*1.05, cz, r*0.9, 0.025, r*0.9)
    box(A, 'gold', cx, cy - r*1.25, cz, r*0.6, 0.03, r*0.6)


def flag(A, cx, y0, cz, h=0.8, mat='flag_red'):
    cyl(A, 'wood_dark', cx, y0, cz, 0.016, h, sides=5)
    box(A, 'gold', cx, y0 + h - 0.03, cz, 0.05, 0.05, 0.05)
    # pennant: three thin quads streaming east
    for i in range(2):
        box(A, mat, cx + 0.14 + i * 0.18, y0 + h - 0.08 - i * 0.05, cz, 0.18, 0.22 - i*0.03, 0.012)


def pine_cloud(A, cx, y0, cz, h=0.9, seed=0, tone=0, spread=1.0):
    rng = random.Random(seed * 131 + 7)
    mats = ['pine_dark', 'pine_mid', 'pine_light']
    tm = mats[tone % 3]; tm2 = mats[(tone + 1) % 3]
    lean = (rng.random() - 0.5) * 0.12 * h
    cyl(A, 'wood_dark', cx, y0, cz, 0.022 * h + 0.012, h * 0.62, 0.010 * h + 0.008, sides=5)
    levels = 4 if h > 0.95 else 3
    for i in range(levels):
        t = i / max(1, levels - 1)
        yy = y0 + h * (0.40 + 0.48 * t)
        r = (0.32 - 0.13 * t) * h * spread * (0.85 + 0.3 * rng.random())
        ox = lean + (rng.random() - 0.5) * 0.14 * h
        oz = (rng.random() - 0.5) * 0.14 * h
        sphere(A, tm if i % 2 == 0 else tm2, cx + ox, yy, cz + oz, r, r * 0.36, r * (0.82 + 0.3 * rng.random()), seg=7, rings=3, jitter=0.08, seed=seed * 9 + i)
    sphere(A, tm2, cx + lean, y0 + h * 0.95, cz, 0.10 * h, 0.06 * h, 0.10 * h, seg=6, rings=3)


def pine_tall(A, cx, y0, cz, h=1.1, seed=0, tone=1):
    rng = random.Random(seed * 77 + 3)
    tm = ['pine_dark', 'pine_mid', 'pine_light'][tone % 3]
    cyl(A, 'wood_dark', cx, y0, cz, 0.022 * h + 0.008, h * 0.42, 0.012 * h + 0.004, sides=5)
    n = 3
    for i in range(n):
        t = i / (n - 1)
        yy = y0 + h * (0.24 + 0.42 * t)
        r = (0.26 - 0.13 * t) * h * (0.9 + 0.25 * rng.random())
        cyl(A, tm, cx + (rng.random()-0.5)*0.05, yy, cz + (rng.random()-0.5)*0.05, r, h * 0.40, 0.008, sides=7, rot=rng.random()*40)
    cone(A, tm, cx, y0 + h * 0.84, cz, 0.09 * h, h * 0.2, sides=6)


def mix_pine(A, cx, y0, cz, h=1.0, seed=0, tone=0, style=None):
    st = style if style is not None else (seed % 3)
    if st == 0: pine_cloud(A, cx, y0, cz, h, seed, tone)
    else: pine_tall(A, cx, y0, cz, h, seed, tone)


def pavilion(A, cx, y0, cz, w=0.5, d=0.5, h=0.52, roofmat='roof_teal', roofh=0.22, text=None, font='xing', base=True, text_h=0.11):
    if base:
        box(A, 'stone_mid', cx, y0, cz, w + 0.16, 0.08, d + 0.16)
        y0 += 0.08
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl(A, 'vermilion', cx + sx * w * 0.42, y0, cz + sz * d * 0.42, 0.028, h, sides=6)
    box(A, 'wood_dark', cx, y0 + h - 0.035, cz, w * 0.92, 0.05, d * 0.92)
    for sx in (-1, 1):
        box(A, 'wood_dark', cx + sx * w * 0.42, y0 + h - 0.075, cz, 0.045, 0.055, d * 0.92)
    roof(A, roofmat, 'gold', cx, y0 + h, cz, w + 0.12, d + 0.12, roofh, rw=0.06, eave=0.07)
    sphere(A, 'gold', cx, y0 + h + roofh + 0.04, cz, 0.045, 0.07, 0.045, seg=6, rings=3)
    if text:
        add_text(A, 'gold', text, cx, y0 + h - 0.16, cz + d * 0.46 + 0.015, text_h, font=font)
    return y0 + h + roofh


def hall(A, cx, y0, cz, w, d, h, wall='brick_red', roofmat='roof_teal', tiers=1, cols=4, text=None,
         font='xing', roofh=None, plinth=True, door=True, text_h=None, text_y=None):
    if plinth:
        box(A, 'stone_mid', cx, y0, cz, w + 0.14, 0.07, d + 0.14)
        y0 += 0.07
    box(A, wall, cx, y0, cz, w, h, d)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(A, 'vermilion', cx + sx * w / 2, y0, cz + sz * d / 2, 0.055, h, 0.055)
    if door:
        box(A, 'wood_dark', cx, y0, cz + d/2 + 0.006, w * 0.30, h * 0.62, 0.016)
        box(A, 'gold', cx, y0 + h * 0.62, cz + d/2 + 0.012, w * 0.32, 0.018, 0.02)
    if cols and cols > 1:
        for i in range(cols):
            xx = cx - w / 2 + i * (w / (cols - 1))
            cyl(A, 'vermilion', xx, y0, cz + d/2 + 0.045, 0.026, h, sides=6)
    rw = roofh if roofh is not None else max(0.16, min(0.40, w * 0.30))
    top_y = y0 + h
    if tiers >= 2:
        roof(A, roofmat, 'gold', cx, y0 + h, cz, w + 0.06, d + 0.06, 0.16, rw=0.58, eave=0.11)
        uw, ud, uh = w * 0.72, d * 0.64, h * 0.52
        box(A, wall, cx, y0 + h + 0.10, cz, uw, uh, ud)
        for sx in (-1, 1):
            box(A, 'vermilion', cx + sx * uw / 2, y0 + h + 0.10, cz + ud / 2, 0.045, uh, 0.045)
        roof(A, roofmat, 'gold', cx, y0 + h + 0.10 + uh, cz, uw + 0.08, ud + 0.08, rw, eave=0.11)
        top_y = y0 + h + 0.10 + uh + rw
        ty = text_y if text_y is not None else y0 + h * 0.76
    else:
        roof(A, roofmat, 'gold', cx, y0 + h, cz, w, d, rw, eave=0.12)
        top_y = y0 + h + rw
        ty = text_y if text_y is not None else y0 + h * 0.76
    if text:
        th = text_h if text_h is not None else min(0.15, max(0.085, h * 0.32))
        plaque(A, text, cx, ty, cz + d/2 + 0.013, h=th, font=font)
    return top_y


def wall_seg(A, x0, z0, x1, z1, y0, h=0.32, t=0.085, mat='brick_red', cap='roof_grey'):
    dx, dz = x1 - x0, z1 - z0
    L = math.hypot(dx, dz); rot = math.degrees(math.atan2(dz, dx))
    mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    box(A, mat, mx, y0, mz, L, h, t, rot)
    box(A, cap, mx, y0 + h, mz, L + 0.01, 0.045, t + 0.055, rot)
    box(A, 'stone_mid', mx, y0, mz, L + 0.01, 0.08, t + 0.05, rot)


def paifang(A, cx, y0, cz, w=1.5, h=1.3, text='', mat='stone_warm', roofmat='roof_teal', bays=1,
            font='li', text_h=0.17, gold=True):
    """Chinese ceremonial archway. bays=1 (two pillars) or 3 (four pillars)."""
    if bays == 1:
        xs = [-w/2, w/2]
        spans = [(w * 0.92, 0.0)]
    else:
        xs = [-w/2, -w*0.19, w*0.19, w/2]
        spans = [(w * 0.38, 0.0), (w*0.25, -w*0.335), (w*0.25, w*0.335)]
    for x in xs:
        box(A, mat, cx + x, y0, cz, 0.105, h * 0.80, 0.13)
        box(A, 'stone_mid', cx + x, y0, cz, 0.17, 0.13, 0.2)
        box(A, 'stone_dark', cx + x, y0 + 0.13, cz, 0.13, 0.045, 0.165)
        box(A, mat, cx + x, y0 + h * 0.8, cz, 0.115, 0.06, 0.145)
    # main lintels
    box(A, mat, cx, y0 + h * 0.60, cz, w * 0.98, 0.085, 0.11)
    box(A, mat, cx, y0 + h * 0.72, cz, w * 0.94, 0.07, 0.10)
    # bracket blocks
    for x in xs:
        box(A, 'stone_dark', cx + x, y0 + h * 0.66, cz, 0.14, 0.045, 0.135)
    # central plaque
    if text:
        pw = min(w * 0.42, 0.22 * len(text) + 0.16)
        box(A, 'stone_dark', cx, y0 + h * 0.625, cz + 0.062, pw, text_h * 1.55, 0.035)
        add_text(A, 'gold' if gold else 'white', text, cx, y0 + h * 0.625, cz + 0.09, text_h, font=font)
    # roofs
    roof(A, roofmat, 'gold', cx, y0 + h * 0.80, cz, w * 0.94, 0.30, h * 0.16, rw=0.22, eave=0.065)
    if bays == 3:
        for sx in (-1, 1):
            roof(A, roofmat, 'gold', cx + sx * w * 0.335, y0 + h * 0.74, cz, w * 0.28, 0.26, h * 0.11, rw=0.25, eave=0.05)
    return y0 + h * 0.97


# ===================================================================== 26 STOPS

def m_daimiao(A, cx, y0, cz):
    # outer walled sanctuary, 3.0 x 2.2
    zs, zn = 1.02, -1.02
    wall_seg(A, cx-1.48, cz+zs, cx-0.62, cz+zs, y0, 0.33, 0.09)
    wall_seg(A, cx+0.62, cz+zs, cx+1.48, cz+zs, y0, 0.33, 0.09)
    wall_seg(A, cx-1.48, cz+zn, cx+1.48, cz+zn, y0, 0.33, 0.09)
    wall_seg(A, cx-1.48, cz+zs, cx-1.48, cz+zn, y0, 0.33, 0.09)
    wall_seg(A, cx+1.48, cz+zs, cx+1.48, cz+zn, y0, 0.33, 0.09)
    # corner sentry roofs
    for sx in (-1, 1):
        for sz in (-1, 1):
            roof(A, 'roof_teal', 'gold', cx + sx*1.48, y0 + 0.33, cz + sz*1.02, 0.24, 0.24, 0.13, rw=0.1, eave=0.04)
    # south gate tower (城楼)
    arch_wall(A, 'stone_mid', 'gold', cx, y0, cz + zs, 1.16, 0.46, 0.22, 0.40, 0.16)
    box(A, 'brick_red', cx, y0 + 0.46, cz + zs, 0.82, 0.17, 0.30)
    roof(A, 'roof_gold', 'gold', cx, y0 + 0.62, cz + zs, 1.10, 0.50, 0.20, rw=0.42, eave=0.07)
    plaque(A, '岱 庙', cx, y0 + 0.505, cz + zs + 0.16, h=0.13, font='xing')
    # gate side stairs
    box(A, 'stone_light', cx, y0, cz + 1.14, 0.62, 0.05, 0.14)
    # terrace + main hall 天贶殿
    box(A, 'stone_light', cx, y0, cz - 0.18, 1.80, 0.16, 1.16)
    box(A, 'stone_mid', cx, y0 + 0.16, cz - 0.18, 1.62, 0.08, 1.0)
    hall(A, cx, y0 + 0.24, cz - 0.18, 1.30, 0.76, 0.44, wall='brick_red', roofmat='roof_gold', tiers=2, cols=5, text='天贶殿', font='xing', text_h=0.105, plinth=False)
    # side halls
    for sx in (-1, 1):
        hall(A, cx + sx * 1.02, y0, cz - 0.08, 0.40, 0.64, 0.27, wall='brick_red', roofmat='roof_teal', cols=2, plinth=True, door=True, roofh=0.12)
    # incense burner in the court
    cyl(A, 'bronze', cx, y0 + 0.02, cz + 0.52, 0.10, 0.16, 0.13, sides=8)
    for k in range(3):
        a = k * 2.094; cyl(A, 'bronze', cx + 0.08*math.cos(a), y0, cz + 0.52 + 0.08*math.sin(a), 0.016, 0.05, sides=4)
    # steles & cypress
    for sx in (-1, 1):
        box(A, 'stone_mid', cx + sx*0.66, y0, cz + 0.62, 0.16, 0.04, 0.12)
        box(A, 'stone_dark', cx + sx*0.66, y0 + 0.04, cz + 0.62, 0.11, 0.30, 0.05)
        pine_cloud(A, cx + sx*1.18, y0, cz + 0.52, h=0.74, seed=10 + sx, tone=0)
    return 1.1


def m_daizongfang(A, cx, y0, cz):
    paifang(A, cx, y0, cz, w=1.86, h=1.45, text='岱宗坊', bays=3, mat='stone_warm', roofmat='roof_grey', font='li', text_h=0.19)
    for sx in (-1, 1):
        box(A, 'stone_mid', cx + sx*1.02, y0, cz + 0.26, 0.20, 0.22, 0.14)
        sphere(A, 'stone_light', cx + sx*1.02, y0 + 0.32, cz + 0.26, 0.075, 0.08, 0.085, seg=6, rings=4)
    pine_cloud(A, cx - 1.04, y0, cz - 0.28, h=0.72, seed=21, tone=1)
    pine_cloud(A, cx + 1.04, y0, cz - 0.28, h=0.66, seed=22, tone=0)
    return 1.5


def m_guandimiao(A, cx, y0, cz):
    zs, zn = 0.72, -0.68
    wall_seg(A, cx-0.98, cz+zs, cx-0.26, cz+zs, y0, 0.30, 0.075)
    wall_seg(A, cx+0.26, cz+zs, cx+0.98, cz+zs, y0, 0.30, 0.075)
    wall_seg(A, cx-0.98, cz+zn, cx+0.98, cz+zn, y0, 0.30, 0.075)
    wall_seg(A, cx-0.98, cz+zs, cx-0.98, cz+zn, y0, 0.30, 0.075)
    wall_seg(A, cx+0.98, cz+zs, cx+0.98, cz+zn, y0, 0.30, 0.075)
    arch_wall(A, 'brick_red', 'gold', cx, y0, cz + zs, 0.62, 0.46, 0.16, 0.30, 0.14)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.46, cz + zs, 0.70, 0.30, 0.15, rw=0.4, eave=0.05)
    plaque(A, '关帝庙', cx, y0 + 0.36, cz + zs + 0.095, h=0.085, font='xing')
    box(A, 'stone_light', cx, y0, cz - 0.16, 1.16, 0.12, 0.74)
    hall(A, cx, y0 + 0.12, cz - 0.16, 0.82, 0.56, 0.36, wall='brick_red', roofmat='roof_teal', cols=4, text='关帝', font='kai', text_h=0.085, plinth=False)
    cyl(A, 'bronze', cx, y0, cz + 0.42, 0.085, 0.14, 0.11, sides=8)
    for sx in (-1, 1):
        box(A, 'stone_dark', cx + sx*0.66, y0, cz + 0.34, 0.12, 0.26, 0.05)
    pine_cloud(A, cx + 0.78, y0, cz + 0.16, h=0.78, seed=31, tone=0)
    pine_cloud(A, cx - 0.8, y0, cz - 0.25, h=0.84, seed=32, tone=1)
    return 0.9


def m_yitianmen(A, cx, y0, cz):
    # two stone archways of the 一天门 / 孔子登临处 group
    paifang(A, cx - 0.34, y0, cz + 0.26, w=0.98, h=1.17, text='一天门', mat='stone_warm', roofmat='roof_grey', font='kai', text_h=0.155)
    paifang(A, cx + 0.52, y0, cz - 0.34, w=1.04, h=1.24, text='孔子登临处', mat='stone_light', roofmat='roof_grey', font='kai', text_h=0.125)
    # stone lion blocks + inscription stele
    for (dx, dz, hh) in [(-0.88, 0.42, 0.34), (0.02, 0.62, 0.42)]:
        box(A, 'stone_mid', cx + dx, y0, cz + dz, 0.2, 0.06, 0.16)
        box(A, 'stone_dark', cx + dx, y0 + 0.06, cz + dz, 0.13, hh, 0.055)
    pine_cloud(A, cx - 0.95, y0, cz - 0.28, h=0.72, seed=41, tone=0)
    return 1.3


def m_hongmengong(A, cx, y0, cz):
    # the vermilion gate wall with arched '红门'
    zs = 0.64
    arch_wall(A, 'vermilion', 'gold', cx, y0, cz + zs, 1.72, 0.50, 0.24, 0.44, 0.17)
    box(A, 'roof_grey', cx, y0 + 0.50, cz + zs, 1.78, 0.05, 0.30)
    # gate tower
    box(A, 'brick_red', cx, y0 + 0.55, cz + zs, 0.92, 0.20, 0.32)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.75, cz + zs, 1.06, 0.44, 0.20, rw=0.44, eave=0.06)
    plaque(A, '红门', cx, y0 + 0.64, cz + zs + 0.165, h=0.13, font='xing')
    # side walls running back
    for sx in (-1, 1):
        wall_seg(A, cx + sx*0.93, cz + zs, cx + sx*0.93, cz - 0.62, y0, 0.30, 0.08)
    # courtyard + main hall
    box(A, 'stone_light', cx, y0, cz - 0.22, 1.42, 0.10, 0.86)
    hall(A, cx, y0 + 0.10, cz - 0.26, 1.02, 0.56, 0.36, wall='brick_red', roofmat='roof_teal', cols=4, text='红门宫', font='xing', text_h=0.095, plinth=False)
    # two lanterns & cypress
    for sx in (-1, 1):
        lantern(A, cx + sx*0.66, y0 + 0.42, cz + zs + 0.2, 0.055)
        pine_cloud(A, cx + sx*1.0, y0, cz - 0.3, h=0.74, seed=52+sx, tone=0)
    box(A, 'stone_mid', cx, y0, cz + zs + 0.18, 0.72, 0.05, 0.18)
    return 1.25


def m_wanxianlou(A, cx, y0, cz):
    # stone arch base with a two-storey gate pavilion
    arch_wall(A, 'stone_mid', 'gold', cx, y0, cz, 1.24, 0.58, 0.44, 0.56, 0.17)
    box(A, 'stone_light', cx, y0 + 0.58, cz, 1.34, 0.07, 0.54)
    # lower storey
    box(A, 'brick_red', cx, y0 + 0.65, cz, 1.0, 0.28, 0.44)
    for i in range(4):
        cyl(A, 'vermilion', cx - 0.44 + i * 0.293, y0 + 0.65, cz + 0.245, 0.024, 0.28, sides=6)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.93, cz, 1.16, 0.58, 0.15, rw=0.56, eave=0.07)
    # upper storey
    box(A, 'brick_red', cx, y0 + 1.04, cz, 0.78, 0.25, 0.40)
    for i in range(4):
        cyl(A, 'vermilion', cx - 0.34 + i * 0.226, y0 + 1.04, cz + 0.225, 0.022, 0.25, sides=6)
    roof(A, 'roof_teal', 'gold', cx, y0 + 1.29, cz, 1.02, 0.56, 0.26, rw=0.44, eave=0.08)
    plaque(A, '万仙楼', cx, y0 + 1.16, cz + 0.235, h=0.105, font='xing')
    # side stairs
    for sx in (-1, 1):
        for k in range(3):
            box(A, 'stone_light', cx + sx * (0.78 + 0.06*k), y0, cz + 0.34, 0.16, 0.50 - 0.10*k, 0.20)
    pine_cloud(A, cx - 0.88, y0, cz - 0.34, h=0.78, seed=61, tone=1)
    pine_cloud(A, cx + 0.90, y0, cz - 0.26, h=0.72, seed=62, tone=0)
    return 1.6


def m_doumugong(A, cx, y0, cz):
    zs, zn = 0.74, -0.70
    # courtyard walls with gate
    wall_seg(A, cx-0.98, cz+zs, cx-0.32, cz+zs, y0, 0.30, 0.075)
    wall_seg(A, cx+0.32, cz+zs, cx+0.98, cz+zs, y0, 0.30, 0.075)
    wall_seg(A, cx-0.98, cz+zn, cx+0.98, cz+zn, y0, 0.30, 0.075)
    wall_seg(A, cx-0.98, cz+zs, cx-0.98, cz+zn, y0, 0.30, 0.075)
    wall_seg(A, cx+0.98, cz+zs, cx+0.98, cz+zn, y0, 0.30, 0.075)
    arch_wall(A, 'brick_red', 'gold', cx, y0, cz + zs, 0.68, 0.50, 0.17, 0.34, 0.15)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.50, cz + zs, 0.80, 0.34, 0.16, rw=0.4, eave=0.06)
    plaque(A, '斗母宫', cx, y0 + 0.385, cz + zs + 0.10, h=0.085, font='xing')
    box(A, 'stone_light', cx, y0, cz - 0.18, 1.34, 0.12, 0.86)
    hall(A, cx, y0 + 0.12, cz - 0.2, 0.96, 0.56, 0.36, wall='brick_red', roofmat='roof_teal', cols=4, text='斗母宫', font='xing', text_h=0.09, plinth=False)
    # bronze ding censer
    cyl(A, 'bronze', cx, y0 + 0.04, cz + 0.44, 0.10, 0.15, 0.12, sides=8)
    for k in range(3):
        a = k * 2.094; cyl(A, 'bronze', cx + 0.075*math.cos(a), y0, cz + 0.44 + 0.075*math.sin(a), 0.015, 0.05, sides=4)
    for sx in (-1, 1):
        box(A, 'stone_dark', cx + sx*0.60, y0, cz + 0.42, 0.11, 0.25, 0.05)
    pine_cloud(A, cx + 0.84, y0, cz - 0.28, h=0.86, seed=71, tone=0)
    pine_cloud(A, cx - 0.86, y0, cz + 0.34, h=0.70, seed=72, tone=1)
    return 1.0


def m_jingshiyu(A, cx, y0, cz):
    import numpy as np
    # big tilted sutra slab: top rises toward the north
    w, d = 1.62, 1.02; th = 0.30; slope = 0.17
    def ytop(lx, lz): return y0 + th + slope * (-lz) + 0.06 * lx
    pts_b = [(cx - w/2, y0, cz - d/2), (cx - w/2, y0, cz + d/2), (cx + w/2, y0, cz + d/2), (cx + w/2, y0, cz - d/2)]
    pts_t = [(cx - w/2, ytop(-w/2, -d/2), cz - d/2), (cx - w/2, ytop(-w/2, d/2), cz + d/2),
             (cx + w/2, ytop(w/2, d/2), cz + d/2), (cx + w/2, ytop(w/2, -d/2), cz - d/2)]
    vs = pts_b + pts_t
    fs = [(4,5,6,7), (3,2,1,0), (0,1,5,4), (2,3,7,6), (1,2,6,5), (3,0,4,7)]
    A.add('rock', vs, fs)
    # edges rocks
    rock(A, 'rock_dark', cx - 0.86, y0 - 0.05, cz - 0.3, 0.6, 0.5, 0.6, seed=81)
    rock(A, 'rock', cx + 0.88, y0 - 0.05, cz + 0.24, 0.5, 0.42, 0.55, seed=82)
    # gold sutra text rows on the tilted face
    import math as _m
    ux = 1.0; uz = 0.06; uy = 0.06
    nx_ = np.array([-0.06, 1.0, -slope]); nx_ = nx_ / np.linalg.norm(nx_)
    U = np.array([1.0, 0.06, 0.06]); U = U / np.linalg.norm(U)
    V = np.cross(nx_, U); V = V / np.linalg.norm(V)
    center = (cx - 0.03, ytop(-0.03, -0.02) + 0.035, cz - 0.02)
    lines = ['金刚般若波罗蜜经', '如是我闻一时佛在舍卫国', '祇树给孤独园与大比丘众']
    for i, line in enumerate(lines):
        c = (center[0], center[1] + V[1] * (-0.27 + i * 0.24), center[2] + V[2] * (-0.27 + i * 0.24))
        add_text(A, 'gold', line, c[0], c[1], c[2], 0.115, font='kai', basis=(tuple(U), tuple(V), tuple(nx_)), res=1)
    # low stone balustrade in front
    for sx in (-1, 1):
        cyl(A, 'stone_light', cx + sx*0.84, y0, cz + 0.52, 0.022, 0.24, sides=5)
        cyl(A, 'stone_light', cx + sx*0.48, y0, cz + 0.62, 0.022, 0.24, sides=5)
        bar(A, 'stone_light', (cx + sx*0.84, y0 + 0.22, cz + 0.52), (cx + sx*0.48, y0 + 0.22, cz + 0.62), 0.045, 0.04)
    # stream + small pavilion
    quad(A, 'water', [(cx-1.05, y0+0.02, cz+0.72), (cx-1.05, y0+0.02, cz+1.0), (cx+0.95, y0+0.02, cz+1.0), (cx+0.95, y0+0.02, cz+0.72)])
    pavilion(A, cx + 1.05, y0, cz - 0.52, 0.42, 0.42, 0.42, 'roof_teal', 0.18)
    pine_cloud(A, cx - 1.05, y0, cz - 0.38, h=0.8, seed=83, tone=1)
    return 0.9


def m_hutian(A, cx, y0, cz):
    arch_wall(A, 'stone_mid', 'gold', cx, y0, cz, 1.26, 0.66, 0.44, 0.62, 0.14)
    box(A, 'stone_light', cx, y0 + 0.66, cz, 1.34, 0.07, 0.52)
    # lower pavilion
    box(A, 'brick_red', cx, y0 + 0.73, cz, 0.94, 0.24, 0.40)
    for i in range(4):
        cyl(A, 'vermilion', cx - 0.41 + i*0.273, y0 + 0.73, cz + 0.22, 0.022, 0.24, sides=6)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.97, cz, 1.10, 0.54, 0.15, rw=0.56, eave=0.07)
    box(A, 'brick_red', cx, y0 + 1.08, cz, 0.70, 0.22, 0.36)
    roof(A, 'roof_teal', 'gold', cx, y0 + 1.30, cz, 0.96, 0.52, 0.25, rw=0.44, eave=0.08)
    plaque(A, '壶天阁', cx, y0 + 1.19, cz + 0.20, h=0.095, font='xing')
    for sx in (-1, 1):
        for k in range(2):
            box(A, 'stone_light', cx + sx*(0.78 + 0.07*k), y0, cz + 0.3, 0.16, 0.46 - 0.14*k, 0.2)
    pine_cloud(A, cx - 0.82, y0, cz - 0.3, h=0.8, seed=91, tone=0)
    pine_cloud(A, cx + 0.86, y0, cz - 0.28, h=0.74, seed=92, tone=1)
    return 1.65


def m_huimaling(A, cx, y0, cz):
    paifang(A, cx, y0, cz + 0.05, w=1.2, h=1.16, text='回马岭', mat='stone_warm', roofmat='roof_grey', font='li', text_h=0.165)
    for sx in (-1, 1):
        wall_seg(A, cx + sx*0.72, cz + 0.18, cx + sx*0.9, cz - 0.36, y0, 0.28, 0.075)
        box(A, 'stone_mid', cx + sx*0.68, y0, cz + 0.42, 0.2, 0.06, 0.16)
        box(A, 'stone_dark', cx + sx*0.68, y0 + 0.06, cz + 0.42, 0.12, 0.30, 0.05)
    pine_cloud(A, cx - 0.9, y0, cz - 0.34, h=0.76, seed=101, tone=0)
    pine_cloud(A, cx + 0.92, y0, cz - 0.36, h=0.82, seed=102, tone=1)
    flag(A, cx + 0.78, y0, cz + 0.36, 0.76)
    return 1.2


def m_zhongtianmen(A, cx, y0, cz):
    # stone archway at the front of the saddle plaza
    paifang(A, cx - 0.22, y0, cz + 0.58, w=1.78, h=1.34, text='中天门', bays=3, mat='stone_warm', roofmat='roof_grey', font='li', text_h=0.175)
    # station house
    hall(A, cx - 0.72, y0, cz - 0.52, 0.86, 0.52, 0.36, wall='white', roofmat='roof_teal', cols=3, text='索道', font='kai', text_h=0.08, roofh=0.17)
    # pavilion + stele
    pavilion(A, cx + 0.64, y0, cz - 0.42, 0.46, 0.46, 0.46, 'roof_teal', 0.2)
    for (dx, dz) in [(-0.34, 0.12), (0.38, 0.12)]:
        box(A, 'stone_mid', cx + dx, y0, cz + dz, 0.16, 0.05, 0.14)
        box(A, 'stone_dark', cx + dx, y0 + 0.05, cz + dz, 0.10, 0.27, 0.05)
    # cable car: pylon + cable + cabin
    px, pz = cx + 1.16, cz - 0.72
    hh = 1.5
    box(A, 'stone_dark', px, y0, pz, 0.1, 0.18, 0.1)
    for sx in (-1, 1):
        rod(A, 'metal_dark', (px + sx*0.1, y0+0.15, pz), (px + sx*0.02, y0+hh, pz), 0.016, 4)
    box(A, 'metal_dark', px, y0 + hh, pz, 0.32, 0.045, 0.08)
    p0 = (px, y0 + hh, pz); p1 = (px - 2.4, y0 + hh + 1.75, pz - 2.1)
    rod(A, 'metal_dark', p0, p1, 0.011, 4)
    # cable cabin hanging at 40%
    qx = p0[0] + (p1[0]-p0[0])*0.42; qy = p0[1] + (p1[1]-p0[1])*0.42 - 0.18; qz = p0[2] + (p1[2]-p0[2])*0.42
    rod(A, 'metal_dark', (qx, qy+0.18, qz), (qx, qy+0.02, qz), 0.01, 4)
    box(A, 'roof_teal', qx, qy - 0.02, qz, 0.22, 0.14, 0.16)
    box(A, 'gold', qx, qy - 0.01, qz + 0.085, 0.14, 0.08, 0.012)
    pine_cloud(A, cx + 0.98, y0, cz + 0.6, h=0.72, seed=112, tone=0)
    pine_cloud(A, cx - 1.06, y0, cz - 0.2, h=0.84, seed=113, tone=1)
    flag(A, cx + 1.0, y0, cz + 0.2, 0.8)
    return 1.6


def m_kuaihuosanli(A, cx, y0, cz):
    # flat gentle terrace: pavilion, tea shed, stele
    pavilion(A, cx + 0.62, y0, cz - 0.28, 0.46, 0.46, 0.48, 'roof_teal', 0.2)
    hall(A, cx - 0.68, y0, cz - 0.38, 0.74, 0.46, 0.30, wall='white', roofmat='roof_teal', cols=3, roofh=0.15)
    box(A, 'stone_mid', cx - 0.02, y0, cz + 0.26, 0.20, 0.06, 0.16)
    box(A, 'stone_dark', cx - 0.02, y0 + 0.06, cz + 0.26, 0.16, 0.42, 0.055)
    add_text(A, 'gold', '快活三里', cx - 0.02, y0 + 0.25, cz + 0.295, 0.07, font='kai')
    # low stone bench + pines
    box(A, 'stone_light', cx + 0.28, y0 + 0.10, cz + 0.42, 0.46, 0.06, 0.14)
    pine_cloud(A, cx + 1.0, y0, cz - 0.42, h=0.86, seed=121, tone=0)
    pine_cloud(A, cx - 1.04, y0, cz + 0.2, h=0.78, seed=122, tone=1)
    # flat flagstone paving strip
    for i in range(5):
        box(A, 'stone_light', cx - 0.9 + i*0.36, y0 + 0.02, cz + 0.32, 0.30, 0.04, 0.3)
    return 0.85


def m_yunbuqiao(A, cx, y0, cz):
    # the bridge itself is added along the path in build.py; this adds the bridge pavilion, stele, cliffs
    pavilion(A, cx + 0.92, y0, cz + 0.62, 0.46, 0.46, 0.46, 'roof_teal', 0.2, text='云步桥', text_h=0.075)
    box(A, 'stone_mid', cx + 0.56, y0, cz + 0.88, 0.18, 0.05, 0.14)
    box(A, 'stone_dark', cx + 0.56, y0 + 0.05, cz + 0.88, 0.11, 0.34, 0.05)
    rock(A, 'rock_dark', cx - 0.96, y0 - 0.15, cz + 0.46, 0.62, 0.6, 0.62, seed=131)
    rock(A, 'rock', cx + 1.1, y0 - 0.2, cz - 0.4, 0.62, 0.72, 0.64, seed=132)
    pine_cloud(A, cx - 0.98, y0 + 0.18, cz - 0.42, h=0.82, seed=133, tone=1)
    pine_cloud(A, cx + 0.96, y0, cz - 0.52, h=0.78, seed=134, tone=0)
    return 0.8


def m_wudafusong(A, cx, y0, cz):
    # orange-red inscribed boulder, five ancient pines, pine pavilion
    rock(A, 'rock', cx - 0.68, y0, cz + 0.48, 0.86, 0.84, 0.6, seed=141)
    add_text(A, 'seal_red', '五大夫松', cx - 0.68, y0 + 0.49, cz + 0.62, 0.135, font='li', res=1)
    # small pine pavilion
    pavilion(A, cx + 0.62, y0, cz - 0.32, 0.44, 0.44, 0.44, 'roof_teal', 0.18)
    # 5 pines
    pines = [(-0.86, -0.3, 1.15), (-0.28, -0.52, 1.28), (0.28, -0.58, 1.1), (0.96, -0.1, 0.98), (0.02, 0.14, 0.82)]
    for i, (dx, dz, hh) in enumerate(pines):
        pine_cloud(A, cx + dx, y0, cz + dz, h=hh, seed=142 + i, tone=i % 3)
    box(A, 'stone_mid', cx + 0.62, y0, cz + 0.52, 0.2, 0.06, 0.16)
    box(A, 'stone_dark', cx + 0.62, y0 + 0.06, cz + 0.52, 0.11, 0.3, 0.05)
    return 1.3


def m_wangrensong(A, cx, y0, cz):
    # iconic leaning pine: trunk arcs east, long branch reaches out; rock base, railing, name stone
    rock(A, 'rock', cx - 0.14, y0 - 0.02, cz - 0.12, 0.86, 0.44, 0.72, seed=151)
    # trunk: three leaning segments
    p = [(cx - 0.2, y0 + 0.18, cz - 0.12), (cx + 0.04, y0 + 0.62, cz - 0.08), (cx + 0.28, y0 + 0.98, cz - 0.02), (cx + 0.42, y0 + 1.22, cz + 0.02)]
    for i in range(len(p) - 1):
        rod(A, 'wood_dark', p[i], p[i+1], 0.068 - i*0.012, 6)
    # long beckoning branch
    b = [(cx + 0.32, y0 + 1.02, cz + 0.0), (cx + 0.78, y0 + 1.06, cz + 0.06), (cx + 1.10, y0 + 0.94, cz + 0.12)]
    rod(A, 'wood_dark', b[0], b[1], 0.042, 5)
    rod(A, 'wood_dark', b[1], b[2], 0.028, 5)
    # cloud pads
    pads = [(0.18, 1.36, 0.0, 0.30, 0.11), (0.6, 1.28, 0.02, 0.37, 0.12), (0.96, 1.12, 0.08, 0.34, 0.11), (1.14, 0.98, 0.12, 0.25, 0.09), (0.42, 1.08, 0.32, 0.25, 0.09), (-0.08, 1.16, 0.16, 0.23, 0.08)]
    for i, (dx, dy, dz, r, ry) in enumerate(pads):
        sphere(A, 'pine_dark' if i % 2 == 0 else 'pine_mid', cx + dx, y0 + dy, cz + dz, r, ry, r, seg=8, rings=3, jitter=0.12, seed=152 + i)
    # railing arc in front
    for i in range(4):
        xx = cx - 0.62 + i * 0.34
        cyl(A, 'stone_light', xx, y0, cz + 0.64, 0.022, 0.24, sides=5)
        if i < 3: bar(A, 'stone_light', (xx, y0 + 0.22, cz + 0.64), (xx + 0.34, y0 + 0.22, cz + 0.64), 0.045, 0.04)
    # name stone
    box(A, 'stone_mid', cx + 0.68, y0, cz + 0.56, 0.18, 0.06, 0.16)
    box(A, 'stone_dark', cx + 0.68, y0 + 0.06, cz + 0.56, 0.12, 0.36, 0.055)
    add_text(A, 'seal_red', '望人松', cx + 0.68, y0 + 0.25, cz + 0.592, 0.075, font='xing')
    return 1.5


def m_chaoyangdong(A, cx, y0, cz):
    # cliff block behind, dark cave mouth, small shrine against the rock
    rock(A, 'rock_dark', cx - 0.18, y0 - 0.1, cz - 0.68, 1.75, 1.5, 0.88, seed=161, seg=8, rings=5)
    rock(A, 'rock', cx - 0.82, y0 - 0.1, cz - 0.42, 0.7, 1.0, 0.6, seed=162)
    # cave mouth (dark arch) on the cliff front
    arch_wall(A, 'rock_dark', 'gold', cx - 0.28, y0 + 0.04, cz - 0.20, 0.66, 0.62, 0.14, 0.38, 0.16)
    box(A, 'ink', cx - 0.28, y0 + 0.04, cz - 0.26, 0.36, 0.4, 0.02)
    # shrine lean-to in front-right
    hall(A, cx + 0.46, y0, cz + 0.02, 0.62, 0.42, 0.34, wall='brick_red', roofmat='roof_teal', cols=3, text='朝阳洞', font='xing', text_h=0.075, roofh=0.15)
    # stone steps + railing
    for k in range(3):
        box(A, 'stone_light', cx + 0.38, y0, cz + 0.42 + k*0.1, 0.6, 0.32 - 0.08*k, 0.12)
    for sx in (-1, 1):
        cyl(A, 'stone_light', cx + 0.46 + sx*0.34, y0 + 0.3, cz + 0.44, 0.02, 0.22, sides=5)
    pine_cloud(A, cx - 0.72, y0 + 0.95, cz - 0.55, h=0.62, seed=163, tone=0)
    pine_cloud(A, cx - 0.12, y0 + 1.26, cz - 0.72, h=0.56, seed=164, tone=1)
    return 1.4


def m_duisongshan(A, cx, y0, cz):
    # two facing cliffs with pines, a saddle pavilion and name stone
    rock(A, 'rock_dark', cx - 0.94, y0 - 0.05, cz - 0.28, 0.82, 1.2, 0.78, seed=171, seg=8, rings=5)
    rock(A, 'rock_dark', cx + 0.94, y0 - 0.05, cz - 0.24, 0.82, 1.1, 0.78, seed=172, seg=8, rings=5)
    pavilion(A, cx, y0, cz + 0.22, 0.46, 0.46, 0.46, 'roof_teal', 0.2, text='对松山', text_h=0.08)
    for i, (dx, dz, hh, tt) in enumerate([(-1.0, -0.5, 1.3, 0), (-0.72, -0.18, 1.16, 1), (0.94, -0.55, 1.34, 0), (1.14, -0.2, 1.12, 2), (-0.98, 0.24, 0.9, 1), (1.0, 0.22, 0.94, 0), (0.1, -0.68, 1.22, 0), (-0.42, -0.6, 1.0, 2)]):
        pine_cloud(A, cx + dx, y0 + (0.35 if abs(dx) > 0.85 else 0.0), cz + dz, h=hh, seed=173 + i, tone=tt)
    box(A, 'stone_mid', cx - 0.6, y0, cz + 0.5, 0.18, 0.06, 0.16)
    box(A, 'stone_dark', cx - 0.6, y0 + 0.06, cz + 0.5, 0.12, 0.32, 0.055)
    add_text(A, 'seal_red', '对松山', cx - 0.6, y0 + 0.235, cz + 0.532, 0.07, font='xing')
    return 1.5


def m_shibapan(A, cx, y0, cz):
    # the stair is the hero (built along the path); add inscription rock, flanking cliffs, pines
    rock(A, 'rock', cx + 0.78, y0 - 0.05, cz + 0.34, 0.8, 0.95, 0.62, seed=181)
    add_text(A, 'seal_red', '十八盘', cx + 0.78, y0 + 0.44, cz + 0.56, 0.15, font='xing')
    rock(A, 'rock_dark', cx - 0.86, y0 - 0.32, cz + 0.12, 0.86, 1.35, 0.82, seed=182, seg=8, rings=5)
    rock(A, 'rock_dark', cx + 1.04, y0 - 0.38, cz - 0.66, 0.86, 1.2, 0.8, seed=183, seg=8, rings=5)
    rock(A, 'rock', cx - 0.5, y0 + 0.02, cz - 0.74, 0.7, 0.56, 0.6, seed=184)
    for i, (dx, dz, hh, tt) in enumerate([(-1.0, -0.34, 1.22, 0), (1.16, 0.1, 1.18, 1), (-0.66, 0.62, 0.86, 2), (1.02, -0.92, 1.1, 0)]):
        pine_cloud(A, cx + dx, y0 + (0.4 if i < 2 else 0), cz + dz, h=hh, seed=185 + i, tone=tt)
    box(A, 'stone_mid', cx - 0.58, y0, cz + 0.62, 0.2, 0.06, 0.16)
    box(A, 'stone_dark', cx - 0.58, y0 + 0.06, cz + 0.62, 0.12, 0.32, 0.055)
    add_text(A, 'gold', '天梯', cx - 0.58, y0 + 0.24, cz + 0.65, 0.075, font='kai')
    return 1.3


def m_shengxianfang(A, cx, y0, cz):
    paifang(A, cx, y0, cz, w=1.34, h=1.32, text='升仙坊', mat='stone_light', roofmat='roof_grey', font='kai', text_h=0.185)
    for sx in (-1, 1):
        box(A, 'stone_mid', cx + sx*0.76, y0, cz + 0.12, 0.22, 0.08, 0.18)
        sphere(A, 'stone_light', cx + sx*0.76, y0 + 0.19, cz + 0.12, 0.08, 0.085, 0.09, seg=6, rings=4)
        # short balustrade wing
        for k in range(2):
            cyl(A, 'stone_light', cx + sx*(0.86 + 0.2*k), y0, cz + 0.2, 0.022, 0.26, sides=5)
        bar(A, 'stone_light', (cx + sx*0.86, y0 + 0.24, cz + 0.2), (cx + sx*1.06, y0 + 0.24, cz + 0.2), 0.05, 0.04)
    rock(A, 'rock_dark', cx - 0.98, y0 - 0.1, cz - 0.42, 0.62, 0.9, 0.56, seed=191)
    rock(A, 'rock', cx + 0.98, y0 - 0.1, cz - 0.42, 0.6, 0.78, 0.56, seed=192)
    pine_cloud(A, cx - 0.94, y0 + 0.34, cz - 0.5, h=0.8, seed=193, tone=0)
    pine_cloud(A, cx + 0.94, y0 + 0.24, cz - 0.5, h=0.7, seed=194, tone=1)
    return 1.45


def m_nantianmen(A, cx, y0, cz):
    # grand gate tower on the saddle: stone arch base, twin-eave tower, red side walls
    arch_wall(A, 'stone_mid', 'gold', cx, y0, cz, 1.92, 0.76, 0.52, 0.78, 0.26)
    box(A, 'stone_light', cx, y0 + 0.76, cz, 2.04, 0.08, 0.62)
    # lower storey with columns
    box(A, 'brick_red', cx, y0 + 0.84, cz, 1.46, 0.34, 0.52)
    for i in range(5):
        cyl(A, 'vermilion', cx - 0.66 + i*0.33, y0 + 0.84, cz + 0.285, 0.032, 0.34, sides=6)
    roof(A, 'roof_teal', 'gold', cx, y0 + 1.18, cz, 1.74, 0.74, 0.18, rw=0.56, eave=0.09)
    # upper storey
    box(A, 'brick_red', cx, y0 + 1.34, cz, 1.08, 0.30, 0.46)
    for i in range(5):
        cyl(A, 'vermilion', cx - 0.48 + i*0.24, y0 + 1.34, cz + 0.255, 0.026, 0.30, sides=6)
    roof(A, 'roof_teal', 'gold', cx, y0 + 1.64, cz, 1.48, 0.70, 0.30, rw=0.42, eave=0.1)
    plaque(A, '南天门', cx, y0 + 1.5, cz + 0.245, h=0.125, font='xing')
    # red rampart wings
    for sx in (-1, 1):
        wall_seg(A, cx + sx*1.04, cz + 0.12, cx + sx*1.36, cz - 0.16, y0, 0.52, 0.16)
        box(A, 'roof_grey', cx + sx*1.2, y0 + 0.52, cz - 0.02, 0.42, 0.06, 0.26, 30*sx)
        lantern(A, cx + sx*0.96, y0 + 0.52, cz + 0.32, 0.055)
        flag(A, cx + sx*1.34, y0 + 0.1, cz - 0.1, 0.72)
    # front steps / landing
    for k in range(2):
        box(A, 'stone_light', cx, y0, cz + 0.48 + k*0.12, 1.2, 0.07 - k*0.02, 0.18)
    return 2.15


def m_tianjie(A, cx, y0, cz):
    # street with shop houses on both sides, lanterns, banners and an entrance arch
    for i in range(4):
        x = cx - 0.99 + i * 0.62
        hh = 0.30 + (i % 2) * 0.05
        hall(A, x, y0, cz - 0.52, 0.54, 0.46, hh, wall=('brick_red' if i % 2 else 'white'), roofmat=('roof_teal' if i % 2 else 'roof_grey'), cols=2, roofh=0.15, plinth=True, door=True, text=('天街' if i == 1 else None), text_h=0.085)
        lantern(A, x - 0.17, y0 + hh + 0.02, cz - 0.27, 0.045)
        lantern(A, x + 0.17, y0 + hh + 0.02, cz - 0.27, 0.045)
    for i in range(3):
        x = cx - 0.68 + i * 0.68
        hh = 0.26 + (i % 2) * 0.04
        hall(A, x, y0, cz + 0.56, 0.52, 0.40, hh, wall=('white' if i % 2 else 'brick_red'), roofmat=('roof_grey' if i % 2 else 'roof_teal'), cols=2, roofh=0.14)
        lantern(A, x, y0 + hh + 0.02, cz + 0.34, 0.045)
    # street paving
    for i in range(9):
        box(A, 'stone_light', cx - 1.2 + i*0.3, y0 + 0.015, cz, 0.26, 0.035, 0.5)
    # banners and potted pines
    for sx in (-1, 1):
        cyl(A, 'wood_dark', cx + sx*1.34, y0, cz + 0.1, 0.018, 0.8, sides=5)
        box(A, 'flag_gold', cx + sx*1.34 + 0.08, y0 + 0.48, cz + 0.1, 0.14, 0.32, 0.012)
    pine_cloud(A, cx + 1.36, y0, cz - 0.5, h=0.68, seed=211, tone=0)
    return 0.85


def m_bixiaci(A, cx, y0, cz):
    # grand summit temple: gate, walled court, double-eave gold hall, side halls, censer, lanterns
    zs, zn = 0.98, -0.94
    wall_seg(A, cx-1.52, cz+zs, cx-0.58, cz+zs, y0, 0.42, 0.09)
    wall_seg(A, cx+0.58, cz+zs, cx+1.52, cz+zs, y0, 0.42, 0.09)
    wall_seg(A, cx-1.52, cz+zn, cx+1.52, cz+zn, y0, 0.42, 0.09)
    wall_seg(A, cx-1.52, cz+zs, cx-1.52, cz+zn, y0, 0.42, 0.09)
    wall_seg(A, cx+1.52, cz+zs, cx+1.52, cz+zn, y0, 0.42, 0.09)
    arch_wall(A, 'brick_red', 'gold', cx, y0, cz + zs, 1.14, 0.56, 0.22, 0.48, 0.2)
    box(A, 'brick_red', cx, y0 + 0.56, cz + zs, 0.9, 0.16, 0.30)
    roof(A, 'roof_gold', 'gold', cx, y0 + 0.72, cz + zs, 1.08, 0.48, 0.2, rw=0.42, eave=0.07)
    plaque(A, '碧霞祠', cx, y0 + 0.61, cz + zs + 0.16, h=0.11, font='xing')
    # courtyard floor + grand terrace
    box(A, 'stone_light', cx, y0, cz - 0.1, 2.5, 0.08, 1.5)
    box(A, 'stone_mid', cx, y0 + 0.08, cz - 0.34, 2.05, 0.10, 0.98)
    hall(A, cx, y0 + 0.18, cz - 0.36, 1.52, 0.78, 0.46, wall='brick_red', roofmat='roof_gold', tiers=2, cols=5, text='碧霞元君', font='xing', text_h=0.105, plinth=False)
    for sx in (-1, 1):
        hall(A, cx + sx*1.16, y0 + 0.08, cz - 0.14, 0.44, 0.70, 0.26, wall='brick_red', roofmat='roof_teal', cols=2, roofh=0.13, plinth=False)
    # censer
    cyl(A, 'bronze', cx, y0 + 0.22, cz + 0.42, 0.12, 0.17, 0.14, sides=8)
    for k in range(3):
        a = k * 2.094; cyl(A, 'bronze', cx + 0.09*math.cos(a), y0 + 0.1, cz + 0.42 + 0.09*math.sin(a), 0.018, 0.06, sides=4)
    for sx in (-1, 1):
        lantern(A, cx + sx*0.62, y0 + 0.48, cz + zs + 0.14, 0.06)
        pine_cloud(A, cx + sx*1.3, y0, cz + 0.62, h=0.76, seed=222 + sx, tone=1)
        flag(A, cx + sx*1.5, y0, cz - 0.2, 0.76)
    return 1.15


def m_tangmoya(A, cx, y0, cz):
    # the great Tang cliff inscription: a golden cliff wall with 纪泰山铭 in clerical script
    box(A, 'cliff_warm', cx, y0, cz - 0.36, 1.94, 1.22, 0.44)
    box(A, 'cliff_warm', cx - 1.02, y0, cz - 0.3, 0.42, 1.12, 0.42, 14)
    box(A, 'cliff_warm', cx + 1.02, y0, cz - 0.3, 0.42, 1.22, 0.42, -12)
    # rocky crown
    rock(A, 'rock_dark', cx - 0.5, y0 + 1.1, cz - 0.34, 1.0, 0.4, 0.6, seed=231)
    rock(A, 'rock_dark', cx + 0.58, y0 + 1.14, cz - 0.34, 0.9, 0.36, 0.6, seed=232)
    # gilded inscription panel recess
    box(A, 'cliff_warm', cx, y0 + 0.78, cz - 0.125, 1.44, 0.56, 0.03)
    for i, line in enumerate(['纪泰山铭', '唐开元十三年封泰山', '朕闻天以覆焘为德', '地以载物为功']):
        yy = y0 + 1.03 - i * 0.16
        add_text(A, 'gold', line, cx, yy, cz - 0.1, 0.125 if i == 0 else 0.068, font='li', res=1)
    # terrace railing and stele
    for i in range(5):
        cyl(A, 'stone_light', cx - 0.8 + i*0.4, y0, cz + 0.44, 0.022, 0.26, sides=5)
        if i < 4: bar(A, 'stone_light', (cx - 0.8 + i*0.4, y0 + 0.24, cz + 0.44), (cx - 0.4 + i*0.4, y0 + 0.24, cz + 0.44), 0.045, 0.04)
    box(A, 'stone_mid', cx + 0.92, y0, cz + 0.44, 0.18, 0.06, 0.16)
    box(A, 'stone_dark', cx + 0.92, y0 + 0.06, cz + 0.44, 0.11, 0.34, 0.055)
    add_text(A, 'gold', '唐摩崖', cx + 0.92, y0 + 0.25, cz + 0.472, 0.07, font='kai')
    pine_cloud(A, cx - 1.14, y0, cz + 0.32, h=0.8, seed=233, tone=0)
    pine_cloud(A, cx + 1.15, y0, cz + 0.24, h=0.72, seed=234, tone=1)
    return 1.3


def m_wuyueduzun(A, cx, y0, cz):
    # the iconic '五岳独尊' inscription boulder in red characters, on a stone plinth
    box(A, 'stone_mid', cx, y0, cz, 1.36, 0.14, 0.94)
    box(A, 'stone_light', cx, y0 + 0.14, cz, 1.22, 0.07, 0.82)
    rock(A, 'rock', cx - 0.05, y0 + 0.16, cz - 0.08, 1.06, 1.06, 0.68, seed=241, seg=8, rings=5)
    rock(A, 'rock_light', cx + 0.56, y0 + 0.16, cz + 0.08, 0.36, 0.72, 0.36, seed=242)
    # vertical four characters
    for i, ch in enumerate('五岳独尊'):
        add_text(A, 'seal_red', ch, cx - 0.06, y0 + 0.93 - i * 0.185, cz + 0.24, 0.19, font='xing', res=1)
    # side inscription
    add_text(A, 'gold', '昂头天外', cx + 0.58, y0 + 0.62, cz + 0.25, 0.067, font='kai')
    # small rail
    for i in range(4):
        cyl(A, 'stone_light', cx - 0.68 + i*0.42, y0, cz + 0.52, 0.022, 0.24, sides=5)
        if i < 3: bar(A, 'stone_light', (cx - 0.68 + i*0.42, y0 + 0.22, cz + 0.52), (cx - 0.26 + i*0.42, y0 + 0.22, cz + 0.52), 0.045, 0.04)
    pine_cloud(A, cx - 0.92, y0, cz - 0.26, h=0.74, seed=243, tone=0)
    pine_cloud(A, cx + 0.96, y0, cz - 0.30, h=0.66, seed=244, tone=1)
    return 1.15


def m_yuhuangding(A, cx, y0, cz):
    # summit temple with gold roof, summit stone and stone terrace railing
    # terrace rail ring
    for i in range(6):
        xx = cx - 1.1 + i * 0.44
        cyl(A, 'stone_light', xx, y0, cz + 0.9, 0.024, 0.28, sides=5)
        if i < 5: bar(A, 'stone_light', (xx, y0 + 0.25, cz + 0.9), (xx + 0.44, y0 + 0.25, cz + 0.9), 0.05, 0.045)
    for sx in (-1, 1):
        for i in range(3):
            cyl(A, 'stone_light', cx + sx*1.1, y0, cz + 0.42 - i*0.42, 0.024, 0.28, sides=5)
        bar(A, 'stone_light', (cx + sx*1.1, y0 + 0.25, cz + 0.9), (cx + sx*1.1, y0 + 0.25, cz - 0.28), 0.05, 0.045)
    # gate
    arch_wall(A, 'brick_red', 'gold', cx, y0, cz + 0.56, 1.02, 0.5, 0.2, 0.36, 0.16)
    roof(A, 'roof_teal', 'gold', cx, y0 + 0.5, cz + 0.56, 1.14, 0.46, 0.19, rw=0.42, eave=0.06)
    plaque(A, '玉皇庙', cx, y0 + 0.4, cz + 0.56 + 0.14, h=0.088, font='xing')
    # walls + main hall (gold roof)
    wall_seg(A, cx-1.1, cz+0.56, cx-1.1, cz-0.68, y0, 0.32, 0.08)
    wall_seg(A, cx+1.1, cz+0.56, cx+1.1, cz-0.68, y0, 0.32, 0.08)
    box(A, 'stone_light', cx, y0, cz - 0.14, 1.7, 0.12, 0.86)
    hall(A, cx, y0 + 0.12, cz - 0.14, 1.14, 0.6, 0.4, wall='brick_red', roofmat='roof_gold', tiers=2, cols=4, text='玉皇顶', font='xing', text_h=0.1, plinth=False)
    # summit stone 极顶石
    box(A, 'stone_mid', cx + 0.72, y0 + 0.12, cz + 0.56, 0.26, 0.08, 0.2)
    box(A, 'stone_dark', cx + 0.72, y0 + 0.2, cz + 0.56, 0.17, 0.52, 0.08)
    add_text(A, 'seal_red', '泰山极顶', cx + 0.72, y0 + 0.46, cz + 0.605, 0.065, font='kai', res=1)
    box(A, 'stone_dark', cx - 0.78, y0, cz + 0.62, 0.16, 0.3, 0.05)
    add_text(A, 'gold', '1532.7m', cx - 0.78, y0 + 0.16, cz + 0.652, 0.052, font='song')
    pine_cloud(A, cx - 1.02, y0, cz - 0.34, h=0.78, seed=251, tone=0)
    pine_cloud(A, cx + 1.0, y0, cz - 0.3, h=0.72, seed=252, tone=1)
    return 1.35


def m_riguanfeng(A, cx, y0, cz):
    # 拱北石: long leaning slab, pavilion, viewing rail and name stone
    # tilted slab built from 8 vertices
    b = [(cx - 0.44, y0 + 0.12, cz - 0.28), (cx - 0.44, y0 + 0.12, cz + 0.38), (cx + 0.36, y0 + 0.12, cz + 0.38), (cx + 0.36, y0 + 0.12, cz - 0.28)]
    t = [(cx + 0.38, y0 + 1.02, cz - 0.56), (cx + 0.38, y0 + 1.02, cz + 0.10), (cx + 1.08, y0 + 0.98, cz + 0.10), (cx + 1.08, y0 + 0.98, cz - 0.56)]
    A.add('rock_light', b + t, [(4,5,6,7), (3,2,1,0), (0,1,5,4), (2,3,7,6), (1,2,6,5), (3,0,4,7)])
    rock(A, 'rock', cx - 0.1, y0, cz - 0.15, 0.9, 0.6, 0.8, seed=261)
    add_text(A, 'seal_red', '拱北石', cx + 0.64, y0 + 0.72, cz - 0.1, 0.12, font='xing')
    # viewing pavilion (日观亭)
    pavilion(A, cx - 0.84, y0, cz + 0.36, 0.46, 0.46, 0.48, 'roof_teal', 0.2, text='日观峰', text_h=0.08)
    # railing along the east edge
    for i in range(4):
        cyl(A, 'stone_light', cx + 0.46 + i*0.26, y0, cz + 0.62, 0.022, 0.26, sides=5)
        if i < 3: bar(A, 'stone_light', (cx + 0.46 + i*0.26, y0 + 0.24, cz + 0.62), (cx + 0.72 + i*0.26, y0 + 0.24, cz + 0.62), 0.045, 0.04)
    box(A, 'stone_mid', cx - 0.52, y0, cz + 0.74, 0.2, 0.06, 0.16)
    box(A, 'stone_dark', cx - 0.52, y0 + 0.06, cz + 0.74, 0.12, 0.36, 0.055)
    add_text(A, 'seal_red', '日观峰', cx - 0.52, y0 + 0.26, cz + 0.772, 0.07, font='xing')
    pine_cloud(A, cx - 1.0, y0, cz - 0.22, h=0.8, seed=262, tone=0)
    pine_cloud(A, cx - 0.72, y0, cz - 0.64, h=0.7, seed=263, tone=1)
    return 1.25


MODELS = {
    'daimiao': m_daimiao, 'daizongfang': m_daizongfang, 'guandimiao': m_guandimiao,
    'yitianmen': m_yitianmen, 'hongmengong': m_hongmengong, 'wanxianlou': m_wanxianlou,
    'doumugong': m_doumugong, 'jingshiyu': m_jingshiyu, 'hutian': m_hutian,
    'huimaling': m_huimaling, 'zhongtianmen': m_zhongtianmen, 'kuaihuosanli': m_kuaihuosanli,
    'yunbuqiao': m_yunbuqiao, 'wudafusong': m_wudafusong, 'wangrensong': m_wangrensong,
    'chaoyangdong': m_chaoyangdong, 'duisongshan': m_duisongshan, 'shibapan': m_shibapan,
    'shengxianfang': m_shengxianfang, 'nantianmen': m_nantianmen, 'tianjie': m_tianjie,
    'bixiaci': m_bixiaci, 'tangmoya': m_tangmoya, 'wuyueduzun': m_wuyueduzun,
    'yuhuangding': m_yuhuangding, 'riguanfeng': m_riguanfeng,
}