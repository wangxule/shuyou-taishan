# -*- coding: utf-8 -*-
"""Daimiao M1 procedural architecture kit (Blender 5.2, pure bpy/mathutils).
Units: metres. Axes: +X east, +Y up, +Z south. Ground y=0.
All geometry is generated at build time; no external assets except generated textures.
"""
import bpy, math, bmesh, random, os
from mathutils import Vector, Matrix, Euler

# ------------------------------------------------------------------ colour
def _lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hexlin(h):
    h = h.lstrip('#')
    return (_lin(int(h[0:2], 16)), _lin(int(h[2:4], 16)), _lin(int(h[4:6], 16)), 1.0)

# name -> (hex base colour, texture file or None, metallic, roughness)
MAT_SPEC = {
    'roof_yellow': ('#B47826', 'roof_yellow.png', 0.12, 0.34),
    'roof_grey':   ('#5E6064', 'roof_grey.png', 0.05, 0.55),
    'ridge_yellow': ('#C79A3A', None, 0.18, 0.40),
    'ridge_grey':   ('#6A6D70', None, 0.05, 0.50),
    'brick_grey': ('#7B7A72', 'brick_grey.png', 0.0, 0.85),
    'wall_red':   ('#96362A', 'wall_red.png', 0.0, 0.82),
    'stone_paving': ('#9C9789', 'stone_paving.png', 0.0, 0.8),
    'stone_floor':  ('#78746C', 'stone_floor.png', 0.0, 0.62),
    'brick_ground': ('#7E786C', 'brick_ground.png', 0.0, 0.85),
    'stone_plain': ('#B5B0A4', 'stone_plain.png', 0.0, 0.8),
    'stone_dark':  ('#77756B', None, 0.0, 0.85),
    'marble':      ('#D8D4C8', 'marble.png', 0.0, 0.55),
    'wood_red':    ('#9B3326', 'wood_red.png', 0.0, 0.55),
    'wood_dark':   ('#4A3024', 'wood_dark.png', 0.0, 0.65),
    'wood_light':  ('#B08D5A', 'wood_light.png', 0.0, 0.6),
    'caihua':      ('#1C5A54', 'caihua.png', 0.0, 0.55),
    'paint_teal':  ('#2C6A66', None, 0.0, 0.6),
    'paint_blue':  ('#2A4A76', None, 0.0, 0.6),
    'gold':        ('#D0A650', 'gold.png', 0.75, 0.3),
    'bronze':      ('#5E503A', 'bronze.png', 0.8, 0.38),
    'iron':        ('#3A3C3E', 'iron.png', 0.7, 0.45),
    'lattice':     ('#7E3326', 'lattice.png', 0.0, 0.6),
    'door_red':    ('#8C2A22', 'door_red.png', 0.0, 0.55),
    'ceiling':     ('#1A3E36', 'ceiling.png', 0.0, 0.7),
    'mural':       ('#B69C6C', 'mural_taishan.jpg', 0.0, 0.85),
    'bark':        ('#5A4634', 'bark.png', 0.0, 0.9),
    'foliage_a':   ('#2C472A', None, 0.0, 0.9),
    'foliage_b':   ('#3A5A34', None, 0.0, 0.9),
    'foliage_c':   ('#4C6B3C', None, 0.0, 0.9),
    'grass':       ('#5B6B3C', 'grass.png', 0.0, 0.95),
    'soil':        ('#7C6E58', None, 0.0, 0.95),
    'water':       ('#425F66', None, 0.25, 0.15),
    'skin':        ('#C89E6E', None, 0.0, 0.6),
    'robe_gold':   ('#C39A44', None, 0.35, 0.42),
    'robe_red':    ('#9C3B2E', None, 0.0, 0.6),
    'white':       ('#E0DCD0', None, 0.0, 0.6),
    'black':       ('#1A1A1A', None, 0.0, 0.8),
    'jade_green':  ('#3F6A4A', None, 0.1, 0.45),
    'jade_white':  ('#BFD2B8', None, 0.05, 0.36),
    'mote_glow':   ('#FFE2A0', None, 0.0, 0.3),
    'flame_glow':  ('#FFD068', None, 0.0, 0.25),
    'halo_gold':   ('#E8B552', None, 0.4, 0.3),
}

UVS = {
    'stone_plain': 1.6, 'marble': 1.4, 'wood_red': 1.0, 'wood_dark': 1.0, 'wood_light': 1.0,
    'gold': 0.8, 'bronze': 0.9, 'iron': 0.9, 'bark': 1.0, 'grass': 2.0,
    'brick_grey': 3.0, 'wall_red': 3.2, 'stone_paving': 4.0,
    'stone_floor': 3.0, 'brick_ground': 3.5, 'caihua': 2.0,
    'lattice': 1.0, 'door_red': 1.0, 'ceiling': 1.0, 'mural': 1.0,
    'roof_yellow': 1.0, 'roof_grey': 1.0,
}

MATERIALS = {}
TEXDIR = os.path.join(os.environ.get('BA_PROJECT_DIR', os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'textures')


def _attach_pbr(m, name):
    """Attach normal + roughness/metallic (ORM: G=rough, B=metal) maps if present."""
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    if bs is None:
        return
    np_ = os.path.join(TEXDIR, name + '_n.jpg')
    if os.path.exists(np_):
        img = bpy.data.images.load(np_, check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = 1.0
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    rp = os.path.join(TEXDIR, name + '_r.jpg')
    if os.path.exists(rp):
        img2 = bpy.data.images.load(rp, check_existing=True)
        img2.colorspace_settings.name = 'Non-Color'
        tn2 = nt.nodes.new('ShaderNodeTexImage'); tn2.image = img2
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tn2.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], bs.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], bs.inputs['Metallic'])


def _make_material(name, spec, alpha=False):
    color, tex, metal, rough = spec
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    bs = m.node_tree.nodes.get('Principled BSDF')
    if bs is None:
        bs = m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
        out = m.node_tree.nodes.get('Material Output')
        m.node_tree.links.new(bs.outputs[0], out.inputs[0])
    bs.inputs['Base Color'].default_value = hexlin(color)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    if tex:
        path = os.path.join(TEXDIR, tex)
        if os.path.exists(path):
            img = bpy.data.images.load(path, check_existing=True)
            tn = m.node_tree.nodes.new('ShaderNodeTexImage')
            tn.image = img
            tn.interpolation = 'Linear'
            m.node_tree.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
            bs.inputs['Base Color'].default_value = hexlin(color)
            if alpha:
                m.node_tree.links.new(tn.outputs['Alpha'], bs.inputs['Alpha'])
                try:
                    m.blend_method = 'CLIP'
                    m.alpha_threshold = 0.38
                    m.surface_render_method = 'DITHERED'
                except Exception:
                    pass
                bs.inputs['Roughness'].default_value = 0.72
            else:
                _attach_pbr(m, name)
        else:
            print('WARN missing texture', tex)
    else:
        _attach_pbr(m, name)
    m.diffuse_color = hexlin(color)
    return m


def init_materials():
    """Create all materials incl. plaque/stele/couplet auto-texture materials."""
    global MATERIALS
    MATERIALS = {}
    for name, spec in MAT_SPEC.items():
        MATERIALS[name] = _make_material(name, spec)
    if os.path.isdir(TEXDIR):
        for fn in os.listdir(TEXDIR):
            if not fn.lower().endswith('.png'):
                continue
            stem = fn[:-4]
            if stem.startswith(('plaque_', 'stele_', 'couplet_', 'relief_')):
                if stem in MATERIALS:
                    continue
                MATERIALS[stem] = _make_material(stem, ('#C0A060', fn, 0.0, 0.55))
    # leaf-card alpha materials
    if os.path.isdir(TEXDIR):
        for fn in os.listdir(TEXDIR):
            if fn.lower().endswith('.png') and fn.startswith(('leaf_', 'fx_')):
                stem = fn[:-4]
                MATERIALS[stem] = _make_material(stem, ('#4F6B3A', fn, 0.0, 0.72), alpha=True)
    EMISSIVE = {'fx_halo': 1.0, 'fx_aura': 0.4, 'fx_smoke': 0.22, 'mote_glow': 2.6, 'flame_glow': 3.0}
    for nm, st in EMISSIVE.items():
        mm = MATERIALS.get(nm)
        if mm is None:
            continue
        b = mm.node_tree.nodes.get('Principled BSDF')
        b.inputs['Emission Strength'].default_value = st
        txn = next((nn for nn in mm.node_tree.nodes if nn.type == 'TEX_IMAGE'), None)
        if txn is not None:
            mm.node_tree.links.new(txn.outputs['Color'], b.inputs['Emission Color'])
        else:
            b.inputs['Emission Color'].default_value = (1.0, 0.82, 0.5, 1.0)
    # extra alias
    if 'mural_taishan' in MATERIALS and 'mural' not in MATERIALS:
        MATERIALS['mural'] = MATERIALS['mural_taishan']
    return MATERIALS


# ------------------------------------------------------------------ accumulator
class Acc:
    """A mesh accumulator: one Blender object with multiple material slots."""
    def __init__(self, name, coll=None):
        self.name = name
        self.coll = coll
        self.V = []
        self.F = []
        self.FM = []
        self.FUV = []
        self.FS = []
        self.mats = []

    def midx(self, mat):
        if mat not in self.mats:
            if mat not in MATERIALS:
                raise KeyError('unknown material ' + mat)
            self.mats.append(mat)
        return self.mats.index(mat)

    def face(self, pts, mat, uv=None, smooth=False):
        pts = [tuple(p) for p in pts]
        if uv is not None and len(uv) != len(pts):
            raise ValueError('uv count')
        self.F.append(tuple(range(len(self.V), len(self.V) + len(pts))))
        self.V.extend(pts)
        self.FM.append(self.midx(mat))
        self.FUV.append(uv)
        self.FS.append(smooth)

    def tri_count(self):
        return sum(len(f) - 2 for f in self.F)

    def build_object(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.V, [], self.F)
        me.update()
        for m in self.mats:
            me.materials.append(MATERIALS[m])
        for i, p in enumerate(me.polygons):
            p.material_index = self.FM[i]
            p.use_smooth = self.FS[i]
        has_uv = any(u is not None for u in self.FUV)
        if has_uv:
            uvl = me.uv_layers.new(name='UVMap')
            for i, p in enumerate(me.polygons):
                us = self.FUV[i]
                if us is None:
                    continue
                for k, li in enumerate(p.loop_indices):
                    uvl.data[li].uv = us[k] if k < len(us) else us[-1]
        # ---- weld coincident vertices: required for smooth shading across our per-face geometry ----
        try:
            import bmesh as _bm
            bm = _bm.new(); bm.from_mesh(me)
            _bm.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0006)
            nm_e = [e for e in bm.edges if len(e.link_faces) > 2]
            if nm_e:
                _bm.ops.split_edges(bm, edges=nm_e)
            bm.to_mesh(me); bm.free(); me.update()
        except Exception as ex:
            print('weld failed:', ex)
        ob = bpy.data.objects.new(self.name, me)
        (self.coll or bpy.context.scene.collection).objects.link(ob)
        return ob


# ------------------------------------------------------------------ basic faces
def add_quad(acc, a, b, c, d, mat, uv=None, smooth=False):
    """Add a quad (or triangle if corners coincide)."""
    pts = [a, b, c, d]
    if uv is None:
        uv = [(0.0, 0.0)] * 4
    # dedupe consecutive coincident points
    P = []; U = []
    for p, t in zip(pts, uv):
        if P and (abs(p[0] - P[-1][0]) + abs(p[1] - P[-1][1]) + abs(p[2] - P[-1][2])) < 1e-7:
            continue
        P.append(tuple(p)); U.append(tuple(t))
    if len(P) >= 2 and (abs(P[0][0] - P[-1][0]) + abs(P[0][1] - P[-1][1]) + abs(P[0][2] - P[-1][2])) < 1e-7:
        P.pop(); U.pop()
    if len(P) < 3:
        return
    # drop zero-area
    ar = 0.0
    for i in range(1, len(P) - 1):
        v1 = Vector(P[i]) - Vector(P[0]); v2 = Vector(P[i + 1]) - Vector(P[0])
        ar += v1.cross(v2).length * 0.5
    if ar < 1e-8:
        return
    acc.face(P, mat, U, smooth)


def add_tri(acc, a, b, c, mat, uv=None, smooth=False):
    if uv is None:
        uv = [(0, 0)] * 3
    acc.face([a, b, c], mat, uv, smooth)


def box(acc, x0, x1, y0, y1, z0, z1, mat, uv=None, smooth=False):
    """Axis aligned box, all 6 faces, world-space tiled UV."""
    if x1 < x0: x0, x1 = x1, x0
    if y1 < y0: y0, y1 = y1, y0
    if z1 < z0: z0, z1 = z1, z0
    s = uv if uv else UVS.get(mat, 1.0)
    # 8 corners
    p = lambda x, y, z: (x, y, z)
    A, B, C, D = p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)   # south face
    E, F, G, H = p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0)   # north face
    def qu(a, b, c, d, fixed):
        # u across horizontal axis, v across y (or z for top)
        if fixed == 'z':
            u = [(q[0] / s, q[1] / s) for q in (a, b, c, d)]
        elif fixed == 'x':
            u = [(q[2] / s, q[1] / s) for q in (a, b, c, d)]
        else:
            u = [(q[0] / s, q[2] / s) for q in (a, b, c, d)]
        add_quad(acc, a, b, c, d, mat, u, smooth)
    qu(A, B, C, D, 'z')   # +z
    qu(F, E, H, G, 'z')   # -z
    qu(B, F, G, C, 'x')   # +x
    qu(E, A, D, H, 'x')   # -x
    qu(D, C, G, H, 'y')   # top
    qu(E, F, B, A, 'y')   # bottom


def obox(acc, cx, cy, cz, sx, sy, sz, mat, uv=None, smooth=False):
    box(acc, cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2, mat, uv, smooth)


def cyl(acc, cx, cz, y0, y1, r, mat='wood_red', seg=12, rtop=None, smooth=True, caps=True, uvs=None):
    """Vertical (tapered) cylinder."""
    if rtop is None: rtop = r
    ring0 = [(cx + r * math.cos(2 * math.pi * i / seg), y0, cz + r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    ring1 = [(cx + rtop * math.cos(2 * math.pi * i / seg), y1, cz + rtop * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    uc = 1.8
    for i in range(seg):
        j = (i + 1) % seg
        add_quad(acc, ring0[i], ring0[j], ring1[j], ring1[i], mat,
                 [(i / seg * uc, y0 / 1.5), ((i + 1) / seg * uc, y0 / 1.5),
                  ((i + 1) / seg * uc, y1 / 1.5), (i / seg * uc, y1 / 1.5)], smooth)
    if caps:
        # top cap (fan)
        for i in range(1, seg - 1):
            acc.face([ring1[0], ring1[i], ring1[i + 1]], mat, [(0, 0)] * 3, True)
        for i in range(1, seg - 1):
            acc.face([ring0[0], ring0[i + 1], ring0[i]], mat, [(0, 0)] * 3, True)


def uvsphere(acc, cx, cy, cz, rx, ry, rz, mat, seg=10, rings=6, smooth=True):
    """Ellipsoid lat-long sphere."""
    pts = []
    for r in range(rings + 1):
        lat = -math.pi / 2 + math.pi * r / rings
        y = cy + ry * math.sin(lat)
        cr = math.cos(lat)
        row = []
        for s in range(seg):
            a = 2 * math.pi * s / seg
            row.append((cx + rx * cr * math.cos(a), y, cz + rz * cr * math.sin(a)))
        pts.append(row)
    for r in range(rings):
        for s in range(seg):
            s2 = (s + 1) % seg
            add_quad(acc, pts[r][s], pts[r][s2], pts[r + 1][s2], pts[r + 1][s], mat, None, smooth)


_ICO_CACHE = {}
def ico(acc, cx, cy, cz, rx, ry, rz, mat, subdiv=1, smooth=True, jitter=0.0, rnd=None, rot=None):
    """Low-poly icosphere, scaled."""
    key = subdiv
    if key not in _ICO_CACHE:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
        vs = [tuple(v.co) for v in bm.verts]
        fs = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        _ICO_CACHE[key] = (vs, fs)
    vs, fs = _ICO_CACHE[key]
    pts = []
    if rot is not None:
        R = Euler(rot, 'XYZ').to_matrix()
        for v in vs:
            j = 1.0
            if rnd is not None and jitter:
                j = 1.0 + rnd.uniform(-jitter, jitter)
            q = R @ Vector((v[0] * rx * j, v[1] * ry * j, v[2] * rz * j))
            pts.append((cx + q.x, cy + q.y, cz + q.z))
    else:
        for v in vs:
            j = 1.0
            if rnd is not None and jitter:
                j = 1.0 + rnd.uniform(-jitter, jitter)
            pts.append((cx + v[0] * rx * j, cy + v[1] * ry * j, cz + v[2] * rz * j))
    for f in fs:
        acc.face([pts[i] for i in f], mat, None, smooth)


def tube(acc, pts, r, mat, sides=4, smooth=False, caps=True, radii=None):
    """Sweep a small tube along a polyline."""
    P = [Vector(p) for p in pts]
    if len(P) < 2:
        return
    rings = []
    prev_n1 = None
    for i, p in enumerate(P):
        if i == 0: t = P[1] - P[0]
        elif i == len(P) - 1: t = P[-1] - P[-2]
        else: t = P[i + 1] - P[i - 1]
        if t.length < 1e-9: t = Vector((0, 1, 0))
        t.normalize()
        if abs(t.y) > 0.95:
            ref = Vector((1, 0, 0))
        else:
            ref = Vector((0, 1, 0))
        n1 = t.cross(ref);
        if n1.length < 1e-6: n1 = Vector((1, 0, 0))
        n1.normalize()
        if prev_n1 is not None and n1.dot(prev_n1) < 0:
            n1 = -n1
        prev_n1 = n1
        n2 = t.cross(n1); n2.normalize()
        rr = r if radii is None else radii[i]
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            ring.append(tuple(p + n1 * (rr * math.cos(a)) + n2 * (rr * math.sin(a))))
        rings.append(ring)
    cum = [0.0]
    for i in range(1, len(P)):
        cum.append(cum[-1] + (P[i] - P[i - 1]).length)
    for i in range(len(rings) - 1):
        v0 = cum[i] / 1.15; v1 = cum[i + 1] / 1.15
        for k in range(sides):
            k2 = (k + 1) % sides
            u0 = k / sides * 1.6; u1 = (k + 1) / sides * 1.6
            add_quad(acc, rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k],
                     mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], smooth)
    if caps:
        acc.face([rings[0][k] for k in range(sides)][::-1], mat, None, smooth)
        acc.face(rings[-1], mat, None, smooth)


def extrude_profile(acc, prof, y_axis, thickness, mat, axis='x'):
    """Extrude a 2D polygon.  prof: [(u,v)]; for axis='x' -> points (u, v, ±th/2)."""
    n = len(prof)
    if axis == 'x':
        front = [(u, v, -thickness / 2) for u, v in prof]
        back = [(u, v, thickness / 2) for u, v in prof]
    elif axis == 'y':
        front = [(u, -thickness / 2, v) for u, v in prof]
        back = [(u, thickness / 2, v) for u, v in prof]
    else:
        front = [(-thickness / 2, v, u) for u, v in prof]
        back = [(thickness / 2, v, u) for u, v in prof]
    # fan triangles for end caps (assume convex-ish polygon)
    for i in range(1, n - 1):
        acc.face([front[0], front[i], front[i + 1]], mat, None, False)
        acc.face([back[0], back[i + 1], back[i]], mat, None, False)
    for i in range(n):
        j = (i + 1) % n
        add_quad(acc, front[j], front[i], back[i], back[j], mat, None, False)


# ------------------------------------------------------------------ roofs
def _roof_ring(acc, cx, cz, W1, D1, y1, W2, D2, y2, mat='roof_yellow',
               nr=6, lift=0.9, power=1.5, uvm=2.6, vvm=3.0, ns=None,
               add_eave_board=True, eave_mat='wood_dark', tiles=True, pitch=0.16, amp=0.085):
    """Lofted ring roof (skirt / lower eave).  Outer rect (W1,D1) at y1 -> inner (W2,D2) at y2."""
    e = (D1 - D2) / 2.0
    if ns is None:
        ns = max(8, int(round(W1 / pitch))) if tiles else max(4, min(40, int(round(W1 / 1.4))))
    nsz = max(8, int(round(D1 / pitch))) if tiles else max(4, min(30, int(round(D1 / 1.4))))
    if tiles:
        if ns % 2: ns += 1
        if nsz % 2: nsz += 1
    # approximate slope length for v coordinate
    slope = math.hypot(e, y2 - y1) + 0.01

    def rp(i, t, side):
        s = e * i / nr
        w = W1 / 2 - s; d = D1 / 2 - s
        yy = y1 + (y2 - y1) * ((i / nr) ** power)
        if side == 'S':
            x = t * w; z = d
        elif side == 'N':
            x = -t * w; z = -d
        elif side == 'E':
            x = w; z = t * d
        else:
            x = -w; z = -t * d
        ax = abs(x) / w if w > 1e-6 else 0.0
        az = abs(z) / d if d > 1e-6 else 0.0
        cf = (ax * az) ** 4
        yy += lift * ((1 - i / nr) ** 2) * cf
        if cf > 0:
            x *= 1 + 0.05 * cf * (1 - i / nr)
            z *= 1 + 0.05 * cf * (1 - i / nr)
        return (cx + x, yy, cz + z)

    for side in ('S', 'N', 'E', 'W'):
        nsd = ns if side in 'SN' else nsz
        for i in range(nr):
            for k in range(nsd):
                t0 = -1 + 2.0 * k / nsd
                t1 = -1 + 2.0 * (k + 1) / nsd
                p00 = rp(i, t0, side); p01 = rp(i, t1, side)
                p10 = rp(i + 1, t0, side); p11 = rp(i + 1, t1, side)
                if tiles and (k % 2 == 1):
                    p00 = (p00[0], p00[1] + amp, p00[2]); p01 = (p01[0], p01[1] + amp, p01[2])
                    p10 = (p10[0], p10[1] + amp, p10[2]); p11 = (p11[0], p11[1] + amp, p11[2])
                if side in 'SN':
                    u0 = (cx + t0 * (W1 / 2)) / uvm; u1 = (cx + t1 * (W1 / 2)) / uvm
                else:
                    u0 = (cz + t0 * (D1 / 2)) / uvm; u1 = (cz + t1 * (D1 / 2)) / uvm
                v0 = (i / nr) * slope / vvm; v1 = ((i + 1) / nr) * slope / vvm
                add_quad(acc, p00, p01, p11, p10, mat,
                         [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], smooth=True)
    # fascia band under the outer eave
    if add_eave_board:
        yy = y1 - 0.16
        t = 0.16
        for (a, b) in (((cx - W1 / 2, yy, cz + D1 / 2), (cx + W1 / 2, yy, cz + D1 / 2)),
                       ((cx + W1 / 2, yy, cz - D1 / 2), (cx - W1 / 2, yy, cz - D1 / 2)),
                       ((cx + W1 / 2, yy, cz + D1 / 2), (cx + W1 / 2, yy, cz - D1 / 2)),
                       ((cx - W1 / 2, yy, cz - D1 / 2), (cx - W1 / 2, yy, cz + D1 / 2))):
            dx = b[0] - a[0]; dz = b[2] - a[2]
            add_quad(acc, a, b, (b[0], b[1] + t, b[2]), (a[0], a[1] + t, a[2]), eave_mat, None, False)


def roof_hip(acc, cx, cz, W, D, y_eave, y_ridge, mat='roof_yellow',
             lift=1.0, power=1.5, nr=6, ridge_mat='ridge_yellow',
             add_ornament=True, hip_tubes=True):
    """Hip (庑殿) roof: 4 slopes curving to a ridge along X."""
    R = max(0.8, W - D)
    e = D / 2.0
    _roof_ring(acc, cx, cz, W, D, y_eave, R, 0.0, y_ridge, mat=mat,
               nr=nr, lift=lift, power=power)
    # main ridge
    ry = y_ridge + 0.12
    box(acc, cx - R / 2 - 0.15, cx + R / 2 + 0.15, ry, ry + 0.62, cz - 0.34, cz + 0.34, ridge_mat)
    box(acc, cx - R / 2, cx + R / 2, ry + 0.62, ry + 0.78, cz - 0.22, cz + 0.22, ridge_mat)
    # 鸱吻 at both ridge ends
    if add_ornament:
        for sgn in (-1, 1):
            x0 = cx + sgn * (R / 2 + 0.05)
            prof = [(-0.45, 0.0), (0.30, 0.0), (0.42, 0.45), (0.30, 1.05), (0.02, 1.55),
                    (-0.55, 1.50), (-0.32, 0.95), (-0.10, 0.55), (-0.45, 0.25)]
            prof = [(x0 + sgn * u * 1.15, ry + v * 1.15) for u, v in prof]
            # extrude along z
            yz = 0.20
            front = [(u, v, cz - yz) for u, v in prof]
            back = [(u, v, cz + yz) for u, v in prof]
            n = len(prof)
            for i in range(1, n - 1):
                acc.face([front[0], front[i], front[i + 1]], ridge_mat, None, False)
                acc.face([back[0], back[i + 1], back[i]], ridge_mat, None, False)
            for i in range(n):
                j = (i + 1) % n
                add_quad(acc, front[j], front[i], back[i], back[j], ridge_mat, None, False)
    # hip ridges (垂脊)
    if hip_tubes:
        for sx in (-1, 1):
            for sz in (-1, 1):
                pts = []
                for i in range(nr + 1):
                    s = e * i / nr
                    w = W / 2 - s; d = D / 2 - s
                    yy = y_eave + (y_ridge - y_eave) * ((i / nr) ** power) + lift * ((1 - i / nr) ** 2)
                    pts.append((cx + sx * w * (1 + 0.05 * (1 - i / nr)), yy + 0.06, cz + sz * d * (1 + 0.05 * (1 - i / nr))))
                tube(acc, pts, 0.14, ridge_mat, sides=4)
                # small ridge beasts near eave
                for k in range(4):
                    tt = 0.92 - k * 0.075
                    idx = min(nr - 1, max(0, int(tt * nr)))
                    p = pts[idx]
                    obox(acc, p[0], p[1] + 0.28, p[2], 0.26, 0.34, 0.26, ridge_mat)
    return R


def roof_xieshan(acc, cx, cz, W, D, y_eave, y_ridge, mat='roof_yellow',
                 ridge_mat='ridge_yellow', gable_mat='wood_red',
                 setback=None, lift=0.9, power=1.45, nr=5, ornament=True, tiles=True, pitch=0.16, amp=0.08):
    """Hip-and-gable (歇山) roof.  W along X, D along Z."""
    if setback is None:
        setback = max(0.8, D * 0.24)
    W2 = W - 2 * setback
    D2 = D - 2 * setback
    y_g = y_eave + (y_ridge - y_eave) * 0.42
    _roof_ring(acc, cx, cz, W, D, y_eave, W2, D2, y_g, mat=mat, nr=nr,
               lift=lift, power=power)
    # upper gable roof: x in [-W2/2, W2/2], y(z) curve
    nz = max(4, min(16, int(round(D2 / 1.4))))
    nx = 1
    def gy(z):
        t = abs(z) / (D2 / 2)
        return y_ridge - (y_ridge - y_g) * (t ** power)
    _nt = max(6, int(round(W2 / pitch))) if tiles else 1
    if tiles and _nt % 2: _nt += 1
    for i in range(nz):
        z0 = -D2 / 2 + D2 * i / nz
        z1 = -D2 / 2 + D2 * (i + 1) / nz
        y0 = gy(z0); y1 = gy(z1)
        v0 = (i / nz) * math.hypot(D2 / 2, y_ridge - y_g) / 3.0
        v1 = ((i + 1) / nz) * math.hypot(D2 / 2, y_ridge - y_g) / 3.0
        for kk in range(_nt):
            xa = cx - W2 / 2 + W2 * kk / _nt
            xb = cx - W2 / 2 + W2 * (kk + 1) / _nt
            bump = amp if (tiles and kk % 2 == 1) else 0.0
            add_quad(acc, (xa, y0 + bump, cz + z0), (xb, y0 + bump, cz + z0),
                     (xb, y1 + bump, cz + z1), (xa, y1 + bump, cz + z1), mat,
                     [(xa / 2.6, v0), (xb / 2.6, v0), (xb / 2.6, v1), (xa / 2.6, v1)], smooth=True)
    # gable triangles at x=±W2/2
    for sx in (-1, 1):
        gx = cx + sx * W2 / 2
        poly = [(gx, y_g, cz - D2 / 2)]
        for i in range(1, nz):
            z = -D2 / 2 + D2 * i / nz
            poly.append((gx, gy(z), cz + z))
        poly.append((gx, y_g, cz + D2 / 2))
        # fan from bottom centre (include the first edge triangle)
        c0 = (gx, y_g, cz)
        for i in range(0, len(poly) - 1):
            a, b, c = c0, poly[i], poly[i + 1]
            if (Vector(b) - Vector(a)).cross(Vector(c) - Vector(a)).length > 1e-7:
                acc.face([a, b, c], gable_mat, None, False)
    # ridge + ends
    ry = y_ridge + 0.10
    box(acc, cx - W2 / 2 - 0.1, cx + W2 / 2 + 0.1, ry, ry + 0.5, cz - 0.28, cz + 0.28, ridge_mat)
    if ornament:
        for sx in (-1, 1):
            x0 = cx + sx * (W2 / 2 + 0.05)
            prof = [(-0.32, 0.0), (0.22, 0.0), (0.30, 0.32), (0.20, 0.78), (0.0, 1.1),
                    (-0.38, 1.05), (-0.22, 0.66), (-0.06, 0.38), (-0.32, 0.18)]
            prof = [(x0 + sx * u, ry + v) for u, v in prof]
            yz = 0.16
            front = [(u, v, cz - yz) for u, v in prof]
            back = [(u, v, cz + yz) for u, v in prof]
            n = len(prof)
            for i in range(1, n - 1):
                acc.face([front[0], front[i], front[i + 1]], ridge_mat, None, False)
                acc.face([back[0], back[i + 1], back[i]], ridge_mat, None, False)
            for i in range(n):
                j = (i + 1) % n
                add_quad(acc, front[j], front[i], back[i], back[j], ridge_mat, None, False)
    # hip ridges: eave corner -> gable corner -> along gable edge to ridge
    for sx in (-1, 1):
        for sz in (-1, 1):
            pts = []
            for i in range(nr + 1):
                s = setback * i / nr
                w = W / 2 - s; d = D / 2 - s
                yy = y_eave + (y_g - y_eave) * ((i / nr) ** power) + lift * ((1 - i / nr) ** 2)
                pts.append((cx + sx * w, yy + 0.05, cz + sz * d))
            # up the gable edge
            for i in range(1, 5):
                z = sz * (D2 / 2) * (1 - i / 5.0)
                pts.append((cx + sx * W2 / 2, gy(z) + 0.05, cz + z))
            tube(acc, pts, 0.115, ridge_mat, sides=4)
            for k in range(3):
                p = pts[max(0, nr - k)]
                obox(acc, p[0], p[1] + 0.24, p[2], 0.22, 0.30, 0.22, ridge_mat)
    return W2, y_g


def roof_gable(acc, cx, cz, W, D, y_eave, y_ridge, mat='roof_grey',
               gable_mat='wall_red', ridge_mat='ridge_grey', power=1.4,
               ornament=False, curl=0.0, tiles=True, pitch=0.16, amp=0.08):
    """Two-slope gable (硬山/悬山/卷棚) roof."""
    nz = max(4, min(16, int(round(D / 1.2))))
    def gy(z):
        t = min(1.0, abs(z) / (D / 2))
        return y_ridge - (y_ridge - y_eave) * (t ** power)
    _nt = max(6, int(round(W / pitch))) if tiles else 1
    if tiles and _nt % 2: _nt += 1
    for i in range(nz):
        z0 = -D / 2 + D * i / nz
        z1 = -D / 2 + D * (i + 1) / nz
        y0 = gy(z0); y1 = gy(z1)
        v0 = (i / nz) * math.hypot(D / 2, y_ridge - y_eave) / 3.0
        v1 = ((i + 1) / nz) * math.hypot(D / 2, y_ridge - y_eave) / 3.0
        for kk in range(_nt):
            xa = cx - W / 2 + W * kk / _nt
            xb = cx - W / 2 + W * (kk + 1) / _nt
            bump = amp if (tiles and kk % 2 == 1) else 0.0
            add_quad(acc, (xa, y0 + bump, cz + z0), (xb, y0 + bump, cz + z0),
                     (xb, y1 + bump, cz + z1), (xa, y1 + bump, cz + z1), mat,
                     [(xa / 2.6, v0), (xb / 2.6, v0), (xb / 2.6, v1), (xa / 2.6, v1)], smooth=True)
    # gable end walls
    for sx in (-1, 1):
        gx = cx + sx * (W / 2 - 0.02)
        poly = []
        for i in range(nz + 1):
            z = -D / 2 + D * i / nz
            poly.append((gx, gy(z), cz + z))
        poly.append((gx, y_eave, cz + D / 2))
        poly.append((gx, y_eave, cz - D / 2))
        # de-duplicate the curve end points (they coincide with the baseline corners)
        pp = [poly[0]]
        for q in poly[1:]:
            if abs(q[1] - pp[-1][1]) + abs(q[2] - pp[-1][2]) > 1e-6:
                pp.append(q)
        if abs(pp[0][1] - pp[-1][1]) + abs(pp[0][2] - pp[-1][2]) < 1e-6:
            pp.pop()
        c0 = (gx, y_eave, cz)
        for i in range(0, len(pp) - 1):
            a, b, c = c0, pp[i], pp[i + 1]
            if (Vector(b) - Vector(a)).cross(Vector(c) - Vector(a)).length > 1e-7:
                acc.face([a, b, c], gable_mat, None, False)
        # gable edge trim
        pts = [(gx, gy(z) + 0.04, cz + z) for z in [(-D / 2 + D * i / nz) for i in range(nz + 1)]]
        tube(acc, pts, 0.10, ridge_mat, sides=4)
    # ridge
    ry = y_ridge + 0.03
    box(acc, cx - W / 2, cx + W / 2, ry, ry + 0.28, cz - 0.20, cz + 0.20, ridge_mat)
    if ornament:
        for sx in (-1, 1):
            obox(acc, cx + sx * (W / 2 - 0.1), y_ridge + 0.35, cz, 0.28, 0.55, 0.36, ridge_mat)
    return


def roof_skirt(acc, cx, cz, W, D, y_eave, W2, D2, y_top, mat='roof_yellow',
               lift=1.0, power=1.45, nr=5, ridge_mat='ridge_yellow', tubes=True):
    """Lower-eave skirt ring for double-eave halls. Returns nothing."""
    _roof_ring(acc, cx, cz, W, D, y_eave, W2, D2, y_top, mat=mat, nr=nr,
               lift=lift, power=power)
    # corner hip ridges on the skirt
    if tubes:
        for sx in (-1, 1):
            for sz in (-1, 1):
                pts = []
                for i in range(nr + 1):
                    s = (D - D2) / 2 * i / nr
                    w = W / 2 - s; d = D / 2 - s
                    yy = y_eave + (y_top - y_eave) * ((i / nr) ** power) + lift * ((1 - i / nr) ** 2)
                    pts.append((cx + sx * w, yy + 0.06, cz + sz * d))
                tube(acc, pts, 0.12, ridge_mat, sides=4)
                for k in range(3):
                    p = pts[max(0, nr - k)]
                    obox(acc, p[0], p[1] + 0.24, p[2], 0.22, 0.30, 0.22, ridge_mat)


# ------------------------------------------------------------------ architectural elements
def column(acc, x, z, y0, y1, r=0.32, mat='wood_red', seg=12, base=True, base_mat='stone_plain'):
    if base:
        # square plinth + 覆盆式 base
        obox(acc, x, y0 + 0.08, z, r * 2.7, 0.16, r * 2.7, base_mat)
        cyl(acc, x, z, y0 + 0.16, y0 + 0.34, r * 1.42, base_mat, seg=seg, rtop=r * 1.12)
        cyl(acc, x, z, y0 + 0.34, y1, r, mat, seg=seg, rtop=r * 0.92)
    else:
        cyl(acc, x, z, y0, y1, r, mat, seg=seg, rtop=r * 0.92)


def segbox(acc, x0, z0, x1, z1, y0, y1, thick, mat, uv=None):
    """Box along a horizontal segment (orientation free)."""
    dx = x1 - x0; dz = z1 - z0
    L = math.hypot(dx, dz)
    if L < 1e-9: return
    nx = -dz / L * thick / 2; nz = dx / L * thick / 2
    p = [(x0 - nx, y0, z0 - nz), (x1 - nx, y0, z1 - nz), (x1 + nx, y0, z1 + nz), (x0 + nx, y0, z0 + nz)]
    q = [(a[0], y1, a[2]) for a in p]
    s = uv or UVS.get(mat, 1.0)
    for i in range(4):
        j = (i + 1) % 4
        add_quad(acc, p[i], p[j], q[j], q[i], mat, None)
    add_quad(acc, q[0], q[1], q[2], q[3], mat, None)
    add_quad(acc, p[3], p[2], p[1], p[0], mat, None)


def prism_zy(acc, x0, x1, prof_zy, mat):
    """Prism in z-y plane extruded x0..x1; prof_zy list of (z,y)."""
    front = [(x0, y, z) for z, y in prof_zy]
    back = [(x1, y, z) for z, y in prof_zy]
    n = len(prof_zy)
    for i in range(1, n - 1):
        acc.face([front[0], front[i], front[i + 1]], mat, None, False)
        acc.face([back[0], back[i + 1], back[i]], mat, None, False)
    for i in range(n):
        j = (i + 1) % n
        add_quad(acc, front[j], front[i], back[i], back[j], mat, None)


def stairs(acc, cx, z_front, width, height, y0=0.0, n=None, run=0.30, mat='stone_plain',
           cheeks=True, cheek_w=0.42):
    """Solid stair run rising northwards (towards -z). z_front = south edge."""
    if n is None:
        n = max(2, int(round(height / 0.16)))
    rise = height / n
    for i in range(n):
        top = y0 + (i + 1) * rise
        z_hi = z_front - i * run
        z_lo = z_front - (i + 1) * run
        box(acc, cx - width / 2, cx + width / 2, y0, top, z_lo, z_hi, mat)
    if cheeks:
        for sx in (-1, 1):
            xa = cx + sx * width / 2
            xb = xa + sx * cheek_w
            prof = [(z_front + 0.3, y0), (z_front + 0.3, y0 + 0.55), (z_front - n * run - 0.15, y0 + height + 0.25),
                    (z_front - n * run - 0.15, y0)]
            prism_zy(acc, min(xa, xb), max(xa, xb), prof, mat)
    return n * run


def balustrade(acc, pts, y, h=1.08, mat='marble', post_every=2.0, thick=0.16, panel=True, head=True):
    """Stone balustrade along polyline pts [(x,z),...] at base height y."""
    for k in range(len(pts) - 1):
        x0, z0 = pts[k]; x1, z1 = pts[k + 1]
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 0.1: continue
        n = max(1, int(round(L / post_every)))
        for i in range(n + 1):
            t = i / n
            px = x0 + (x1 - x0) * t; pz = z0 + (z1 - z0) * t
            obox(acc, px, y + (h + 0.32) / 2, pz, 0.24, h + 0.32, 0.24, mat)
            if head:
                ico(acc, px, y + h + 0.46, pz, 0.15, 0.20, 0.15, mat, subdiv=0, smooth=True)
            if i < n:
                t2 = (i + 0.5) / n
                mx = x0 + (x1 - x0) * t2; mz = z0 + (z1 - z0) * t2
                # panel body
                segbox(acc, x0 + (x1 - x0) * (t + 0.06), z0 + (z1 - z0) * (t + 0.06),
                       x0 + (x1 - x0) * (t2 + 0.5 / n - 0.06), z0 + (z1 - z0) * (t2 + 0.5 / n - 0.06),
                       y + 0.12, y + h - 0.22, thick, mat)
                # top rail
                segbox(acc, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t,
                       x0 + (x1 - x0) * (t + 1.0 / n), z0 + (z1 - z0) * (t + 1.0 / n),
                       y + h - 0.22, y + h - 0.02, thick + 0.06, mat)
                # bottom rail
                segbox(acc, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t,
                       x0 + (x1 - x0) * (t + 1.0 / n), z0 + (z1 - z0) * (t + 1.0 / n),
                       y, y + 0.14, thick + 0.06, mat)


def dougong(acc, x, y, z, s=1.0, turn='x'):
    """Richer cross bracket set (斗拱): 大斗 + 斗耳 + 3 层十字拱 + 8 升 + 耍头 + 金饰 (M4)."""
    obox(acc, x, y + 0.15 * s, z, 0.46 * s, 0.30 * s, 0.46 * s, 'paint_blue')
    for dx in (-1, 1):
        for dz in (-1, 1):
            obox(acc, x + dx * 0.17 * s, y + 0.32 * s, z + dz * 0.17 * s, 0.10 * s, 0.10 * s, 0.10 * s, 'paint_teal')
    for kk in range(3):
        yy = y + 0.30 * s + kk * 0.16 * s + 0.07 * s
        L = (0.82 + 0.42 * kk) * s
        m = 'paint_teal' if kk % 2 == 0 else 'paint_blue'
        obox(acc, x, yy, z, L, 0.13 * s, 0.15 * s, m)
        obox(acc, x, yy + 0.02 * s, z, 0.15 * s, 0.13 * s, L, m)
        for dd in (-1, 1):
            obox(acc, x + dd * (L / 2 + 0.05 * s), yy + 0.11 * s, z, 0.20 * s, 0.14 * s, 0.20 * s, m)
            obox(acc, x, yy + 0.11 * s, z + dd * (L / 2 + 0.05 * s), 0.20 * s, 0.14 * s, 0.20 * s, m)
        if kk == 2:
            obox(acc, x, yy + 0.11 * s, z, 0.5 * s, 0.10 * s, 0.5 * s, 'gold')
    # 耍头 (projecting nose) + 昂尖 gold tip
    yq = y + 0.30 * s + 3 * 0.16 * s + 0.06 * s
    obox(acc, x, yq, z, 0.16 * s, 0.20 * s, 1.05 * s, 'paint_blue')
    ico(acc, x, yq, z + 0.56 * s, 0.10 * s, 0.10 * s, 0.14 * s, 'gold', 1, True)
    ico(acc, x, yq, z - 0.56 * s, 0.10 * s, 0.10 * s, 0.14 * s, 'gold', 1, True)


def beam_band(acc, x0, x1, z, y0, y1, mat='caihua', facing='south', thick=0.12):
    """Painted beam band (额枋) quad along X at given z; UV u=length/2m, v 0..1."""
    if facing == 'south':
        add_quad(acc, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), mat,
                 [(x0 / 2.0, 0), (x1 / 2.0, 0), (x1 / 2.0, 1), (x0 / 2.0, 1)])
    else:
        add_quad(acc, (x1, y0, z), (x0, y0, z), (x0, y1, z), (x1, y1, z), mat,
                 [(x1 / 2.0, 0), (x0 / 2.0, 0), (x0 / 2.0, 1), (x1 / 2.0, 1)])


def beam_band_z(acc, z0, z1, x, y0, y1, mat='caihua', facing='east', thick=0.12):
    if facing == 'east':
        add_quad(acc, (x, y0, z1), (x, y0, z0), (x, y1, z0), (x, y1, z1), mat,
                 [(z1 / 2.0, 0), (z0 / 2.0, 0), (z0 / 2.0, 1), (z1 / 2.0, 1)])
    else:
        add_quad(acc, (x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0), mat,
                 [(z0 / 2.0, 0), (z1 / 2.0, 0), (z1 / 2.0, 1), (z0 / 2.0, 1)])


def plaque(acc, cx, cy, z, w, h, tex, facing='south', border=True):
    """Hanging plaque: textured front face + dark backing, projecting from a wall."""
    if facing == 'south':
        if border:
            box(acc, cx - w / 2 - 0.10, cx + w / 2 + 0.10, cy - h / 2 - 0.10, cy + h / 2 + 0.10, z - 0.14, z - 0.01, 'wood_dark')
            box(acc, cx - w / 2 - 0.18, cx + w / 2 + 0.18, cy - h / 2 - 0.18, cy + h / 2 + 0.18, z - 0.05, z + 0.03, 'gold')
        add_quad(acc, (cx - w / 2, cy - h / 2, z + 0.04), (cx + w / 2, cy - h / 2, z + 0.04),
                 (cx + w / 2, cy + h / 2, z + 0.04), (cx - w / 2, cy + h / 2, z + 0.04), tex,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    else:  # north-facing
        if border:
            box(acc, cx - w / 2 - 0.10, cx + w / 2 + 0.10, cy - h / 2 - 0.10, cy + h / 2 + 0.10, z + 0.01, z + 0.14, 'wood_dark')
            box(acc, cx - w / 2 - 0.18, cx + w / 2 + 0.18, cy - h / 2 - 0.18, cy + h / 2 + 0.18, z - 0.03, z + 0.05, 'gold')
        add_quad(acc, (cx + w / 2, cy - h / 2, z - 0.04), (cx - w / 2, cy - h / 2, z - 0.04),
                 (cx - w / 2, cy + h / 2, z - 0.04), (cx + w / 2, cy + h / 2, z - 0.04), tex,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])


def storey_wall(acc, cx, cz, W, D, y0, y1, mat='wall_red', windows=True):
    """A band of wall around a rectangle (4 sides), optionally with window quads."""
    t = 0.35
    box(acc, cx - W / 2, cx + W / 2, y0, y1, cz + D / 2 - t, cz + D / 2, mat)
    box(acc, cx - W / 2, cx + W / 2, y0, y1, cz - D / 2, cz - D / 2 + t, mat)
    box(acc, cx - W / 2, cx - W / 2 + t, y0, y1, cz - D / 2, cz + D / 2, mat)
    box(acc, cx + W / 2 - t, cx + W / 2, y0, y1, cz - D / 2, cz + D / 2, mat)


def lion(acc, x, z, s=1.0, mat='stone_plain', face=1, pedestal_h=0.85):
    """Stylised guardian lion on a pedestal.  face=1 -> looks south (+z)."""
    pz = z
    # pedestal
    obox(acc, x, pedestal_h / 2, pz, 1.5 * s, pedestal_h, 1.35 * s, 'stone_plain')
    obox(acc, x, pedestal_h + 0.08, pz, 1.7 * s, 0.16, 1.55 * s, 'stone_plain')
    y0 = pedestal_h + 0.16
    # haunches
    ico(acc, x, y0 + 0.62 * s, pz - 0.28 * s * face, 0.52 * s, 0.62 * s, 0.70 * s, mat, 1, True)
    # chest
    ico(acc, x, y0 + 1.02 * s, pz + 0.22 * s * face, 0.48 * s, 0.58 * s, 0.48 * s, mat, 1, True)
    # front legs
    for sx in (-1, 1):
        cyl(acc, x + sx * 0.26 * s, pz + 0.42 * s * face, y0, y0 + 0.86 * s, 0.15 * s, mat, 8)
        obox(acc, x + sx * 0.26 * s, y0 + 0.07 * s, pz + 0.56 * s * face, 0.30 * s, 0.14 * s, 0.42 * s, mat)
    # head
    hy = y0 + 1.60 * s
    ico(acc, x, hy, pz + 0.34 * s * face, 0.44 * s, 0.46 * s, 0.44 * s, mat, 1, True)
    # mane (ring of blobs)
    for k in range(7):
        a = math.pi * (0.15 + 0.7 * k / 6)
        ico(acc, x + 0.44 * s * math.cos(a), hy + 0.15 * s + 0.28 * s * math.sin(a * 0.8),
            pz + 0.20 * s * face - 0.28 * s, 0.22 * s, 0.24 * s, 0.20 * s, 'stone_dark' if mat == 'bronze' else mat, 0, True)
    # snout
    ico(acc, x, hy - 0.10 * s, pz + 0.70 * s * face, 0.24 * s, 0.20 * s, 0.24 * s, mat, 0, True)
    # tail
    ico(acc, x + 0.3 * s, y0 + 0.85 * s, pz - 0.70 * s * face, 0.20 * s, 0.40 * s, 0.22 * s, mat, 0, True)
    # ball / cub under paw
    ico(acc, x - 0.34 * s, y0 + 0.16 * s, pz + 0.68 * s * face, 0.20 * s, 0.18 * s, 0.20 * s, mat, 0, True)


def incense_burner(acc, x, z, s=1.0, mat='iron', y0=0.0):
    """Large tripod incense burner (香炉)."""
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        lx = x + 0.62 * s * math.cos(a); lz = z + 0.62 * s * math.sin(a)
        cyl(acc, lx, lz, y0, y0 + 0.85 * s, 0.16 * s, mat, 8, rtop=0.12 * s)
    obox(acc, x, y0 + 0.55 * s, z, 1.18 * s, 0.14 * s, 0.34 * s, mat)
    cyl(acc, x, z, y0 + 0.82 * s, y0 + 1.38 * s, 0.55 * s, mat, 14, rtop=0.92 * s)
    cyl(acc, x, z, y0 + 1.38 * s, y0 + 1.50 * s, 1.0 * s, mat, 14, rtop=1.0 * s)
    # ears
    for sx in (-1, 1):
        obox(acc, x + sx * 0.95 * s, y0 + 1.62 * s, z, 0.16 * s, 0.4 * s, 0.3 * s, mat)
    # lid
    cyl(acc, x, z, y0 + 1.50 * s, y0 + 1.66 * s, 0.86 * s, mat, 14, rtop=0.62 * s)
    cyl(acc, x, z, y0 + 1.66 * s, y0 + 1.98 * s, 0.62 * s, mat, 14, rtop=0.22 * s)
    ico(acc, x, y0 + 2.12 * s, z, 0.16 * s, 0.22 * s, 0.16 * s, mat, 1, True)


def iron_vat(acc, x, z, s=1.0, mat='iron', y0=0.0):
    cyl(acc, x, z, y0, y0 + 0.18 * s, 0.52 * s, mat, 12, rtop=0.62 * s)
    cyl(acc, x, z, y0 + 0.18 * s, y0 + 0.78 * s, 0.66 * s, mat, 12, rtop=0.72 * s)
    cyl(acc, x, z, y0 + 0.78 * s, y0 + 0.88 * s, 0.76 * s, mat, 12, rtop=0.70 * s)
    for k in range(2):
        a = k * math.pi
        obox(acc, x + 0.72 * s * math.cos(a), y0 + 0.97 * s, z + 0.72 * s * math.sin(a), 0.14 * s, 0.26 * s, 0.14 * s, mat)


def stele(acc, x, z, w=1.05, h=3.4, tex=None, facing='south', plain_mat='stone_dark', y0=0.0):
    """Stele with turtle-ish plinth, slab, cap and optional inscription texture."""
    # plinth
    obox(acc, x, y0 + 0.18, z, w + 0.8, 0.36, 1.5, 'stone_plain')
    obox(acc, x, y0 + 0.44, z, w + 0.35, 0.18, 1.1, 'stone_plain')
    # slab
    obox(acc, x, y0 + 0.52 + h / 2, z, w, h, 0.30, plain_mat)
    # rounded cap
    obox(acc, x, y0 + 0.52 + h + 0.12, z, w + 0.16, 0.24, 0.44, plain_mat)
    if tex:
        if facing == 'south':
            add_quad(acc, (x - w / 2 + 0.06, y0 + 0.66, z + 0.155), (x + w / 2 - 0.06, y0 + 0.66, z + 0.155),
                     (x + w / 2 - 0.06, y0 + 0.46 + h, z + 0.155), (x - w / 2 + 0.06, y0 + 0.46 + h, z + 0.155),
                     tex, [(0, 0), (1, 0), (1, 0.94), (0, 0.94)])
        else:
            add_quad(acc, (x + w / 2 - 0.06, y0 + 0.66, z - 0.155), (x - w / 2 + 0.06, y0 + 0.66, z - 0.155),
                     (x - w / 2 + 0.06, y0 + 0.46 + h, z - 0.155), (x + w / 2 - 0.06, y0 + 0.46 + h, z - 0.155),
                     tex, [(0, 0), (1, 0), (1, 0.94), (0, 0.94)])


_LEAF_MAT = {'cypress': 'leaf_cypress', 'huai': 'leaf_huai', 'tanghuai': 'leaf_huai',
             'hanbai': 'leaf_cypress', 'pine': 'leaf_pine'}


def _leaf_card(acc, c, size, mat, rnd, elong=1.0):
    """One alpha-textured leaf spray card with a random orientation."""
    n = Vector((rnd.uniform(-1, 1), rnd.uniform(-0.35, 1.1), rnd.uniform(-1, 1)))
    if n.length < 1e-3:
        n = Vector((0, 1, 0))
    n.normalize()
    a = n.cross(Vector((0.0, 1.0, 0.0)))
    if a.length < 1e-3:
        a = Vector((1.0, 0.0, 0.0))
    a.normalize()
    bb = n.cross(a); bb.normalize()
    w = size * 0.5; h = size * 0.5 * elong
    c = Vector(c)
    p0 = c - a * w - bb * h; p1 = c + a * w - bb * h; p2 = c + a * w + bb * h; p3 = c - a * w + bb * h
    add_quad(acc, tuple(p0), tuple(p1), tuple(p2), tuple(p3), mat,
             [(0, 0), (1, 0), (1, 1), (0, 1)], smooth=False)


def tree(acc, x, z, kind='cypress', s=1.0, seed=0, y0=0.0):
    """Round-2 realistic ancient tree: curved trunk + branches (bark PBR) + alpha leaf-spray cards."""
    rnd = random.Random(seed)
    leaf = _LEAF_MAT.get(kind, 'leaf_cypress')
    leafscale = 1.0
    if kind == 'huai':
        leafscale = 1.35
    elif kind == 'hanbai':
        leafscale = 1.15

    def card(c, size):
        _leaf_card(acc, c, size * leafscale, leaf, rnd, rnd.uniform(0.85, 1.2))

    def make_branch(p0, dirv, length, r0, r1, depth, maxdepth):
        pts = [Vector(p0)]
        d = Vector(dirv).normalized()
        p = Vector(p0)
        ng = 3
        for i in range(ng):
            d = (d + Vector((rnd.uniform(-0.30, 0.30), rnd.uniform(-0.10, 0.28), rnd.uniform(-0.30, 0.30)))).normalized()
            p = p + d * (length / ng)
            pts.append(p.copy())
        radii = [r0 + (r1 - r0) * i / ng for i in range(ng + 1)]
        tube(acc, [tuple(q) for q in pts], r0, 'bark', sides=6 if depth == 0 else 5, smooth=True, radii=radii)
        if depth < maxdepth:
            nchild = 2 + (1 if rnd.random() < 0.45 else 0)
            for c in range(nchild):
                t = 0.42 + 0.52 * c / max(1, nchild - 1)
                idx = min(ng, max(1, int(t * ng)))
                cp = pts[idx]
                cd = (d + Vector((rnd.uniform(-0.85, 0.85), rnd.uniform(0.0, 0.65), rnd.uniform(-0.85, 0.85)))).normalized()
                make_branch(cp, cd, length * rnd.uniform(0.42, 0.68), max(0.02, radii[idx] * 0.72),
                            0.015, depth + 1, maxdepth)
        # leaf sprays: denser on terminal branches
        if depth >= maxdepth - 1:
            nc = 3 + (1 if depth == maxdepth else 0)
            for k in range(nc):
                t = rnd.uniform(0.35, 1.0)
                idx = min(ng, int(t * ng))
                c = pts[idx] + Vector((rnd.uniform(-0.55, 0.55), rnd.uniform(-0.25, 0.55), rnd.uniform(-0.55, 0.55))) * s
                card(c, rnd.uniform(1.25, 2.05) * s)
        else:
            for k in range(2):
                c = pts[-1] + Vector((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.2, 0.5), rnd.uniform(-0.5, 0.5))) * s
                card(c, rnd.uniform(1.15, 1.8) * s)
        return pts[-1]

    def root_flare(rad):
        for k in range(4):
            ang = rnd.uniform(0, 2 * math.pi) if k else 0.6
            p1 = Vector((x + math.cos(ang) * 0.5 * s, y0 + 0.5 * s, z + math.sin(ang) * 0.5 * s))
            p2 = Vector((x + math.cos(ang) * 1.0 * s, y0 + 0.18 * s, z + math.sin(ang) * 1.0 * s))
            p3 = Vector((x + math.cos(ang) * 1.5 * s, y0 - 0.05, z + math.sin(ang) * 1.5 * s))
            tube(acc, [(x, y0 + 0.02, z), tuple(p1), tuple(p2), tuple(p3)], rad * 0.55, 'bark',
                 sides=6, smooth=True, radii=[rad * 0.8, rad * 0.55, rad * 0.28, rad * 0.08])

    if kind == 'cypress':
        h = (10.2 + rnd.random() * 2.4) * s
        lean = Vector((rnd.uniform(-0.7, 0.7) * s, 0, rnd.uniform(-0.7, 0.7) * s))
        tp = [Vector((x, y0, z))]
        for i in range(1, 6):
            t = i / 5.0
            tp.append(Vector((x + lean.x * t * t + rnd.uniform(-0.18, 0.18) * s, y0 + h * 0.70 * t,
                              z + lean.z * t * t + rnd.uniform(-0.18, 0.18) * s)))
        radii = [0.46 * s * (1 - 0.72 * i / 5.0) for i in range(6)]
        tube(acc, [tuple(q) for q in tp], radii[0], 'bark', sides=8, smooth=True, radii=radii)
        root_flare(0.46 * s)
        nb = rnd.randint(6, 9)
        for bi in range(nb):
            t = 0.30 + 0.66 * bi / max(1, nb - 1)
            idx = min(5, max(1, int(t * 5)))
            ang = rnd.uniform(0, 2 * math.pi)
            el = rnd.uniform(0.12, 0.62)
            dv = Vector((math.cos(ang) * math.cos(el), math.sin(el), math.sin(ang) * math.cos(el)))
            make_branch(tp[idx], dv, rnd.uniform(1.5, 2.6) * s, 0.13 * s, 0.025 * s, 0, 2 if bi % 2 == 0 else 1)
    elif kind in ('huai', 'tanghuai'):
        h = (10.5 + rnd.random() * 2.0) * s
        r0 = 0.66 * s if kind == 'huai' else 0.78 * s
        # short bole, then 2-3 co-dominant limbs
        bole_end = Vector((x + rnd.uniform(-0.3, 0.3) * s, y0 + h * 0.34, z + rnd.uniform(-0.3, 0.3) * s))
        tp = [Vector((x, y0, z)), Vector((x + 0.15 * s, y0 + h * 0.16, z - 0.1 * s)),
              Vector((x - 0.1 * s, y0 + h * 0.25, z + 0.1 * s)), bole_end]
        tube(acc, [tuple(q) for q in tp], r0, 'bark', sides=8, smooth=True,
             radii=[r0, r0 * 0.86, r0 * 0.78, r0 * 0.68])
        root_flare(r0)
        nl = rnd.randint(3, 5)
        for li in range(nl):
            ang = 2 * math.pi * li / nl + rnd.uniform(-0.3, 0.3)
            el = rnd.uniform(0.35, 0.95)
            dv = Vector((math.cos(ang) * math.cos(el), math.sin(el), math.sin(ang) * math.cos(el)))
            make_branch(bole_end if li else tp[2], dv, rnd.uniform(2.4, 3.8) * s, 0.28 * s, 0.03 * s, 0, 2)
    elif kind == 'hanbai':
        # two gnarled leaning stems, hollow-looking trunk, sparse crown + dead branch
        h = (10.5 + rnd.random() * 1.5) * s
        t1 = [Vector((x, y0, z)), Vector((x + 0.45 * s, y0 + 1.5 * s, z - 0.25 * s)),
              Vector((x + 0.25 * s, y0 + 3.2 * s, z + 0.05 * s)), Vector((x + 1.1 * s, y0 + 5.1 * s, z + 0.3 * s)),
              Vector((x + 1.7 * s, y0 + 6.7 * s, z + 0.2 * s)), Vector((x + 2.0 * s, y0 + 8.0 * s, z + 0.1 * s))]
        tube(acc, [tuple(q) for q in t1], 0.62 * s, 'bark', sides=9, smooth=True,
             radii=[0.78 * s, 0.6 * s, 0.48 * s, 0.34 * s, 0.22 * s, 0.1 * s])
        t2 = [Vector((x + 0.12 * s, y0 + 1.9 * s, z)), Vector((x - 0.8 * s, y0 + 3.7 * s, z - 0.3 * s)),
              Vector((x - 1.1 * s, y0 + 5.5 * s, z - 0.4 * s)), Vector((x - 0.6 * s, y0 + 6.8 * s, z - 0.2 * s))]
        tube(acc, [tuple(q) for q in t2], 0.36 * s, 'bark', sides=7, smooth=True,
             radii=[0.4 * s, 0.28 * s, 0.18 * s, 0.08 * s])
        root_flare(0.66 * s)
        # limbs from stem 1
        for li in range(4):
            tt = 0.45 + 0.13 * li
            idx = min(4, 1 + int(tt * 4))
            ang = rnd.uniform(0, 2 * math.pi)
            el = rnd.uniform(0.2, 0.6)
            dv = Vector((math.cos(ang) * math.cos(el), math.sin(el), math.sin(ang) * math.cos(el)))
            make_branch(t1[idx], dv, rnd.uniform(1.4, 2.4) * s, 0.14 * s, 0.025 * s, 0, 1)
        make_branch(t2[-1], Vector((0.3, 0.8, 0.1)), 1.8 * s, 0.12 * s, 0.02 * s, 0, 1)
        # exposed dead branch
        tube(acc, [(x - 0.8 * s, y0 + 3.6 * s, z - 0.3 * s), (x - 2.2 * s, y0 + 4.2 * s, z - 0.4 * s),
                   (x - 3.1 * s, y0 + 5.0 * s, z - 0.1 * s), (x - 3.4 * s, y0 + 5.6 * s, z + 0.3 * s)],
             0.09 * s, 'bark', sides=5, smooth=True, radii=[0.11 * s, 0.08 * s, 0.05 * s, 0.02 * s])
        for k in range(8):
            c = Vector((x + rnd.uniform(-2.6, 2.6) * s, y0 + (7.4 + rnd.uniform(0, 2.0)) * s,
                        z + rnd.uniform(-2.0, 2.0) * s))
            card(c, rnd.uniform(1.25, 1.9) * s)
    elif kind == 'pine':
        h = (8.5 + rnd.random() * 2.0) * s
        tp = [Vector((x, y0, z)), Vector((x + 0.3 * s, y0 + h * 0.35, z)), Vector((x - 0.2 * s, y0 + h * 0.65, z + 0.2 * s)),
              Vector((x + 0.2 * s, y0 + h * 0.9, z))]
        tube(acc, [tuple(q) for q in tp], 0.38 * s, 'bark', sides=7, smooth=True,
             radii=[0.42 * s, 0.32 * s, 0.22 * s, 0.08 * s])
        root_flare(0.38 * s)
        for li in range(5):
            t = 0.35 + 0.12 * li
            idx = min(3, int(t * 3) + 1)
            ang = rnd.uniform(0, 2 * math.pi)
            dv = Vector((math.cos(ang), rnd.uniform(0.05, 0.35), math.sin(ang)))
            make_branch(tp[idx], dv, rnd.uniform(1.6, 2.8) * s, 0.11 * s, 0.02 * s, 0, 1)


def rock(acc, x, z, s=1.0, seed=0, mat='stone_dark'):
    rnd = random.Random(seed)
    ico(acc, x, 0.6 * s, z, 1.0 * s, 0.9 * s, 0.8 * s, mat, 1, True, 0.28, rnd)
    ico(acc, x + 0.7 * s, 0.35 * s, z + 0.2 * s, 0.5 * s, 0.5 * s, 0.5 * s, mat, 1, True, 0.3, rnd)