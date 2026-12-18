# -*- coding: utf-8 -*-
"""Shared procedural kit for batch-lower-b (斗母宫 / 经石峪 / 壶天阁).
Contract axes: +X east, +Y up, +Z south. All geometry is authored Y-up then
rotated to Blender Z-up so glTF export yields (east, up, south)."""
import bpy, math, random, os, json
from mathutils import Vector

BASE = os.path.dirname(os.path.abspath(__file__))
TEX_DIR = os.path.join(BASE, 'textures')
ROOT = os.path.abspath(os.path.join(BASE, '..', '..', '..', '..'))
LANDMARK_GLB = os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks')
MAT = {}
TEXMAT = {}
LEAF_MAT = {}
LEAF_ACC = {}
COLLS = {}
scene = None

# ===========================================================================
# scene / collections
# ===========================================================================
def init_scene():
    global scene
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    _init_materials()
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.film_transparent = False
    try:
        scene.eevee.taa_render_samples = 24
        scene.eevee.use_raytracing = True
        scene.eevee.use_shadows = True
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    return scene

def coll(name):
    if name not in COLLS:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
        COLLS[name] = c
    return COLLS[name]

# ===========================================================================
# materials
# ===========================================================================
def _find(*names):
    for n in names:
        for ext in ('.png', '.jpg'):
            p = os.path.join(TEX_DIR, n + ext)
            if os.path.exists(p):
                return p
    return None

def _img(path, noncolor=False):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor:
        im.colorspace_settings.name = 'Non-Color'
    return im

def _pbr_nodes(m, base_path, normal_path=None, rough_path=None, extension='REPEAT', alpha=False):
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = _img(base_path)
    t.extension = extension
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if alpha:
        nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if normal_path:
        nn = nt.nodes.new('ShaderNodeTexImage')
        nn.image = _img(normal_path, True)
        nn.extension = extension
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 1.0
        nt.links.new(nn.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    if rough_path:
        rn = nt.nodes.new('ShaderNodeTexImage')
        rn.image = _img(rough_path, True)
        rn.extension = extension
        nt.links.new(rn.outputs['Color'], b.inputs['Roughness'])
    return b

def _new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m

def add_mat(name, rgb=(0.2, 0.2, 0.2), rough=0.85, metal=0.0, emit=None):
    if name in MAT:
        return MAT[name]
    m = _new_mat('M_' + name)
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        try:
            b.inputs['Emission Color'].default_value = (emit[0], emit[1], emit[2], 1.0)
            b.inputs['Emission Strength'].default_value = 1.0
        except Exception:
            pass
    base = _find(name, 'surf_' + name)
    if base:
        nrm = _find(name + '_n', 'surf_' + name + '_n')
        rgh = _find(name + '_r', 'surf_' + name + '_r')
        _pbr_nodes(m, base, nrm, rgh)
    m.diffuse_color = (rgb[0], rgb[1], rgb[2], 1.0)
    MAT[name] = m
    return m

def tex_material(key, alpha=False, double=True, rough=0.62):
    """Material with its own 0..1 UV mapping (plaques, steles, decals, slab)."""
    if key in TEXMAT:
        return TEXMAT[key]
    m = _new_mat('T_' + key)
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = rough
    base = _find(key)
    if base is None:
        raise FileNotFoundError('texture ' + key)
    _pbr_nodes(m, base, _find(key + '_n'), None, 'CLIP', alpha)
    if alpha:
        m.use_backface_culling = False
        try:
            m.blend_method = 'CLIP'
        except Exception:
            pass
        try:
            m.alpha_threshold = 0.35
        except Exception:
            pass
    elif not double:
        m.use_backface_culling = True
    m.diffuse_color = (0.5, 0.48, 0.42, 1.0)
    TEXMAT[key] = m
    return m

def _init_materials():
    # main surf_* set reused from R2 / generated here
    for nm, rgb, r, mt in [
        ('red_plaster', (0.245, 0.029, 0.020), 0.92, 0.0),
        ('red_plaster_warm', (0.34, 0.05, 0.03), 0.90, 0.0),
        ('red_dark', (0.11, 0.020, 0.014), 0.75, 0.0),
        ('wood_red', (0.155, 0.026, 0.018), 0.48, 0.0),
        ('wood_dark', (0.040, 0.023, 0.014), 0.62, 0.0),
        ('wood_light', (0.19, 0.11, 0.052), 0.58, 0.0),
        ('tile_grey', (0.072, 0.082, 0.088), 0.82, 0.0),
        ('tile_dark', (0.034, 0.040, 0.044), 0.80, 0.0),
        ('tile_hi', (0.105, 0.115, 0.122), 0.80, 0.0),
        ('tile_green', (0.045, 0.085, 0.055), 0.42, 0.0),
        ('tile_yellow', (0.42, 0.28, 0.055), 0.38, 0.0),
        ('ashlar_blue', (0.28, 0.31, 0.33), 0.88, 0.0),
        ('brick_grey', (0.125, 0.135, 0.135), 0.88, 0.0),
        ('brick_blue', (0.060, 0.082, 0.105), 0.85, 0.0),
        ('stone_grey', (0.235, 0.220, 0.190), 0.86, 0.0),
        ('stone_light', (0.325, 0.305, 0.255), 0.82, 0.0),
        ('stone_dark', (0.125, 0.120, 0.105), 0.88, 0.0),
        ('stone_red', (0.255, 0.105, 0.062), 0.78, 0.0),
        ('stone_cinnabar', (0.30, 0.16, 0.12), 0.80, 0.0),
        ('paving_a', (0.235, 0.230, 0.205), 0.88, 0.0),
        ('paving_b', (0.185, 0.183, 0.165), 0.90, 0.0),
        ('paving_c', (0.295, 0.285, 0.255), 0.86, 0.0),
        ('cobble', (0.145, 0.150, 0.145), 0.94, 0.0),
        ('gold', (0.82, 0.58, 0.16), 0.32, 0.85),
        ('paint_blue', (0.035, 0.115, 0.235), 0.55, 0.0),
        ('paint_green', (0.032, 0.155, 0.098), 0.55, 0.0),
        ('paint_white', (0.50, 0.49, 0.43), 0.60, 0.0),
        ('bronze', (0.19, 0.145, 0.065), 0.45, 0.75),
        ('bronze_dark', (0.085, 0.070, 0.04), 0.55, 0.60),
        ('bark', (0.042, 0.030, 0.018), 0.95, 0.0),
        ('rock_red', (0.19, 0.070, 0.036), 0.95, 0.0),
        ('rock_grey', (0.145, 0.140, 0.115), 0.95, 0.0),
        ('granite_warm', (0.42, 0.39, 0.35), 0.90, 0.0),
        ('earth', (0.060, 0.050, 0.026), 0.98, 0.0),
        ('grass', (0.050, 0.080, 0.026), 0.98, 0.0),
        ('hill_ground', (0.16, 0.18, 0.11), 0.96, 0.0),
        ('void', (0.008, 0.007, 0.006), 1.0, 0.0),
        ('white_cloth', (0.46, 0.44, 0.36), 0.85, 0.0),
        ('red_cloth', (0.30, 0.035, 0.02), 0.85, 0.0),
        ('leaf_dark', (0.018, 0.042, 0.013), 0.95, 0.0),
        ('leaf_mid', (0.034, 0.078, 0.021), 0.92, 0.0),
        ('leaf_light', (0.078, 0.132, 0.036), 0.90, 0.0),
    ]:
        add_mat(nm, rgb, r, mt)
    # water: custom textured material
    m = _new_mat('M_water')
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = 0.10
    b.inputs['Metallic'].default_value = 0.25
    _pbr_nodes(m, os.path.join(TEX_DIR, 'water_base.png'), os.path.join(TEX_DIR, 'water_normal.png'), None, 'REPEAT')
    m.diffuse_color = (0.05, 0.12, 0.13, 1.0)
    MAT['water'] = m

# ===========================================================================
# geometry accumulator
# ===========================================================================
class MB:
    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.fm = []
        self.fs = []
        self.mats = []

    def _mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m, smooth=False):
        i0 = len(self.v)
        for p in pts:
            self.v.append((float(p[0]), float(p[1]), float(p[2])))
        self.f.append(tuple(range(i0, i0 + len(pts))))
        self.fm.append(self._mi(m))
        self.fs.append(smooth)

    def add_indexed(self, verts, faces, m, smooth=False):
        off = len(self.v)
        for p in verts:
            self.v.append((float(p[0]), float(p[1]), float(p[2])))
        mi = self._mi(m)
        for f in faces:
            self.f.append(tuple(off + i for i in f))
            self.fm.append(mi)
            self.fs.append(smooth)

    def box(self, x0, x1, y0, y1, z0, z1, m):
        if x1 < x0: x0, x1 = x1, x0
        if y1 < y0: y0, y1 = y1, y0
        if z1 < z0: z0, z1 = z1, z0
        self.face([(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)], m)
        self.face([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], m)
        self.face([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], m)
        self.face([(x1, y0, z1), (x0, y0, z1), (x0, y1, z1), (x1, y1, z1)], m)
        self.face([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], m)
        self.face([(x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1)], m)

    def lbox(self, fr, u0, u1, y0, y1, v0, v1, m):
        if u1 < u0: u0, u1 = u1, u0
        if y1 < y0: y0, y1 = y1, y0
        if v1 < v0: v0, v1 = v1, v0
        c = [fr.pt(u, y, v) for u in (u0, u1) for y in (y0, y1) for v in (v0, v1)]
        # local index = du*4 + dy*2 + dv
        F = [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
        for f in F:
            self.face([c[i] for i in f], m)

    def tube(self, p0, p1, r0, r1, m='bark', n=7, caps=False):
        a = Vector(p0); b = Vector(p1)
        axis = b - a
        Ln = axis.length
        if Ln < 1e-5:
            return
        d = axis / Ln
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
        self.add_indexed(verts, faces, m, True)
        if caps:
            self.add_indexed([tuple(a), tuple(b)], [], m, False) if False else None

    def blob(self, cx, cy, cz, rx, ry, rz, m, n=8, rings=5, jitter=0.0, seed=0, smooth=True):
        rnd = random.Random(seed)
        verts = [(cx, cy + ry, cz)]
        for r in range(1, rings):
            phi = math.pi * r / rings
            for i in range(n):
                th = 2 * math.pi * i / n
                j = 1.0 + (rnd.random() - 0.5) * 2 * jitter
                verts.append((cx + rx * math.sin(phi) * math.cos(th) * j, cy + ry * math.cos(phi) * j, cz + rz * math.sin(phi) * math.sin(th) * j))
        verts.append((cx, cy - ry, cz))
        faces = []
        for i in range(n):
            faces.append((0, 1 + i, 1 + (i + 1) % n))
        for r in range(rings - 2):
            base = 1 + r * n; nxt = base + n
            for i in range(n):
                j = (i + 1) % n
                faces.append((base + i, nxt + i, nxt + j, base + j))
        last = len(verts) - 1
        base = 1 + (rings - 2) * n
        for i in range(n):
            faces.append((last, base + (i + 1) % n, base + i))
        self.add_indexed(verts, [tuple(reversed(f)) for f in faces], m, smooth)

    def cyl(self, cx, cz, y0, y1, r0, r1=None, m='stone_grey', n=12, smooth=True, cap=True):
        if r1 is None: r1 = r0
        verts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((cx + r0 * math.cos(a), y0, cz + r0 * math.sin(a)))
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((cx + r1 * math.cos(a), y1, cz + r1 * math.sin(a)))
        faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self.add_indexed(verts, faces, m, smooth)
        if cap:
            top = [(cx + r1 * math.cos(2 * math.pi * i / n), y1, cz + r1 * math.sin(2 * math.pi * i / n)) for i in range(n)]
            bot = [(cx + r0 * math.cos(2 * math.pi * i / n), y0, cz + r0 * math.sin(2 * math.pi * i / n)) for i in range(n)]
            self.face(top, m); self.face(list(reversed(bot)), m)

def realize(mb, coll_name):
    me = bpy.data.meshes.new(mb.name)
    me.from_pydata(mb.v, [], mb.f)
    me.update()
    for mn in mb.mats:
        me.materials.append(MAT[mn] if mn in MAT else TEXMAT[mn])
    for pp, mi, sm in zip(me.polygons, mb.fm, mb.fs):
        pp.material_index = mi
        pp.use_smooth = sm
    ob = bpy.data.objects.new(mb.name, me)
    coll(coll_name).objects.link(ob)
    return ob

# ===========================================================================
# local facade frame: u = viewer's LEFT along the facade, v = outward (front)
# ===========================================================================
class Frame:
    def __init__(self, cx, cz, facing):
        fx, fz = {'W': (-1.0, 0.0), 'E': (1.0, 0.0), 'S': (0.0, 1.0), 'N': (0.0, -1.0)}[facing]
        self.cx = cx; self.cz = cz; self.fx = fx; self.fz = fz
        self.ux = -fz; self.uz = fx
    def p(self, u, v):
        return (self.cx + self.ux * u + self.fx * v, self.cz + self.uz * u + self.fz * v)
    def pt(self, u, y, v):
        x, z = self.p(u, v)
        return (x, y, z)

# ===========================================================================
# uv meshes, terrain, water, slab
# ===========================================================================
def mesh_obj(name, coll_name, verts, faces, mat, uvs=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if uvs is not None:
        uvl = me.uv_layers.new(name='UVMap')
        for i, uv in enumerate(uvs):
            uvl.data[i].uv = uv
    if mat in MAT:
        me.materials.append(MAT[mat])
    else:
        me.materials.append(TEXMAT[mat])
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    coll(coll_name).objects.link(ob)
    return ob

def grid_mesh(name, coll_name, xs, zs, hfun, mat, uvscale=0.45, smooth=True):
    nx = len(xs); nz = len(zs)
    verts = []
    for z in zs:
        for x in xs:
            verts.append((x, hfun(x, z), z))
    faces = []; uvs = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i; b = a + 1; c = a + nx; d = c + 1
            faces.append((a, c, d, b))
            for q in (a, c, d, b):
                uvs.append((verts[q][0] * uvscale, verts[q][2] * uvscale))
    return mesh_obj(name, coll_name, verts, faces, mat, uvs, smooth)

def quad_uv_obj(name, coll_name, pts, uvs, matkey, alpha=False, rough=0.62):
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [(0, 1, 2, 3)])
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    for i, uv in enumerate(uvs):
        uvl.data[i].uv = uv
    me.materials.append(tex_material(matkey, alpha=alpha, rough=rough))
    ob = bpy.data.objects.new(name, me)
    coll(coll_name).objects.link(ob)
    return ob

def text_panel(coll_name, name, fr, key, u, y, v, w, h):
    """Front-facing textured panel (viewer's left = +u; texture u=0 at viewer's left)."""
    pts = [fr.pt(u + w / 2, y - h / 2, v), fr.pt(u - w / 2, y - h / 2, v),
           fr.pt(u - w / 2, y + h / 2, v), fr.pt(u + w / 2, y + h / 2, v)]
    return quad_uv_obj(name, coll_name, pts, [(0, 0), (1, 0), (1, 1), (0, 1)], key)

def slab_quad(coll_name, name, x0, x1, z0, z1, yfun, key, alpha=False):
    """Quad draped on a height field. Image left = west (x0), image top = north (z0);
    face normal points up (block layout: uv v=0 at south, v=1 at north)."""
    pts = [(x0, yfun(x0, z1), z1), (x1, yfun(x1, z1), z1), (x1, yfun(x1, z0), z0), (x0, yfun(x0, z0), z0)]
    return quad_uv_obj(name, coll_name, pts, [(0, 0), (1, 0), (1, 1), (0, 1)], key, alpha=alpha)

def world_quad(coll_name, name, p00, p10, p11, p01, key, alpha=False):
    """Quad with arbitrary corners; uv (0,0)=p00, (1,0)=p10, (1,1)=p11, (0,1)=p01."""
    return quad_uv_obj(name, coll_name, [p00, p10, p11, p01], [(0, 0), (1, 0), (1, 1), (0, 1)], key, alpha=alpha)

# ===========================================================================
# roofs
# ===========================================================================
def _ry(t, eave, ridge, kind='curved'):
    t = max(0.0, min(1.0, t))
    if kind == 'rolled':
        return eave + (ridge - eave) * (math.sin(math.pi * 0.5 * t) ** 1.15)
    return eave + (ridge - eave) * (t ** 1.42)

def _uy_prism(mb, fr, pts, v0, v1, mat):
    n = len(pts)
    front = [fr.pt(u, y, v1) for u, y in pts]
    back = [fr.pt(u, y, v0) for u, y in pts]
    mb.face(front, mat); mb.face(list(reversed(back)), mat)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        mb.face([fr.pt(a[0], a[1], v0), fr.pt(b[0], b[1], v0), fr.pt(b[0], b[1], v1), fr.pt(a[0], a[1], v1)], mat)

def _chiwen(mb, fr, u_end, ridge, sgn, scale=1.0, v=0.0, mat='tile_dark'):
    kp = [(-0.18, 0.02), (0.16, 0.02), (0.30, 0.22), (0.30, 0.52), (0.12, 0.78),
          (-0.10, 0.90), (-0.34, 0.84), (-0.48, 0.64), (-0.40, 0.44), (-0.22, 0.42),
          (-0.10, 0.54), (0.04, 0.46), (0.02, 0.30), (-0.12, 0.20), (-0.22, 0.14)]
    pts = [(u_end + sgn * dx * scale, ridge + 0.05 + dy * scale) for dx, dy in kp]
    _uy_prism(mb, fr, pts, v - 0.14, v + 0.14, mat)

def _beam3(mb, p0, p1, hw, hh, mat='tile_dark'):
    a = Vector(p0); b = Vector(p1)
    d = (b - a).normalized()
    up = Vector((0, 1, 0))
    side = d.cross(up)
    if side.length < 1e-4:
        side = Vector((1, 0, 0))
    side.normalize()
    n = side.cross(d).normalized()
    rings = []
    for p in (a, b):
        rings.append([tuple(p + side * hw + n * hh), tuple(p - side * hw + n * hh),
                      tuple(p - side * hw - n * hh * 0.3), tuple(p + side * hw - n * hh * 0.3)])
    for i in range(4):
        j = (i + 1) % 4
        mb.face([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], mat)

def roof_gable(mb, fr, W, D, eave, ridge, tile='tile_grey', ridge_mat='tile_dark',
               ov=0.42, ove=0.46, kind='curved', gable_mat=None, gable_base=None,
               ornaments=True, tile_rows=True, rows=True):
    hw = W / 2 + ov; hd = D / 2 + ove
    def yside(t, side):
        return _ry(t, eave, ridge, kind)
    # base deck
    for side in (1, -1):
        for j in range(4):
            t0 = j / 4.0; t1 = (j + 1) / 4.0
            v0 = side * hd * (1 - t0); v1 = side * hd * (1 - t1)
            y0 = yside(t0, side); y1 = yside(t1, side)
            mb.face([fr.pt(-hw, y0, v0), fr.pt(hw, y0, v0), fr.pt(hw, y1, v1), fr.pt(-hw, y1, v1)], 'tile_dark')
    # tile ridges
    if tile_rows:
        n = max(4, int(round(2 * hw / 0.34)))
        step = 2 * hw / n
        for i in range(n):
            u = -hw + step * (i + 0.5)
            for side in (1, -1):
                for j in range(3):
                    t0 = j / 3.0; t1 = (j + 1) / 3.0
                    v0 = side * hd * (1 - t0); v1 = side * hd * (1 - t1)
                    y0 = yside(t0, side); y1 = yside(t1, side)
                    a0 = fr.pt(u - 0.075, y0 + 0.015, v0); b0 = fr.pt(u, y0 + 0.085, v0); c0 = fr.pt(u + 0.075, y0 + 0.015, v0)
                    a1 = fr.pt(u - 0.075, y1 + 0.015, v1); b1 = fr.pt(u, y1 + 0.085, v1); c1 = fr.pt(u + 0.075, y1 + 0.015, v1)
                    mb.face([a0, b0, b1, a1], tile); mb.face([b0, c0, c1, b1], tile)
                # eave end cap
                ve = side * (hd + 0.012)
                mb.face([fr.pt(u - 0.075, eave + 0.01, ve), fr.pt(u + 0.075, eave + 0.01, ve),
                         fr.pt(u + 0.075, eave + 0.12, ve), fr.pt(u - 0.075, eave + 0.12, ve)], 'tile_hi')
    # eave fascia + rafters
    for side in (1, -1):
        mb.lbox(fr, -hw, hw, eave - 0.19, eave + 0.015, side * (hd - 0.03), side * (hd + 0.05), 'wood_dark')
        mb.lbox(fr, -hw, hw, eave - 0.23, eave - 0.16, side * (hd + 0.01), side * (hd + 0.09), 'tile_dark')
        nr = max(4, int(W / 0.44))
        for i in range(nr + 1):
            u = -hw + 0.15 + (2 * hw - 0.3) * i / nr
            mb.lbox(fr, u - 0.032, u + 0.032, eave - 0.30, eave - 0.05, side * (hd - 0.10), side * (hd + 0.16), 'wood_red')
    # 垂脊 along both gable edges
    for sx in (-1, 1):
        ue = sx * (hw - 0.08)
        for side in (1, -1):
            for j in range(4):
                t0 = j / 4.0; t1 = (j + 1) / 4.0
                v0 = side * hd * (1 - t0); v1 = side * hd * (1 - t1)
                ya = yside(t0, side); yb = yside(t1, side)
                mb.face([fr.pt(ue - 0.10, ya + 0.05, v0), fr.pt(ue + 0.10, ya + 0.05, v0),
                         fr.pt(ue + 0.10, yb + 0.05, v1), fr.pt(ue - 0.10, yb + 0.05, v1)], ridge_mat)
                mb.face([fr.pt(ue - 0.10, ya + 0.05, v0), fr.pt(ue - 0.10, ya + 0.17, v0),
                         fr.pt(ue - 0.10, yb + 0.17, v1), fr.pt(ue - 0.10, yb + 0.05, v1)], ridge_mat)
                mb.face([fr.pt(ue + 0.10, ya + 0.05, v0), fr.pt(ue + 0.10, yb + 0.05, v1),
                         fr.pt(ue + 0.10, yb + 0.17, v1), fr.pt(ue + 0.10, ya + 0.17, v0)], ridge_mat)
    # main ridge
    if kind == 'rolled':
        mb.lbox(fr, -hw, hw, ridge - 0.02, ridge + 0.14, -0.16, 0.16, ridge_mat)
        mb.lbox(fr, -hw, hw, ridge + 0.14, ridge + 0.20, -0.09, 0.09, ridge_mat)
    else:
        mb.lbox(fr, -hw - 0.12, hw + 0.12, ridge - 0.05, ridge + 0.26, -0.16, 0.16, ridge_mat)
        mb.lbox(fr, -hw - 0.04, hw + 0.04, ridge + 0.26, ridge + 0.42, -0.09, 0.09, ridge_mat)
        if ornaments:
            _chiwen(mb, fr, hw - 0.05, ridge, 1, 0.9, mat=ridge_mat)
            _chiwen(mb, fr, -hw + 0.05, ridge, -1, 0.9, mat=ridge_mat)
    # gable end walls
    if gable_mat:
        gy = gable_base if gable_base is not None else eave - 0.35
        for sx in (-1, 1):
            ug = sx * (W / 2 - 0.03)
            tri = [fr.pt(ug, gy, -D / 2), fr.pt(ug, gy, D / 2), fr.pt(ug, ridge - 0.20, 0.0)]
            mb.face(tri, gable_mat); mb.face(list(reversed(tri)), gable_mat)
            # small top band
            top2 = [fr.pt(ug, ridge - 0.20, -0.28), fr.pt(ug, ridge - 0.20, 0.28)]
            mb.face(top2 + [fr.pt(ug, ridge - 0.05, 0.0)], gable_mat) if False else None

def roof_hip(mb, fr, W, D, eave, ridge, tile='tile_yellow', ridge_mat='tile_yellow',
             ov=0.55, ove=0.60, kind='curved', ornaments=True):
    hw = W / 2 + ov; hd = D / 2 + ove; rl = hw * 0.60
    # front/back trapezoids
    for side in (1, -1):
        for j in range(4):
            t0 = j / 4.0; t1 = (j + 1) / 4.0
            u0 = hw - (hw - rl) * t0; u1 = hw - (hw - rl) * t1
            v0 = side * hd * (1 - t0); v1 = side * hd * (1 - t1)
            y0 = _ry(t0, eave, ridge, kind); y1 = _ry(t1, eave, ridge, kind)
            for s in (-1, 1):
                mb.face([fr.pt(s * u0, y0, v0), fr.pt(s * u1, y1, v1), fr.pt(s * u1, y1, -v1), fr.pt(s * u0, y0, -v0)], 'tile_dark')
    # hip ends
    for s in (-1, 1):
        for j in range(3):
            s0 = j / 3.0; s1 = (j + 1) / 3.0
            u0 = rl + (hw - rl) * s0; u1 = rl + (hw - rl) * s1
            v0 = hd * s0; v1 = hd * s1
            y0 = _ry(1 - s0, eave, ridge, kind); y1 = _ry(1 - s1, eave, ridge, kind)
            mb.face([fr.pt(s * u0, y0, -v0), fr.pt(s * u0, y0, v0), fr.pt(s * u1, y1, v1), fr.pt(s * u1, y1, -v1)], tile)
    # tile rows on front/back
    n = max(4, int(round(2 * hw / 0.34)))
    step = 2 * hw / n
    for i in range(n):
        u = -hw + step * (i + 0.5)
        tmax = (hw - abs(u)) / (hw - rl)
        if tmax <= 0.03:
            continue
        for side in (1, -1):
            segs = 3
            for j in range(segs):
                t0 = tmax * j / segs; t1 = tmax * (j + 1) / segs
                v0 = side * hd * (1 - t0); v1 = side * hd * (1 - t1)
                y0 = _ry(t0, eave, ridge, kind); y1 = _ry(t1, eave, ridge, kind)
                a0 = fr.pt(u - 0.075, y0 + 0.015, v0); b0 = fr.pt(u, y0 + 0.085, v0); c0 = fr.pt(u + 0.075, y0 + 0.015, v0)
                a1 = fr.pt(u - 0.075, y1 + 0.015, v1); b1 = fr.pt(u, y1 + 0.085, v1); c1 = fr.pt(u + 0.075, y1 + 0.015, v1)
                mb.face([a0, b0, b1, a1], tile); mb.face([b0, c0, c1, b1], tile)
            ve = side * (hd + 0.012)
            mb.face([fr.pt(u - 0.075, eave + 0.01, ve), fr.pt(u + 0.075, eave + 0.01, ve),
                     fr.pt(u + 0.075, eave + 0.12, ve), fr.pt(u - 0.075, eave + 0.12, ve)], tile)
    # eave fascia (front/back + sides)
    for side in (1, -1):
        mb.lbox(fr, -hw, hw, eave - 0.19, eave + 0.015, side * (hd - 0.03), side * (hd + 0.05), 'wood_dark')
        mb.lbox(fr, -hw, hw, eave - 0.23, eave - 0.16, side * (hd + 0.01), side * (hd + 0.09), 'tile_dark')
        nr = max(4, int(W / 0.44))
        for i in range(nr + 1):
            u = -hw + 0.15 + (2 * hw - 0.3) * i / nr
            mb.lbox(fr, u - 0.032, u + 0.032, eave - 0.30, eave - 0.05, side * (hd - 0.10), side * (hd + 0.16), 'wood_red')
    for sx in (-1, 1):
        mb.lbox(fr, sx * (hw - 0.02), sx * (hw + 0.05), eave - 0.19, eave + 0.015, -hd, hd, 'wood_dark')
    # four hip ridges
    for sx in (-1, 1):
        for sv in (-1, 1):
            p0 = fr.pt(sx * rl, ridge + 0.02, 0.0)
            p1 = fr.pt(sx * (hw - 0.05), eave + 0.08, sv * (hd - 0.05))
            _beam3(mb, p0, p1, 0.11, 0.10, ridge_mat)
    # main ridge + ornaments
    mb.lbox(fr, -rl - 0.1, rl + 0.1, ridge - 0.05, ridge + 0.26, -0.15, 0.15, ridge_mat)
    mb.lbox(fr, -rl, rl, ridge + 0.26, ridge + 0.44, -0.085, 0.085, ridge_mat)
    if ornaments:
        _chiwen(mb, fr, rl - 0.02, ridge, 1, 0.85, mat=ridge_mat)
        _chiwen(mb, fr, -rl + 0.02, ridge, -1, 0.85, mat=ridge_mat)

# ===========================================================================
# facade details / hall
# ===========================================================================
def lattice_leaf(mb, fr, u0, u1, y0, y1, v, mat='wood_red', bottom=0.0, nv=None):
    frw = 0.048
    mb.face([fr.pt(u0, y0, v - 0.03), fr.pt(u1, y0, v - 0.03), fr.pt(u1, y1, v - 0.03), fr.pt(u0, y1, v - 0.03)], 'void')
    mb.lbox(fr, u0, u1, y1 - frw, y1, v - 0.03, v + 0.03, mat)
    mb.lbox(fr, u0, u1, y0, y0 + frw, v - 0.03, v + 0.03, mat)
    mb.lbox(fr, u0, u0 + frw, y0, y1, v - 0.03, v + 0.03, mat)
    mb.lbox(fr, u1 - frw, u1, y0, y1, v - 0.03, v + 0.03, mat)
    yb = y0 + frw
    if bottom > 0:
        yb = y0 + bottom
        mb.lbox(fr, u0 + frw, u1 - frw, y0 + frw, yb, v - 0.035, v + 0.018, mat)
        mb.lbox(fr, u0 + frw + 0.055, u1 - frw - 0.055, y0 + frw + 0.07, yb - 0.07, v + 0.018, v + 0.035, 'wood_dark')
        mb.lbox(fr, u0 + frw, u1 - frw, yb - 0.03, yb + 0.03, v - 0.035, v + 0.035, mat)
    if y1 - yb > 0.22:
        w = u1 - u0 - 2 * frw
        h = y1 - frw - yb
        if nv is None:
            nv = max(2, int(round(w / 0.135)))
        for i in range(1, nv):
            uu = u0 + frw + w * i / nv
            mb.lbox(fr, uu - 0.0105, uu + 0.0105, yb + 0.01, y1 - frw - 0.01, v - 0.012, v + 0.018, mat)
        nh = max(2, int(round(h / 0.19)))
        for j in range(1, nh):
            yy = yb + h * j / nh
            mb.lbox(fr, u0 + frw + 0.005, u1 - frw - 0.005, yy - 0.0105, yy + 0.0105, v - 0.012, v + 0.024, mat)

def stairs_f(mb, fr, u0, u1, v0, v1, y_top, y_bottom, n=None, mat='paving_c', nosing='stone_light'):
    if n is None:
        n = max(2, int(round(abs(y_top - y_bottom) / 0.16)))
    dv = (v1 - v0) / n; dh = (y_top - y_bottom) / n
    for i in range(n):
        mb.lbox(fr, u0, u1, y_top - (i + 1) * dh - 0.26, y_top - i * dh, v0 + i * dv, v0 + (i + 1) * dv, mat)
        mb.lbox(fr, u0 + 0.02, u1 - 0.02, y_top - i * dh - 0.045, y_top - i * dh + 0.012, v0 + (i + 1) * dv - 0.06, v0 + (i + 1) * dv + 0.025, nosing)

def dougong_row(mb, fr, u0, u1, y, v, n=8, s=1.0, mat1='paint_green', mat2='paint_blue', mat3='gold'):
    """A stylised under-eave bracket band: base blocks + cross arms."""
    mb.lbox(fr, u0, u1, y, y + 0.11 * s, v - 0.10, v + 0.10, mat1)
    mb.lbox(fr, u0, u1, y + 0.11 * s, y + 0.20 * s, v - 0.34, v + 0.30, mat2)
    mb.lbox(fr, u0, u1, y + 0.20 * s, y + 0.235 * s, v + 0.30, v + 0.34, mat3)
    for i in range(n):
        uu = u0 + (u1 - u0) * (i + 0.5) / n
        mb.lbox(fr, uu - 0.10 * s, uu + 0.10 * s, y, y + 0.13 * s, v + 0.10, v + 0.22, mat1)
        mb.lbox(fr, uu - 0.13 * s, uu + 0.13 * s, y + 0.20 * s, y + 0.30 * s, v + 0.05, v + 0.25, mat2)

def hall(mb, fr, *, W, D, floor_y, wall_h=3.5, ridge_h=1.9, platform_h=0.45,
         roof='hard', tile='tile_grey', ridge_mat='tile_dark', wall_mat='red_plaster',
         col_mat='wood_red', n_bays=3, veranda=1.15, plaque_key=None, plaque_w=1.55, plaque_h=0.56,
         plaque_y=None, door_bays=(1,), leaf_h=2.5, sill_h=0.85, ov=0.42, ove=0.48,
         gable=True, gable_mat=None, step=True, steps_w=None, steps_run=1.0,
         platform_front=0.8, platform_side=0.28, brackets=True, front_wall=True,
         roof_kind='curved', skip_platform=False, panes=None, name=''):
    top = floor_y; eave = floor_y + wall_h; ridge = eave + 0.12 + ridge_h
    hw = W / 2; vcol = D / 2 - veranda; vfw = vcol - 0.06
    bayw = (W - 0.36) / n_bays
    # platform
    if not skip_platform:
        mb.lbox(fr, -hw - platform_side, hw + platform_side, floor_y - platform_h, floor_y - 0.10,
                -D / 2 - 0.22, D / 2 + platform_front, 'stone_grey')
        mb.lbox(fr, -hw - platform_side - 0.04, hw + platform_side + 0.04, floor_y - 0.10, floor_y,
                -D / 2 - 0.26, D / 2 + platform_front + 0.03, 'paving_c')
        mb.lbox(fr, -hw - platform_side - 0.05, hw + platform_side + 0.05, floor_y - platform_h - 0.06,
                floor_y - platform_h + 0.12, -D / 2 - 0.28, D / 2 + platform_front + 0.05, 'stone_light')
        if step:
            sw = steps_w if steps_w is not None else min(W * 0.62, 4.6)
            stairs_f(mb, fr, -sw / 2, sw / 2, D / 2 + platform_front + 0.03, D / 2 + platform_front + steps_run,
                     floor_y, floor_y - platform_h, None, 'paving_c')
            for sx in (-1, 1):
                ua = sx * (sw / 2); ub = sx * (sw / 2 + 0.36)
                mb.lbox(fr, min(ua, ub), max(ua, ub), floor_y - platform_h - 0.28, floor_y + 0.20,
                        D / 2 + platform_front, D / 2 + platform_front + steps_run + 0.1, 'stone_grey')
                mb.lbox(fr, min(ua, ub) - 0.03, max(ua, ub) + 0.03, floor_y + 0.20, floor_y + 0.30,
                        D / 2 + platform_front, D / 2 + platform_front + steps_run + 0.13, 'stone_light')
    # front columns + stone bases
    for i in range(n_bays + 1):
        uu = -hw + 0.22 + i * bayw
        x, z = fr.p(uu, vcol)
        mb.cyl(x, z, floor_y, floor_y + 0.20, 0.24, 0.21, 'stone_light', 10)
        mb.cyl(x, z, floor_y + 0.20, eave, 0.155, 0.135, col_mat, 12)
    # back wall
    mb.lbox(fr, -hw + 0.03, hw - 0.03, floor_y, eave, -D / 2, -D / 2 + 0.36, wall_mat)
    # side walls
    for sx in (-1, 1):
        mb.lbox(fr, sx * (hw - 0.34), sx * hw, floor_y, eave, -D / 2, vfw + 0.05, wall_mat)
    # front facade
    if front_wall:
        for bi in range(n_bays):
            uL = -hw + 0.22 + bi * bayw + 0.10
            uR = uL + bayw - 0.20
            if bi in door_bays:
                y0 = floor_y; y1 = floor_y + min(leaf_h, wall_h - 1.05)
                nl = 4
                lw = (uR - uL) / nl
                for k in range(nl):
                    lattice_leaf(mb, fr, uL + k * lw, uL + (k + 1) * lw, y0, y1, vfw, col_mat, bottom=0.52, nv=4)
                mb.lbox(fr, uL, uR, y1, eave - 0.02, vfw - 0.05, vfw + 0.05, 'wood_red')
                mb.lbox(fr, uL + 0.15, uR - 0.15, y1 + 0.13, eave - 0.20, vfw - 0.06, vfw + 0.06, 'wood_dark')
            else:
                y_s = floor_y + sill_h
                mb.lbox(fr, uL, uR, floor_y, y_s, vfw - 0.16, vfw + 0.16, wall_mat)
                mb.lbox(fr, uL - 0.02, uR + 0.02, y_s, y_s + 0.08, vfw - 0.20, vfw + 0.20, 'stone_light')
                y1 = floor_y + min(leaf_h, wall_h - 1.05)
                nl = 4; lw = (uR - uL) / nl
                for k in range(nl):
                    lattice_leaf(mb, fr, uL + k * lw, uL + (k + 1) * lw, y_s + 0.08, y1, vfw, col_mat, bottom=0.0, nv=4)
                mb.lbox(fr, uL, uR, y1, eave - 0.02, vfw - 0.05, vfw + 0.05, 'wood_red')
    # lintel beam + gold band along the column line
    mb.lbox(fr, -hw - 0.05, hw + 0.05, eave - 0.50, eave, vcol - 0.14, vcol + 0.14, 'paint_green')
    mb.lbox(fr, -hw - 0.05, hw + 0.05, eave - 0.12, eave + 0.01, vcol - 0.16, vcol + 0.16, 'gold')
    mb.lbox(fr, -hw - 0.05, hw + 0.05, eave - 0.57, eave - 0.50, vcol - 0.16, vcol + 0.16, 'paint_blue')
    # little painted panels on the beam
    for bi in range(n_bays):
        uc = -hw + 0.22 + (bi + 0.5) * bayw
        mb.lbox(fr, uc - 0.22, uc + 0.22, eave - 0.40, eave - 0.22, vcol + 0.14, vcol + 0.155, 'paint_blue')
        mb.lbox(fr, uc - 0.14, uc + 0.14, eave - 0.36, eave - 0.26, vcol + 0.155, vcol + 0.165, 'gold')
    # brackets + flying eave board
    if brackets:
        dougong_row(mb, fr, -hw - 0.05, hw + 0.05, eave, vcol, n=n_bays * 4, s=1.0)
        mb.lbox(fr, -hw - 0.12, hw + 0.12, eave + 0.23, eave + 0.34, vcol - 0.46, vcol + 0.50, 'wood_dark')
    # roof
    if roof == 'hard':
        roof_gable(mb, fr, W, D, eave + 0.24, ridge, tile=tile, ridge_mat=ridge_mat, ov=ov, ove=ove,
                   kind=roof_kind, gable_mat=(gable_mat if gable else None), gable_base=eave - 0.55)
    else:
        roof_hip(mb, fr, W, D, eave + 0.24, ridge, tile=tile, ridge_mat=ridge_mat, ov=ov + 0.1, ove=ove + 0.1, kind=roof_kind)
    # plaque
    if plaque_key:
        yp = plaque_y if plaque_y is not None else eave - 0.80
        vp = vcol + 0.26
        mb.lbox(fr, -plaque_w / 2 - 0.065, plaque_w / 2 + 0.065, yp - plaque_h / 2 - 0.065, yp + plaque_h / 2 + 0.065,
                vp - 0.07, vp + 0.02, 'wood_dark')
        text_panel(mb.name if False else '05_Panels', name + '_plaque', fr, plaque_key, 0.0, yp, vp + 0.035, plaque_w, plaque_h)
    return {'eave': eave, 'ridge': ridge, 'vcol': vcol, 'vfw': vfw, 'hw': hw, 'top': top}

def balustrade_flat(mb, fr, u0, u1, v, y, h=1.05, post=1.8, mat='stone_light', thick=0.15):
    """Stone balustrade along u at fixed v (platform edge)."""
    n = max(1, int(round((u1 - u0) / post)))
    for i in range(n + 1):
        uu = u0 + (u1 - u0) * i / n
        mb.lbox(fr, uu - 0.09, uu + 0.09, y, y + h + 0.16, v - thick / 2, v + thick / 2, mat)
        mb.lbox(fr, uu - 0.13, uu + 0.13, y + h + 0.16, y + h + 0.27, v - thick / 2 - 0.03, v + thick / 2 + 0.03, mat)
    for i in range(n):
        ua = u0 + (u1 - u0) * i / n + 0.12; ub = u0 + (u1 - u0) * (i + 1) / n - 0.12
        mb.lbox(fr, ua, ub, y + 0.18, y + h * 0.78, v - 0.055, v + 0.055, mat)
        mb.lbox(fr, ua, ub, y + h - 0.12, y + h, v - 0.075, v + 0.075, mat)
        mb.lbox(fr, ua, ub, y + 0.0, y + 0.14, v - 0.075, v + 0.075, mat)

def rail_line(mb, pts, h=1.02, post=1.7, mat='stone_light', thick=0.15, posts_only=False):
    """Free balustrade along world points [(x,y,z), ...] (walking surface)."""
    # resample by plan distance
    out = [pts[0]]
    for i in range(1, len(pts)):
        a = pts[i - 1]; b = pts[i]
        d = math.hypot(b[0] - a[0], b[2] - a[2])
        n = max(1, int(math.ceil(d / post)))
        for k in range(1, n + 1):
            f = k / n
            out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f))
    for p in out:
        mb.box(p[0] - 0.085, p[0] + 0.085, p[1], p[1] + h + 0.16, p[2] - 0.085, p[2] + 0.085, mat)
        mb.box(p[0] - 0.12, p[0] + 0.12, p[1] + h + 0.16, p[1] + h + 0.27, p[2] - 0.12, p[2] + 0.12, mat)
    if posts_only:
        return
    for i in range(len(out) - 1):
        a = out[i]; b = out[i + 1]
        # sloped top rail and lower panel (approx beams)
        _beam3(mb, (a[0], a[1] + h - 0.06, a[2]), (b[0], b[1] + h - 0.06, b[2]), 0.075, 0.065, mat)
        _beam3(mb, (a[0], a[1] + 0.47, a[2]), (b[0], b[1] + 0.47, b[2]), 0.05, 0.25, mat)

# ===========================================================================
# vegetation: R2 gnarled trees + alpha leaf cards
# ===========================================================================
def leaf_material(key):
    if key in LEAF_MAT:
        return LEAF_MAT[key]
    m = bpy.data.materials.new('Leaf_' + key)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = 0.72
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.join(TEX_DIR, 'leaf_' + key + '.png'))
    t.extension = 'CLIP'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    rnd = nt.nodes.new('ShaderNodeMath')
    rnd.operation = 'ROUND'
    nt.links.new(t.outputs['Alpha'], rnd.inputs[0])
    nt.links.new(rnd.outputs[0], b.inputs['Alpha'])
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
        self.key = key; self.v = []; self.f = []; self.uv = []
    def card(self, c, size, yaw, tilt=0.0, stretch=1.0, flip=False):
        rx, rz = math.cos(yaw), math.sin(yaw)
        nx, nz = -math.sin(yaw), math.cos(yaw)
        ct, st = math.cos(tilt), math.sin(tilt)
        r = (rx, 0.0, rz)
        u = (nx * st, ct, nz * st)
        w = size * 0.5; hh = size * 0.5 * stretch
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
                      max(0.9, r * rnd.uniform(2.0, 2.7)), yaw, tilt, stretch, flip=(k % 2 == 1))

def _leafacc(key):
    if key not in LEAF_ACC:
        LEAF_ACC[key] = LeafAcc(key)
    return LEAF_ACC[key]

def _gnarl_trunk(mb, x, z, gy, h, frac, trunk_r, rnd, nseg=7, sides=10, lean=None):
    lx = rnd.uniform(-0.9, 0.9) if lean is None else lean[0]
    lz = rnd.uniform(-0.9, 0.9) if lean is None else lean[1]
    pts = []
    for i in range(nseg + 1):
        f = i / nseg
        px = x + lx * f ** 1.7 + 0.20 * math.sin(f * 5.2 + rnd.uniform(0, 2)) * f
        py = gy + h * frac * f
        pz = z + lz * f ** 1.7 + 0.20 * math.cos(f * 4.1 + rnd.uniform(0, 2)) * f
        pts.append((px, py, pz))
    for i in range(nseg):
        r0 = trunk_r * (1.0 - 0.66 * i / nseg)
        r1 = trunk_r * (1.0 - 0.66 * (i + 1) / nseg)
        mb.tube(pts[i], pts[i + 1], r0, r1, 'bark', n=sides if i < 3 else 8)
    for k in range(6):
        ang = math.tau * k / 6 + rnd.uniform(-0.25, 0.25)
        ln = trunk_r * rnd.uniform(2.0, 3.0)
        mb.tube((x, gy + 0.30, z), (x + math.cos(ang) * ln, gy - 0.05, z + math.sin(ang) * ln), trunk_r * 0.55, 0.06, 'bark', n=7)
    for k in range(3):
        f = rnd.uniform(0.08, 0.5)
        px = x + (pts[int(f * nseg)][0] - x) + rnd.uniform(-0.15, 0.15)
        py = gy + h * frac * f
        pz = z + (pts[int(f * nseg)][2] - z) + rnd.uniform(-0.15, 0.15)
        mb.blob(px, py, pz, trunk_r * 0.55, trunk_r * 0.4, trunk_r * 0.5, 'bark', n=7, rings=4, jitter=0.22, seed=int(rnd.random() * 9999))
    return pts

def _limb(mb, p0, az, length, lift, droop, r0, r1, rnd, n=7):
    dx, dz = math.cos(az), math.sin(az)
    p1 = (p0[0] + dx * length * 0.52, p0[1] + lift * 0.62, p0[2] + dz * length * 0.52)
    p2 = (p0[0] + dx * length + rnd.uniform(-0.2, 0.2), p0[1] + lift - droop, p0[2] + dz * length + rnd.uniform(-0.2, 0.2))
    mb.tube(p0, p1, r0, r1 * 1.7, 'bark', n=n)
    mb.tube(p1, p2, r1 * 1.7, r1, 'bark', n=max(5, n - 1))
    return p1, p2

def tree(mb, x, z, gy, h=9.0, seed=0, crown=3.0, kind='cypress', trunk_r=0.36):
    rnd = random.Random(seed * 7919 + 17)
    acc = _leafacc(kind)
    if kind == 'cypress':
        pts = _gnarl_trunk(mb, x, z, gy, h, 0.93, trunk_r, rnd)
        nb = 11
        for k in range(nb):
            f = 0.30 + 0.66 * k / (nb - 1) + rnd.uniform(-0.03, 0.03)
            idx = min(len(pts) - 2, int(f * (len(pts) - 1)))
            p0 = pts[idx]
            az = k * 2.399963 + rnd.uniform(-0.25, 0.25)
            ln = crown * rnd.uniform(0.55, 1.05) * (1.0 - 0.35 * (f - 0.3) / 0.66)
            p1, p2 = _limb(mb, p0, az, ln, rnd.uniform(0.25, 1.1), rnd.uniform(0.0, 0.5), 0.115, 0.028, rnd, n=7)
            for t in range(2):
                az2 = az + rnd.uniform(-0.8, 0.8)
                q1, q2 = _limb(mb, p1, az2, ln * rnd.uniform(0.35, 0.6), rnd.uniform(0.2, 0.6), 0.1, 0.035, 0.015, rnd, n=5)
                acc.cluster(q2, rnd.uniform(0.62, 0.95) * crown / 3.0, rnd, ncard=3)
            acc.cluster(p2, rnd.uniform(0.65, 0.95) * crown / 3.0, rnd, ncard=3)
            acc.cluster((p1[0], p1[1] + 0.25, p1[2]), rnd.uniform(0.45, 0.7) * crown / 3.0, rnd, ncard=2)
        top = pts[-1]
        for k in range(3):
            acc.cluster((top[0] + rnd.uniform(-0.4, 0.4), top[1] + rnd.uniform(-0.4, 0.3), top[2] + rnd.uniform(-0.4, 0.4)),
                        rnd.uniform(0.55, 0.8) * crown / 3.0, rnd, ncard=3, stretch=1.15)
    elif kind == 'pine':
        pts = _gnarl_trunk(mb, x, z, gy, h, 0.82, trunk_r, rnd, nseg=6)
        for ti, tf in enumerate([0.40, 0.54, 0.68, 0.80, 0.90]):
            idx = min(len(pts) - 2, int(tf * (len(pts) - 1)))
            p0 = pts[idx]
            for k in range(5 if ti < 3 else 4):
                az = math.tau * k / (5 if ti < 3 else 4) + ti * 0.65 + rnd.uniform(-0.2, 0.2)
                ln = crown * rnd.uniform(0.9, 1.35) * (1.0 - 0.18 * ti)
                p1, p2 = _limb(mb, p0, az, ln, rnd.uniform(0.1, 0.5), -rnd.uniform(0.0, 1.1) * ln * 0.3, 0.12, 0.03, rnd, n=7)
                for t in (0.18, 0.45, 0.68, 0.88, 1.0):
                    cx = p0[0] + (p2[0] - p0[0]) * t + rnd.uniform(-0.25, 0.25)
                    cz = p0[2] + (p2[2] - p0[2]) * t + rnd.uniform(-0.25, 0.25)
                    cy = p0[1] + (p2[1] - p0[1]) * t + 0.25 + rnd.uniform(0.0, 0.3)
                    acc.cluster((cx, cy, cz), rnd.uniform(0.55, 0.82) * crown / 3.0, rnd, ncard=4, stretch=0.9)
        top = pts[-1]
        acc.cluster((top[0], top[1] + 0.4, top[2]), 0.8 * crown / 3.0, rnd, ncard=3)
    else:  # huai
        pts = _gnarl_trunk(mb, x, z, gy, h, 0.58, trunk_r, rnd, nseg=6)
        p0 = pts[-1]
        for k in range(5):
            az = math.tau * k / 5 + rnd.uniform(-0.25, 0.25)
            ln = crown * rnd.uniform(0.85, 1.2)
            p1, p2 = _limb(mb, p0, az, ln * 0.55, h * rnd.uniform(0.2, 0.32), 0.0, 0.16, 0.055, rnd, n=8)
            for t in range(3):
                az2 = az + rnd.uniform(-0.9, 0.9)
                q1, q2 = _limb(mb, p2, az2, ln * rnd.uniform(0.45, 0.75), rnd.uniform(0.3, 1.0), 0.2, 0.055, 0.02, rnd, n=6)
                for s in range(2):
                    r1_, r2_ = _limb(mb, q1, az2 + rnd.uniform(-0.8, 0.8), ln * 0.32, rnd.uniform(0.15, 0.5), 0.15, 0.028, 0.01, rnd, n=5)
                    acc.cluster(r2_, rnd.uniform(0.55, 0.85) * crown / 3.0, rnd, ncard=3)
                acc.cluster(q2, rnd.uniform(0.6, 0.9) * crown / 3.0, rnd, ncard=3)
        for k in range(5):
            acc.cluster((p0[0] + rnd.uniform(-1.2, 1.2), gy + h * rnd.uniform(0.8, 0.95), p0[2] + rnd.uniform(-1.2, 1.2)),
                        rnd.uniform(0.65, 0.9) * crown / 3.0, rnd, ncard=3)

def realize_leaf_meshes(coll_name='20_Vegetation'):
    for key, a in LEAF_ACC.items():
        if not a.v:
            continue
        me = bpy.data.meshes.new('LeafCards_' + key)
        me.from_pydata(a.v, [], a.f)
        me.update()
        uvl = me.uv_layers.new(name='UVMap')
        for i, (u, v) in enumerate(a.uv):
            uvl.data[i].uv = (u, v)
        me.materials.append(leaf_material(key))
        ob = bpy.data.objects.new('LeafCards_' + key, me)
        coll(coll_name).objects.link(ob)

def rock_blob(mb, cx, cy, cz, rx, ry, rz, mat='rock_grey', seed=0, n=8, rings=5, jitter=0.22):
    mb.blob(cx, cy, cz, rx, ry, rz, mat, n=n, rings=rings, jitter=jitter, seed=seed, smooth=False)

# ===========================================================================
# scene, cameras, export, meta
# ===========================================================================
def to_blender_axes():
    for ob in list(bpy.context.scene.objects):
        if ob.type == 'MESH':
            for v in ob.data.vertices:
                x, y, z = v.co
                v.co = (x, -z, y)
            ob.data.update()
        elif ob.type == 'EMPTY':
            x, y, z = ob.location
            ob.location = (x, -z, y)

def add_world_uvs():
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        me = ob.data
        if len(me.uv_layers) > 0 or len(me.polygons) == 0:
            continue
        uvl = me.uv_layers.new(name='UVMap')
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

def cb(p):
    return (p[0], -p[2], p[1])

def cbv(v):
    return (v[0], -v[2], v[1])

def add_camera(spec):
    cam_data = bpy.data.cameras.new('Camera_' + spec['id'])
    fov = math.radians(spec['fov'])
    cam_data.sensor_fit = 'VERTICAL'
    cam_data.sensor_height = 36.0
    cam_data.sensor_width = 36.0
    cam_data.lens = 18.0 / math.tan(fov / 2.0)
    cam_data.clip_start = 0.12
    cam_data.clip_end = 1600.0
    ob = bpy.data.objects.new('Camera_' + spec['id'], cam_data)
    scene.collection.objects.link(ob)
    p = cb(spec['position']); t = cb(spec['target'])
    ob.location = p
    direction = Vector(t) - Vector(p)
    ob.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return ob

def setup_scene(cameras, sun=(0.42, -0.78, -0.55), sun_energy=4.6, fill=1.15, exposure=0.2):
    world = bpy.data.worlds.new('World_BatchLowerB')
    world.use_nodes = True
    wnt = world.node_tree
    for n in list(wnt.nodes):
        wnt.nodes.remove(n)
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wtc = wnt.nodes.new('ShaderNodeTexCoord')
    wsep = wnt.nodes.new('ShaderNodeSeparateXYZ')
    wmr = wnt.nodes.new('ShaderNodeMapRange')
    wmr.inputs['From Min'].default_value = -0.05
    wmr.inputs['From Max'].default_value = 0.72
    wramp = wnt.nodes.new('ShaderNodeValToRGB')
    wramp.color_ramp.elements[0].position = 0.0
    wramp.color_ramp.elements[0].color = (0.82, 0.67, 0.50, 1.0)
    wramp.color_ramp.elements[1].position = 1.0
    wramp.color_ramp.elements[1].color = (0.16, 0.32, 0.62, 1.0)
    we = wramp.color_ramp.elements.new(0.30)
    we.color = (0.62, 0.70, 0.82, 1.0)
    wnt.links.new(wtc.outputs['Generated'], wsep.inputs[0])
    wnt.links.new(wsep.outputs['Z'], wmr.inputs['Value'])
    wnt.links.new(wmr.outputs['Result'], wramp.inputs['Fac'])
    wnt.links.new(wramp.outputs['Color'], wbg.inputs['Color'])
    wbg.inputs['Strength'].default_value = 0.9
    wnt.links.new(wbg.outputs[0], wout.inputs[0])
    scene.world = world
    sd = bpy.data.lights.new('Sun_Key', 'SUN')
    sd.energy = sun_energy; sd.color = (1.0, 0.84, 0.65); sd.angle = math.radians(4.0)
    so = bpy.data.objects.new('Sun_Key', sd)
    scene.collection.objects.link(so)
    so.rotation_euler = Vector(cbv(sun)).to_track_quat('-Z', 'Y').to_euler()
    fd = bpy.data.lights.new('Sun_Fill', 'SUN')
    fd.energy = fill; fd.color = (0.62, 0.76, 1.0); fd.angle = math.radians(25.0)
    fo = bpy.data.objects.new('Sun_Fill', fd)
    scene.collection.objects.link(fo)
    fo.rotation_euler = Vector(cbv((-0.6, -0.35, 0.55))).to_track_quat('-Z', 'Y').to_euler()
    cams = [add_camera(s) for s in cameras]
    scene.camera = cams[0]
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.view_settings.exposure = exposure
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 92

def write_meta(idname, cameras):
    xs = []; ys = []; zs = []
    tris = 0; nverts = 0; nmesh = 0
    for ob in scene.objects:
        if ob.type == 'MESH':
            nmesh += 1
            me = ob.data
            nverts += len(me.vertices)
            for v in me.vertices:
                xs.append(v.co.x); ys.append(v.co.z); zs.append(-v.co.y)
            for p in me.polygons:
                tris += max(0, len(p.vertices) - 2)
    meta = {
        'id': idname,
        'bbox': {'min': [round(min(xs), 3), round(min(ys), 3), round(min(zs), 3)],
                 'max': [round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)]},
        'dimensionsM': {'x': round(max(xs) - min(xs), 2), 'y': round(max(ys) - min(ys), 2), 'z': round(max(zs) - min(zs), 2)},
        'triangles': tris, 'vertices': nverts, 'meshObjects': nmesh,
        'objects': len(scene.objects), 'materials': len(bpy.data.materials), 'cameras': cameras,
    }
    outdir = os.path.join(BASE, idname)
    os.makedirs(outdir, exist_ok=True)
    with open(os.path.join(outdir, 'build_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print('META ' + json.dumps({'id': idname, 'tris': tris, 'verts': nverts, 'bbox': meta['bbox'], 'dims': meta['dimensionsM']}))
    return meta

def export_glb(idname):
    os.makedirs(LANDMARK_GLB, exist_ok=True)
    out = os.path.join(LANDMARK_GLB, idname + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_tangents=False,
                              export_materials='EXPORT', export_image_format='AUTO',
                              export_cameras=False, export_lights=False, export_animations=False,
                              export_extras=False, export_skins=False, export_morph=False,
                              export_attributes=False, export_unused_images=False,
                              export_unused_textures=False)
    print('EXPORTED', out, os.path.getsize(out), 'bytes')
    return out

def finish(idname, cameras, sun=(0.42, -0.78, -0.55), sun_energy=4.6, fill=1.15, exposure=0.2):
    to_blender_axes()
    add_world_uvs()
    setup_scene(cameras, sun=sun, sun_energy=sun_energy, fill=fill, exposure=exposure)
    meta = write_meta(idname, cameras)
    outdir = os.path.join(BASE, idname)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(outdir, 'scene.blend'))
    export_glb(idname)
    print('FINISHED', idname)
    return meta

