# -*- coding: utf-8 -*-
"""经石峪 (Jingshiyu — Diamond Sutra cliff inscription in a creek valley) 1:1 model.
Contract axes: +X east, +Y up, +Z south. Origin = centre of the inscribed slab
area, y=0 = foot of the slope datum (south bank). The inscription slab is a
44 m x 60/34 m trapezoid (area ~2068 m2, per 2064 m2 source), sloping north-up.
Text: 44 columns, 2794 chars, 鸠摩罗什 Diamond Sutra from 如是我聞 to 皆應恭敬…散其處,
rendered from a public web edition — NOT a facsimile of surviving glyphs."""
import math, random, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import MB, Frame, realize, coll
from mathutils import Vector

kit.init_scene()
random.seed(682)

Y0 = 5.0; SLOPE = 0.095

def yslab(z):
    return Y0 - SLOPE * (z + 24.0)

def xl(z):
    return -36.0 + 17.5 * ((z + 24.0) / 44.0)

def xr(z):
    return 24.0 - 8.5 * ((z + 24.0) / 44.0)

# stream centreline: along the north edge then down the east flank
STREAM = [(-36, -31), (-27, -29.5), (-16, -28.5), (-4, -29.2), (8, -29.8), (18, -28.2),
          (24, -24.0), (25.6, -15.0), (25.8, -4.0), (24.8, 6.0), (22.6, 16.0), (19.0, 24.0), (13.0, 34.0)]

def stream_dist(x, z):
    best = 1e9
    for i in range(len(STREAM) - 1):
        ax, az = STREAM[i]; bx, bz = STREAM[i + 1]
        vx, vz = bx - ax, bz - az
        L2 = vx * vx + vz * vz
        t = max(0.0, min(1.0, ((x - ax) * vx + (z - az) * vz) / L2))
        d = math.hypot(x - (ax + t * vx), z - (az + t * vz))
        if d < best:
            best = d
    return best

def water_y(z):
    return yslab(z) - 1.12

def gh(x, z):
    base = yslab(z) - 0.26
    if z > 22.0:
        base -= (z - 22.0) * 0.08
    inside = (xl(z) - 0.9 <= x <= xr(z) + 0.9) and (-24.7 <= z <= 20.7)
    if inside:
        base -= 0.55
    d = stream_dist(x, z)
    if d < 5.2:
        t = max(0.0, min(1.0, (d - 2.0) / 3.2))
        wy = water_y(z) - 0.50
        base = min(base, wy + (base - wy) * (t * t * (3 - 2 * t)))
    if x < -33.0:
        base += (-33.0 - x) * 0.55 + 0.2 * math.sin(z * 0.3)
    if z < -34.0:
        base += (-34.0 - z) * 0.42
    if x > 31.0:
        base += (x - 31.0) * 0.50
    if z > 29.0:
        base += (z - 29.0) * 0.30
    n = 0.16 * math.sin(x * 0.41) * math.cos(z * 0.33) + 0.08 * math.sin(x * 0.9 + z * 0.6)
    near = min(1.0, max(0.0, (stream_dist(x, z) - 2.0) / 3.0))
    return base + n * near

def build_terrain():
    xs = [-46 + 1.6 * i for i in range(55)]
    zs = [-46 + 1.5 * j for j in range(56)]
    kit.grid_mesh('Terrain_Jingshiyu', '00_Site', xs, zs, gh, 'hill_ground', 0.55)

# ---------------------------------------------------------------------------
# the inscribed slab (top surface + skirt)
# ---------------------------------------------------------------------------
TXT_X0 = -18.3; TXT_Z0 = -22.2; TXT_W = 32.0; TXT_H = 40.0

def slab_y(x, z):
    return yslab(z) + 0.045 * math.sin(x * 0.5 + 0.7) * math.cos(z * 0.45) + 0.03 * math.sin(x * 1.3 + z * 0.5)

def inscr_material():
    m = kit._new_mat('T_inscr_jingshiyu')
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = 0.86
    kit._pbr_nodes(m, os.path.join(kit.TEX_DIR, 'inscr_jingshiyu_base.jpg'),
                   os.path.join(kit.TEX_DIR, 'inscr_jingshiyu_normal.png'), None, 'EXTEND')
    for n in m.node_tree.nodes:
        if n.type == 'NORMAL_MAP':
            n.inputs['Strength'].default_value = 1.25
    m.diffuse_color = (0.45, 0.42, 0.37, 1.0)
    kit.MAT['inscr_jingshiyu'] = m
    return m

def build_slab():
    inscr_material()
    zrows = [-24.0 + 44.0 * i / 60 for i in range(61)]
    NX = 38
    verts = []; faces = []; uvs = []; midx = []
    vmap = {}
    for iz, z in enumerate(zrows):
        for ix in range(NX + 1):
            t = ix / NX
            xa, xb = xl(z), xr(z)
            edge = 0.30 * math.sin(z * 0.85) + 0.22 * math.sin(z * 2.1)
            x = xa + t * (xb - xa)
            if ix == 0:
                x += edge
            elif ix == NX:
                x -= edge
            elif 0 < ix < NX:
                x += 0.16 * math.sin(z * 1.3 + ix * 0.9) * math.sin(math.pi * t)
            y = slab_y(x, z)
            vmap[(iz, ix)] = len(verts)
            verts.append((x, y, z))
    for iz in range(len(zrows) - 1):
        for ix in range(NX):
            a = vmap[(iz, ix)]; b = vmap[(iz, ix + 1)]; c = vmap[(iz + 1, ix + 1)]; d = vmap[(iz + 1, ix)]
            cx = (verts[a][0] + verts[c][0]) * 0.5; cz = (verts[a][2] + verts[c][2]) * 0.5
            if TXT_X0 <= cx <= TXT_X0 + TXT_W and TXT_Z0 <= cz <= TXT_Z0 + TXT_H:
                faces.append((a, b, c, d)); midx.append(0)
                for q in (a, b, c, d):
                    uu = min(0.998, max(0.002, (verts[q][0] - TXT_X0) / TXT_W))
                    vv = min(0.998, max(0.002, 1.0 - (verts[q][2] - TXT_Z0) / TXT_H))
                    uvs.append((uu, vv))
            else:
                faces.append((a, b, c, d)); midx.append(1)
                for q in (a, b, c, d):
                    uvs.append((verts[q][0] * 0.30, verts[q][2] * 0.30))
    me = bpy.data.meshes.new('Jingshiyu_Slab_Top')
    me.from_pydata(verts, [], faces)
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    for i, uv in enumerate(uvs):
        uvl.data[i].uv = uv
    me.materials.append(kit.MAT['inscr_jingshiyu'])
    me.materials.append(kit.MAT['granite_warm'])
    for pp, mi in zip(me.polygons, midx):
        pp.material_index = mi
        pp.use_smooth = True
    ob = bpy.data.objects.new('Jingshiyu_Slab_Top', me)
    coll('02_Slab').objects.link(ob)

    # skirt: drop from the top boundary to the terrain
    sv = []; sf = []; suv = []
    def add_strip(top_pts, bot_pts):
        i0 = len(sv)
        for p_ in top_pts: sv.append(p_)
        for p_ in bot_pts: sv.append(p_)
        n = len(top_pts)
        for i in range(n - 1):
            sf.append((i0 + i, i0 + i + 1, i0 + n + i + 1, i0 + n + i))
            for q in (i0 + i, i0 + i + 1, i0 + n + i + 1, i0 + n + i):
                suv.append((sv[q][0] * 0.3, sv[q][2] * 0.3))
    # left and right edges (replicate edge jitter formula)
    for side in (-1, 1):
        top = []; bot = []
        for z in zrows:
            edge = 0.30 * math.sin(z * 0.85) + 0.22 * math.sin(z * 2.1)
            x = (xl(z) + edge) if side < 0 else (xr(z) - edge)
            top.append((x, slab_y(x, z), z))
            bx = x + side * 0.25
            bot.append((bx, gh(bx, z) - 0.55, z))
        add_strip(top, bot)
    # north and south edges
    for zs_, sgn in ((-24.0, -1), (20.0, 1)):
        top = []; bot = []
        for ix in range(NX + 1):
            t = ix / NX
            edge = 0.30 * math.sin(zs_ * 0.85) + 0.22 * math.sin(zs_ * 2.1)
            x = xl(zs_) + t * (xr(zs_) - xl(zs_))
            if ix == 0: x += edge
            elif ix == NX: x -= edge
            top.append((x, slab_y(x, zs_), zs_))
            bot.append((x, gh(x, zs_) - 0.55, zs_ + sgn * 0.25))
        add_strip(top, bot)
    me2 = bpy.data.meshes.new('Jingshiyu_Slab_Skirt')
    me2.from_pydata(sv, [], sf)
    me2.update()
    uvl2 = me2.uv_layers.new(name='UVMap')
    for i, uv in enumerate(suv):
        uvl2.data[i].uv = uv
    me2.materials.append(kit.MAT['granite_warm'])
    for pp in me2.polygons:
        pp.use_smooth = False
    ob2 = bpy.data.objects.new('Jingshiyu_Slab_Skirt', me2)
    coll('02_Slab').objects.link(ob2)

# ---------------------------------------------------------------------------
# decals: sutra title, 曝經石, 試劍石
# ---------------------------------------------------------------------------
def build_decals():
    def yfun(x, z):
        return slab_y(x, z) + 0.075
    kit.slab_quad('05_Text', 'Decal_Jingti', -4.9, 4.9, -21.95, -20.85, yfun, 'decal_jingti', alpha=True)
    kit.slab_quad('05_Text', 'Decal_Pujingshi', 14.6, 23.4, -22.3, -18.7, yfun, 'decal_pujingshi', alpha=True)
    # small name stele on the path approach (經石峪)
    gy = gh(-24.0, 25.0) + 0.05
    mb = MB('Site_Names')
    mb.box(-24.9, -23.1, gy, gy + 0.28, 24.4, 25.5, 'stone_light')
    mb.box(-24.68, -23.32, gy + 0.28, gy + 1.85, 24.78, 25.02, 'stone_dark')
    mb.box(-24.80, -23.20, gy + 1.85, gy + 1.97, 24.68, 25.12, 'stone_light')
    realize(mb, '05_Text')
    z = 24.78
    kit.world_quad('05_Text', 'Stele_Jingshiyu', (-24.65, gy + 0.36, z), (-23.35, gy + 0.36, z),
                   (-23.35, gy + 1.78, z), (-24.65, gy + 1.78, z), 'stele_jingshiyu')

# ---------------------------------------------------------------------------
# 高山流水亭 (stone pavilion, west of the slab) + 试剑石 + 漱玉桥
# ---------------------------------------------------------------------------
def build_pavilion():
    cx, cz = -27.6, -3.2
    fy = gh(cx, cz) + 0.12
    fr = Frame(cx, cz, 'S')
    mb = MB('GaoshanLiushui_Pavilion')
    # platform + steps
    mb.lbox(fr, -3.6, 3.6, fy - 0.45, fy, -3.6, 3.6, 'stone_grey')
    mb.lbox(fr, -3.7, 3.7, fy, fy + 0.10, -3.7, 3.7, 'paving_c')
    kit.stairs_f(mb, fr, -1.6, 1.6, 3.7, 4.9, fy + 0.10, gh(cx, cz + 4.9) - 0.05, 5, 'paving_c')
    # 4 square stone columns
    for su in (-2.55, 2.55):
        for sv in (-2.55, 2.55):
            mb.lbox(fr, su - 0.19, su + 0.19, fy + 0.10, fy + 3.42, sv - 0.19, sv + 0.19, 'stone_light')
            mb.lbox(fr, su - 0.27, su + 0.27, fy + 0.10, fy + 0.32, sv - 0.27, sv + 0.27, 'stone_grey')
    # stone beam ring (额枋) and top lintels
    for sv in (-2.55, 2.55):
        mb.lbox(fr, -2.55, 2.55, fy + 2.95, fy + 3.42, sv - 0.20, sv + 0.20, 'stone_grey')
    for su in (-2.55, 2.55):
        mb.lbox(fr, su - 0.20, su + 0.20, fy + 2.95, fy + 3.42, -2.55, 2.55, 'stone_grey')
    # stone ceiling slab
    mb.lbox(fr, -2.6, 2.6, fy + 3.40, fy + 3.56, -2.6, 2.6, 'stone_dark')
    kit.roof_hip(mb, fr, 6.2, 6.2, fy + 3.52, fy + 4.42, tile='tile_grey', ridge_mat='stone_light',
                 ov=0.42, ove=0.42, kind='curved', ornaments=False)
    realize(mb, '04_Pavilion')
    # 北向题额「源頭活水」on the north side
    frn = Frame(cx, cz, 'N')
    mb2 = MB('Pavilion_Plaque')
    mb2.lbox(frn, -1.15, 1.15, fy + 2.62, fy + 3.30, 2.56, 2.82, 'stone_grey')
    realize(mb2, '04_Pavilion')
    kit.text_panel('05_Text', 'Plaque_YuantouHuoshui', frn, 'plaque_gs_source', 0.0, fy + 2.96, 2.845, 2.05, 0.58)
    # couplets on the south & north faces of the corner columns
    y0 = fy + 0.72; y1 = fy + 2.86
    # south faces (viewer facing north: right = east = +X)
    for (sx, key) in ((1, 'couplet_gs_r'), (-1, 'couplet_gs_l')):
        x = cx + sx * 2.55; z = cz + 2.55 + 0.205
        kit.world_quad('05_Text', 'GS_Couplet_' + key, (x - 0.16, y0, z), (x + 0.16, y0, z), (x + 0.16, y1, z), (x - 0.16, y1, z), key)
    # north faces (viewer facing south: right = west = -X)
    for (sx, key) in ((-1, 'couplet_gs_r'), (1, 'couplet_gs_l')):
        x = cx + sx * 2.55; z = cz - 2.55 - 0.205
        kit.world_quad('05_Text', 'GS_CoupletN_' + key, (x + 0.16, y0, z), (x - 0.16, y0, z), (x - 0.16, y1, z), (x + 0.16, y1, z), key)

def build_shijianshi():
    mb = MB('Shijianshi_Split_Boulder')
    cx, cz = -26.2, 6.8
    gy = gh(cx, cz) - 0.2
    for sx in (-1, 1):
        kit.rock_blob(mb, cx + sx * 1.55, gy + 1.25, cz, 1.30, 2.0, 1.75, 'rock_grey', seed=31 + sx, n=9, rings=6, jitter=0.22)
        kit.rock_blob(mb, cx + sx * 1.8, gy + 0.7, cz + 1.4, 0.8, 0.8, 1.0, 'rock_grey', seed=41 + sx, n=7, rings=4, jitter=0.25)
    realize(mb, '04_Pavilion')
    # 試劍石 decal on the south-east face of the east half
    x0, x1 = cx + 0.55, cx + 2.75
    zq = cz + 1.62
    yb = gy + 1.05
    kit.world_quad('05_Text', 'Decal_Shijianshi', (x0, yb, zq), (x1, yb, zq), (x1, yb + 0.86, zq), (x0, yb + 0.86, zq), 'decal_shijianshi', alpha=True)

def build_shuyuqiao():
    """Small stone bridge (漱玉桥, indicative form) across the northern stream."""
    zc = -29.0; xc = -7.0
    wy = water_y(zc)
    mb = MB('Shuyu_Bridge')
    # deck
    mb.box(xc - 1.45, xc + 1.45, wy + 1.12, wy + 1.32, zc - 4.4, zc + 4.4, 'paving_c')
    # ramps
    mb.box(xc - 1.45, xc + 1.45, wy + 0.92, wy + 1.12, zc - 5.6, zc - 4.4, 'paving_c')
    mb.box(xc - 1.45, xc + 1.45, wy + 0.92, wy + 1.12, zc + 4.4, zc + 5.6, 'paving_c')
    # side stringers + low parapet
    for sx in (-1, 1):
        mb.box(xc + sx * 1.45 - 0.16, xc + sx * 1.45 + 0.16, wy + 0.35, wy + 1.05, zc - 4.4, zc + 4.4, 'stone_grey')
        mb.box(xc + sx * 1.45 - 0.20, xc + sx * 1.45 + 0.20, wy + 1.32, wy + 1.78, zc - 4.2, zc + 4.2, 'stone_light')
        for k in range(5):
            zz = zc - 4.0 + k * 2.0
            mb.box(xc + sx * 1.45 - 0.24, xc + sx * 1.45 + 0.24, wy + 1.32, wy + 2.05, zz - 0.16, zz + 0.16, 'stone_light')
    # segmental arch ring under the deck (two spandrel plates + soffit)
    for sx in (-1, 1):
        mb.box(xc + sx * 1.30 - 0.10, xc + sx * 1.30 + 0.10, wy + 0.25, wy + 1.0, zc - 4.2, zc + 4.2, 'stone_grey')
    for i in range(10):
        a0 = math.pi * i / 10; a1 = math.pi * (i + 1) / 10
        xa = 2.9 * math.cos(a0); xb = 2.9 * math.cos(a1)
        ya = wy + 0.10 + 0.72 * math.sin(a0); yb2 = wy + 0.10 + 0.72 * math.sin(a1)
        mb.face([(xc + xa, ya, zc - 4.2), (xc + xb, yb2, zc - 4.2), (xc + xb, yb2, zc + 4.2), (xc + xa, ya, zc + 4.2)], 'stone_grey')
    realize(mb, '04_Pavilion')

# ---------------------------------------------------------------------------
# path, balustrade, viewing terrace
# ---------------------------------------------------------------------------
def build_path_rails():
    mb = MB('Site_Path')
    # west-bank approach from the south, following the slope
    z = 27.0
    while z > 1.0:
        z2 = z - 2.0
        y = gh(-27.5, (z + z2) / 2) + 0.07
        mb.box(-30.6, -24.4, y - 0.30, y, z2 + 0.03, z - 0.03, 'paving_c' if int(z) % 4 == 0 else 'paving_a')
        mb.box(-30.6, -24.4, y - 0.04, y + 0.02, z2 - 0.02, z2 + 0.06, 'stone_light')
        z = z2
    # path from pavilion towards the bridge
    for i in range(8):
        za = -6.5 - i * 2.0; zb = za - 2.0
        y = gh(-19.0, (za + zb) / 2) + 0.08
        mb.box(-21.2, -16.2, y - 0.30, y, zb, za, 'paving_a' if i % 2 else 'paving_c')
    # south viewing terrace at the foot of the slab
    for i in range(4):
        zz = 21.0 + i * 1.3
        yy = yslab(zz) - 0.10
        mb.box(-17.0, 14.0, yy - 0.4, yy, zz, zz + 1.3, 'paving_b' if i % 2 else 'paving_c')
    realize(mb, '00_Site')

    # stone balustrades: north edge of slab + west edge + terrace edge
    mb2 = MB('Site_Balustrade')
    pts = []
    for i in range(15):
        x = -30 + i * 3.4
        pts.append((x, yslab(-23.3) + 0.04, -23.3))
    kit.rail_line(mb2, pts, h=1.0, post=3.4, mat='stone_light')
    pts = []
    for i in range(10):
        z = -0.8 + i * 1.9
        pts.append((xl(z) - 0.55, yslab(z) + 0.02, z))
    kit.rail_line(mb2, pts, h=1.0, post=1.9, mat='stone_light')
    # simple low rail posts along the terrace south edge
    pts = []
    for i in range(7):
        x = -16.2 + i * 4.6
        pts.append((x, yslab(26.5) - 0.28, 26.6))
    kit.rail_line(mb2, pts, h=0.9, post=4.6, mat='stone_light', posts_only=True)
    realize(mb2, '00_Site')

# ---------------------------------------------------------------------------
# vegetation and boulders
# ---------------------------------------------------------------------------
def build_trees():
    mb = MB('Vegetation_Trunks')
    spots = []
    rr = random.Random(941)
    for k in range(14):
        spots.append((rr.uniform(29.0, 43.0), rr.uniform(-40, 36), 'pine' if k % 3 else 'cypress'))
    for k in range(10):
        spots.append((rr.uniform(-44.0, -34.0), rr.uniform(-40, 34), 'pine' if k % 2 else 'cypress'))
    for k in range(9):
        spots.append((rr.uniform(-28.0, 26.0), rr.uniform(-45.0, -35.0), 'pine' if k % 2 else 'cypress'))
    for k in range(5):
        spots.append((rr.uniform(-16.0, 12.0), rr.uniform(30.0, 37.0), 'cypress' if k % 2 else 'pine'))
    # pines on the bank right by the slab's north-east corner
    spots += [(20.5, -25.5, 'pine'), (23.5, -31.0, 'cypress'), (-1.0, -33.5, 'cypress'), (-18.0, -33.0, 'pine')]
    for i, (x, z, kind) in enumerate(spots):
        gy = gh(x, z) - 0.15
        if stream_dist(x, z) < 2.8:
            continue
        kit.tree(mb, x, z, gy, h=rr.uniform(7.0, 11.0), seed=300 + i, crown=rr.uniform(3.0, 4.4), kind=kind, trunk_r=rr.uniform(0.28, 0.44))
    kit.realize_leaf_meshes('20_Vegetation')
    realize(mb, '20_Vegetation')

def build_rocks():
    mb = MB('Site_Boulders')
    rr = random.Random(417)
    for k in range(26):
        x = rr.uniform(-34, 32); z = rr.uniform(-32, 30)
        if (-18.5 <= x <= 14.5 and -24 <= z <= 20):
            continue
        d = stream_dist(x, z)
        gy = gh(x, z)
        rx = rr.uniform(0.6, 1.9); ry = rr.uniform(0.4, 1.0); rz = rr.uniform(0.6, 1.7)
        kit.rock_blob(mb, x, gy + ry * 0.3, z, rx, ry, rz, 'rock_grey' if k % 4 else 'rock_red', seed=500 + k, n=8, rings=5, jitter=0.27)
    # stream boulders
    for k in range(22):
        z = rr.uniform(-33, 30); x = 25.0 + rr.uniform(-2.4, 2.4)
        if z < -20:
            x = rr.uniform(-28, 24)
        gy = water_y(z) - 0.35
        kit.rock_blob(mb, x, gy + 0.3, z, rr.uniform(0.5, 1.5), rr.uniform(0.4, 0.9), rr.uniform(0.6, 1.4), 'rock_grey', seed=600 + k, n=8, rings=5, jitter=0.25)
    realize(mb, '00_Site')

# ---------------------------------------------------------------------------
# water ribbon mesh
# ---------------------------------------------------------------------------
def build_water():
    vs = []; fs = []; uvs = []
    cum = 0.0
    for i, (x, z) in enumerate(STREAM):
        if i > 0:
            cum += math.hypot(x - STREAM[i - 1][0], z - STREAM[i - 1][1])
        if i == 0: dx, dz = STREAM[1][0] - x, STREAM[1][1] - z
        elif i == len(STREAM) - 1: dx, dz = x - STREAM[i - 1][0], z - STREAM[i - 1][1]
        else: dx, dz = STREAM[i + 1][0] - STREAM[i - 1][0], STREAM[i + 1][1] - STREAM[i - 1][1]
        Ln = math.hypot(dx, dz) or 1
        px, pz = -dz / Ln, dx / Ln
        w = 3.3
        for s_ in (-1, 1):
            vs.append((x + px * s_ * w, water_y(z), z + pz * s_ * w))
            uvs.append((0.5 + s_ * 0.45, cum * 0.085))
    for i in range(len(STREAM) - 1):
        a = i * 2
        fs.append((a, a + 2, a + 3, a + 1))
    kit.mesh_obj('Jingshiyu_Stream_Water', '01_Stream', vs, fs, 'water', uvs, smooth=True)

# ---------------------------------------------------------------------------
CAMERAS = [
    {'id': 'hero', 'name': '经石峪·石坪《金刚经》全景（东南俯瞰）', 'position': [24.0, 24.0, 40.0], 'target': [-1.5, 2.2, -3.0], 'fov': 46},
    {'id': 'sutra', 'name': '经石峪·摩崖经文近景', 'position': [-0.8, 4.6, 9.6], 'target': [-3.0, 2.5, 1.6], 'fov': 52},
    {'id': 'valley', 'name': '经石峪·溪谷与石坪远望', 'position': [-37.0, 14.0, 15.0], 'target': [-2.0, 2.2, -6.0], 'fov': 54},
    {'id': 'pavilion', 'name': '高山流水亭·试剑石（西侧）', 'position': [-20.8, 5.4, 8.8], 'target': [-27.2, 4.7, -2.8], 'fov': 52},
    {'id': 'approach', 'name': '经石峪·南坡仰观', 'position': [-8.5, 7.2, 25.0], 'target': [-4.0, 2.2, -4.0], 'fov': 53},
]

def main():
    build_terrain()
    build_water()
    build_slab()
    build_decals()
    build_pavilion()
    build_shijianshi()
    build_shuyuqiao()
    build_path_rails()
    build_rocks()
    build_trees()
    kit.finish('jingshiyu', CAMERAS, sun=(0.40, -0.70, -0.60), sun_energy=4.6, fill=1.1, exposure=0.15)

if __name__ == '__main__':
    main()
