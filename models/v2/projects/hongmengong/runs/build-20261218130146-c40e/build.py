# -*- coding: utf-8 -*-
"""红门宫 (Hongmen Palace) 1:1 reconstruction — dsh-blender-anything build.py

Coordinate convention (data/v2/PILOT_CONTRACT.md):
    +X = east, +Y = up, +Z = south, 1 unit = 1 m, local origin = centre of the
    红门 arch tunnel at path level (y=0).  Path climbs to the north (-Z).

Evidence / measured dimensions: see plan.json + research/v2/hongmengong-model.md
Sources: 《泰山志》4·红门宫 / 18–20 坊, 《泰安历史文化遗迹志》13·354/462/464,
         《泰安市志》3·876, official 泰山管委 photos, 360Cities panorama, Esri z19.
Generated textures come from make_textures.py (system Python + Pillow).
"""
import bpy
import json
import math
import os
import random
from mathutils import Vector

PROJECT_DIR = os.environ.get("BA_PROJECT_DIR") or os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(PROJECT_DIR, "textures")
random.seed(20261218)

# ----------------------------------------------------------------------------
# scene bootstrap
# ----------------------------------------------------------------------------
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
COLL = {}
def coll(name):
    if name not in COLL:
        c = bpy.data.collections.new(name)
        scene.collection.children.link(c)
        COLL[name] = c
    return COLL[name]

C_SITE = coll("00_Site")
C_FEIYUN = coll("01_FeiyunPavilion")
C_WEST = coll("02_WestCourt")
C_EAST = coll("03_EastCourt")
C_ARCH = coll("04_ArchGroup")
C_DETAIL = coll("05_Details_Trees")
C_PORTAL = coll("06_Portals")

# ----------------------------------------------------------------------------
# materials
# ----------------------------------------------------------------------------
MAT = {}
def mat(name, rgb, rough=0.8, metal=0.0, emit=None, spec=0.35):
    m = bpy.data.materials.new("M_" + name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if b is not None:
        b.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        try:
            b.inputs["Specular IOR Level"].default_value = spec
        except Exception:
            pass
        if emit is not None:
            b.inputs["Emission Color"].default_value = (emit[0], emit[1], emit[2], 1.0)
            b.inputs["Emission Strength"].default_value = 1.0
    tp = os.path.join(TEX_DIR, "surf_" + name + ".png")
    if b is not None and os.path.exists(tp):
        tn = m.node_tree.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(tp)
        tn.extension = 'REPEAT'
        m.node_tree.links.new(tn.outputs["Color"], b.inputs["Base Color"])
        npth = os.path.join(TEX_DIR, "surf_" + name + "_n.png")
        if os.path.exists(npth):
            imn = bpy.data.images.load(npth)
            imn.colorspace_settings.name = 'Non-Color'
            nn = m.node_tree.nodes.new("ShaderNodeTexImage")
            nn.image = imn
            nn.extension = 'REPEAT'
            nmap = m.node_tree.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 1.0
            m.node_tree.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            m.node_tree.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
        rpth = os.path.join(TEX_DIR, "surf_" + name + "_r.png")
        if os.path.exists(rpth):
            imr = bpy.data.images.load(rpth)
            imr.colorspace_settings.name = 'Non-Color'
            rn = m.node_tree.nodes.new("ShaderNodeTexImage")
            rn.image = imr
            rn.extension = 'REPEAT'
            m.node_tree.links.new(rn.outputs["Color"], b.inputs["Roughness"])
    m.diffuse_color = (rgb[0], rgb[1], rgb[2], 1.0)
    MAT[name] = m
    return m

mat("red_plaster", (0.245, 0.029, 0.020), 0.92)
mat("red_plaster_warm", (0.34, 0.05, 0.03), 0.90)
mat("red_dark", (0.11, 0.020, 0.014), 0.75)
mat("wood_red", (0.155, 0.026, 0.018), 0.48)
mat("wood_dark", (0.040, 0.023, 0.014), 0.62)
mat("wood_light", (0.19, 0.11, 0.052), 0.58)
mat("tile_grey", (0.072, 0.082, 0.088), 0.82)
mat("tile_dark", (0.034, 0.040, 0.044), 0.80)
mat("tile_hi", (0.105, 0.115, 0.122), 0.80)
mat("brick_grey", (0.125, 0.135, 0.135), 0.88)
mat("brick_blue", (0.060, 0.082, 0.105), 0.85)
mat("stone_grey", (0.235, 0.220, 0.190), 0.86)
mat("stone_light", (0.325, 0.305, 0.255), 0.82)
mat("stone_dark", (0.125, 0.120, 0.105), 0.88)
mat("stone_red", (0.255, 0.105, 0.062), 0.78)
mat("paving_a", (0.235, 0.230, 0.205), 0.88)
mat("paving_b", (0.185, 0.183, 0.165), 0.90)
mat("paving_c", (0.295, 0.285, 0.255), 0.86)
mat("cobble", (0.145, 0.150, 0.145), 0.94)
mat("gold", (0.82, 0.58, 0.16), 0.32, 0.85)
mat("paint_blue", (0.035, 0.115, 0.235), 0.55)
mat("paint_green", (0.032, 0.155, 0.098), 0.55)
mat("paint_white", (0.50, 0.49, 0.43), 0.6)
mat("bronze", (0.19, 0.145, 0.065), 0.45, 0.75)
mat("bronze_dark", (0.085, 0.070, 0.04), 0.55, 0.6)
mat("leaf_dark", (0.018, 0.042, 0.013), 0.95)
mat("leaf_mid", (0.034, 0.078, 0.021), 0.92)
mat("leaf_light", (0.078, 0.132, 0.036), 0.90)
mat("bark", (0.042, 0.030, 0.018), 0.95)
mat("rock_red", (0.19, 0.070, 0.036), 0.95)
mat("rock_grey", (0.145, 0.140, 0.115), 0.95)
mat("earth", (0.060, 0.050, 0.026), 0.98)
mat("grass", (0.050, 0.080, 0.026), 0.98)
mat("water", (0.028, 0.055, 0.070), 0.25)
mat("void", (0.008, 0.007, 0.006), 1.0)
mat("white_cloth", (0.46, 0.44, 0.36), 0.85)
mat("red_cloth", (0.30, 0.035, 0.02), 0.85)

TEXMAT = {}
def texmat(key):
    """Image-textured plaque material from textures/<key>.png"""
    if key in TEXMAT:
        return TEXMAT[key]
    m = bpy.data.materials.new("T_" + key)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = 0.55
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX_DIR, key + ".png"))
    t.extension = 'CLIP'
    m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    npath = os.path.join(TEX_DIR, key + "_n.png")
    if os.path.exists(npath):
        imn = bpy.data.images.load(npath)
        imn.colorspace_settings.name = 'Non-Color'
        nn = m.node_tree.nodes.new("ShaderNodeTexImage")
        nn.image = imn
        nn.extension = 'CLIP'
        nmap = m.node_tree.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 1.0
        m.node_tree.links.new(nn.outputs["Color"], nmap.inputs["Color"])
        m.node_tree.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
    m.diffuse_color = (0.45, 0.42, 0.36, 1.0)
    TEXMAT[key] = m
    return m

# ----------------------------------------------------------------------------
# geometry builder
# ----------------------------------------------------------------------------
class MB:
    """Accumulates polygons; coordinates may pass through an active yaw transform."""
    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.fm = []
        self.fs = []
        self.mats = []
        self.xf = None  # (cx, cz, angle rad)

    def set_xf(self, cx=0.0, cz=0.0, rot_deg=0.0):
        self.xf = (cx, cz, math.radians(rot_deg))

    def clear_xf(self):
        self.xf = None

    def _p(self, p):
        if self.xf is None:
            return p
        cx, cz, a = self.xf
        x, y, z = p
        c, s = math.cos(a), math.sin(a)
        return (cx + x * c + z * s, y, cz - x * s + z * c)

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m, smooth=False):
        i0 = len(self.v)
        for p in pts:
            self.v.append(self._p(p))
        self.f.append(tuple(range(i0, i0 + len(pts))))
        self.fm.append(self._mi(m))
        self.fs.append(smooth)

    def add_indexed(self, verts, faces, m, smooth=False):
        off = len(self.v)
        for p in verts:
            self.v.append(self._p(p))
        mi = self._mi(m)
        for f in faces:
            self.f.append(tuple(off + i for i in f))
            self.fm.append(mi)
            self.fs.append(smooth)

    # ---- primitives --------------------------------------------------------
    def box(self, x0, x1, y0, y1, z0, z1, m):
        if x1 < x0: x0, x1 = x1, x0
        if y1 < y0: y0, y1 = y1, y0
        if z1 < z0: z0, z1 = z1, z0
        ax, ay, az = (x0, x1), (y0, y1), (z0, z1)
        xa, xb = ax; ya, yb = ay; za, zb = az
        self.face([(xa, ya, za), (xb, ya, za), (xb, ya, zb), (xa, ya, zb)], m)          # bottom -y
        self.face([(xa, yb, za), (xa, yb, zb), (xb, yb, zb), (xb, yb, za)], m)          # top +y
        self.face([(xa, ya, zb), (xb, ya, zb), (xb, yb, zb), (xa, yb, zb)], m)          # south +z
        self.face([(xb, ya, za), (xa, ya, za), (xa, yb, za), (xb, yb, za)], m)          # north -z
        self.face([(xb, ya, zb), (xb, ya, za), (xb, yb, za), (xb, yb, zb)], m)          # east +x
        self.face([(xa, ya, za), (xa, ya, zb), (xa, yb, zb), (xa, yb, za)], m)          # west -x


def box_obj(coll_name, name, x0, x1, y0, y1, z0, z1, m):
    """Small standalone box object (for plaque backing boards etc.)."""
    b = MB(name)
    b.box(x0, x1, y0, y1, z0, z1, m)
    return realize(b, coll(coll_name))


def realize(mb, collection):
    me = bpy.data.meshes.new(mb.name)
    me.from_pydata(mb.v, [], mb.f)
    me.update()
    for mn in mb.mats:
        me.materials.append(MAT[mn])
    for p, mi, sm in zip(me.polygons, mb.fm, mb.fs):
        p.material_index = mi
        p.use_smooth = sm
    ob = bpy.data.objects.new(mb.name, me)
    collection.objects.link(ob)
    return ob


def cylinder(mb, cx, cz, y0, y1, r0, r1=None, m="stone_grey", n=12, smooth=True, cap=True):
    """Vertical frustum (shared ring vertices) at (cx,cz)."""
    if r1 is None:
        r1 = r0
    verts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        verts.append((cx + r0 * math.cos(a), y0, cz + r0 * math.sin(a)))
    for i in range(n):
        a = 2 * math.pi * i / n
        verts.append((cx + r1 * math.cos(a), y1, cz + r1 * math.sin(a)))
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    mb.add_indexed(verts, faces, m, smooth)
    if cap:
        top = [(cx + r1 * math.cos(2 * math.pi * i / n), y1, cz + r1 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        bot = [(cx + r0 * math.cos(2 * math.pi * i / n), y0, cz + r0 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        mb.face(top, m)
        mb.face(list(reversed(bot)), m)


def blob(mb, cx, cy, cz, rx, ry, rz, m="leaf_mid", n=9, rings=6, jitter=0.0, seed=0):
    """Low-poly ellipsoid (foliage clump, rock)."""
    rnd = random.Random(seed)
    verts = [(cx, cy + ry, cz)]
    for r in range(1, rings):
        phi = math.pi * r / rings
        for i in range(n):
            th = 2 * math.pi * i / n
            j = 1.0 + (rnd.random() - 0.5) * 2 * jitter
            verts.append((cx + rx * math.sin(phi) * math.cos(th) * j,
                          cy + ry * math.cos(phi) * j,
                          cz + rz * math.sin(phi) * math.sin(th) * j))
    verts.append((cx, cy - ry, cz))
    faces = []
    for i in range(n):
        faces.append((0, 1 + i, 1 + (i + 1) % n))
    for r in range(rings - 2):
        base = 1 + r * n
        nxt = base + n
        for i in range(n):
            j = (i + 1) % n
            faces.append((base + i, nxt + i, nxt + j, base + j))
    last = len(verts) - 1
    base = 1 + (rings - 2) * n
    for i in range(n):
        faces.append((last, base + (i + 1) % n, base + i))
    mb.add_indexed(verts, [tuple(reversed(f)) for f in faces], m, True)


def rot_box(mb, cx, cy, cz, sx, sy, sz, m, ry_deg=0.0, rx_deg=0.0, rz_deg=0.0):
    """Box rotated about its centre (Euler XYZ)."""
    from mathutils import Euler
    e = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), 'XYZ')
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    vs = []
    for dx in (-hx, hx):
        for dy in (-hy, hy):
            for dz in (-hz, hz):
                p = e.to_matrix() @ Vector((dx, dy, dz))
                vs.append((cx + p.x, cy + p.y, cz + p.z))
    # local index = (dx?1:0)*4 + (dy?1:0)*2 + (dz?1:0)
    F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for f in F:
        mb.face([vs[i] for i in f], m)


def textured_quad(coll_name, name, cx, cy, cz, w, h, facing, texkey, tilt_deg=0.0):
    """Plaque / image quad. facing: S(+Z), N(-Z), E(+X), W(-X)."""
    if facing == "S":
        corners = [(cx - w / 2, cy - h / 2, cz), (cx + w / 2, cy - h / 2, cz),
                   (cx + w / 2, cy + h / 2, cz), (cx - w / 2, cy + h / 2, cz)]
    elif facing == "N":
        corners = [(cx + w / 2, cy - h / 2, cz), (cx - w / 2, cy - h / 2, cz),
                   (cx - w / 2, cy + h / 2, cz), (cx + w / 2, cy + h / 2, cz)]
    elif facing == "E":
        corners = [(cx, cy - h / 2, cz + w / 2), (cx, cy - h / 2, cz - w / 2),
                   (cx, cy + h / 2, cz - w / 2), (cx, cy + h / 2, cz + w / 2)]
    else:  # W
        corners = [(cx, cy - h / 2, cz - w / 2), (cx, cy - h / 2, cz + w / 2),
                   (cx, cy + h / 2, cz + w / 2), (cx, cy + h / 2, cz - w / 2)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(corners, [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for li, (u, v) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = (u, v)
    me.materials.append(texmat(texkey))
    ob = bpy.data.objects.new(name, me)
    coll(coll_name).objects.link(ob)
    return ob


def plaque(coll_name, name, cx, cy, cz, w, h, facing, texkey, plate=True, border=0.055):
    """Textured plaque + thin backing board sticking out from the wall."""
    if facing in ("S", "N"):
        dep = 0.045
        if facing == "S":
            z0 = cz - dep
            box_obj(coll_name, name + "_plate", cx - w / 2 - border, cx + w / 2 + border,
                    cy - h / 2 - border, cy + h / 2 + border, z0, cz + 0.02, "wood_dark")
        else:
            box_obj(coll_name, name + "_plate", cx - w / 2 - border, cx + w / 2 + border,
                    cy - h / 2 - border, cy + h / 2 + border, cz - 0.02, cz + dep, "wood_dark")
    else:
        dep = 0.045
        if facing == "E":
            box_obj(coll_name, name + "_plate", cx - 0.02, cx + dep,
                    cy - h / 2 - border, cy + h / 2 + border, cz - w / 2 - border, cz + w / 2 + border, "wood_dark")
        else:
            box_obj(coll_name, name + "_plate", cx - dep, cx + 0.02,
                    cy - h / 2 - border, cy + h / 2 + border, cz - w / 2 - border, cz + w / 2 + border, "wood_dark")
    if facing == "S":
        cz += 0.032
    elif facing == "N":
        cz -= 0.032
    elif facing == "E":
        cx += 0.032
    else:
        cx -= 0.032
    return textured_quad(coll_name, name, cx, cy, cz, w, h, facing, texkey)


# ----------------------------------------------------------------------------
# path elevations + terrain
# ----------------------------------------------------------------------------
Z_SOUTH_END = 68.0
Z_NORTH_END = -42.0
Z_1TIANMEN = 56.0
Z_KONGZI = 44.2
Z_TIANJIE = 30.0
Z_ARCH_S = 5.5
Z_ARCH_N = -5.5
Y_SOUTH = -4.10
Y_PLAT = -2.45
Y_TIANJIE = -0.65
Y_NORTH = 2.40

def path_y(z):
    """Nominal walking-surface elevation along the central path (piecewise linear)."""
    if z >= 50.0: return Y_SOUTH
    if z >= 45.4: return Y_SOUTH + (50.0 - z) / 4.6 * 1.65
    if z >= 41.5: return Y_PLAT
    if z >= 30.0: return Y_PLAT + (41.5 - z) / 11.5 * 1.80
    if z >= 20.0: return Y_TIANJIE + (30.0 - z) / 10.0 * 0.65
    if z >= -6.0: return 0.0
    if z >= -26.0: return (-6.0 - z) / 20.0 * Y_NORTH
    return Y_NORTH


def smooth_path_y(z):
    """Smooth monotone version used only for the background hillside."""
    return path_y(max(-30.0, min(66.0, z)))


def terrain_h(x, z):
    h = smooth_path_y(z) - 0.62
    if x < -30.0:
        h += min(9.0, (-30.0 - x) * 0.42)
    if x > 30.0:
        h -= min(3.2, (x - 30.0) * 0.30)
    h += 0.30 * math.sin(x * 0.21) * math.cos(z * 0.17) + 0.16 * math.sin(z * 0.41 + x * 0.1)
    return h


def build_terrain():
    mb = MB("Site_Hillside")
    x0, x1 = -46.0, 40.0
    z0, z1 = -46.0, 70.0
    nx, nz = 26, 34
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    zs = [z0 + (z1 - z0) * j / nz for j in range(nz + 1)]
    vs = []
    for z in zs:
        for x in xs:
            vs.append((x, terrain_h(x, z), z))
    fc = []
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            b = a + 1
            c = a + nx + 1
            d = c + 1
            fc.append((a, c, d, b))
    mb.add_indexed(vs, fc, "grass", True)
    # a darker earth shoulder under the built terraces
    for (ax, bx, az, bz, yy) in [(-32, 30, -18, 20, 0.0)]:
        pass
    ob = realize(mb, C_SITE)
    return ob


# ----------------------------------------------------------------------------
# paving + stair helpers
# ----------------------------------------------------------------------------
def stair_flight(mb, z_top, z_bottom, y_top, y_bottom, n, width, mat_a="paving_c",
                 mat_b="paving_a", edge=0.42):
    """Stone flight descending toward +Z (south).  top edge at z_top, bottom at z_bottom."""
    dz = (z_top - z_bottom) / n
    dy = (y_top - y_bottom) / n
    for i in range(n):
        ys = y_bottom + i * dy
        yt = ys + dy
        zf = z_bottom + (i + 1) * dz
        zn = z_bottom + i * dz
        m = mat_a if i % 2 == 0 else mat_b
        mb.box(-width / 2, width / 2, ys - 0.30, yt, zn, zf, m)
        # front nosing strip (thin lighter band)
        mb.box(-width / 2, width / 2, yt - 0.045, yt + 0.012, zf - 0.06, zf + 0.02, "stone_light")
    # side curbs
    for sx in (-1, 1):
        xa = sx * (width / 2)
        xb = sx * (width / 2 + edge)
        mb.box(min(xa, xb), max(xa, xb), y_bottom - 0.25, y_bottom + 0.34, z_bottom, z_top, "stone_grey")
        # top slope cap
        for i in range(n):
            ys = y_bottom + i * dy
            yt = ys + dy
            zf = z_bottom + (i + 1) * dz
            zn = z_bottom + i * dz
            mb.box(min(xa, xb), max(xa, xb), yt + 0.30, yt + 0.40, zn, zf, "stone_light")


def flat_paving(mb, x0, x1, z0, z1, y, thick=0.35, strip=True, center_w=1.9, seed=1):
    """Flat stone slab paving with long central granite strips and jointed side slabs."""
    rnd = random.Random(seed)
    mb.box(x0, x1, y - thick, y - 0.02, z0, z1, "cobble")
    # central granite runner
    if strip:
        cx0 = -center_w / 2 if x0 < 0 < x1 else None
        if cx0 is not None:
            z = z1
            while z > z0 + 0.05:
                ln = min(rnd.uniform(1.3, 2.1), z - z0)
                m = rnd.choice(["paving_c", "paving_a", "paving_b"])
                mb.box(-center_w / 2, center_w / 2, y - 0.10, y, z - ln + 0.025, z - 0.025, m)
                z -= ln
        # side slabs / band
        for (sx0, sx1) in [(-center_w / 2 - 2.6, -center_w / 2 - 0.02), (center_w / 2 + 0.02, center_w / 2 + 2.6)]:
            if sx0 < x0 or sx1 > x1:
                continue
            z = z1
            while z > z0 + 0.05:
                ln = min(rnd.uniform(0.9, 1.6), z - z0)
                m = rnd.choice(["paving_a", "paving_b"])
                mb.box(sx0, sx1, y - 0.10, y - 0.012, z - ln + 0.03, z - 0.03, m)
                z -= ln
    else:
        # rectangular slabs across full width
        z = z1
        while z > z0 + 0.05:
            ln = min(rnd.uniform(0.8, 1.5), z - z0)
            mb.box(x0, x1, y - 0.10, y, z - ln + 0.02, z - 0.02, rnd.choice(["paving_a", "paving_b"]))
            z -= ln


def build_site():
    build_terrain()
    mb = MB("Site_Path_Steps_Plazas")
    # south plaza in front of 一天门
    flat_paving(mb, -6.0, 6.0, 50.0, 67.0, Y_SOUTH, strip=True, seed=11)
    # 11 steps up to 孔子登临处 platform
    stair_flight(mb, z_top=50.0, z_bottom=44.6, y_top=Y_PLAT - 0.0, y_bottom=Y_SOUTH, n=11,
                 width=5.6, edge=0.45)
    # 孔子登临处 platform (also the base for the archway) - top Y_PLAT
    flat_paving(mb, -5.0, 5.0, 41.5, 44.6, Y_PLAT, strip=False, seed=21)
    # 12 steps from platform to 天阶
    stair_flight(mb, z_top=41.5, z_bottom=30.0, y_top=Y_PLAT, y_bottom=Y_TIANJIE, n=12,
                 width=5.6, edge=0.45)
    # 4 steps from 天阶 to courtyard plaza
    stair_flight(mb, z_top=30.0, z_bottom=20.0, y_top=Y_TIANJIE, y_bottom=0.0, n=4,
                 width=5.6, edge=0.45)
    # courtyard plaza around the gate tower
    flat_paving(mb, -9.0, 9.0, -6.0, 20.0, 0.0, strip=True, seed=31)
    # north steps (16) up the continuing path
    stair_flight(mb, z_top=-6.0, z_bottom=-26.0, y_top=0.0, y_bottom=Y_NORTH, n=16,
                 width=5.6, edge=0.45)
    flat_paving(mb, -3.6, 3.6, -41.0, -26.0, Y_NORTH, strip=True, seed=41)
    # stone edging strips beside the path (drainage channel look)
    for (z0, z1, y) in [(20.0, 30.0, None), (30.0, 41.5, None), (44.6, 50.0, None)]:
        pass
    realize(mb, C_SITE)


# ----------------------------------------------------------------------------
# roof system
# ----------------------------------------------------------------------------
def _roof_prof(kind, eave, ridge, t):
    if kind == "rolled":
        return eave + (ridge - eave) * (math.sin(math.pi * 0.5 * max(0.0, min(1.0, t))) ** 1.15)
    return eave + (ridge - eave) * (max(0.0, min(1.0, t)) ** 1.45)


def _extrude_ngon_xy(mb, pts, z0, z1, m):
    """Extrude a 2D (x,y) polygon along z."""
    n = len(pts)
    mb.face([(x, y, z1) for x, y in pts], m)
    mb.face([(x, y, z0) for x, y in reversed(pts)], m)
    for i in range(n):
        xa, ya = pts[i]
        xb, yb = pts[(i + 1) % n]
        mb.face([(xa, ya, z0), (xb, yb, z0), (xb, yb, z1), (xa, ya, z1)], m)


def _extrude_zy(mb, pts, x0, x1, m):
    """Extrude a 2D (z,y) polygon along x."""
    n = len(pts)
    mb.face([(x0, y, z) for z, y in pts], m)
    mb.face([(x1, y, z) for z, y in reversed(pts)], m)
    for i in range(n):
        za, ya = pts[i]
        zb, yb = pts[(i + 1) % n]
        mb.face([(x0, ya, za), (x0, yb, zb), (x1, yb, zb), (x1, ya, za)], m)


def _ridge_kiss(points_end, flip=False):
    """Outline of a stylised 鸱吻 ridge-end ornament in local (dx, dy) about the ridge end."""
    if flip:
        return [(-x, y) for x, y in points_end]
    return list(points_end)


def tiled_roof(mb, cz, W, D, eave, ridge, kind="hard", tile="tile_grey",
               ridge_mat="tile_dark", row=0.31, corner_up=0.14, nz=8,
               ornaments=True, edge_ridges=True, rafters=True, ends=True):
    """Tile roof in the CURRENT local frame: ridge along X, slopes toward +/-Z.

    W = width along ridge, D = depth across, eave/ridge = absolute Y.
    """
    half = D / 2.0
    hw = W / 2.0

    def ysurf(u, z):
        t = max(0.0, 1.0 - abs(z) / half)
        base = _roof_prof(kind, eave, ridge, t)
        up = corner_up * (abs(u) / max(hw, 1e-6)) ** 6 * (1.0 - t) ** 2
        return base + up

    # ---- base surface (pan tiles) -----------------------------------------
    nxg = 4
    xs = [-hw + 2 * hw * i / nxg for i in range(nxg + 1)]
    zs = [-half + D * j / (2 * nz) for j in range(2 * nz + 1)]
    for i in range(nxg):
        for j in range(2 * nz):
            u0, u1 = xs[i], xs[i + 1]
            z0, z1 = zs[j], zs[j + 1]
            mb.face([(u0, ysurf(u0, z0), z0), (u1, ysurf(u1, z0), z0),
                     (u1, ysurf(u1, z1), z1), (u0, ysurf(u0, z1), z1)], "tile_dark")

    # ---- dark eave fascia line (檐口滴水) ------------------------------------
    for side in (1, -1):
        mb.box(-hw, hw, eave - 0.19, eave - 0.01, side * half - 0.035, side * half + 0.05, "wood_dark")
        mb.box(-hw, hw, eave - 0.23, eave - 0.165, side * half + 0.01, side * half + 0.075, "tile_dark")

    # ---- round tile ridges (瓦垄) + eave end caps ---------------------------
    u = -hw + 0.17
    rowi = 0
    while u <= hw - 0.10:
        row_mat = "tile_hi" if (rowi % 5 == 0) else tile
        rowi += 1
        for side in (1, -1):
            for j in range(nz):
                t0 = j / nz
                t1 = (j + 1) / nz
                za = side * half * (1 - t0)
                zb = side * half * (1 - t1)
                for (zz, t) in ((za, t0), (zb, t1)):
                    pass
                # ring at t0 and t1
                def ring(z):
                    return ((u - 0.077, ysurf(u - 0.077, z) + 0.028, z),
                            (u, ysurf(u, z) + 0.088, z),
                            (u + 0.077, ysurf(u + 0.077, z) + 0.028, z))
                A = ring(za); B = ring(zb)
                mb.face([A[0], A[1], B[1], B[0]], row_mat)
                mb.face([A[1], A[2], B[2], B[1]], row_mat)
            # eave cap (瓦当)
            ze = side * half
            ye = ysurf(u, ze)
            mb.face([(u - 0.077, ye - 0.04, ze), (u + 0.077, ye - 0.04, ze),
                     (u + 0.077, ye + 0.085, ze), (u - 0.077, ye + 0.085, ze)], ridge_mat)
        u += row

    # ---- gable edge ridges (垂脊) ------------------------------------------
    if edge_ridges:
        for sx in (-1, 1):
            ue = sx * (hw - 0.075)
            for side in (1, -1):
                for j in range(nz):
                    t0 = j / nz; t1 = (j + 1) / nz
                    z0 = side * half * (1 - t0); z1 = side * half * (1 - t1)
                    y0 = ysurf(ue, z0) + 0.06; y1 = ysurf(ue, z1) + 0.06
                    mb.face([(ue - 0.11, y0, z0), (ue + 0.11, y0, z0), (ue + 0.11, y1, z1), (ue - 0.11, y1, z1)], ridge_mat)
                    # thin raised side
                    mb.face([(ue - 0.11, y0, z0), (ue - 0.11, y0 + 0.10, z0), (ue - 0.11, y1 + 0.10, z1), (ue - 0.11, y1, z1)], ridge_mat)
                    mb.face([(ue + 0.11, y0, z0), (ue + 0.11, y1, z1), (ue + 0.11, y1 + 0.10, z1), (ue + 0.11, y0 + 0.10, z0)], ridge_mat)

    # ---- main ridge (正脊) ---------------------------------------------------
    if kind == "hard":
        mb.box(-hw - 0.10, hw + 0.10, ridge - 0.04, ridge + 0.30, -0.15, 0.15, ridge_mat)
        mb.box(-hw - 0.02, hw + 0.02, ridge + 0.30, ridge + 0.44, -0.085, 0.085, ridge_mat)
        # decorative repeated ridge studs
        k = 0
        xx = -hw + 0.6
        while xx < hw - 0.4:
            mb.box(xx - 0.07, xx + 0.07, ridge + 0.44, ridge + 0.53, -0.07, 0.07, ridge_mat)
            xx += 0.62
        if ornaments:
            kp = [(-0.18, 0.02), (0.16, 0.02), (0.30, 0.22), (0.30, 0.52), (0.12, 0.78),
                  (-0.10, 0.90), (-0.34, 0.84), (-0.48, 0.64), (-0.40, 0.44), (-0.22, 0.42),
                  (-0.10, 0.54), (0.04, 0.46), (0.02, 0.30), (-0.12, 0.20), (-0.22, 0.14)]
            for sx in (-1, 1):
                pts = []
                for dx, dy in kp:
                    pts.append((sx * (hw - 0.1 + dx * sx), ridge + 0.05 + dy))
                _extrude_ngon_xy(mb, pts, cz - 0.13, cz + 0.13, ridge_mat)
    else:
        # rolled roof: a soft cap strip along the crown
        mb.box(-hw, hw, ridge - 0.02, ridge + 0.14, -0.14, 0.14, ridge_mat)

    # ---- eaves rafters (檐椽) ----------------------------------------------
    if rafters:
        n = max(4, int(W / 0.42))
        for i in range(n + 1):
            ux = -hw + 0.12 + (W - 0.24) * i / n
            for side in (1, -1):
                mb.box(ux - 0.032, ux + 0.032, eave - 0.13, eave - 0.03,
                       side * (half - 0.06), side * (half + 0.20), "wood_red")

    # ---- roof end boards / 悬山 bargeboards --------------------------------
    if ends and kind == "hard":
        for sx in (-1, 1):
            pass
    if ends and kind == "rolled":
        for sx in (-1, 1):
            for side in (1, -1):
                for j in range(nz):
                    t0 = j / nz; t1 = (j + 1) / nz
                    za = side * half * (1 - t0); zb = side * half * (1 - t1)
                    ya = _roof_prof(kind, eave, ridge, t0); yb = _roof_prof(kind, eave, ridge, t1)
                    mb.face([(sx * hw, ya - 0.26, za), (sx * hw, ya + 0.02, za),
                             (sx * hw, yb + 0.02, zb), (sx * hw, yb - 0.26, zb)], "wood_red")


# ----------------------------------------------------------------------------
# facade details
# ----------------------------------------------------------------------------
def lattice_leaf(mb, x0, x1, y0, y1, z, bottom=0.0, mat="wood_red", nv=None):
    """One 隔扇 leaf: frame + optional solid 裙板 + square lattice field."""
    fr = 0.052
    mb.face([(x0, y0, z - 0.055), (x1, y0, z - 0.055), (x1, y1, z - 0.055), (x0, y1, z - 0.055)], "void")
    mb.box(x0, x1, y1 - fr, y1, z - 0.028, z + 0.028, mat)
    mb.box(x0, x1, y0, y0 + fr, z - 0.028, z + 0.028, mat)
    mb.box(x0, x0 + fr, y0, y1, z - 0.028, z + 0.028, mat)
    mb.box(x1 - fr, x1, y0, y1, z - 0.028, z + 0.028, mat)
    yb = y0 + fr
    if bottom > 0:
        yb = y0 + bottom
        mb.box(x0 + fr, x1 - fr, y0 + fr, yb, z - 0.035, z + 0.018, mat)
        mb.box(x0 + fr + 0.05, x1 - fr - 0.05, y0 + fr + 0.06, yb - 0.06, z + 0.018, z + 0.032, "wood_dark")
        mb.box(x0 + fr, x1 - fr, yb - 0.03, yb + 0.03, z - 0.03, z + 0.035, mat)
    if y1 - yb > 0.25:
        w = x1 - x0 - 2 * fr
        h = y1 - fr - yb
        if nv is None:
            nv = max(2, int(round(w / 0.135)))
        for i in range(1, nv):
            xx = x0 + fr + w * i / nv
            mb.box(xx - 0.0105, xx + 0.0105, yb + 0.01, y1 - fr - 0.01, z - 0.012, z + 0.018, mat)
        nh = max(2, int(round(h / 0.19)))
        for j in range(1, nh):
            yy = yb + h * j / nh
            mb.box(x0 + fr + 0.005, x1 - fr - 0.005, yy - 0.0105, yy + 0.0105, z - 0.012, z + 0.022, mat)


def _tex_quad_local(mb, coll_name, name, cx, cy, cz, w, h, texkey):
    corners = [(cx - w / 2, cy - h / 2, cz), (cx + w / 2, cy - h / 2, cz),
               (cx + w / 2, cy + h / 2, cz), (cx - w / 2, cy + h / 2, cz)]
    pts = [mb._p(p) for p in corners]
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for li, (u, v) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = (u, v)
    me.materials.append(texmat(texkey))
    ob = bpy.data.objects.new(name, me)
    coll(coll_name).objects.link(ob)
    return ob


def plaque_local(mb, coll_name, name, cx, cy, cz, w, h, texkey, border=0.05):
    mb.box(cx - w / 2 - border, cx + w / 2 + border, cy - h / 2 - border, cy + h / 2 + border,
           cz - 0.035, cz + 0.045, "wood_dark")
    return _tex_quad_local(mb, coll_name, name, cx, cy, cz + 0.052, w, h, texkey)


def flower_panel(mb, x0, x1, y0, y1, z, mat="wood_red"):
    """Window-sill / 绦环板-like horizontal panel strip."""
    mb.box(x0, x1, y0, y1, z - 0.03, z + 0.03, mat)
    mb.box(x0 + 0.05, x1 - 0.05, y0 + 0.05, y1 - 0.05, z + 0.03, z + 0.045, "wood_dark")


def dougong_unit(mb, x, z, y, scale=1.0, mats=("paint_green", "paint_blue")):
    """Two-tier Qing-style bracket set: 大斗 + crossing 拱 + 升 + upper 拱."""
    s = scale
    mb.box(x - 0.16 * s, x + 0.16 * s, y, y + 0.12 * s, z - 0.16 * s, z + 0.16 * s, mats[0])
    mb.box(x - 0.40 * s, x + 0.40 * s, y + 0.12 * s, y + 0.23 * s, z - 0.09 * s, z + 0.09 * s, mats[1])
    mb.box(x - 0.09 * s, x + 0.09 * s, y + 0.12 * s, y + 0.23 * s, z - 0.34 * s, z + 0.34 * s, mats[1])
    for dx in (-0.32, 0.0, 0.32):
        mb.box(x + dx * s - 0.065 * s, x + dx * s + 0.065 * s, y + 0.23 * s, y + 0.32 * s,
               z - 0.06 * s, z + 0.06 * s, mats[0])
    for dz in (-0.27, 0.27):
        mb.box(x - 0.065 * s, x + 0.065 * s, y + 0.23 * s, y + 0.32 * s,
               z + dz * s - 0.065 * s, z + dz * s + 0.065 * s, mats[0])
    # upper tier (耍头 / 二跳拱)
    mb.box(x - 0.30 * s, x + 0.30 * s, y + 0.32 * s, y + 0.40 * s, z - 0.07 * s, z + 0.07 * s, mats[0])
    mb.box(x - 0.07 * s, x + 0.07 * s, y + 0.32 * s, y + 0.40 * s, z - 0.23 * s, z + 0.23 * s, mats[0])
    mb.box(x - 0.12 * s, x + 0.12 * s, y + 0.40 * s, y + 0.48 * s, z - 0.09 * s, z + 0.09 * s, mats[1])


# ----------------------------------------------------------------------------
# main hall builder (local frame: front = +Z, ridge along X; rot handled by MB xf)
# ----------------------------------------------------------------------------
def hall(mb, coll_name, *, W, D, floor, plat, eave, ridge, bays=None,
         porch=0.0, porch_eave=None, porch_ridge=None, roof_kind="hard",
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), open_center=False, blank_bays=(),
         door_h=2.55, window_bottom=0.95, window_top=2.48,
         plaque_tex=None, plaque_w=1.9, plaque_h=0.64, plaque_y=None,
         plaque_name="plaque", step_w=None, column_r=0.19,
         dougong=True, caihua=True, plaque_backzone=True, plaque_on_beam=False):
    """Build a 3-bay hall. Caller sets mb.set_xf(cx, cz, rot_deg) first."""
    if bays is None:
        bays = [W / 3.0] * 3
    if abs(sum(bays) - W) > 1e-6:
        W = sum(bays)
    hw = W / 2.0
    xs = [-hw]
    for b in bays:
        xs.append(xs[-1] + b)
    fy = floor + plat
    # ---- platform + steps ---------------------------------------------------
    pxw = hw + 0.36
    pz0, pz1 = -D / 2 - 0.36, D / 2 + 0.36
    mb.box(-pxw, pxw, floor - 0.15, fy - 0.055, pz0, pz1, "stone_grey")
    mb.box(-pxw - 0.025, pxw + 0.025, fy - 0.055, fy, pz0 - 0.025, pz1 + 0.025, "stone_light")
    if step_w is None:
        step_w = bays[door_bay] * 0.82
    for k in range(1, 4):
        top = floor + plat * (4 - k) / 4.0
        z_a = pz1 + 0.022 + (k - 1) * 0.30
        z_b = z_a + 0.30
        mb.box(-step_w / 2, step_w / 2, floor - 0.05, top, z_a, z_b, "stone_light")
        mb.box(-step_w / 2, step_w / 2, top - 0.035, top + 0.012, z_b - 0.06, z_b + 0.02, "stone_grey")

    # ---- roof extents -------------------------------------------------------
    if porch > 0:
        rc = -porch / 2.0
        rd = D - porch + 1.25
        front_z = D / 2.0 - porch
    else:
        rc = 0.0
        rd = D + 1.25
        front_z = D / 2.0 - 0.10
    # gable walls follow the main roof
    zl = rc - rd / 2.0
    zr = rc + rd / 2.0
    poly = [(zl, fy)]
    for i in range(17):
        z = zl + (zr - zl) * i / 16.0
        t = max(0.0, 1.0 - abs(z - rc) / (rd / 2.0))
        yy = _roof_prof(roof_kind, eave, ridge, t) + 0.16
        poly.append((z, yy))
    poly.append((zr, fy))
    for sxn in (-1, 1):
        x_in = sxn * (hw - 0.42)
        x_out = sxn * hw
        _extrude_zy(mb, poly, min(x_in, x_out), max(x_in, x_out), gable_mat)

    # ---- back wall -----------------------------------------------------------
    mb.box(-hw, hw, fy, eave - 0.05, -D / 2.0, -D / 2.0 + 0.36, wall_mat)

    # ---- front facade -------------------------------------------------------
    zf = front_z
    for i in range(3):
        x0, x1 = xs[i] + 0.02, xs[i + 1] - 0.02
        bw = x1 - x0
        if i == door_bay and i not in blank_bays:
            # opening header
            mb.box(x0, x1, fy + door_h, eave - 0.02, zf - 0.13, zf + 0.13, wall_mat)
            # threshold
            mb.box(x0, x1, fy - 0.02, fy + 0.13, zf - 0.16, zf + 0.22, "stone_light")
            # 4 door leaves; optionally leave the 2 centre leaves open
            leaves = 4
            lw = (bw - 0.12) / leaves
            for li in range(leaves):
                if open_center and li in (1, 2):
                    continue
                lx0 = x0 + 0.06 + li * lw
                lx1 = lx0 + lw - 0.018
                lattice_leaf(mb, lx0, lx1, fy + 0.10, fy + door_h - 0.02, zf + 0.04,
                             bottom=0.88, mat="wood_red")
            # upper 横披 lattice strip
            mb.box(x0 + 0.08, x1 - 0.08, fy + door_h - 0.35, fy + door_h - 0.32, zf - 0.01, zf + 0.07, "wood_red")
        elif i in window_bays:
            mb.box(x0, x1, fy, fy + window_bottom, zf - 0.12, zf + 0.12, wall_mat)
            mb.box(x0, x1, fy + window_bottom - 0.05, fy + window_bottom + 0.05, zf - 0.14, zf + 0.22, "stone_light")
            mb.box(x0, x1, fy + window_top, eave - 0.02, zf - 0.13, zf + 0.13, wall_mat)
            nleaf = 4
            lw = (bw - 0.12) / nleaf
            for li in range(nleaf):
                lx0 = x0 + 0.06 + li * lw
                lx1 = lx0 + lw - 0.018
                lattice_leaf(mb, lx0, lx1, fy + window_bottom + 0.08, fy + window_top - 0.03, zf + 0.04,
                             bottom=0.22, mat="wood_red")
        else:
            mb.box(x0, x1, fy, eave - 0.02, zf - 0.14, zf + 0.14, wall_mat)

    # ---- columns -------------------------------------------------------------
    z_col = D / 2.0 - 0.15
    col_top = eave - 0.55
    zlines = [z_col]
    if porch > 0:
        zlines.append(front_z - 0.15)
    for zc in zlines:
        for xc in xs:
            # stone base
            mb.box(xc - 0.31, xc + 0.31, fy, fy + 0.14, zc - 0.31, zc + 0.31, "stone_light")
            cylinder(mb, xc, zc, fy + 0.14, fy + 0.26, 0.27, 0.24, "stone_grey", 12)
            cylinder(mb, xc, zc, fy + 0.26, col_top, column_r, column_r * 0.93, "wood_red", 12)
            # simple capital
            mb.box(xc - 0.27, xc + 0.27, col_top - 0.03, col_top + 0.10, zc - 0.27, zc + 0.27, "wood_red")

    # ---- beams / caihua -------------------------------------------------------
    for zc in zlines:
        mb.box(-hw - 0.08, hw + 0.08, eave - 1.02, eave - 0.54, zc - 0.20, zc + 0.20, "paint_blue")
        mb.box(-hw - 0.08, hw + 0.08, eave - 0.54, eave - 0.42, zc - 0.24, zc + 0.24, "wood_red")
        if caihua:
            _tex_quad_local(mb, coll_name, mb.name + "_caihua_%d" % int(abs(zc) * 10),
                            -0.0, eave - 0.78, zc + 0.205, W * 0.985, 0.47, "caihua")
            # gold trim lines
            mb.box(-hw, hw, eave - 0.60, eave - 0.575, zc + 0.20, zc + 0.235, "gold")
            mb.box(-hw, hw, eave - 0.975, eave - 0.95, zc + 0.20, zc + 0.235, "gold")

    # ---- 雀替 brackets at column / beam corners --------------------------------
    for i, xc in enumerate(xs):
        for sgn in (-1, 1):
            if (i == 0 and sgn == -1) or (i == len(xs) - 1 and sgn == 1):
                continue
            bx0 = xc + sgn * 0.21
            bx1 = xc + sgn * 0.62
            mb.box(min(bx0, bx1), max(bx0, bx1), eave - 1.26, eave - 1.02, z_col - 0.07, z_col + 0.11, "paint_green")
            mb.box(min(bx0, bx1) + 0.05, max(bx0, bx1) - 0.05, eave - 1.30, eave - 1.26, z_col - 0.05, z_col + 0.09, "gold")

    # ---- bracket sets ---------------------------------------------------------
    if dougong:
        dg_x = []
        for i in range(len(xs)):
            dg_x.append(xs[i])
            if i < len(xs) - 1:
                dg_x.append((xs[i] + xs[i + 1]) / 2.0 + 0.25)
        for i, xc in enumerate(dg_x):
            xc = max(-hw + 0.3, min(hw - 0.3, xc))
            dougong_unit(mb, xc, z_col, eave - 0.42, 0.95,
                         ("paint_green" if i % 2 == 0 else "paint_blue", "paint_blue" if i % 2 == 0 else "paint_green"))

    # ---- roofs ---------------------------------------------------------------
    tiled_roof(mb, rc, W + 0.12, rd, eave, ridge, kind=roof_kind, corner_up=0.13)
    if porch > 0:
        pe = porch_eave if porch_eave is not None else eave - 0.72
        pr = porch_ridge if porch_ridge is not None else ridge - 1.55
        pcz = (front_z - 0.35 + D / 2.0 + 0.95) / 2.0
        pd = (D / 2.0 + 0.95) - (front_z - 0.35)
        tiled_roof(mb, pcz, W + 0.66, pd, pe, pr, kind="rolled", corner_up=0.12)
        # small end posts for the porch roof
        for sxn in (-1, 1):
            mb.box(sxn * (hw + 0.22) - 0.06, sxn * (hw + 0.22) + 0.06, pe - 0.20, pe + 0.02,
                   D / 2.0 + 0.72, D / 2.0 + 0.84, "wood_red")

    # ---- plaque ---------------------------------------------------------------
    if plaque_tex is not None:
        py = plaque_y if plaque_y is not None else fy + door_h + 0.62
        pz = (z_col + 0.26) if plaque_on_beam else (zf + 0.16)
        plaque_local(mb, coll_name, mb.name + "_" + plaque_name, 0.0, py, pz, plaque_w, plaque_h, plaque_tex)

    return {"fy": fy, "front_z": front_z, "z_col": z_col, "xs": xs}


# ----------------------------------------------------------------------------
# 飞云阁 — gate tower straddling the climbing path
# ----------------------------------------------------------------------------
def build_feiyun():
    mb = MB("Structure_FeiyunGateTower")
    W, D, top = 11.6, 11.0, 5.65
    r, yc = 1.475, 1.125
    zS, zN = D / 2.0, -D / 2.0
    # --- front / back walls with semicircular arch opening --------------------
    xsamp = []
    for i in range(4):
        xsamp.append(-W / 2 + (W / 2 - r) * i / 4.0)
    for i in range(25):
        th = math.pi * i / 24.0
        xsamp.append(r * math.cos(th))
    for i in range(4):
        xsamp.append(r + (W / 2 - r) * i / 4.0)
    xsamp = sorted(set(round(v, 5) for v in xsamp))

    def arch_bottom(x):
        ax = abs(x)
        if ax < r:
            return yc + math.sqrt(max(0.0, r * r - ax * ax))
        return 0.0

    for zface, flip in ((zS, False), (zN, True)):
        for i in range(len(xsamp) - 1):
            xa, xb = xsamp[i], xsamp[i + 1]
            ya, yb = arch_bottom(xa), arch_bottom(xb)
            if flip:
                mb.face([(xb, yb, zface), (xa, ya, zface), (xa, top, zface), (xb, top, zface)], "red_plaster")
            else:
                mb.face([(xa, ya, zface), (xb, yb, zface), (xb, top, zface), (xa, top, zface)], "red_plaster")
    # side walls
    mb.box(-W / 2, -W / 2 + 0.28, 0, top, zN, zS, "red_plaster")
    mb.box(W / 2 - 0.28, W / 2, 0, top, zN, zS, "red_plaster")
    # top slab / platform floor
    mb.box(-W / 2 - 0.05, W / 2 + 0.05, top - 0.22, top, zN - 0.05, zS + 0.05, "stone_grey")
    mb.box(-W / 2 - 0.10, W / 2 + 0.10, top - 0.08, top, zN - 0.10, zS + 0.10, "stone_light")

    # --- stone arch ring (拱券脸) on both faces + jambs -----------------------
    for zface, sign in ((zS, 1), (zN, -1)):
        n = 22
        for i in range(n):
            t0 = math.pi * i / n
            t1 = math.pi * (i + 1) / n
            xa0, ya0 = r * math.cos(t0), yc + r * math.sin(t0)
            xa1, ya1 = r * math.cos(t1), yc + r * math.sin(t1)
            xb0, yb0 = (r + 0.36) * math.cos(t0), yc + (r + 0.36) * math.sin(t0)
            xb1, yb1 = (r + 0.36) * math.cos(t1), yc + (r + 0.36) * math.sin(t1)
            zz = zface + sign * 0.035
            mb.face([(xa0, ya0, zz), (xa1, ya1, zz), (xb1, yb1, zz), (xb0, yb0, zz)], "stone_grey")
        for sx in (-1, 1):
            mb.box(sx * (r + 0.02), sx * (r + 0.40), 0, yc + 0.05,
                   zface + sign * 0.02 - 0.05, zface + sign * 0.02 + 0.05, "stone_grey")
    # vault surface
    nv = 18
    for i in range(nv):
        t0 = math.pi * i / nv; t1 = math.pi * (i + 1) / nv
        x0, y0 = r * math.cos(t0), yc + r * math.sin(t0)
        x1, y1 = r * math.cos(t1), yc + r * math.sin(t1)
        for za, zb in ((zS, zS - 3.6), (zS - 3.6, zN + 3.6), (zN + 3.6, zN)):
            mb.face([(x0, y0, za), (x1, y1, za), (x1, y1, zb), (x0, y0, zb)], "red_dark")
        # an inner stone trim line near each face
    # floor slab inside the tunnel
    mb.box(-r, r, -0.05, 0.045, zN, zS, "paving_a")

    # --- balustrade (花砖栏杆) on wall top -----------------------------------
    bz = zS - 0.16
    mb.box(-W / 2, W / 2, top, top + 0.16, bz - 0.12, bz + 0.12, "brick_blue")
    mb.box(-W / 2, W / 2, top + 0.86, top + 1.0, bz - 0.14, bz + 0.14, "brick_blue")
    npost = 8
    for i in range(npost + 1):
        px = -W / 2 + W * i / npost
        mb.box(px - 0.15, px + 0.15, top, top + 1.12, bz - 0.16, bz + 0.16, "brick_blue")
        mb.box(px - 0.20, px + 0.20, top + 1.12, top + 1.22, bz - 0.20, bz + 0.20, "stone_light")
    for i in range(npost):
        xa = -W / 2 + W * i / npost + 0.22
        xb = -W / 2 + W * (i + 1) / npost - 0.22
        # lattice panel: 3 rows of diagonal crosses
        for k in range(3):
            cx = xa + (xb - xa) * (k + 0.5) / 3.0
            rot_box(mb, cx - 0.12, top + 0.51, bz, 0.42, 0.09, 0.09, "brick_blue", ry_deg=45)
            rot_box(mb, cx + 0.12, top + 0.51, bz, 0.42, 0.09, 0.09, "brick_blue", ry_deg=-45)
    # also low parapet along the two side edges of the platform
    for sx in (-1, 1):
        mb.box(sx * (W / 2 - 0.14) - 0.13, sx * (W / 2 - 0.14) + 0.13, top, top + 0.85,
               zN + 0.2, zS - 0.3, "brick_blue")

    # --- 匾额 红门 -------------------------------------------------------------
    plaque("01_FeiyunPavilion", "Plaque_Hongmen", 0.0, 3.86, zS + 0.055, 1.42, 0.62, "S", "plaque_hongmen")
    # 飞云阁另外三处有据题刻：蓬元洞天（石刻）、梯雲（匾）、普門圓應（乾隆十三年赐额，北面）
    plaque("01_FeiyunPavilion", "Plaque_PengyuanDongtian", -2.62, 2.02, zS + 0.035, 1.08, 0.46, "S", "plaque_pengyuan")
    mb.box(-3.94, -3.30, 2.36, 3.46, zS - 0.01, zS + 0.06, "wood_dark")
    textured_quad("01_FeiyunPavilion", "Plaque_Tiyun", -3.62, 2.91, zS + 0.068, 0.40, 1.00, "S", "plaque_tiyun")
    plaque("01_FeiyunPavilion", "Plaque_PumenYuanying", 0.0, 3.86, zN - 0.005, 1.42, 0.56, "N", "plaque_pumen")

    # --- upper pavilion: 3 bays, 8.1 m wide, 6.82 m deep, front porch ---------
    mb.set_xf(0.0, -0.15, 0.0)
    hall(mb, "01_FeiyunPavilion", W=8.1, D=6.82, floor=top, plat=0.30,
         eave=9.20, ridge=11.5, bays=[2.7, 2.7, 2.7],
         porch=1.95, porch_eave=8.55, porch_ridge=9.85,
         wall_mat="wood_red", gable_mat="wood_red",
         door_bay=1, window_bays=(0, 2), door_h=2.20,
         plaque_tex="plaque_feiyun", plaque_w=1.7, plaque_h=0.62,
         plaque_y=8.42, plaque_name="Plaque_Feiyun", plaque_on_beam=True,
         step_w=2.6, column_r=0.17)
    mb.clear_xf()

    # --- west-side stone stair to the west court ------------------------------
    st = MB("Structure_FeiyunWestStair")
    x0, x1 = -7.55, -5.85
    z0, z1 = 2.35, 3.65
    nstep = 18
    for i in range(nstep):
        yy = 0.50 + (i + 1) * (5.65 - 0.50) / nstep
        xx0 = x1 - (i + 1) * (x1 - x0) / nstep
        xx1 = x1 - i * (x1 - x0) / nstep
        st.box(xx0, xx1, 0.35, yy, z0, z1, "stone_light" if i % 2 else "stone_grey")
    st.box(x0 - 0.16, x0, 0.0, 5.75, z0, z1, "stone_grey")
    st.box(x0 - 0.16, x1, 5.65, 5.90, z0 - 0.16, z0, "stone_grey")
    st.box(x0 - 0.16, x1, 5.65, 5.90, z1, z1 + 0.16, "stone_grey")
    realize(st, C_FEIYUN)

    realize(mb, C_FEIYUN)


# ----------------------------------------------------------------------------
# stone archways (一天门 / 孔子登临处 / 天阶 / 红门宫坊)
# ----------------------------------------------------------------------------
def _stone_base(mb, x, zc, gy, w=0.85):
    mb.box(x - w / 2, x + w / 2, gy - 0.1, gy + 0.20, zc - w / 2, zc + w / 2, "stone_grey")
    mb.box(x - w / 2 + 0.12, x + w / 2 - 0.12, gy + 0.20, gy + 0.32, zc - w / 2 + 0.12, zc + w / 2 - 0.12, "stone_light")


def _stone_drum(mb, cx, zc, gy, r=0.42, thick=0.26, baseh=0.62, side=1, lion=False):
    """抱鼓石 with a vertical disc in the Y-Z plane."""
    mb.box(cx - 0.19, cx + 0.19, gy, gy + baseh, zc - 0.34, zc + 0.34, "stone_light")
    cy = gy + baseh + r * 0.55
    n = 20
    pts = [(zc + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    _extrude_zy(mb, pts, cx - thick / 2, cx + thick / 2, "stone_light")
    # small centre boss on both faces
    for sxx in (cx - thick / 2 - 0.02, cx + thick / 2 - 0.02):
        mb.box(sxx, sxx + 0.045, cy - 0.11, cy + 0.11, zc - 0.11, zc + 0.11, "stone_grey")
    if lion:
        ly = gy + baseh + 2 * r * 0.62 + 0.08
        mb.box(cx - 0.14, cx + 0.14, ly - 0.06, ly + 0.30, zc - 0.20, zc + 0.20, "stone_grey")
        blob(mb, cx, ly + 0.40, zc + 0.04, 0.13, 0.15, 0.15, "stone_grey", n=8, rings=5)
        mb.box(cx - 0.10, cx + 0.10, ly + 0.30, ly + 0.44, zc + 0.06, zc + 0.20, "stone_grey")


def _stone_roof(mb, zc, W, D, eave, ridge, z_off=0.0):
    tiled_roof(mb, zc, W, D, eave, ridge, kind="hard", tile="stone_grey", ridge_mat="stone_grey",
               row=0.33, corner_up=0.07, ornaments=False, rafters=False, edge_ridges=False, nz=5)
    mb.box(-W / 2 - 0.05, W / 2 + 0.05, ridge - 0.02, ridge + 0.22, zc - 0.13, zc + 0.13, "stone_dark")
    for sx in (-1, 1):
        xb = sx * (W / 2 - 0.22)
        mb.box(xb - 0.16, xb + 0.16, ridge + 0.20, ridge + 0.62, zc - 0.13, zc + 0.13, "stone_dark")
        mb.box(xb - 0.20, xb + 0.20, ridge + 0.55, ridge + 0.72, zc - 0.15, zc + 0.15, "stone_grey")


def build_yitianmen():
    mb = MB("Structure_YitianmenPaifang")
    zc = Z_1TIANMEN; gy = Y_SOUTH
    # columns: total 3.55 wide, clear 2.65; square 0.40
    for sx in (-1, 1):
        x = sx * 1.57
        _stone_base(mb, x, zc, gy, 0.86)
        mb.box(x - 0.20, x + 0.20, gy + 0.30, gy + 3.28, zc - 0.20, zc + 0.20, "stone_grey")
        mb.box(x - 0.25, x + 0.25, gy + 3.22, gy + 3.38, zc - 0.25, zc + 0.25, "stone_light")
        _stone_drum(mb, x + sx * 0.52, zc, gy, r=0.40, thick=0.24, baseh=0.60, side=sx)
    # 额枋 / 额板
    mb.box(-2.02, 2.02, gy + 3.30, gy + 3.74, zc - 0.22, zc + 0.22, "stone_grey")
    mb.box(-1.14, 1.14, gy + 3.72, gy + 4.10, zc - 0.26, zc + 0.26, "stone_light")
    # 4 大斗
    for dx in (-0.86, -0.29, 0.29, 0.86):
        mb.box(dx - 0.14, dx + 0.14, gy + 4.10, gy + 4.30, zc - 0.20, zc + 0.20, "stone_grey")
    _stone_roof(mb, zc, 4.15, 1.15, gy + 4.30, gy + 4.70)
    # plaque
    textual = textured_quad("04_ArchGroup", "Plaque_Yitianmen", 0, gy + 3.90, zc + 0.275, 1.86, 0.53, "S", "plaque_yitianmen")
    # base platform strip
    mb.box(-2.3, 2.3, gy - 0.12, gy + 0.06, zc - 0.62, zc + 0.62, "stone_grey")
    realize(mb, C_ARCH)


def build_kongzi():
    mb = MB("Structure_KongziDenglinPaifang")
    zc = Z_KONGZI; gy = Y_PLAT
    # four columns: outer at +/-3.20, inner at +/-1.72 (all 0.40 sq)
    cols = [-3.20, -1.72, 1.72, 3.20]
    for i, x in enumerate(cols):
        _stone_base(mb, x, zc, gy, 0.88)
        hh = 4.35 if i in (0, 3) else 4.90
        mb.box(x - 0.20, x + 0.20, gy + 0.30, gy + hh, zc - 0.20, zc + 0.20, "stone_grey")
        mb.box(x - 0.25, x + 0.25, gy + hh - 0.10, gy + hh + 0.08, zc - 0.25, zc + 0.25, "stone_light")
        # drum stones on the outside of the outer columns
        if i == 0:
            _stone_drum(mb, x - 0.56, zc, gy, r=0.46, thick=0.28, baseh=0.66, side=-1, lion=True)
        if i == 3:
            _stone_drum(mb, x + 0.56, zc, gy, r=0.46, thick=0.28, baseh=0.66, side=1, lion=True)
        if i == 1:
            _stone_drum(mb, x + 0.48, zc, gy, r=0.36, thick=0.22, baseh=0.50, side=1, lion=False)
        if i == 2:
            _stone_drum(mb, x - 0.48, zc, gy, r=0.36, thick=0.22, baseh=0.50, side=-1, lion=False)
    # ---- central bay ----
    mb.box(-2.15, 2.15, gy + 4.05, gy + 4.52, zc - 0.24, zc + 0.24, "stone_grey")   # 额枋
    mb.box(-1.85, 1.85, gy + 4.50, gy + 5.04, zc - 0.28, zc + 0.28, "stone_light")  # 额板
    for dx in (-1.05, -0.35, 0.35, 1.05):
        mb.box(dx - 0.19, dx + 0.19, gy + 5.02, gy + 5.33, zc - 0.22, zc + 0.22, "stone_grey")
    for dx in (-0.70, 0.70):
        mb.box(dx - 0.10, dx + 0.10, gy + 5.32, gy + 5.42, zc - 0.12, zc + 0.12, "stone_dark")
    # 五脊石顶
    _stone_roof(mb, zc, 5.15, 1.35, gy + 5.40, gy + 6.02)
    # ---- side bays ----
    for sx in (-1, 1):
        xa = sx * 1.95; xb = sx * 3.24
        mb.box(min(xa, xb), max(xa, xb), gy + 4.02, gy + 4.42, zc - 0.20, zc + 0.20, "stone_grey")
        mb.box(sx * 2.60 - 0.55, sx * 2.60 + 0.55, gy + 4.40, gy + 4.78, zc - 0.22, zc + 0.22, "stone_light")
        for dx in (2.30, 2.90):
            mb.box(sx * dx - 0.12, sx * dx + 0.12, gy + 4.76, gy + 4.96, zc - 0.16, zc + 0.16, "stone_grey")
        _stone_roof(mb, zc, 1.78, 0.95, gy + 4.95, gy + 5.25)
    # ---- 匾额 + 柱联 ----
    textured_quad("04_ArchGroup", "Plaque_Kongzi", 0, gy + 4.78, zc + 0.295, 3.05, 0.52, "S", "plaque_kongzi")
    # couplets on the two inner columns' south faces
    # 上联 素王獨步傳千古 on the RIGHT (east) column, 下联 聖主遙臨慶萬年 on the LEFT (west)
    textured_quad("04_ArchGroup", "Couplet_ShangLian_East", 1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_south")
    textured_quad("04_ArchGroup", "Couplet_XiaLian_West", -1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_north")
    # platform
    mb.box(-3.8, 3.8, gy - 0.15, gy + 0.06, zc - 0.75, zc + 0.75, "stone_grey")
    realize(mb, C_ARCH)


def build_tianjie():
    mb = MB("Structure_TianjiePaifang")
    zc = Z_TIANJIE; gy = Y_TIANJIE
    for sx in (-1, 1):
        x = sx * 1.42
        _stone_base(mb, x, zc, gy, 0.80)
        # octagonal columns
        cylinder(mb, x, zc, gy + 0.28, gy + 4.05, 0.21, 0.19, "stone_grey", 8, smooth=False)
        mb.box(x - 0.25, x + 0.25, gy + 3.98, gy + 4.18, zc - 0.25, zc + 0.25, "stone_light")
        _stone_drum(mb, x + sx * 0.54, zc, gy, r=0.40, thick=0.24, baseh=0.58, side=sx, lion=(sx == 1))
    mb.box(-1.85, 1.85, gy + 4.10, gy + 4.54, zc - 0.21, zc + 0.21, "stone_grey")
    mb.box(-0.95, 0.95, gy + 4.52, gy + 4.96, zc - 0.24, zc + 0.24, "stone_light")
    for dx in (-0.62, -0.21, 0.21, 0.62):
        mb.box(dx - 0.14, dx + 0.14, gy + 4.94, gy + 5.15, zc - 0.17, zc + 0.17, "stone_grey")
    _stone_roof(mb, zc, 4.18, 1.15, gy + 5.14, gy + 6.0)
    textured_quad("04_ArchGroup", "Plaque_Tianjie", 0, gy + 4.74, zc + 0.255, 1.42, 0.72, "S", "plaque_tianjie")
    # 天阶坊柱联（高应芳，明嘉靖四十三年）：上聯在東（右），下聯在西（左）
    textured_quad("04_ArchGroup", "Couplet_Tianjie_ShangLian_East", 1.42, gy + 2.15, zc + 0.235, 0.27, 1.86, "S", "couplet_tj_upper")
    textured_quad("04_ArchGroup", "Couplet_Tianjie_XiaLian_West", -1.42, gy + 2.15, zc + 0.235, 0.27, 1.86, "S", "couplet_tj_lower")
    mb.box(-2.2, 2.2, gy - 0.12, gy + 0.05, zc - 0.60, zc + 0.60, "stone_grey")
    realize(mb, C_ARCH)


def build_hongmengong_fang():
    """红门宫坊 — two-column stone archway in front of the west-court gate, facing EAST."""
    mb = MB("Structure_HongmengongPaifang")
    mb.set_xf(-7.30, 6.00, 90.0)   # local +Z -> world +X (east)
    gy = 0.42  # plinth top (on the gate landing)
    for sx in (-1, 1):
        x = sx * 1.26
        _stone_base(mb, x, 0.0, gy - 0.42, 0.72)
        mb.box(x - 0.16, x + 0.16, gy + 0.18, gy + 2.72, -0.16, 0.16, "stone_red")
        mb.box(x - 0.22, x + 0.22, gy + 2.66, gy + 2.84, -0.22, 0.22, "stone_light")
        _stone_drum(mb, x + sx * 0.46, 0.0, gy, r=0.38, thick=0.22, baseh=0.52, side=sx)
    # 额枋 with 红门宫 + 瞻岩初步 plaques
    mb.box(-1.68, 1.68, gy + 2.72, gy + 3.20, -0.20, 0.20, "stone_red")
    mb.box(-1.45, 1.45, gy + 3.20, gy + 3.88, -0.22, 0.22, "stone_red")
    for dx in (-0.95, -0.32, 0.32, 0.95):
        mb.box(dx - 0.15, dx + 0.15, gy + 3.86, gy + 4.06, -0.18, 0.18, "stone_grey")
    _stone_roof(mb, 0.0, 3.9, 1.05, gy + 4.05, gy + 4.35)
    # two-tier plaque (红门宫 above; 瞻岩初步 below on the lintel)
    plaque_local(mb, "04_ArchGroup", "Plaque_HongmengongFang", 0, gy + 3.54, 0.235, 1.95, 0.55, "plaque_hongmengong", border=0.035)
    plaque_local(mb, "04_ArchGroup", "Plaque_ZhanyanChubu", 0, gy + 2.96, 0.225, 1.62, 0.40, "plaque_zhanyan", border=0.03)
    # 红门宫坊御制联（康熙五十二年）：上聯在北（面西时右）、下聯在南（左）
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_ShangLian_North", -1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_upper")
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_XiaLian_South", 1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_lower")
    # 落款: 康熙癸己秋月吉立 / 山西汾州府汾阳县 (tsgw 2023)
    mb.box(0.60, 1.02, gy + 2.74, gy + 3.20, 0.20, 0.27, "wood_dark")
    _tex_quad_local(mb, "04_ArchGroup", "Inscription_Fang_Luokuan", 0.81, gy + 2.97, 0.278, 0.36, 0.42, "fang_luokuan")
    mb.clear_xf()
    realize(mb, C_ARCH)


def build_arch_group():
    build_yitianmen()
    build_kongzi()
    build_tianjie()
    build_hongmengong_fang()
    # ---- flanking steles: 第一山 (west) / 登高必自 (east) ----
    mb2 = MB("Structure_Steles_Diyishan_Denggaobizi")
    for sx, tex, nm in [(-1, "stele_diyishan", "Stele_Diyishan"), (1, "stele_denggaobizi", "Stele_Denggaobizi")]:
        cx = sx * 6.2
        cz = 42.6
        gy = Y_PLAT
        mb2.box(cx - 0.70, cx + 0.70, gy, gy + 0.24, cz - 0.45, cz + 0.45, "stone_grey")
        # stone slab: rectangle with rounded top in X-Y, extruded z
        n = 12
        pts = [(cx - 0.55, gy + 0.24), (cx - 0.55, gy + 2.45)]
        for i in range(1, n):
            a = math.pi * (1 - i / n)
            pts.append((cx + 0.55 * math.cos(a), gy + 2.45 + 0.26 * math.sin(a)))
        pts += [(cx + 0.55, gy + 2.45), (cx + 0.55, gy + 0.24)]
        _extrude_ngon_xy(mb2, pts, cz - 0.19, cz + 0.19, "stone_light")
        textured_quad("04_ArchGroup", nm, cx, gy + 1.48, cz + 0.196, 0.96, 1.92, "S", tex)
    # 第一山碑陰: 入雲有路 (明隆庆四年)
    textured_quad("04_ArchGroup", "Stele_Diyishan_Back", -6.2, Y_PLAT + 1.48, 42.6 - 0.196, 0.96, 1.92, "N", "stele_ruyunyoulu")
    realize(mb2, C_ARCH)

    # ---- 一天门坊侧碑：東『天下奇觀』(明隆庆六年)，西『盤路起工處』(明嘉靖三十四年) ----
    mb3 = MB("Structure_Yitianmen_SideSteles")
    for (sx, tk, nm) in [(1, "stele_tianxiaqiguan", "Stele_TianxiaQiguan"),
                          (-1, "stele_panluqigongchu", "Stele_PanluQigongchu")]:
        cx = sx * 2.95; cz = 57.55; gy = Y_SOUTH
        small_stele(mb3, cx, cz, gy, w=0.86, h=2.12)
        textured_quad("04_ArchGroup", nm, cx, gy + 1.16, cz + 0.180, 0.76, 1.62, "S", tk)
    realize(mb3, C_ARCH)



# ----------------------------------------------------------------------------
# courtyard walls
# ----------------------------------------------------------------------------
def wall_x(mb, x0, x1, zc, floor, top, thick=0.44, m="red_plaster"):
    mb.box(x0, x1, floor, top, zc - thick / 2, zc + thick / 2, m)
    mb.box(x0, x1, floor, floor + 0.55, zc - thick / 2 - 0.035, zc + thick / 2 + 0.035, "brick_grey")
    mb.box(x0 - 0.10, x1 + 0.10, top, top + 0.10, zc - thick / 2 - 0.17, zc + thick / 2 + 0.17, "tile_dark")
    mb.box(x0 - 0.06, x1 + 0.06, top + 0.10, top + 0.21, zc - 0.20, zc + 0.20, "tile_grey")
    mb.box(x0 - 0.02, x1 + 0.02, top + 0.21, top + 0.33, zc - 0.085, zc + 0.085, "tile_dark")


def wall_z(mb, z0, z1, xc, floor, top, thick=0.44, m="red_plaster"):
    mb.box(xc - thick / 2, xc + thick / 2, floor, top, z0, z1, m)
    mb.box(xc - thick / 2 - 0.035, xc + thick / 2 + 0.035, floor, floor + 0.55, z0, z1, "brick_grey")
    mb.box(xc - thick / 2 - 0.17, xc + thick / 2 + 0.17, top, top + 0.10, z0 - 0.10, z1 + 0.10, "tile_dark")
    mb.box(xc - 0.20, xc + 0.20, top + 0.10, top + 0.21, z0 - 0.06, z1 + 0.06, "tile_grey")
    mb.box(xc - 0.085, xc + 0.085, top + 0.21, top + 0.33, z0 - 0.02, z1 + 0.02, "tile_dark")


# ----------------------------------------------------------------------------
# west court — 碧霞元君中庙
# ----------------------------------------------------------------------------
def build_west_court():
    wf = 0.50
    # floor slab + facing
    mb_floor = MB("Site_WestCourt_Paving")
    mb_floor.box(-31.2, -9.0, -0.75, wf - 0.09, -17.2, 16.2, "stone_dark")
    flat_paving(mb_floor, -31.0, -9.1, -17.0, 16.0, wf, thick=0.25, strip=False, seed=71)
    # axial walk from gate to hall
    mb_floor.box(-21.3, -18.7, wf - 0.06, wf + 0.015, 0.6, 8.0, "paving_c")
    realize(mb_floor, C_WEST)

    # perimeter walls
    wm = MB("Structure_WestCourt_Walls")
    wall_z(wm, -17.2, 16.2, -31.25, wf, 3.55)                 # west
    wall_x(wm, -31.4, -9.0, -17.2, wf, 3.55)                  # north
    wall_x(wm, -31.4, -9.0, 16.2, wf, 3.55)                   # south
    wall_z(wm, -17.2, 2.95, -9.2, wf, 3.55)                   # east, north of gate
    wall_z(wm, 9.05, 16.2, -9.2, wf, 3.55)                    # east, south of gate
    realize(wm, C_WEST)

    # connecting walls from gate tower to both courts
    cm = MB("Structure_GateTower_WingWalls")
    wall_x(cm, -9.25, -5.8, 5.42, 0.0, 4.20)
    wall_x(cm, -9.25, -5.8, -5.42, 0.0, 4.20)
    wall_z(cm, 5.45, 16.2, -9.2, wf, 3.55)
    wall_z(cm, -17.2, -5.45, -9.2, wf, 3.55)
    wall_x(cm, 5.8, 9.25, 5.42, 0.0, 4.20)
    wall_x(cm, 5.8, 9.25, -5.42, 0.0, 4.20)
    realize(cm, C_FEIYUN)

    # 元君殿 -------------------------------------------------------------------
    mb = MB("Structure_YuanjunHall")
    mb.set_xf(-20.0, -5.3, 0.0)
    hall(mb, "02_WestCourt", W=10.8, D=10.75, floor=wf, plat=0.66,
         eave=6.40, ridge=9.05, bays=[3.45, 3.90, 3.45],
         porch=1.90, porch_eave=5.82, porch_ridge=7.16,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), open_center=True,
         door_h=2.62, window_bottom=1.0, window_top=2.52,
         plaque_tex="plaque_yuanjun", plaque_w=2.05, plaque_h=0.70,
         plaque_y=4.38, plaque_name="Plaque_Yuanjun",
         step_w=4.0, column_r=0.215, dougong=True)
    mb.clear_xf()
    realize(mb, C_WEST)

    # 且止亭 (west side, facing east) -----------------------------------------
    mb = MB("Structure_QiezhiPavilion")
    mb.set_xf(-27.65, 5.2, 90.0)
    hall(mb, "02_WestCourt", W=10.15, D=5.45, floor=wf, plat=0.45,
         eave=4.78, ridge=6.44, bays=[3.15, 3.85, 3.15],
         porch=1.10, porch_eave=4.28, porch_ridge=5.30,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2),
         door_h=2.32, window_bottom=0.92, window_top=2.30,
         plaque_tex="plaque_qiezhi", plaque_w=1.55, plaque_h=0.56,
         plaque_y=3.72, plaque_name="Plaque_Qiezhi",
         step_w=2.8, column_r=0.17)
    mb.clear_xf()
    realize(mb, C_WEST)

    # 南茶亭 / 合云亭 (facing north) -----------------------------------------
    mb = MB("Structure_HeyunTeaPavilion")
    mb.set_xf(-20.0, 11.45, 180.0)
    hall(mb, "02_WestCourt", W=10.30, D=7.65, floor=wf, plat=0.38,
         eave=5.05, ridge=7.20, bays=[3.20, 3.90, 3.20],
         roof_kind="rolled", porch=0.0,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), open_center=True,
         door_h=2.68, window_bottom=1.0, window_top=2.55,
         plaque_tex="plaque_hejun", plaque_w=1.70, plaque_h=0.58,
         plaque_y=4.35, plaque_name="Plaque_Hejun",
         step_w=3.6, column_r=0.20)
    mb.clear_xf()
    realize(mb, C_WEST)

    # 道房院 (rear buildings) --------------------------------------------------
    mb = MB("Structure_DaofangYard")
    mb.set_xf(-19.5, -14.75, 0.0)
    hall(mb, "02_WestCourt", W=9.8, D=4.4, floor=wf, plat=0.30,
         eave=3.80, ridge=5.35, bays=[3.2, 3.4, 3.2],
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), door_h=2.25,
         plaque_tex=None, step_w=2.8, column_r=0.15, dougong=False)
    mb.clear_xf()
    for (cx, rot, W, D) in [(-27.55, 90.0, 5.8, 3.2), (-11.65, 270.0, 5.8, 3.2)]:
        mb.set_xf(cx, -14.55, rot)
        hall(mb, "02_WestCourt", W=W, D=D, floor=wf, plat=0.22,
             eave=3.35, ridge=4.55, bays=[1.7, 2.4, 1.7],
             wall_mat="red_plaster", gable_mat="brick_grey",
             door_bay=1, window_bays=(0, 2), door_h=2.05,
             plaque_tex=None, step_w=1.6, column_r=0.13, dougong=False)
    mb.clear_xf()
    realize(mb, C_WEST)

    # 西院庙门 (three doorways facing east) + landing ---------------------------
    build_west_gate()


def build_west_gate():
    mb = MB("Structure_WestCourtGate")
    mb.set_xf(-9.20, 6.0, 90.0)  # local +Z -> east
    # front face: openings: centre lx [-0.95,0.95], sides lx [1.35,2.55] & [-2.55,-1.35]
    # local x maps to world -z: lx>0 is south (泰山圣母), lx<0 is north (显佑万方)
    for a, b in [(-3.05, -2.55), (-1.35, -0.95), (0.95, 1.35), (2.55, 3.05)]:
        mb.box(a, b, 0.50, 4.00, -0.24, 0.24, "red_plaster")
    mb.box(-3.05, 3.05, 3.10, 4.00, -0.24, 0.24, "red_plaster")   # lintel band
    mb.box(-3.05, 3.05, 4.00, 4.28, -0.28, 0.28, "brick_grey")
    # rear part of gatehouse solid
    mb.box(-3.05, 3.05, 0.50, 4.28, -2.30, -0.28, "red_plaster")
    # floor + threshold
    mb.box(-3.05, 3.05, 0.30, 0.50, -2.4, 0.42, "stone_light")
    # side doors closed (wood)
    for (a, b) in [(-2.55, -1.35), (1.35, 2.55)]:
        mb.box(a + 0.04, b - 0.04, 0.50, 3.05, -0.14, 0.02, "wood_red")
        mb.box(a + 0.04, b - 0.04, 1.55, 1.65, 0.02, 0.06, "wood_dark")
        for dx in (0.0,):
            mb.box((a + b) / 2 - 0.015, (a + b) / 2 + 0.015, 0.50, 3.05, 0.01, 0.05, "wood_dark")
        # simple ring knocker
        mb.box((a + b) / 2 - 0.10, (a + b) / 2 - 0.04, 1.65, 1.75, 0.02, 0.07, "gold")
        mb.box((a + b) / 2 + 0.04, (a + b) / 2 + 0.10, 1.65, 1.75, 0.02, 0.07, "gold")
    # centre opening: frame + open leaves folded to the sides
    for sx in (-1, 1):
        mb.box(sx * 0.95 - 0.06, sx * 0.95 + 0.06, 0.50, 3.15, -0.20, 0.06, "wood_red")
        mb.box(sx * 0.26, sx * 0.95, 0.55, 3.05, -0.16, -0.09, "wood_red")  # leaf folded inward
    mb.box(-1.05, 1.05, 3.05, 3.20, -0.24, 0.10, "wood_red")
    # roof: rolled ridge, spans 6.6, depth 3.0
    tiled_roof(mb, -1.15, 6.7, 3.0, 4.42, 5.22, kind="rolled", corner_up=0.08)
    # plaques
    plaque_local(mb, "02_WestCourt", "Plaque_GateHongmengong", 0, 3.56, 0.245, 1.82, 0.55, "plaque_hongmengong")
    plaque_local(mb, "02_WestCourt", "Plaque_TaishanShengmu", 1.95, 3.56, 0.245, 1.12, 0.44, "plaque_taishanshengmu", border=0.03)
    plaque_local(mb, "02_WestCourt", "Plaque_XianyouWanfang", -1.95, 3.56, 0.245, 1.12, 0.44, "plaque_xianyouwanfang", border=0.03)
    mb.clear_xf()
    realize(mb, C_WEST)

    # gate landing + 3 steps from path (world coords)
    ld = MB("Site_WestGateLanding")
    ld.box(-9.2, -7.45, 0.05, 0.50, 2.3, 9.7, "stone_grey")
    ld.box(-9.2, -7.45, 0.44, 0.50, 2.3, 9.7, "paving_c")
    for k in range(1, 3):
        xx0 = -7.45 + (k - 1) * 0.30
        xx1 = xx0 + 0.30
        yy = 0.50 - k * 0.17
        ld.box(xx0, xx1, 0.0, max(0.02, yy), 2.6, 9.4, "stone_light")
    realize(ld, C_WEST)


# ----------------------------------------------------------------------------
# east court — 弥勒院
# ----------------------------------------------------------------------------
def build_east_court():
    ef = 0.35
    mb_floor = MB("Site_EastCourt_Paving")
    mb_floor.box(9.0, 29.2, -0.75, ef - 0.09, -17.2, 16.2, "stone_dark")
    flat_paving(mb_floor, 9.1, 29.0, -17.0, 16.0, ef, thick=0.25, strip=False, seed=81)
    mb_floor.box(18.0, 21.0, ef - 0.06, ef + 0.015, 0.4, 7.8, "paving_c")
    realize(mb_floor, C_EAST)

    wm = MB("Structure_EastCourt_Walls")
    wall_z(wm, -17.2, 16.2, 29.25, ef, 3.35)
    wall_x(wm, 9.0, 29.4, -17.2, ef, 3.35)
    wall_x(wm, 9.0, 29.4, 16.2, ef, 3.35)
    wall_z(wm, -17.2, 3.4, 9.2, ef, 3.35)
    wall_z(wm, 5.8, 16.2, 9.2, ef, 3.35)
    realize(wm, C_EAST)

    # 弥勒殿 ------------------------------------------------------------------
    mb = MB("Structure_MileHall")
    mb.set_xf(19.5, -4.4, 0.0)
    hall(mb, "03_EastCourt", W=9.3, D=8.7, floor=ef, plat=0.66,
         eave=5.95, ridge=8.45, bays=[2.85, 3.60, 2.85],
         porch=1.85, porch_eave=5.38, porch_ridge=6.70,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2),
         door_h=2.55, window_bottom=0.96, window_top=2.46,
         plaque_tex="plaque_mile", plaque_w=1.95, plaque_h=0.66,
         plaque_y=4.28, plaque_name="Plaque_Mile",
         step_w=3.8, column_r=0.20, dougong=True)
    mb.clear_xf()
    realize(mb, C_EAST)

    # 更衣亭 (east side, facing west) -----------------------------------------
    mb = MB("Structure_GengyiPavilion")
    mb.set_xf(24.6, 5.0, 270.0)
    hall(mb, "03_EastCourt", W=8.5, D=5.7, floor=ef, plat=0.38,
         eave=4.62, ridge=6.62, bays=[2.70, 3.10, 2.70],
         porch=1.05, porch_eave=4.12, porch_ridge=5.20,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), open_center=True,
         door_h=2.40, window_bottom=0.95, window_top=2.30,
         plaque_tex="plaque_gengyi", plaque_w=1.55, plaque_h=0.55,
         plaque_y=3.62, plaque_name="Plaque_Gengyi",
         step_w=2.8, column_r=0.17)
    mb.clear_xf()
    realize(mb, C_EAST)

    # 南穿堂 (south, facing north) -------------------------------------------
    mb = MB("Structure_Nanchuantang")
    mb.set_xf(19.5, 12.0, 180.0)
    hall(mb, "03_EastCourt", W=9.2, D=6.9, floor=ef, plat=0.38,
         eave=4.95, ridge=6.90, bays=[2.85, 3.50, 2.85],
         roof_kind="rolled", porch=0.0,
         wall_mat="red_plaster", gable_mat="brick_grey",
         door_bay=1, window_bays=(0, 2), open_center=True,
         door_h=2.55, window_bottom=0.95, window_top=2.40,
         plaque_tex="plaque_nanchuan", plaque_w=1.70, plaque_h=0.58,
         plaque_y=4.28, plaque_name="Plaque_Nanchuan",
         step_w=3.4, column_r=0.19)
    mb.clear_xf()
    realize(mb, C_EAST)

    # 东院山门 + lions ---------------------------------------------------------
    gb = MB("Structure_EastCourtGate")
    gb.set_xf(9.2, 4.6, 270.0)   # local +Z -> west
    # simple four-column gate: two brick piers, two wood columns, 卷棚 roof
    for sx in (-1, 1):
        gb.box(sx * 1.28 - 0.22, sx * 1.28 + 0.22, ef, 3.20, -0.20, 0.20, "brick_grey")
        gb.box(sx * 1.28 - 0.26, sx * 1.28 + 0.26, ef, ef + 0.5, -0.24, 0.24, "stone_grey")
        gb.box(sx * 1.02 - 0.075, sx * 1.02 + 0.075, ef, 2.75, 0.02, 0.15, "wood_red")
    gb.box(-1.9, 1.9, 2.78, 3.28, -0.16, 0.18, "wood_red")
    gb.box(-1.72, 1.72, 2.30, 2.78, -0.06, 0.06, "wood_red")  # door head
    gb.box(-0.92, 0.92, ef, 2.35, -0.14, 0.0, "wood_dark")     # door leaves (closed)
    gb.box(-0.02, 0.02, ef, 2.35, 0.0, 0.04, "wood_dark")
    gb.box(-0.10, -0.04, 1.55, 1.68, 0.01, 0.05, "gold")
    gb.box(0.04, 0.10, 1.55, 1.68, 0.01, 0.05, "gold")
    tiled_roof(gb, 0.05, 4.3, 2.25, 3.30, 4.05, kind="rolled", corner_up=0.08, row=0.28)
    plaque_local(gb, "03_EastCourt", "Plaque_Mileyuan", 0, 3.05, 0.19, 1.45, 0.46, "plaque_mileyuan", border=0.035)
    gb.clear_xf()
    realize(gb, C_EAST)

    # steps from path level to east court floor
    st = MB("Site_EastGateSteps")
    for k in range(2):
        xx0 = 8.35 + k * 0.40
        xx1 = xx0 + 0.40
        yy = 0.35 - k * 0.175
        st.box(xx0, xx1, 0.0, yy, 3.2, 6.0, "stone_light")
    st.box(8.0, 9.2, 0.0, 0.35, 3.0, 6.2, "stone_grey")
    realize(st, C_EAST)

    # stone lions in front of the east gate
    lb = MB("Structure_StoneLions")
    for zz in (3.0, 6.2):
        lb.box(8.05, 8.55, 0.0, 0.55, zz - 0.28, zz + 0.28, "stone_grey")
        lb.box(8.12, 8.48, 0.55, 0.78, zz - 0.24, zz + 0.24, "stone_light")
        blob(lb, 8.30, 0.98, zz + 0.02, 0.22, 0.26, 0.22, "stone_light", n=9, rings=5)
        blob(lb, 8.30, 1.20, zz + 0.08, 0.18, 0.20, 0.18, "stone_light", n=9, rings=5)
        lb.box(8.20, 8.40, 1.30, 1.48, zz - 0.12, zz + 0.16, "stone_grey")  # head/mane
    realize(lb, C_EAST)



# ----------------------------------------------------------------------------
# vegetation / rocks / props
# ----------------------------------------------------------------------------
def tube(mb, p0, p1, r0, r1, m="bark", n=7):
    a = Vector(p0); b = Vector(p1)
    axis = b - a
    L = axis.length
    if L < 1e-5:
        return
    d = axis / L
    ref = Vector((0, 1, 0)) if abs(d.y) < 0.92 else Vector((1, 0, 0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()
    verts = []
    for i in range(n):
        ang = 2 * math.pi * i / n
        verts.append(tuple(a + u * (r0 * math.cos(ang)) + v * (r0 * math.sin(ang))))
    for i in range(n):
        ang = 2 * math.pi * i / n
        verts.append(tuple(b + u * (r1 * math.cos(ang)) + v * (r1 * math.sin(ang))))
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mb.add_indexed(verts, faces, m, True)


def tree(mb, x, z, gy, h=9.0, seed=0, crown=3.0, kind="cypress", trunk_r=0.36):
    rnd = random.Random(seed)
    # gently curved trunk in 4 segments
    pts = []
    lean = rnd.uniform(-0.5, 0.5); lean2 = rnd.uniform(-0.5, 0.5)
    for i in range(5):
        f = i / 4.0
        pts.append((x + lean * f * f * 1.5, gy + h * 0.78 * f, z + lean2 * f * f * 1.5))
    for i in range(4):
        tube(mb, pts[i], pts[i + 1], trunk_r * (1 - 0.17 * i), trunk_r * (0.86 - 0.17 * i),
             "bark", n=8)
    # root flares
    for k in range(4):
        ang = 2 * math.pi * k / 4 + rnd.uniform(-0.3, 0.3)
        tube(mb, (x, gy + 0.05, z), (x + 0.55 * math.cos(ang), gy + 0.55, z + 0.55 * math.sin(ang)),
             trunk_r * 0.55, 0.10, "bark", n=6)
    # branches + foliage clumps
    nb = 5 if kind == "cypress" else 7
    for k in range(nb):
        ang = 2 * math.pi * k / nb + rnd.uniform(-0.4, 0.4)
        hh = gy + h * rnd.uniform(0.42, 0.80)
        out = crown * rnd.uniform(0.35, 0.72) if kind == "cypress" else crown * rnd.uniform(0.5, 0.95)
        bx = x + lean * 1.3 + math.cos(ang) * out
        bz = z + lean2 * 1.3 + math.sin(ang) * out
        by = hh + rnd.uniform(0.3, 1.5)
        tube(mb, (x + lean * 0.8, hh, z + lean2 * 0.8), (bx, by, bz), 0.13, 0.035, "bark", n=6)
        rr = rnd.uniform(0.85, 1.5) * (crown / 3.2)
        mc = rnd.choice(["leaf_dark", "leaf_mid", "leaf_dark", "leaf_mid", "leaf_light"])
        blob(mb, bx, by, bz, rr * 1.15, rr * 0.72, rr * 1.15, mc, n=9, rings=5, jitter=0.16, seed=seed * 13 + k)
        blob(mb, bx + rnd.uniform(-0.4, 0.4), by + 0.45, bz + rnd.uniform(-0.4, 0.4),
             rr * 0.7, rr * 0.55, rr * 0.7, "leaf_dark", n=8, rings=4, jitter=0.16, seed=seed * 17 + k)
    # crown top
    for k in range(3 if kind == "cypress" else 4):
        cx2 = x + lean * 1.2 + rnd.uniform(-0.6, 0.6) * crown / 3.2
        cz2 = z + lean2 * 1.2 + rnd.uniform(-0.6, 0.6) * crown / 3.2
        cy = gy + h * rnd.uniform(0.82, 0.99)
        rr = rnd.uniform(0.9, 1.5) * crown / 3.2
        blob(mb, cx2, cy, cz2, rr * 1.1, rr * 0.78, rr * 1.1,
             rnd.choice(["leaf_dark", "leaf_mid"]), n=9, rings=5, jitter=0.17, seed=seed * 23 + k)


def rock(mb, cx, cy, cz, rx, ry, rz, m="rock_red", seed=0, n=9, rings=5):
    blob(mb, cx, cy, cz, rx, ry, rz, m, n=n, rings=rings, jitter=0.22, seed=seed)


def censer(mb, x, z, gy, s=1.0, m="bronze"):
    for k in range(3):
        ang = 2 * math.pi * k / 3 + 0.4
        lx = x + 0.42 * s * math.cos(ang)
        lz = z + 0.42 * s * math.sin(ang)
        cylinder(mb, lx, lz, gy, gy + 0.72 * s, 0.085 * s, 0.115 * s, m, 8)
    blob(mb, x, gy + 1.0 * s, z, 0.56 * s, 0.48 * s, 0.56 * s, m, n=14, rings=7)
    cylinder(mb, x, z, gy + 1.36 * s, gy + 1.48 * s, 0.60 * s, 0.62 * s, m, 16)
    for sx in (-1, 1):
        mb.box(x + sx * 0.60 * s - 0.07 * s, x + sx * 0.60 * s + 0.07 * s, gy + 1.42 * s, gy + 1.85 * s,
               z - 0.13 * s, z + 0.13 * s, m)
    # incense sticks
    for k in range(3):
        cylinder(mb, x + (k - 1) * 0.13 * s, z + 0.05 * s, gy + 1.48 * s, gy + 2.15 * s, 0.013, 0.01, "stone_red", 5)


def stone_lantern(mb, x, z, gy, s=1.0, m="stone_grey"):
    mb.box(x - 0.30 * s, x + 0.30 * s, gy, gy + 0.20 * s, z - 0.30 * s, z + 0.30 * s, m)
    mb.box(x - 0.20 * s, x + 0.20 * s, gy + 0.20 * s, gy + 0.30 * s, z - 0.20 * s, z + 0.20 * s, "stone_light")
    mb.box(x - 0.075 * s, x + 0.075 * s, gy + 0.30 * s, gy + 0.85 * s, z - 0.075 * s, z + 0.075 * s, m)
    mb.box(x - 0.26 * s, x + 0.26 * s, gy + 0.85 * s, gy + 0.98 * s, z - 0.26 * s, z + 0.26 * s, "stone_light")
    mb.box(x - 0.17 * s, x + 0.17 * s, gy + 0.98 * s, gy + 1.27 * s, z - 0.17 * s, z + 0.17 * s, "stone_dark")
    # roof cap
    blob(mb, x, gy + 1.32 * s, z, 0.31 * s, 0.13 * s, 0.31 * s, m, n=8, rings=4)
    mb.box(x - 0.045 * s, x + 0.045 * s, gy + 1.40 * s, gy + 1.55 * s, z - 0.045 * s, z + 0.045 * s, m)


def small_stele(mb, x, z, gy, w=0.72, h=1.65, m="stone_light", rot=0.0):
    # upright stele with simple rounded top (image-less)
    mb.box(x - w / 2 - 0.12, x + w / 2 + 0.12, gy, gy + 0.22, z - 0.30, z + 0.30, "stone_grey")
    mb.box(x - w / 2, x + w / 2, gy + 0.22, gy + h, z - 0.16, z + 0.16, m)
    mb.box(x - w / 2 + 0.08, x + w / 2 - 0.08, gy + 0.5, gy + h - 0.2, z + 0.16, z + 0.175, "stone_grey")
    mb.box(x - w / 2 + 0.02, x + w / 2 - 0.02, gy + h, gy + h + 0.16, z - 0.18, z + 0.18, "stone_grey")


def build_details():
    # --- trees, shrubs, rocks ------------------------------------------------
    tm = MB("Vegetation_AncientTrees")
    trees = [
        (-8.3, 37.2, 10.5, 1, 3.0), (8.5, 36.8, 11.0, 2, 3.0),
        (-7.5, 49.6, 9.0, 3, 2.6), (7.7, 50.8, 9.5, 4, 2.6),
        (-8.4, 21.0, 10.0, 5, 2.8), (8.6, 20.0, 10.0, 6, 2.8),
        (-33.2, 1.0, 12.0, 7, 3.4), (-33.4, 10.0, 11.0, 8, 3.2),
        (-33.4, -9.0, 11.0, 9, 3.2), (-24.0, 19.4, 10.0, 10, 3.0),
        (-14.0, 19.4, 9.0, 11, 2.7), (13.0, 19.2, 9.0, 12, 2.7),
        (23.5, 19.2, 10.0, 13, 2.9), (31.6, 4.0, 11.0, 14, 3.1),
        (31.6, -8.0, 10.0, 15, 3.0), (13.5, -19.4, 11.0, 16, 3.1),
        (22.0, -19.4, 10.0, 17, 2.9), (31.0, 12.0, 10.0, 18, 2.9),
        (7.1, -18.5, 10.0, 19, 2.8), (-5.5, -22.5, 9.0, 20, 2.6),
        (-11.5, -24.0, 10.0, 21, 2.8), (-19.0, -24.0, 9.0, 22, 2.8),
        (20.0, -25.0, 10.0, 23, 2.7), (32.5, 22.5, 10.0, 24, 2.8),
        (-25.5, 25.0, 9.0, 25, 2.6), (-11.0, 29.5, 9.0, 26, 2.5),
        (12.5, 28.0, 9.0, 27, 2.5), (25.0, 26.0, 8.0, 28, 2.4),
        (-16.5, 33.0, 9.0, 29, 2.5), (16.5, 36.0, 9.0, 30, 2.5),
    ]
    for (x, z, h, sd, cr) in trees:
        gy = terrain_h(x, z) - 0.08
        tree2(tm, x, z, gy, h=h, seed=sd, crown=cr, kind="cypress", trunk_r=0.38)
    # courtyard trees (small): west court corner + east court + peony
    tree2(tm, -12.7, 1.3, 0.50, h=5.4, seed=101, crown=1.45, kind="cypress", trunk_r=0.19)
    tree2(tm, 12.5, 1.0, 0.35, h=5.6, seed=102, crown=1.5, kind="cypress", trunk_r=0.19)
    # 百年牡丹 bush (east court)
    for k in range(5):
        blob(tm, 25.8 + (k % 2) * 0.6 - 0.2, 0.75 + (k // 2) * 0.35, 1.8 + (k % 3) * 0.35,
             0.55, 0.45, 0.55, "leaf_light" if k % 2 else "leaf_mid", n=8, rings=4, jitter=0.2, seed=200 + k)
    realize(tm, C_DETAIL)

    # --- rocks: 大藏岭 red cliffs + stream boulders ---------------------------
    rm = MB("Rocks_Dazangling_Stream")
    for i, (x, z, sx, sy, sz, sd) in enumerate([
        (-38.0, 5.0, 3.4, 2.6, 4.0, 1), (-36.4, 9.5, 2.8, 2.2, 3.4, 2),
        (-37.2, 1.0, 2.5, 2.0, 3.2, 3), (-35.4, 13.0, 2.2, 1.6, 2.5, 4),
        (-39.5, 11.5, 3.2, 2.4, 3.8, 5), (-36.0, -3.5, 2.4, 1.5, 2.8, 6),
        (-35.2, 16.5, 1.8, 1.2, 1.9, 7),
    ]):
        gy = terrain_h(x, z)
        rock(rm, x, gy + sy * 0.6, z, sx, sy, sz, "rock_red", seed=sd)
    # grey boulders along stream and near path
    for i, (x, z, s) in enumerate([(32.5, 28.0, 1.1), (33.5, 20.0, 0.9), (33.0, 33.0, 1.4),
                                    (32.3, 12.0, 0.8), (33.5, 2.0, 1.2), (31.8, -4.0, 0.9),
                                    (32.6, 44.0, 1.1), (7.5, 28.0, 0.7), (-7.4, 30.5, 0.8),
                                    (-6.8, 58.5, 1.2), (6.6, 60.0, 1.0), (34.5, -14.0, 1.2)]):
        gy = terrain_h(x, z)
        rock(rm, x, gy + s * 0.45, z, s * 1.4, s * 0.9, s * 1.2, "rock_grey", seed=50 + i)
    realize(rm, C_DETAIL)

    # --- 中溪 stream ribbon ---------------------------------------------------
    sm = MB("Water_ZhongxiStream")
    zz = -30.0
    while zz < 55.0:
        z2 = zz + 2.5
        y1 = terrain_h(35.5, zz) + 0.10
        y2 = terrain_h(35.5, z2) + 0.10
        v = [(33.0, y1, zz), (38.0, y1, zz), (38.0, y2, z2), (33.0, y2, z2)]
        sm.face(v, "water")
        zz = z2
    realize(sm, C_SITE)

    # --- censers, lanterns, steles --------------------------------------------
    pm = MB("Props_Censers_Lanterns_Steles")
    censer(pm, -20.0, 3.2, 0.5, 1.05)                  # 元君殿前
    censer(pm, 19.5, 2.6, 0.35, 0.95)                  # 弥勒殿前
    censer(pm, -3.7, 13.0, 0.0, 0.8)                   # 飞云阁前西侧
    for (x, z, gy) in [(3.2, 18.7, 0.0), (-3.2, 18.7, 0.0), (3.05, 33.5, None), (-3.05, 33.5, None),
                       (3.15, 43.2, None), (-3.15, 43.2, None), (3.2, 51.5, None), (-3.2, 51.5, None)]:
        if gy is None:
            gy = path_y(min(50.0, max(20.0, z))) + 0.40
        stone_lantern(pm, x, z, gy, 0.9 if z < 45 else 0.82)
    # steles around the courtyard / 合山会记碑 cluster
    for (x, z, gy, w, h) in [(-4.9, 17.0, 0.0, 0.62, 1.45), (-5.8, 17.8, 0.0, 0.62, 1.35),
                              (-4.8, 18.7, 0.0, 0.58, 1.3), (5.1, 17.2, 0.0, 0.62, 1.45),
                              (-21.0, 14.2, 0.5, 0.62, 1.4), (-19.1, 14.2, 0.5, 0.62, 1.3),
                              (23.0, 15.9, 0.35, 0.58, 1.35), (4.8, 41.0, Y_PLAT, 0.6, 1.4)]:
        small_stele(pm, x, z, gy, w=w, h=h)
    realize(pm, C_DETAIL)

    # --- 古藤 on 孔子登临处 ------------------------------------------------
    vm = MB("Vegetation_WisteriaAtKongzi")
    gy = Y_PLAT
    vine_pts = [(3.0, gy, 44.8), (3.2, gy + 1.6, 44.6), (3.0, gy + 3.3, 44.5),
                (2.6, gy + 5.0, 44.3), (1.6, gy + 5.7, 44.2), (0.3, gy + 6.0, 44.2),
                (-0.9, gy + 6.1, 44.2), (-2.2, gy + 5.6, 44.3)]
    for i in range(len(vine_pts) - 1):
        tube(vm, vine_pts[i], vine_pts[i + 1], 0.10 - 0.008 * i, 0.085 - 0.008 * i, "bark", n=6)
    # hanging foliage over the arch: kept high so the 匾额 stays readable
    for k in range(9):
        xx = -2.6 + 5.2 * k / 8.0
        yy = gy + 6.25 + 0.32 * math.sin(k * 1.1)
        blob(vm, xx + 0.15 * math.sin(k), yy, 43.5 + 0.20 * math.cos(k * 1.7),
             0.38 + 0.14 * (k % 3), 0.28, 0.34,
             "leaf_mid" if k % 2 else "leaf_dark", n=8, rings=4, jitter=0.2, seed=300 + k)
    # wisteria blossoms
    for k in range(4):
        blob(vm, -1.6 + k * 0.9, gy + 5.35 - (k % 2) * 0.25, 44.7, 0.16, 0.34, 0.16,
             "leaf_light", n=7, rings=4, jitter=0.2, seed=400 + k)
    realize(vm, C_DETAIL)


# ----------------------------------------------------------------------------
# 元君殿 interior (artistic reconstruction, enterable)
# ----------------------------------------------------------------------------
def build_yuanjun_interior_legacy():
    mb = MB("Interior_YuanjunHall")
    fy = 1.16
    x = -20.0
    # altar plinth
    mb.box(-21.6, -18.4, fy, fy + 0.50, -9.8, -7.7, "stone_light")
    mb.box(-21.2, -18.8, fy + 0.50, fy + 0.78, -9.5, -7.9, "stone_grey")
    # lotus pedestal + seated bronze 碧霞元君
    cylinder(mb, x, -8.7, fy + 0.78, fy + 1.05, 0.82, 0.68, "gold", 16)
    blob(mb, x, fy + 1.68, -8.7, 0.72, 0.70, 0.52, "gold", n=14, rings=8)
    blob(mb, x, fy + 2.28, -8.7, 0.50, 0.62, 0.36, "gold", n=12, rings=7)
    blob(mb, x, fy + 2.97, -8.7, 0.26, 0.31, 0.25, "gold", n=12, rings=7)
    cylinder(mb, x, -8.7, fy + 3.15, fy + 3.50, 0.30, 0.20, "gold", 12)
    mb.box(x - 0.10, x + 0.10, fy + 3.48, fy + 3.68, -8.76, -8.64, "gold")
    # lap / knees
    blob(mb, x, fy + 1.36, -8.38, 0.80, 0.30, 0.42, "gold", n=12, rings=6)
    # arms
    for sx in (-1, 1):
        blob(mb, x + sx * 0.56, fy + 1.95, -8.62, 0.22, 0.46, 0.22, "gold", n=10, rings=5)
        blob(mb, x + sx * 0.30, fy + 1.62, -8.32, 0.18, 0.16, 0.20, "gold", n=10, rings=5)
    # two attendant figures
    for sx, nm in [(-1, "left"), (1, "right")]:
        ax = x + sx * 2.55
        cylinder(mb, ax, -8.65, fy + 0.78, fy + 2.35, 0.30, 0.22, "bronze", 12)
        blob(mb, ax, fy + 2.55, -8.65, 0.19, 0.22, 0.19, "bronze", n=10, rings=5)
    # offering table + offerings
    mb.box(-21.05, -18.95, fy, fy + 0.88, -7.45, -6.98, "wood_red")
    mb.box(-20.8, -19.2, fy + 0.88, fy + 0.96, -7.42, -7.0, "wood_dark")
    for k in (-0.62, 0.0, 0.62):
        cylinder(mb, x + k, -7.2, fy + 0.96, fy + 1.16, 0.12, 0.15, "stone_light", 10)
    cylinder(mb, x, -7.22, fy + 0.96, fy + 1.34, 0.07, 0.12, "bronze", 8)
    # hanging banners (幡) + top bars
    for sx in (-1, 1):
        bx = x + sx * 2.5
        mb.box(bx - 0.36, bx + 0.36, fy + 3.02, fy + 3.08, -5.6, -5.52, "wood_dark")
        mb.box(bx - 0.26, bx + 0.26, fy + 1.55, fy + 3.02, -5.62, -5.56, "red_cloth")
        mb.box(bx - 0.06, bx + 0.06, fy + 1.92, fy + 2.72, -5.56, -5.52, "gold")
    # interior roof beams / purlins
    for zz in (-2.3, -4.1, -5.9, -7.7, -9.5):
        mb.box(-24.6, -15.4, 5.62, 6.02, zz - 0.15, zz + 0.15, "wood_dark")
    for xx in (-23.8, -20.0, -16.2):
        mb.box(xx - 0.14, xx + 0.14, 5.72, 6.05, -10.2, -2.0, "wood_dark")
    # interior side walls (dado) and ceiling-cavity backdrop
    for sx in (-1, 1):
        mb.box(x + sx * 4.85 - 0.06, x + sx * 4.85 + 0.06, fy, 5.5, -10.2, -2.0, "red_dark")
    mb.box(-24.8, -15.2, fy, 6.0, -10.55, -10.35, "red_dark")
    # hanging pair of palace lanterns by the doorway
    for sx in (-1, 1):
        lx = x + sx * 2.0
        mb.box(lx - 0.012, lx + 0.012, fy + 2.85, fy + 3.55, -2.25, -2.23, "wood_dark")
        blob(mb, lx, fy + 2.75, -2.24, 0.16, 0.20, 0.16, "red_cloth", n=10, rings=5)
        mb.box(lx - 0.17, lx + 0.17, fy + 2.94, fy + 2.98, -2.40, -2.08, "gold")
    realize(mb, C_WEST)


# ----------------------------------------------------------------------------
# portals (glTF empties with metadata), scene, cameras, lights
# ----------------------------------------------------------------------------
def add_empty(name, loc, **props):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'PLAIN_AXES'
    e.empty_display_size = 0.5
    e.location = loc
    for k, v in props.items():
        e[k] = v
    C_PORTAL.objects.link(e)
    return e


def build_portals():
    add_empty("Portal_HongmenArch", (0.0, 1.3, 0.0), widthM=2.95, heightM=2.60, depthM=11.0,
              outward="south", interior="none", note="红门拱形门洞; walk-through on the central axis")
    add_empty("Portal_WestCourtGate", (-9.2, 1.8, 6.0), widthM=1.9, heightM=2.6, outward="east",
              interior="WestCourt", note="红门宫三山门 centre door")
    add_empty("Portal_EastCourtGate", (9.2, 1.8, 4.6), widthM=1.8, heightM=2.4, outward="west",
              interior="EastCourt", note="弥勒院山门")
    add_empty("Portal_YuanjunHall", (-20.0, 2.0, -1.83), widthM=2.6, heightM=2.62, outward="south",
              interior="Interior_YuanjunHall", note="元君殿 central open door leaves")
    add_empty("Portal_KongziPaifang", (0.0, 1.4, 44.2), widthM=3.1, heightM=3.1, outward="south")
    add_empty("Portal_TianjiePaifang", (0.0, 1.4, 30.0), widthM=2.5, heightM=2.8, outward="south")
    add_empty("Portal_YitianmenPaifang", (0.0, 1.4, 56.0), widthM=2.65, heightM=2.8, outward="south")
    add_empty("Marker_YuanjunHallInterior", (-20.0, 1.65, -4.7), note="eye-level interior vantage; enter via Portal_YuanjunHall")
    add_empty("POI_FeiyunPavilion", (0.0, 5.65, 0.0), note="飞云阁 upper platform")
    add_empty("POI_DazanglingRedRock", (-37.0, 4.0, 5.0), note="大藏岭 red rock cliff")
    add_empty("POI_WestCourt_Center", (-20.0, 0.5, 4.5), note="west court 碧霞元君中庙")
    add_empty("POI_EastCourt_Center", (18.5, 0.35, 4.0), note="east court 弥勒院")


CAMERAS = [
    {"id": "hero", "name": "飞云阁·红门中轴（人视）", "position": [0.9, 2.0, 20.5],
     "target": [0.0, 4.4, 0.0], "fov": 56},
    {"id": "detail", "name": "飞云阁·红门拱洞与匾额（近景）", "position": [1.3, 1.68, 12.4],
     "target": [0.0, 4.1, 0.0], "fov": 53},
    {"id": "overview", "name": "红门宫全景·西南俯瞰", "position": [-25.5, 17.5, 32.0],
     "target": [0.0, 3.2, 3.0], "fov": 46},
    {"id": "archways", "name": "一天门—孔子登临处石坊群", "position": [0.8, 1.5, 60.8],
     "target": [0.0, -0.7, 45.5], "fov": 60},
    {"id": "aerial", "name": "东西两院鸟瞰", "position": [42.0, 38.0, 44.0],
     "target": [0.0, 2.0, 0.0], "fov": 45},
    {"id": "interior", "name": "元君殿室内·碧霞元君（艺术复原）", "position": [-20.0, 2.45, -1.55],
     "target": [-20.0, 3.55, -8.8], "fov": 68},
]


def cb(p):
    """contract (x east, y up, z south) -> Blender Z-up (x east, y north, z up)."""
    return (p[0], -p[2], p[1])


def cbv(v):
    return (v[0], -v[2], v[1])


def to_blender_axes():
    """Rotate all geometry from contract Y-up to Blender Z-up.  The glTF exporter's
    default +Y-up conversion then yields exactly (east, up, south) in the GLB."""
    for ob in scene.objects:
        if ob.type == 'MESH':
            for v in ob.data.vertices:
                x, y, z = v.co
                v.co = (x, -z, y)
            ob.data.update()
        elif ob.type == 'EMPTY':
            x, y, z = ob.location
            ob.location = (x, -z, y)


def add_camera(spec):
    cam_data = bpy.data.cameras.new("Camera_" + spec["id"])
    fov = math.radians(spec["fov"])
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 36.0
    cam_data.sensor_width = 36.0
    cam_data.lens = 18.0 / math.tan(fov / 2.0)   # vertical fov = spec["fov"]
    cam_data.clip_start = 0.1
    cam_data.clip_end = 1500.0
    ob = bpy.data.objects.new("Camera_" + spec["id"], cam_data)
    scene.collection.objects.link(ob)
    p = cb(spec["position"]); t = cb(spec["target"])
    ob.location = p
    direction = Vector(t) - Vector(p)
    ob.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return ob


def setup_scene():
    # world
    world = bpy.data.worlds.new("World_Hongmen")
    world.use_nodes = True
    wnt = world.node_tree
    for n in list(wnt.nodes):
        wnt.nodes.remove(n)
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wtc = wnt.nodes.new("ShaderNodeTexCoord")
    wsep = wnt.nodes.new("ShaderNodeSeparateXYZ")
    wmr = wnt.nodes.new("ShaderNodeMapRange")
    wmr.inputs["From Min"].default_value = -0.05
    wmr.inputs["From Max"].default_value = 0.72
    wramp = wnt.nodes.new("ShaderNodeValToRGB")
    wramp.color_ramp.elements[0].position = 0.0
    wramp.color_ramp.elements[0].color = (0.82, 0.67, 0.50, 1.0)
    wramp.color_ramp.elements[1].position = 1.0
    wramp.color_ramp.elements[1].color = (0.16, 0.32, 0.62, 1.0)
    we = wramp.color_ramp.elements.new(0.30)
    we.color = (0.62, 0.70, 0.82, 1.0)
    wnt.links.new(wtc.outputs["Generated"], wsep.inputs[0])
    wnt.links.new(wsep.outputs["Z"], wmr.inputs["Value"])
    wnt.links.new(wmr.outputs["Result"], wramp.inputs["Fac"])
    wnt.links.new(wramp.outputs["Color"], wbg.inputs["Color"])
    wbg.inputs["Strength"].default_value = 0.9
    wnt.links.new(wbg.outputs[0], wout.inputs[0])
    scene.world = world
    # key sun from SW, warm afternoon
    sd = bpy.data.lights.new("Sun_Key", 'SUN')
    sd.energy = 4.6
    sd.color = (1.0, 0.84, 0.65)
    sd.angle = math.radians(4.0)
    so = bpy.data.objects.new("Sun_Key", sd)
    scene.collection.objects.link(so)
    so.rotation_euler = Vector(cbv((0.42, -0.78, -0.55))).to_track_quat('-Z', 'Y').to_euler()
    # fill sun from east sky
    fd = bpy.data.lights.new("Sun_Fill", 'SUN')
    fd.energy = 1.15
    fd.color = (0.62, 0.76, 1.0)
    fd.angle = math.radians(25.0)
    fo = bpy.data.objects.new("Sun_Fill", fd)
    scene.collection.objects.link(fo)
    fo.rotation_euler = Vector(cbv((-0.6, -0.35, 0.55))).to_track_quat('-Z', 'Y').to_euler()
    # cameras
    cams = [add_camera(s) for s in CAMERAS]
    scene.camera = cams[0]
    # render defaults (the plugin overrides them for its QA views)
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.film_transparent = False


def write_meta():
    xs = []; ys = []; zs = []
    tris = 0
    nverts = 0
    nmesh = 0
    for ob in scene.objects:
        if ob.type == 'MESH':
            nmesh += 1
            me = ob.data
            nverts += len(me.vertices)
            for v in me.vertices:
                # Blender Z-up -> contract (east, up, south)
                xs.append(v.co.x); ys.append(v.co.z); zs.append(-v.co.y)
            for p in me.polygons:
                tris += max(0, len(p.vertices) - 2)
    meta = {
        "bbox": {"min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
        "dimensionsM": {"x": max(xs) - min(xs), "y": max(ys) - min(ys), "z": max(zs) - min(zs)},
        "triangles": tris, "vertices": nverts, "meshObjects": nmesh,
        "objects": len(scene.objects), "materials": len(bpy.data.materials),
        "cameras": CAMERAS,
    }
    with open(os.path.join(PROJECT_DIR, "build_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print("BA_HONGMEN_META " + json.dumps(meta, ensure_ascii=False)[:500])


def add_world_uvs():
    """World-projected tiling UVs for all un-mapped meshes so the surface textures
    survive the glTF export (embedded PNG, no external files)."""
    for ob in scene.objects:
        if ob.type != 'MESH':
            continue
        me = ob.data
        if len(me.uv_layers) > 0 or len(me.polygons) == 0:
            continue
        uvl = me.uv_layers.new(name="UVMap")
        dat = uvl.data
        for p in me.polygons:
            n = p.normal
            for li in p.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                if abs(n.z) > 0.55:
                    dat[li].uv = (co.x * 0.72, co.y * 0.72)
                elif abs(n.x) > abs(n.y):
                    dat[li].uv = (co.y * 0.72, co.z * 0.36)
                else:
                    dat[li].uv = (co.x * 0.72, co.z * 0.36)


def tree2(mb, x, z, gy, h=9.0, seed=0, crown=3.0, kind="cypress", trunk_r=0.36):
    """Upgraded old cypress: wobbled trunk, 8 forks with twigs, many small clumps."""
    rnd = random.Random(seed)
    lean = rnd.uniform(-0.45, 0.45); lean2 = rnd.uniform(-0.45, 0.45)
    pts = []
    for i in range(6):
        f = i / 5.0
        pts.append((x + lean * f * f * 1.5 + 0.10 * math.sin(f * 5 + seed),
                    gy + h * 0.80 * f,
                    z + lean2 * f * f * 1.5 + 0.10 * math.cos(f * 4 + seed)))
    for i in range(5):
        tube(mb, pts[i], pts[i + 1], trunk_r * (1 - 0.14 * i), trunk_r * (0.86 - 0.14 * i),
             "bark", n=8)
    for k in range(5):
        ang = 2 * math.pi * k / 5 + rnd.uniform(-0.3, 0.3)
        tube(mb, (x, gy + 0.04, z), (x + 0.62 * math.cos(ang), gy + 0.58, z + 0.62 * math.sin(ang)),
             trunk_r * 0.55, 0.09, "bark", n=6)
    for k in range(8):
        ang = 2 * math.pi * k / 8 + rnd.uniform(-0.35, 0.35)
        hf = rnd.uniform(0.42, 0.84)
        bx = x + lean * 1.1 * (hf / 0.8); bz = z + lean2 * 1.1 * (hf / 0.8)
        by = gy + h * hf
        out = crown * rnd.uniform(0.30, 0.85)
        tip = (bx + math.cos(ang) * out, by + rnd.uniform(0.2, 1.3), bz + math.sin(ang) * out)
        mid = ((bx + tip[0]) / 2 + rnd.uniform(-0.2, 0.2), (by + tip[1]) / 2 + 0.28,
               (bz + tip[2]) / 2 + rnd.uniform(-0.2, 0.2))
        tube(mb, (bx, by, bz), mid, 0.14, 0.07, "bark", n=6)
        tube(mb, mid, tip, 0.07, 0.022, "bark", n=5)
        for t in range(2):
            tw = (tip[0] + rnd.uniform(-0.8, 0.8), tip[1] + rnd.uniform(0.0, 0.75),
                  tip[2] + rnd.uniform(-0.8, 0.8))
            tube(mb, mid, tw, 0.038, 0.011, "bark", n=5)
            rr = rnd.uniform(0.42, 0.72) * crown / 3.0
            blob(mb, tw[0], tw[1], tw[2], rr * 1.2, rr * 0.75, rr * 1.2,
                 rnd.choice(["leaf_dark", "leaf_mid", "leaf_light"]), n=8, rings=4,
                 jitter=0.2, seed=seed * 37 + k * 3 + t)
        for j, (px, py, pz, rr) in enumerate([(tip[0], tip[1] + 0.22, tip[2], rnd.uniform(0.60, 0.95) * crown / 3.0),
                                              (mid[0], mid[1] + 0.25, mid[2], rnd.uniform(0.50, 0.82) * crown / 3.0)]):
            blob(mb, px, py, pz, rr * 1.12, rr * 0.72, rr * 1.12,
                 rnd.choice(["leaf_dark", "leaf_mid", "leaf_mid", "leaf_light"]), n=8, rings=4,
                 jitter=0.18, seed=seed * 41 + k * 2 + j)
    for k in range(6):
        ang = 2 * math.pi * k / 6 + rnd.uniform(-0.4, 0.4)
        rr = rnd.uniform(0.55, 0.95) * crown / 3.0
        px = x + lean * 1.4 + math.cos(ang) * rnd.uniform(0.15, 0.75) * crown / 3.0
        pz = z + lean2 * 1.4 + math.sin(ang) * rnd.uniform(0.15, 0.75) * crown / 3.0
        py = gy + h * rnd.uniform(0.86, 1.01)
        blob(mb, px, py, pz, rr * 1.1, rr * 0.78, rr * 1.1,
             rnd.choice(["leaf_dark", "leaf_mid"]), n=8, rings=4, jitter=0.2, seed=seed * 53 + k)


def main():
    build_site()
    build_feiyun()
    build_west_court()
    build_east_court()
    build_arch_group()
    build_details()
    realize_leaf_meshes()
    build_yuanjun_interior()
    build_portals()
    to_blender_axes()
    add_world_uvs()
    setup_scene()
    write_meta()




# ============================================================================
# R2: realistic old trees — gnarled trunks, tiered branches, alpha leaf cards
# ============================================================================
LEAF_MAT = {}
LEAF_ACC = {}
PINE_SEEDS = {14, 15, 16, 22, 23, 27, 28, 29}
HUAI_SEEDS = {10, 11, 21, 26, 30}


def leaf_material(key):
    if key in LEAF_MAT:
        return LEAF_MAT[key]
    m = bpy.data.materials.new("Leaf_" + key)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = 0.72
    try:
        b.inputs["Specular IOR Level"].default_value = 0.22
    except Exception:
        pass
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX_DIR, "leaf_" + key + ".png"))
    t.extension = 'CLIP'
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    rnd = nt.nodes.new("ShaderNodeMath")
    rnd.operation = 'ROUND'
    nt.links.new(t.outputs["Alpha"], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], b.inputs["Alpha"])
    m.use_backface_culling = False
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        pass
    try:
        m.use_transparent_shadow = True
    except Exception:
        pass
    m.diffuse_color = (0.12, 0.22, 0.08, 1.0)
    LEAF_MAT[key] = m
    return m


class LeafAcc:
    def __init__(self, key):
        self.key = key
        self.v = []
        self.f = []
        self.uv = []

    def card(self, c, size, yaw, tilt=0.0, stretch=1.0, flip=False):
        rx, rz = math.cos(yaw), math.sin(yaw)
        nx, nz = -math.sin(yaw), math.cos(yaw)
        ct, st = math.cos(tilt), math.sin(tilt)
        # right vector (horizontal), up vector tilted from +Y toward card normal
        r = (rx, 0.0, rz)
        u = (nx * st, ct, nz * st)
        w = size * 0.5
        hh = size * 0.5 * stretch
        cx, cy, cz = c
        p = [(cx - r[0] * w - u[0] * hh, cy - r[1] * w - u[1] * hh, cz - r[2] * w - u[2] * hh),
             (cx + r[0] * w - u[0] * hh, cy + r[1] * w - u[1] * hh, cz + r[2] * w - u[2] * hh),
             (cx + r[0] * w + u[0] * hh, cy + r[1] * w + u[1] * hh, cz + r[2] * w + u[2] * hh),
             (cx - r[0] * w + u[0] * hh, cy - r[1] * w + u[1] * hh, cz - r[2] * w + u[2] * hh)]
        i0 = len(self.v)
        self.v += p
        self.f.append((i0, i0 + 1, i0 + 2, i0 + 3))
        if flip:
            self.uv += [(1, 0), (0, 0), (0, 1), (1, 1)]
        else:
            self.uv += [(0, 0), (1, 0), (1, 1), (0, 1)]

    def cluster(self, c, r, rnd, ncard=3, stretch=1.0):
        for k in range(ncard):
            yaw = rnd.uniform(0, math.tau)
            tilt = rnd.uniform(-0.55, 0.55)
            off = (rnd.uniform(-0.25, 0.25) * r, rnd.uniform(-0.2, 0.25) * r, rnd.uniform(-0.25, 0.25) * r)
            self.card((c[0] + off[0], c[1] + off[1], c[2] + off[2]),
                      max(0.9, r * rnd.uniform(2.0, 2.7)), yaw, tilt, stretch,
                      flip=(k % 2 == 1))


def _leafacc(key):
    if key not in LEAF_ACC:
        LEAF_ACC[key] = LeafAcc(key)
    return LEAF_ACC[key]


def _gnarl_trunk(mb, x, z, gy, h, frac, trunk_r, rnd, nseg=7, sides=10):
    """Twisted tapered trunk through slight S-curve; returns (points, radius at top)."""
    leanx = rnd.uniform(-0.9, 0.9)
    leanz = rnd.uniform(-0.9, 0.9)
    pts = []
    for i in range(nseg + 1):
        f = i / nseg
        px = x + leanx * f ** 1.7 + 0.20 * math.sin(f * 5.2 + rnd.uniform(0, 2)) * f
        py = gy + h * frac * f
        pz = z + leanz * f ** 1.7 + 0.20 * math.cos(f * 4.1 + rnd.uniform(0, 2)) * f
        pts.append((px, py, pz))
    for i in range(nseg):
        r0 = trunk_r * (1.0 - 0.66 * i / nseg)
        r1 = trunk_r * (1.0 - 0.66 * (i + 1) / nseg)
        tube(mb, pts[i], pts[i + 1], r0, r1, "bark", n=sides if i < 3 else 8)
    # buttress roots
    for k in range(6):
        ang = math.tau * k / 6 + rnd.uniform(-0.25, 0.25)
        ln = trunk_r * rnd.uniform(2.0, 3.0)
        tube(mb, (x, gy + 0.30, z),
             (x + math.cos(ang) * ln, gy - 0.05, z + math.sin(ang) * ln),
             trunk_r * 0.55, 0.06, "bark", n=7)
    # burls / knots
    for k in range(3):
        f = rnd.uniform(0.08, 0.5)
        px = x + (pts[int(f * nseg)][0] - x) + rnd.uniform(-0.15, 0.15)
        py = gy + h * frac * f
        pz = z + (pts[int(f * nseg)][2] - z) + rnd.uniform(-0.15, 0.15)
        blob(mb, px, py, pz, trunk_r * 0.55, trunk_r * 0.4, trunk_r * 0.5, "bark", n=7, rings=4,
             jitter=0.22, seed=int(rnd.random() * 9999))
    return pts


def _limb(mb, p0, az, length, lift, droop, r0, r1, rnd, n=7, curl=0.0):
    """Two-segment curved limb from p0 in azimuth az; returns end point."""
    dx, dz = math.cos(az), math.sin(az)
    p1 = (p0[0] + dx * length * 0.52, p0[1] + lift * 0.62, p0[2] + dz * length * 0.52)
    p2 = (p0[0] + dx * length + rnd.uniform(-0.2, 0.2), p0[1] + lift - droop,
          p0[2] + dz * length + rnd.uniform(-0.2, 0.2))
    tube(mb, p0, p1, r0, r1 * 1.7, "bark", n=n)
    tube(mb, p1, p2, r1 * 1.7, r1, "bark", n=max(5, n - 1))
    return p1, p2


def new_tree2(mb, x, z, gy, h=9.0, seed=0, crown=3.0, kind="cypress", trunk_r=0.36):
    """R2 old tree: species chosen by seed; adds wood to mb and leaf cards to LEAF_ACC."""
    rnd = random.Random(seed * 7919 + 17)
    species = "pine" if seed in PINE_SEEDS else ("huai" if seed in HUAI_SEEDS else "cypress")
    acc = _leafacc(species)

    if species == "cypress":
        frac = 0.93
        pts = _gnarl_trunk(mb, x, z, gy, h, frac, trunk_r, rnd, nseg=7, sides=10)
        nb = 11
        for k in range(nb):
            f = 0.30 + 0.66 * k / (nb - 1) + rnd.uniform(-0.03, 0.03)
            idx = min(len(pts) - 2, int(f * (len(pts) - 1)))
            p0 = pts[idx]
            az = k * 2.399963 + rnd.uniform(-0.25, 0.25)
            ln = crown * rnd.uniform(0.55, 1.05) * (1.0 - 0.35 * (f - 0.3) / 0.66)
            lift = rnd.uniform(0.25, 1.1)
            droop = rnd.uniform(0.0, 0.5)
            p1, p2 = _limb(mb, p0, az, ln, lift, droop, 0.115, 0.028, rnd, n=7)
            # twigs
            for t in range(2):
                az2 = az + rnd.uniform(-0.8, 0.8)
                q1, q2 = _limb(mb, p1, az2, ln * rnd.uniform(0.35, 0.6), rnd.uniform(0.2, 0.6),
                               0.1, 0.035, 0.015, rnd, n=5)
                acc.cluster(q2, rnd.uniform(0.62, 0.95) * crown / 3.0, rnd, ncard=3)
            acc.cluster(p2, rnd.uniform(0.65, 0.95) * crown / 3.0, rnd, ncard=3)
            acc.cluster((p1[0], p1[1] + 0.25, p1[2]), rnd.uniform(0.45, 0.7) * crown / 3.0, rnd, ncard=2)
        # top spire
        top = pts[-1]
        for k in range(3):
            acc.cluster((top[0] + rnd.uniform(-0.4, 0.4), top[1] + rnd.uniform(-0.4, 0.3),
                         top[2] + rnd.uniform(-0.4, 0.4)), rnd.uniform(0.55, 0.8) * crown / 3.0, rnd, ncard=3, stretch=1.15)
    elif species == "pine":
        frac = 0.82
        pts = _gnarl_trunk(mb, x, z, gy, h, frac, trunk_r, rnd, nseg=6, sides=10)
        tiers = [0.40, 0.54, 0.68, 0.80, 0.90]
        for ti, tf in enumerate(tiers):
            idx = min(len(pts) - 2, int(tf * (len(pts) - 1)))
            p0 = pts[idx]
            nlimb = 5 if ti < 3 else 4
            for k in range(nlimb):
                az = math.tau * k / nlimb + ti * 0.65 + rnd.uniform(-0.2, 0.2)
                ln = crown * rnd.uniform(0.9, 1.35) * (1.0 - 0.18 * ti)
                p1, p2 = _limb(mb, p0, az, ln, rnd.uniform(0.1, 0.5),
                               -rnd.uniform(0.0, 1.1) * ln * 0.3, 0.12, 0.03, rnd, n=7)
                # needles along the top of the limb
                for t in (0.35, 0.65, 0.9, 1.0):
                    cx = p0[0] + (p2[0] - p0[0]) * t + rnd.uniform(-0.25, 0.25)
                    cz = p0[2] + (p2[2] - p0[2]) * t + rnd.uniform(-0.25, 0.25)
                    cy = p0[1] + (p2[1] - p0[1]) * t + 0.25 + rnd.uniform(0.0, 0.3)
                    acc.cluster((cx, cy, cz), rnd.uniform(0.7, 1.05) * crown / 3.0, rnd, ncard=3, stretch=0.95)
        top = pts[-1]
        acc.cluster((top[0], top[1] + 0.4, top[2]), 0.8 * crown / 3.0, rnd, ncard=3)
    else:  # huai — broad dome, compound leaves
        frac = 0.58
        pts = _gnarl_trunk(mb, x, z, gy, h, frac, trunk_r, rnd, nseg=6, sides=10)
        p0 = pts[-1]
        nlimb = 5
        for k in range(nlimb):
            az = math.tau * k / nlimb + rnd.uniform(-0.25, 0.25)
            ln = crown * rnd.uniform(0.85, 1.2)
            p1, p2 = _limb(mb, p0, az, ln * 0.55, h * rnd.uniform(0.2, 0.32),
                           0.0, 0.16, 0.055, rnd, n=8)
            # second-order limbs
            for t in range(3):
                az2 = az + rnd.uniform(-0.9, 0.9)
                q1, q2 = _limb(mb, p2, az2, ln * rnd.uniform(0.45, 0.75), rnd.uniform(0.3, 1.0),
                               0.2, 0.055, 0.02, rnd, n=6)
                for s in range(2):
                    r1_, r2_ = _limb(mb, q1, az2 + rnd.uniform(-0.8, 0.8), ln * 0.32,
                                     rnd.uniform(0.15, 0.5), 0.15, 0.028, 0.01, rnd, n=5)
                    acc.cluster(r2_, rnd.uniform(0.55, 0.85) * crown / 3.0, rnd, ncard=3)
                acc.cluster(q2, rnd.uniform(0.6, 0.9) * crown / 3.0, rnd, ncard=3)
        # crown top fill
        for k in range(5):
            acc.cluster((p0[0] + rnd.uniform(-1.2, 1.2), gy + h * rnd.uniform(0.8, 0.95),
                         p0[2] + rnd.uniform(-1.2, 1.2)), rnd.uniform(0.65, 0.9) * crown / 3.0, rnd, ncard=3)


def tree2(mb, x, z, gy, h=9.0, seed=0, crown=3.0, kind="cypress", trunk_r=0.36):
    new_tree2(mb, x, z, gy, h=h, seed=seed, crown=crown, kind=kind, trunk_r=trunk_r)


def realize_leaf_meshes():
    """Commit alpha-card foliage accumulators to meshes + add wisteria cards."""
    # extra wisteria cards over the 孔子登临处 arch (with existing tube + small leaf blobs)
    acc = _leafacc("huai")
    rnd = random.Random(4242)
    for k in range(26):
        xx = -2.8 + 5.6 * k / 25.0 + rnd.uniform(-0.15, 0.15)
        yy = Y_PLAT + 5.45 + rnd.uniform(0.0, 0.85)
        zz = 44.1 + rnd.uniform(-0.5, 0.3)
        acc.cluster((xx, yy, zz), rnd.uniform(0.42, 0.72), rnd, ncard=2)
    for key, a in LEAF_ACC.items():
        if not a.v:
            continue
        me = bpy.data.meshes.new("Vegetation_LeafCards_" + key)
        me.from_pydata(a.v, [], a.f)
        me.update()
        uvl = me.uv_layers.new(name="UVMap")
        for i, (u, v) in enumerate(a.uv):
            uvl.data[i].uv = (u, v)
        me.materials.append(leaf_material(key))
        ob = bpy.data.objects.new("Vegetation_LeafCards_" + key, me)
        C_DETAIL.objects.link(ob)
        print("leafcards", key, len(a.f), "cards", len(a.v), "verts")








# --- R2 interior materials (plain PBR colours; statue / cloth / halo) --------
mat("skin", (0.41, 0.235, 0.145), 0.64, 0.0, None, 0.14)
mat("lip", (0.30, 0.030, 0.025), 0.46)
mat("hair", (0.017, 0.014, 0.012), 0.42)
mat("robe_gold", (0.50, 0.30, 0.055), 0.42, 0.35)
mat("robe_red", (0.24, 0.028, 0.018), 0.56)
mat("robe_green", (0.045, 0.13, 0.075), 0.58)
mat("halo_gold", (0.90, 0.62, 0.20), 0.28, 0.8, emit=(0.95, 0.62, 0.2))
mat("candle_flame", (1.0, 0.72, 0.30), 0.2, 0.0, emit=(1.0, 0.62, 0.22))
mat("pearl", (0.72, 0.69, 0.60), 0.22, 0.15)
mat("jade", (0.08, 0.26, 0.19), 0.32)
mat("lotus_pink", (0.46, 0.20, 0.14), 0.6)


def _make_floor_mat():
    fm = bpy.data.materials.new("M_floor_flag")
    fm.use_nodes = True
    nt = fm.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = 0.80
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX_DIR, "floor_flag.png"))
    t.extension = 'REPEAT'
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    imn = bpy.data.images.load(os.path.join(TEX_DIR, "floor_flag_n.png"))
    imn.colorspace_settings.name = 'Non-Color'
    nn = nt.nodes.new("ShaderNodeTexImage")
    nn.image = imn
    nn.extension = 'REPEAT'
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 0.8
    nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    fm.diffuse_color = (0.30, 0.28, 0.24, 1.0)
    return fm


_make_floor_mat()

# ============================================================================
# R2: 元君殿 interior — refined 碧霞元君 sculpture, attendants, halo, warm light
# ============================================================================
FXMAT = {}


def _fxmat(key, emis=0.0):
    ck = (key, emis)
    if ck in FXMAT:
        return FXMAT[ck]
    m = bpy.data.materials.new("FX_" + key + "_" + str(emis).replace(".", "_"))
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = 0.9
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(TEX_DIR, key + ".png"))
    t.extension = 'CLIP'
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    if emis > 0:
        nt.links.new(t.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = emis
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        pass
    m.use_backface_culling = False
    try:
        m.use_transparent_shadow = True
    except Exception:
        pass
    m.diffuse_color = (0.9, 0.7, 0.3, 1.0)
    FXMAT[ck] = m
    return m


def _fxquad(name, cx, cy, cz, w, h, facing, key, emis=0.0):
    if facing == "S":
        corners = [(cx - w / 2, cy - h / 2, cz), (cx + w / 2, cy - h / 2, cz),
                   (cx + w / 2, cy + h / 2, cz), (cx - w / 2, cy + h / 2, cz)]
    elif facing == "N":
        corners = [(cx + w / 2, cy - h / 2, cz), (cx - w / 2, cy - h / 2, cz),
                   (cx - w / 2, cy + h / 2, cz), (cx + w / 2, cy + h / 2, cz)]
    elif facing == "E":
        corners = [(cx, cy - h / 2, cz + w / 2), (cx, cy - h / 2, cz - w / 2),
                   (cx, cy + h / 2, cz - w / 2), (cx, cy + h / 2, cz + w / 2)]
    else:
        corners = [(cx, cy - h / 2, cz - w / 2), (cx, cy - h / 2, cz + w / 2),
                   (cx, cy + h / 2, cz + w / 2), (cx, cy + h / 2, cz - w / 2)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(corners, [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for li, (u, v) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = (u, v)
    me.materials.append(_fxmat(key, emis))
    ob = bpy.data.objects.new(name, me)
    C_WEST.objects.link(ob)
    return ob


def _floor_uv(name, x0, x1, z0, z1, y, tile=1.2):
    nx, nz = max(1, int(round((x1 - x0) / tile))), max(1, int(round((z1 - z0) / tile)))
    verts = []; uvs = []; faces = []
    for j in range(nz + 1):
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx; z = z0 + (z1 - z0) * j / nz
            verts.append((x, y, z)); uvs.append(((x - x0) / tile, (z - z0) / tile))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for li, (u, v) in enumerate(uvs):
        uv.data[li].uv = (u, v)
    mm = bpy.data.materials.get("M_floor_flag")
    me.materials.append(mm)
    ob = bpy.data.objects.new(name, me)
    C_WEST.objects.link(ob)
    return ob


def _lop(mb, cx, cz, rings, m, n=20, smooth=True):
    """Loft of elliptical rings: rings = [(y, rx, rz), ...] around (cx, cz)."""
    verts = []
    for (y, rx, rz) in rings:
        for i in range(n):
            a = math.tau * i / n
            verts.append((cx + rx * math.cos(a), y, cz + rz * math.sin(a)))
    faces = []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    mb.add_indexed(verts, faces, m, smooth)


def _torus(mb, cx, cy, cz, R, r, m, nmaj=28, nmin=8):
    """Torus in the X-Y plane (faces +Z / south), centred at (cx,cy,cz)."""
    verts = []
    for i in range(nmaj):
        a = math.tau * i / nmaj
        ca, sa = math.cos(a), math.sin(a)
        for j in range(nmin):
            b = math.tau * j / nmin
            rr = R + r * math.cos(b)
            verts.append((cx + rr * ca, cy + rr * sa, cz + r * math.sin(b)))
    faces = []
    for i in range(nmaj):
        for j in range(nmin):
            i2 = (i + 1) % nmaj; j2 = (j + 1) % nmin
            faces.append((i * nmin + j, i2 * nmin + j, i2 * nmin + j2, i * nmin + j2))
    mb.add_indexed(verts, faces, m, True)


def _ptlight(name, loc, color, energy, radius=0.3):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(ob)
    ob.location = loc
    return ob


def _face_features(mb, cx, cy, cz, sc=1.0, m_skin="skin", m_hair="hair"):
    """Eyes (closed, gentle), brows, nose, lips, ears, urna — facing -Z? front is +Z here.
    cz is the face plane (front of head)."""
    # brows
    for sx in (-1, 1):
        rot_box(mb, cx + sx * 0.115 * sc, cy + 0.115 * sc, cz + 0.005, 0.185 * sc, 0.030 * sc, 0.028 * sc,
                m_hair, ry_deg=0, rz_deg=sx * -14)
        # closed eyes (thin curved lids)
        blob(mb, cx + sx * 0.115 * sc, cy + 0.045 * sc, cz - 0.005, 0.098 * sc, 0.024 * sc, 0.024 * sc, m_hair, n=10, rings=4)
        blob(mb, cx + sx * 0.115 * sc, cy + 0.060 * sc, cz + 0.004, 0.062 * sc, 0.010 * sc, 0.012 * sc, m_skin, n=8, rings=3)
    # nose bridge + tip
    tube(mb, (cx, cy + 0.10 * sc, cz - 0.005), (cx, cy - 0.035 * sc, cz + 0.045 * sc),
         0.030 * sc, 0.055 * sc, m_skin, n=8)
    blob(mb, cx, cy - 0.055 * sc, cz + 0.048 * sc, 0.052 * sc, 0.036 * sc, 0.045 * sc, m_skin, n=10, rings=5)
    for sx in (-1, 1):
        blob(mb, cx + sx * 0.038 * sc, cy - 0.070 * sc, cz + 0.040 * sc, 0.020 * sc, 0.015 * sc, 0.02 * sc, m_skin, n=8, rings=4)
    # lips
    blob(mb, cx, cy - 0.135 * sc, cz + 0.028 * sc, 0.062 * sc, 0.020 * sc, 0.030 * sc, "lip", n=10, rings=4)
    blob(mb, cx, cy - 0.158 * sc, cz + 0.025 * sc, 0.045 * sc, 0.015 * sc, 0.024 * sc, "lip", n=10, rings=4)
    # urna
    blob(mb, cx, cy + 0.185 * sc, cz + 0.026 * sc, 0.022 * sc, 0.022 * sc, 0.015 * sc, "gold", n=8, rings=4)
    # ears + long lobes + earrings
    for sx in (-1, 1):
        blob(mb, cx + sx * 0.300 * sc, cy + 0.03 * sc, cz - 0.06 * sc, 0.045 * sc, 0.135 * sc, 0.075 * sc, m_skin, n=8, rings=5)
        blob(mb, cx + sx * 0.305 * sc, cy - 0.115 * sc, cz - 0.05 * sc, 0.030 * sc, 0.065 * sc, 0.035 * sc, m_skin, n=8, rings=4)
        blob(mb, cx + sx * 0.310 * sc, cy - 0.185 * sc, cz - 0.045 * sc, 0.034 * sc, 0.050 * sc, 0.030 * sc, "gold", n=8, rings=4)


def _lotus_ring(mb, cx, cz, y, R, n, rx, ry, rz, m="lotus_pink", tilt=0.0):
    for k in range(n):
        a = math.tau * k / n
        px = cx + R * math.cos(a); pz = cz + R * math.sin(a)
        blob(mb, px, y + (0.06 if k % 2 else 0.0), pz, rx, ry, rz, m, n=8, rings=4, jitter=0.12, seed=k)


def _attendant(mb, ax, az, gy=1.16, sc=1.0, m_robe="robe_green", seed=1):
    """Standing attendant (1.95 m) with face, hair bun, small halo, clasped hands."""
    base_top = gy + 0.30
    cylinder(mb, ax, az, gy, gy + 0.22, 0.48 * sc, 0.44 * sc, "stone_grey", 16)
    cylinder(mb, ax, az, gy + 0.22, gy + 0.30, 0.50 * sc, 0.46 * sc, "stone_light", 16)
    _lotus_ring(mb, ax, az, gy + 0.31, 0.40 * sc, 10, 0.16 * sc, 0.09 * sc, 0.16 * sc, "gold")
    # robe: long standing body
    _lop(mb, ax, az, [(base_top + 0.05, 0.34 * sc, 0.27 * sc), (base_top + 0.35, 0.38 * sc, 0.30 * sc),
                      (base_top + 0.80, 0.34 * sc, 0.27 * sc), (base_top + 1.15, 0.28 * sc, 0.22 * sc),
                      (base_top + 1.38, 0.32 * sc, 0.24 * sc), (base_top + 1.55, 0.24 * sc, 0.20 * sc),
                      (base_top + 1.64, 0.15 * sc, 0.14 * sc)], m_robe, n=16)
    # belt / sash
    _lop(mb, ax, az, [(base_top + 0.80, 0.35 * sc, 0.28 * sc), (base_top + 0.86, 0.36 * sc, 0.29 * sc),
                      (base_top + 0.92, 0.35 * sc, 0.28 * sc)], "gold", n=16)
    # crossed collar
    for sx in (-1, 1):
        tube(mb, (ax + sx * 0.13 * sc, base_top + 1.62, az + 0.12 * sc),
             (ax - sx * 0.10 * sc, base_top + 1.30, az + 0.24 * sc), 0.035 * sc, 0.045 * sc, "gold", 6)
    # sleeves (classic folded hands in front)
    for sx in (-1, 1):
        tube(mb, (ax + sx * 0.30 * sc, base_top + 1.35, az), (ax + sx * 0.34 * sc, base_top + 0.98, az + 0.10 * sc),
             0.16 * sc, 0.19 * sc, m_robe, 8)
        tube(mb, (ax + sx * 0.34 * sc, base_top + 0.98, az + 0.10 * sc),
             (ax + sx * 0.10 * sc, base_top + 0.98, az + 0.26 * sc), 0.19 * sc, 0.10 * sc, m_robe, 8)
        blob(mb, ax + sx * 0.075 * sc, base_top + 0.98, az + 0.29 * sc, 0.085 * sc, 0.07 * sc, 0.085 * sc, "skin", n=8, rings=4)
    # neck + head
    cylinder(mb, ax, az, base_top + 1.64, base_top + 1.74, 0.095 * sc, 0.10 * sc, "skin", 10)
    hx, hy, hz = ax, base_top + 1.86 * sc, az
    blob(mb, hx, hy, hz, 0.205 * sc, 0.245 * sc, 0.20 * sc, "skin", n=14, rings=8)
    # hair cap + bun
    blob(mb, hx, hy + 0.06 * sc, hz - 0.06 * sc, 0.215 * sc, 0.235 * sc, 0.195 * sc, "hair", n=12, rings=6)
    blob(mb, hx, hy + 0.25 * sc, hz - 0.03 * sc, 0.12 * sc, 0.13 * sc, 0.12 * sc, "hair", n=10, rings=5)
    # side locks
    for sx in (-1, 1):
        tube(mb, (hx + sx * 0.18 * sc, hy + 0.02 * sc, hz - 0.06 * sc),
             (hx + sx * 0.22 * sc, hy - 0.30 * sc, hz - 0.02 * sc), 0.045 * sc, 0.028 * sc, "hair", 6)
    # face
    _face_features(mb, hx, hy + 0.02 * sc, hz + 0.185 * sc, sc=0.66)
    # small halo behind head
    _torus(mb, hx, hy + 0.03 * sc, hz - 0.24 * sc, 0.36 * sc, 0.028 * sc, "halo_gold", 24, 6)
    # dangling ribbon
    for sx in (-1, 1):
        tube(mb, (hx + sx * 0.25 * sc, hy - 0.2, hz - 0.1), (hx + sx * 0.42 * sc, base_top + 0.5, hz - 0.05),
             0.04 * sc, 0.07 * sc, m_robe, 5)


def build_yuanjun_interior():
    """R2: refined interior with sculpture, throne, halo, lamps, incense and murals."""
    mb = MB("Interior_YuanjunHall")
    fy = 1.16
    cx = -20.0
    sz = -8.55                     # statue axis
    # ---------------- floor: proper flagstones (own UV scale, ~0.75 m flags) ----
    _floor_uv("Interior_YuanjunHall_Floor", -24.72, -15.28, -10.25, -2.02, fy + 0.035, tile=1.35)
    # red carpet runner from door to altar, gold edges
    mb.box(-21.25, -18.75, fy + 0.03, fy + 0.055, -7.05, -1.95, "red_cloth")
    for sx in (-1, 1):
        mb.box(cx + sx * 1.25 - 0.045, cx + sx * 1.25 + 0.045, fy + 0.03, fy + 0.06, -7.05, -1.95, "gold")
    # ---------------- walls: warm mural panels + gold trim -------------------
    for sx, facing in ((-1, "E"), (1, "W")):
        wx = cx + sx * 4.70
        textured_quad("02_WestCourt", "Interior_Mural_" + ("W" if sx < 0 else "E"),
                      wx, fy + 2.30, -6.0, 7.6, 3.9, facing, "mural_clouds")
        for yy in (fy + 0.28, fy + 4.28):
            mb.box(wx - 0.03 if sx < 0 else wx - 0.03, wx + 0.03, yy - 0.07, yy + 0.07,
                   -9.9, -2.1, "gold")
    # back wall mural behind the throne
    textured_quad("02_WestCourt", "Interior_Mural_N", cx, fy + 2.3, -10.46, 6.6, 3.9, "S", "mural_clouds")
    mb.box(-23.55, -16.45, fy + 4.28, fy + 4.42, -10.5, -10.35, "gold")
    # ---------------- 神龛 / canopy --------------------------------------------
    # hanging canopy above the statue
    mb.box(-23.5, -16.5, 6.02, 6.16, -10.4, -6.9, "wood_dark")
    mb.box(-23.6, -16.4, 6.16, 6.26, -10.5, -6.8, "gold")
    for i in range(17):
        xx = -23.4 + i * 0.42
        blob(mb, xx, 5.98, -6.86, 0.05, 0.07, 0.05, "gold", n=6, rings=4)
    # side curtains (draped) with gold tie-backs
    for sx in (-1, 1):
        xx = cx + sx * 3.55
        mb.box(xx - 0.32, xx + 0.32, 3.55, 6.02, -7.6, -7.52, "red_cloth")
        mb.box(xx - 0.34, xx + 0.34, 3.55, 3.78, -7.62, -7.50, "gold")
        mb.box(xx - 0.04, xx + 0.04, 4.3, 5.9, -7.51, -7.47, "gold")
        for k in range(3):
            blob(mb, xx + sx * (0.12 + 0.08 * k), 5.5 - k * 0.15, -7.54, 0.12, 0.42, 0.05, "red_cloth", n=8, rings=4)
    # two hanging red banners (幡) inside: texture with cloud roundels
    for sx in (-1, 1):
        bx = cx + sx * 2.65
        mb.box(bx - 0.42, bx + 0.42, 5.38, 5.46, -5.72, -5.62, "wood_dark")
        textured_quad("02_WestCourt", "Interior_Banner_" + ("W" if sx < 0 else "E"),
                      bx, 4.35, -5.66, 0.62, 1.95, "S", "banner_red")
        mb.box(bx - 0.035, bx + 0.035, 3.35, 3.55, -5.69, -5.62, "gold")
    # ---------------- altar: 须弥座 + 莲台 --------------------------------------
    mb.box(-22.0, -18.0, fy, fy + 0.34, -10.15, -7.45, "stone_light")
    mb.box(-21.75, -18.25, fy + 0.34, fy + 0.50, -9.95, -7.65, "stone_grey")
    mb.box(-21.5, -18.5, fy + 0.50, fy + 0.74, -9.85, -7.75, "red_dark")      # 束腰
    for i in range(5):
        mb.box(-21.3 + i * 0.54, -21.3 + i * 0.54 + 0.42, fy + 0.54, fy + 0.70, -7.76, -7.72, "gold")
    mb.box(-21.9, -18.1, fy + 0.74, fy + 0.92, -10.05, -7.55, "stone_light")
    mb.box(-21.9, -18.1, fy + 0.92, fy + 0.98, -10.05, -7.55, "gold")
    # lotus throne: drum + two petal rings
    cylinder(mb, cx, sz, fy + 0.98, fy + 1.18, 1.00, 0.96, "gold", 24)
    _lotus_ring(mb, cx, sz, fy + 1.22, 1.02, 16, 0.30, 0.17, 0.30, "lotus_pink")
    _lotus_ring(mb, cx, sz, fy + 1.36, 0.86, 12, 0.26, 0.15, 0.26, "lotus_pink")
    cylinder(mb, cx, sz, fy + 1.38, fy + 1.50, 0.82, 0.76, "gold", 20)
    top = fy + 1.50     # 2.66 — seat surface

    # ---------------- 碧霞元君: seated, 3.1 m to crown ------------------------
    # lower robe / skirt (folded over legs)
    _lop(mb, cx, sz, [(top, 1.00, 0.78), (top + 0.18, 1.05, 0.85), (top + 0.55, 0.98, 0.78),
                      (top + 0.95, 0.84, 0.67), (top + 1.20, 0.70, 0.57), (top + 1.36, 0.62, 0.51)],
         "robe_gold", 24)
    # knees (under robe)
    for sx in (-1, 1):
        blob(mb, cx + sx * 0.42, top + 0.28, sz + 0.52, 0.42, 0.25, 0.34, "robe_gold", n=12, rings=6)
    # front robe panel / 蔽膝 with red and gold border
    _lop(mb, cx, sz + 0.60, [(top + 0.04, 0.30, 0.10), (top + 0.6, 0.26, 0.10), (top + 1.05, 0.20, 0.09)], "robe_red", 14)
    for k in range(5):
        xx = cx - 0.22 + k * 0.11
        tube(mb, (xx, top + 1.05, sz + 0.70), (xx, top + 0.10, sz + 0.68), 0.024, 0.03, "gold", 5)
    # robe folds: raised vertical ridges
    for k in range(9):
        ang = -0.95 + 1.9 * k / 8.0
        x0 = cx + math.sin(ang) * 0.62
        z0 = sz + math.cos(ang) * 0.52 + 0.28
        tube(mb, (x0, top + 1.15, z0), (x0 + math.sin(ang) * 0.18, top + 0.20, z0 + math.cos(ang) * 0.16),
             0.045, 0.07, "robe_gold" if k % 2 else "gold", 5)
    # sash / belt at waist
    _lop(mb, cx, sz, [(top + 1.28, 0.69, 0.57), (top + 1.35, 0.72, 0.59), (top + 1.46, 0.70, 0.58)], "gold", 24)
    # torso
    _lop(mb, cx, sz, [(top + 1.36, 0.64, 0.51), (top + 1.58, 0.72, 0.55), (top + 1.86, 0.79, 0.56),
                      (top + 2.08, 0.76, 0.51), (top + 2.24, 0.55, 0.42), (top + 2.34, 0.34, 0.30)],
         "robe_gold", 24)
    # crossed collar (交领) — red borders
    for sx in (-1, 1):
        tube(mb, (cx + sx * 0.30, top + 2.30, sz + 0.30), (cx - sx * 0.12, top + 1.70, sz + 0.52),
             0.055, 0.07, "robe_red", 7)
        tube(mb, (cx + sx * 0.33, top + 2.31, sz + 0.30), (cx - sx * 0.095, top + 1.70, sz + 0.54),
             0.022, 0.032, "gold", 5)
    # central chest ornament (璎珞)
    for k in range(3):
        blob(mb, cx, top + 2.02 - k * 0.14, sz + 0.55 + k * 0.02, 0.085 - k * 0.012, 0.07, 0.035, "gold", n=8, rings=4)
        blob(mb, cx, top + 2.02 - k * 0.14, sz + 0.575 + k * 0.02, 0.035, 0.035, 0.02, "jade", n=8, rings=4)

    # shoulders / upper arms / sleeves: hands folded in lap
    for sx in (-1, 1):
        # shoulder cap
        blob(mb, cx + sx * 0.74, top + 2.04, sz - 0.02, 0.33, 0.30, 0.33, "robe_gold", n=12, rings=6)
        # upper sleeve
        tube(mb, (cx + sx * 0.78, top + 2.00, sz), (cx + sx * 1.00, top + 1.50, sz + 0.18),
             0.28, 0.31, "robe_gold", 10)
        # elbow / big hanging sleeve
        blob(mb, cx + sx * 1.02, top + 1.42, sz + 0.20, 0.30, 0.36, 0.28, "robe_gold", n=12, rings=6)
        blob(mb, cx + sx * 1.08, top + 1.10, sz + 0.14, 0.26, 0.34, 0.24, "robe_red", n=10, rings=5)
        # forearm to the lap
        tube(mb, (cx + sx * 1.02, top + 1.42, sz + 0.24), (cx + sx * 0.32, top + 1.28, sz + 0.52),
             0.22, 0.15, "robe_gold", 9)
        # wrist cuff gold
        _torus(mb, cx + sx * 0.34, top + 1.29, sz + 0.55, 0.14, 0.035, "gold", 16, 6)
        # hand
        blob(mb, cx + sx * 0.24, top + 1.27, sz + 0.58, 0.145, 0.095, 0.15, "skin", n=10, rings=5)
        for f in range(3):
            rot_box(mb, cx + sx * 0.16, top + 1.26, sz + 0.68 + f * 0.035, 0.06, 0.05, 0.14,
                    "skin", ry_deg=0, rz_deg=sx * (8 + f * 6))
    # 如意 scepter resting across the hands
    tube(mb, (cx - 0.62, top + 1.30, sz + 0.62), (cx + 0.48, top + 1.31, sz + 0.62), 0.035, 0.03, "gold", 8)
    blob(mb, cx + 0.56, top + 1.31, sz + 0.62, 0.15, 0.115, 0.075, "gold", n=10, rings=5)
    blob(mb, cx - 0.66, top + 1.30, sz + 0.62, 0.085, 0.075, 0.055, "jade", n=8, rings=4)

    # neck + collar + head
    cylinder(mb, cx, sz - 0.03, top + 2.32, top + 2.54, 0.19, 0.20, "skin", 14)
    _torus(mb, cx, top + 2.33, sz - 0.02, 0.26, 0.035, "gold", 20, 6)
    hy = top + 2.66
    hz = sz + 0.08
    blob(mb, cx, hy, hz, 0.325, 0.375, 0.315, "skin", n=20, rings=12)
    # cheeks / jaw fill
    blob(mb, cx, hy - 0.13, hz + 0.10, 0.25, 0.24, 0.24, "skin", n=16, rings=8)
    _face_features(mb, cx, hy, hz + 0.29, sc=1.0)
    # hair: cap behind/top, sideburns
    blob(mb, cx, hy + 0.10, hz - 0.075, 0.335, 0.33, 0.30, "hair", n=18, rings=8)
    blob(mb, cx, hy + 0.30, hz - 0.10, 0.25, 0.20, 0.24, "hair", n=14, rings=6)
    for sx in (-1, 1):
        tube(mb, (cx + sx * 0.30, hy + 0.06, hz - 0.08), (cx + sx * 0.32, hy - 0.36, hz - 0.01),
             0.05, 0.028, "hair", 6)
    # ---- 凤冠 (phoenix crown): band, crest, wings, pearls, 璎珞 -------------
    _lop(mb, cx, hz - 0.02, [(hy + 0.24, 0.335, 0.325), (hy + 0.34, 0.35, 0.34), (hy + 0.42, 0.33, 0.32)], "gold", 24)
    # front crest (three phoenix plumes) — leaf-like gold shapes
    for k, (dx, dy, rx, ry) in enumerate([(0.0, 0.62, 0.17, 0.26), (-0.28, 0.54, 0.14, 0.22), (0.28, 0.54, 0.14, 0.22)]):
        blob(mb, cx + dx, hy + dy, hz + 0.16, rx, ry, 0.075, "halo_gold", n=12, rings=6)
        blob(mb, cx + dx, hy + dy + 0.10, hz + 0.20, rx * 0.45, ry * 0.5, 0.05, "robe_red", n=8, rings=4)
    # side wings (步摇) and dangling pearls
    for sx in (-1, 1):
        blob(mb, cx + sx * 0.42, hy + 0.44, hz + 0.02, 0.20, 0.16, 0.085, "halo_gold", n=10, rings=5)
        tube(mb, (cx + sx * 0.46, hy + 0.34, hz + 0.06), (cx + sx * 0.56, hy + 0.10, hz + 0.06), 0.026, 0.018, "gold", 5)
        for k in range(3):
            blob(mb, cx + sx * 0.56, hy + 0.02 - k * 0.10, hz + 0.05, 0.038, 0.045, 0.03, "pearl", n=8, rings=4)
    # brow beads (珠帘) — single row above the brow line
    for k in range(-2, 3):
        blob(mb, cx + k * 0.105, hy + 0.355, hz + 0.31, 0.024, 0.026, 0.023,
             "pearl" if k % 2 else "gold", n=8, rings=4)
    # gold face-frame ring (凤冠垂环/面光)
    _torus(mb, cx, hy + 0.03, hz + 0.10, 0.345, 0.020, "gold", 28, 6)
    # crown top pearl & small halo ring
    blob(mb, cx, hy + 0.86, hz + 0.04, 0.085, 0.10, 0.07, "pearl", n=10, rings=5)
    # ---- 背光 halo: torus rings + flame rays + glow card ---------------------
    hy_halo = hy + 0.12
    _torus(mb, cx, hy_halo, sz - 0.62, 1.24, 0.075, "halo_gold", 40, 8)
    _torus(mb, cx, hy_halo, sz - 0.62, 1.55, 0.028, "halo_gold", 40, 6)
    for k in range(32):
        a = math.tau * k / 32
        rr = 1.36
        px = cx + math.cos(a) * rr; py = hy_halo + math.sin(a) * rr
        if k % 2 == 0:
            rot_box(mb, px + math.cos(a) * 0.12, py + math.sin(a) * 0.12, sz - 0.62,
                    0.24, 0.075, 0.035, "halo_gold", rz_deg=math.degrees(a) - 90)
        else:
            blob(mb, px, py, sz - 0.62, 0.05, 0.05, 0.03, "gold", n=8, rings=4)
    # 火焰纹 outer petals (16)
    for k in range(16):
        a = math.tau * k / 16 + 0.1
        px = cx + math.cos(a) * 1.78; py = hy_halo + math.sin(a) * 1.78
        rot_box(mb, px, py, sz - 0.64, 0.30, 0.11, 0.035, "halo_gold", rz_deg=math.degrees(a) - 90)
    # glow cards behind statue
    _fxquad("Interior_HaloGlow", cx, hy_halo, sz - 0.72, 4.4, 4.4, "S", "fx_halo", emis=0.7)
    _fxquad("Interior_HaloGlow2", cx, hy_halo, sz - 0.70, 2.4, 2.4, "S", "fx_halo", emis=1.1)

    # ---------------- attendants -------------------------------------------------
    _attendant(mb, cx - 2.42, sz - 0.05, gy=fy + 0.98, sc=0.95, m_robe="robe_green", seed=1)
    _attendant(mb, cx + 2.42, sz - 0.05, gy=fy + 0.98, sc=0.95, m_robe="robe_red", seed=2)

    # ---------------- offering table + 五供 + incense + candles --------------
    mb.box(-21.15, -18.85, fy, fy + 0.88, -7.05, -6.52, "wood_dark")
    mb.box(-21.35, -18.65, fy + 0.88, fy + 0.98, -7.12, -6.45, "wood_dark")
    mb.box(-21.35, -18.65, fy + 0.98, fy + 1.02, -7.12, -6.45, "gold")
    mb.box(-21.25, -18.75, fy + 0.10, fy + 0.20, -6.55, -6.48, "gold")
    # carved apron cloud loops
    for k in range(5):
        blob(mb, -20.92 + k * 0.46, fy + 0.55, -6.53, 0.14, 0.10, 0.04, "gold", n=8, rings=4)
    # incense burner (bronze tripod) + sticks + embers
    cylinder(mb, cx, -6.82, fy + 1.02, fy + 1.20, 0.20, 0.24, "bronze", 14)
    blob(mb, cx, fy + 1.36, -6.82, 0.26, 0.22, 0.26, "bronze", n=14, rings=7)
    cylinder(mb, cx, -6.82, fy + 1.52, fy + 1.60, 0.27, 0.29, "bronze", 16)
    for sx in (-1, 1):
        mb.box(cx + sx * 0.28 - 0.035, cx + sx * 0.28 + 0.035, fy + 1.56, fy + 1.88, -6.90, -6.74, "bronze")
    for k in range(3):
        xk = cx + (k - 1) * 0.09
        tube(mb, (xk, fy + 1.60, -6.82), (xk + (k - 1) * 0.05, fy + 2.22, -6.80), 0.012, 0.012, "stone_red", 5)
        blob(mb, xk + (k - 1) * 0.05, fy + 2.24, -6.80, 0.022, 0.03, 0.022, "candle_flame", n=8, rings=4)
    # candle stands (2) + flames + vases
    for sx in (-1, 1):
        xx = cx + sx * 0.72
        cylinder(mb, xx, -6.80, fy + 1.02, fy + 1.20, 0.14, 0.10, "bronze", 12)
        cylinder(mb, xx, -6.80, fy + 1.20, fy + 1.55, 0.035, 0.04, "bronze", 8)
        cylinder(mb, xx, -6.80, fy + 1.55, fy + 1.62, 0.14, 0.15, "bronze", 12)
        cylinder(mb, xx, -6.80, fy + 1.62, fy + 1.86, 0.055, 0.05, "pearl", 10)
        # flame: teardrop blob + glow card
        blob(mb, xx, fy + 1.98, -6.80, 0.05, 0.10, 0.05, "candle_flame", n=8, rings=5)
        _fxquad("Interior_CandleGlow_%d" % sx, xx, fy + 1.98, -6.76, 0.55, 0.55, "S", "fx_halo", emis=2.5)
    for sx in (-1, 1):
        xx = cx + sx * 1.28
        cylinder(mb, xx, -6.82, fy + 1.02, fy + 1.10, 0.10, 0.14, "jade", 12)
        _lop(mb, xx, -6.82, [(fy + 1.10, 0.11, 0.11), (fy + 1.32, 0.18, 0.18), (fy + 1.46, 0.10, 0.10)], "jade", 14)
        for k in range(3):
            tube(mb, (xx + (k - 1) * 0.03, fy + 1.42, -6.82), (xx + (k - 1) * 0.10, fy + 1.78, -6.80), 0.012, 0.008, "leaf_mid", 5)
            blob(mb, xx + (k - 1) * 0.10, fy + 1.80, -6.80, 0.05, 0.06, 0.05, "lotus_pink" if k != 1 else "gold", n=8, rings=4)
    # smoke wisps
    for k in range(3):
        _fxquad("Interior_Smoke_%d" % k, cx + (k - 1) * 0.12, fy + 2.72 + k * 0.15, -6.82 + k * 0.03,
                0.65 + 0.12 * k, 1.7, "S", "fx_smoke", emis=0.35)
    # (doorway light shafts removed in R2b: the FX quads read as rectangles)

    # ---------------- beams / purlins / ceiling shadow ------------------------
    for zz in (-2.3, -4.1, -5.9, -7.7, -9.5):
        mb.box(-24.8, -15.2, 6.42, 6.86, zz - 0.16, zz + 0.16, "wood_dark")
        mb.box(-24.8, -15.2, 6.86, 6.92, zz - 0.20, zz + 0.20, "gold")
    for xx in (-24.2, -22.0, -20.0, -18.0, -15.8):
        mb.box(xx - 0.13, xx + 0.13, 6.30, 6.62, -10.25, -2.0, "wood_dark")
    # warm ceiling strip (so up-looking shots are not black)
    mb.box(-24.8, -15.2, 7.5, 7.56, -10.3, -2.0, "red_dark")

    # ---------------- walls: old dark red already behind; floor edging ---------
    for sx in (-1, 1):
        mb.box(cx + sx * 4.70 - 0.06, cx + sx * 4.70 + 0.06, fy + 1.15, fy + 1.28, -10.0, -2.1, "gold")
    realize(mb, C_WEST)

    # ---------------- warm lighting -------------------------------------------
    _ptlight("Interior_KeyWarm", (cx, 5.5, -5.1), (1.0, 0.66, 0.36), 48.0, 0.7)
    _ptlight("Interior_AltarGlow", (cx, 3.4, -7.4), (1.0, 0.60, 0.30), 13.0, 0.4)
    _ptlight("Interior_DoorFill", (cx, 3.2, -1.9), (0.95, 0.84, 0.70), 22.0, 0.5)
    _ptlight("Interior_CandleL", (cx - 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 4.0, 0.12)
    _ptlight("Interior_CandleR", (cx + 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 4.0, 0.12)


if __name__ == "__main__":
    main()

