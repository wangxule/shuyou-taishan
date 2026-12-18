# -*- coding: utf-8 -*-
"""Shared procedural mesh kit for the batch-mid-b landmark builds (Blender 5.2, bpy only).

World coords used by all builders: +X east, +Y up, +Z south, metres.
Blender coords: (x, -z, y)  ->  glTF export with export_yup=True gives world coords back.
"""
import bpy, math, random, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TEXDIR = os.path.join(HERE, "textures")

FONT_KAI = r"C:\Windows\Fonts\simkai.ttf"
FONT_SONG = r"C:\Windows\Fonts\simsun.ttc"
FONT_HEI = r"C:\Windows\Fonts\simhei.ttf"

UV_TILE = {}
UV_DEFAULT = 2.0
_FONT_CACHE = {}
MATS = {}
_TEX_CACHE = {}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(hx):
    hx = hx.lstrip("#")
    return tuple(srgb_to_lin(int(hx[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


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


def make_material(name, hexcol, metallic=0.0, rough=0.8, emission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = hex_lin(hexcol)
    bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if emission > 0:
        try:
            bsdf.inputs["Emission Color"].default_value = (*col, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission
        except Exception:
            pass
    m.diffuse_color = (*[min(1.0, c ** (1 / 2.2)) for c in col], 1.0)
    m.use_backface_culling = False
    MATS[name] = m
    return m


def apply_tex(mn, base, normal=None, nstr=1.0, metallic=None, rough=None):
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
    if metallic is not None:
        bs.inputs["Metallic"].default_value = metallic
    if rough is not None:
        bs.inputs["Roughness"].default_value = rough
    return m


def make_alpha_mat(name, pngfile, mode="MASK", cutoff=0.42, rough=0.82, emission=0.0):
    """Alpha-textured material (needle/leaf cards). MASK -> alphaMode MASK; BLEND -> alphaMode BLEND."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    im = _tex(pngfile)
    ti = nt.nodes.new("ShaderNodeTexImage")
    ti.image = im
    ti.interpolation = "Linear"
    nt.links.new(ti.outputs["Color"], bs.inputs["Base Color"])
    if mode == "MASK":
        rnd = nt.nodes.new("ShaderNodeMath")
        rnd.operation = "ROUND"
        nt.links.new(ti.outputs["Alpha"], rnd.inputs[0])
        nt.links.new(rnd.outputs[0], bs.inputs["Alpha"])
        try:
            m.surface_render_method = "DITHERED"
        except Exception:
            pass
        try:
            m.alpha_threshold = cutoff
        except Exception:
            pass
    else:
        nt.links.new(ti.outputs["Alpha"], bs.inputs["Alpha"])
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        try:
            m.blend_method = "BLEND"
        except Exception:
            pass
    bs.inputs["Roughness"].default_value = rough
    if emission > 0:
        try:
            bs.inputs["Emission Color"].default_value = (1.0, 1.0, 1.0, 1.0)
            bs.inputs["Emission Strength"].default_value = emission
        except Exception:
            pass
    MATS[name] = m
    return m


def make_terrain_mat(name="terrain", base="cliff_base.jpg", normal="cliff_normal.jpg", nstr=1.0):
    """baseColor * vertex colour (Col) + normal map -> glTF baseColorTexture + COLOR_0 + normalTexture."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    nt = m.node_tree
    bs = nt.nodes.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = 0.93
    ti = nt.nodes.new("ShaderNodeTexImage")
    ti.image = _tex(base)
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    mix = nt.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    nt.links.new(ti.outputs["Color"], mix.inputs[1])
    nt.links.new(vc.outputs["Color"], mix.inputs[2])
    nt.links.new(mix.outputs[0], bs.inputs["Base Color"])
    ni = nt.nodes.new("ShaderNodeTexImage")
    ni.image = _tex(normal, True)
    nmn = nt.nodes.new("ShaderNodeNormalMap")
    nmn.inputs["Strength"].default_value = float(nstr)
    nt.links.new(ni.outputs["Color"], nmn.inputs["Color"])
    nt.links.new(nmn.outputs["Normal"], bs.inputs["Normal"])
    MATS[name] = m
    return m


# ---------------------------------------------------------------------------
# Mesh builder
# ---------------------------------------------------------------------------
def add_box_uv(me, tiles=None, default=None):
    """Box-projected UVs in world-scale metres (Blender coords x east, y north, z up)."""
    tiles = UV_TILE if tiles is None else tiles
    if default is None:
        default = UV_DEFAULT
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uvl = me.uv_layers.new(name="UVMap")
    data = uvl.data
    mnames = [m.name if m else "" for m in me.materials]
    vs = me.vertices
    loops = me.loops
    for poly in me.polygons:
        mi = poly.material_index
        mn = mnames[mi] if mi < len(mnames) else ""
        tile = float(tiles.get(mn, default))
        n = poly.normal
        ax = 2
        if abs(n.x) > abs(n.y) and abs(n.x) >= abs(n.z):
            ax = 0
        elif abs(n.y) > abs(n.z) and abs(n.y) > abs(n.x):
            ax = 1
        off = (sum(ord(c) for c in mn) % 53) * 0.043
        for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
            co = vs[loops[li].vertex_index].co
            if ax == 2:
                u, v = co.x, co.y
            elif ax == 0:
                u, v = co.y, co.z
            else:
                u, v = co.x, co.z
            data[li].uv = (u / tile + off, v / tile + off * 0.7)


class MB:
    """Accumulate world-space geometry (x east, y up, z south) with per-face material names."""

    def __init__(self, name):
        self.name = name
        self.verts = []
        self.faces = []
        self.fmats = []
        self.fsmooth = []
        self.fcols = []
        self.fuv = []
        self.has_vcol = False

    def add(self, pts, mat, smooth=False, cols=None, uv=None):
        i0 = len(self.verts)
        self.verts.extend([(float(p[0]), float(p[1]), float(p[2])) for p in pts])
        self.faces.append(tuple(range(i0, i0 + len(pts))))
        self.fmats.append(mat)
        self.fsmooth.append(bool(smooth))
        self.fcols.append(cols)
        self.fuv.append(uv)
        if cols is not None:
            self.has_vcol = True
        return i0

    def quad(self, a, b, c, d, mat, smooth=False, cols=None, uv=None):
        return self.add((a, b, c, d), mat, smooth, cols, uv)

    def tri(self, a, b, c, mat, smooth=False, cols=None, uv=None):
        return self.add((a, b, c), mat, smooth, cols, uv)

    def merge(self, other):
        base = len(self.verts)
        self.verts.extend(other.verts)
        self.faces.extend(tuple(i + base for i in f) for f in other.faces)
        self.fmats.extend(other.fmats)
        self.fsmooth.extend(other.fsmooth)
        self.fcols.extend(other.fcols)
        self.fuv.extend(other.fuv)
        self.has_vcol = self.has_vcol or other.has_vcol

    def finalize(self, coll, mats=None):
        mats = mats or MATS
        names = []
        for mn in self.fmats:
            if mn not in names:
                names.append(mn)
        me = bpy.data.meshes.new(self.name)
        bv = [(p[0], -p[2], p[1]) for p in self.verts]
        me.from_pydata(bv, [], [list(f) for f in self.faces])
        for mn in names:
            me.materials.append(mats[mn])
        mi = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set("material_index", [mi[m] for m in self.fmats])
        me.polygons.foreach_set("use_smooth", self.fsmooth)
        me.update()
        add_box_uv(me)
        uvl = me.uv_layers.active
        if uvl is not None:
            for fi, uv in enumerate(self.fuv):
                if uv is None:
                    continue
                poly = me.polygons[fi]
                for k, v in enumerate(uv):
                    if poly.loop_start + k < len(uvl.data):
                        uvl.data[poly.loop_start + k].uv = (float(v[0]), float(v[1]))
        if self.has_vcol:
            attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
            flat = []
            for fi, f in enumerate(self.faces):
                cols = self.fcols[fi]
                if cols is None:
                    for _ in f:
                        flat.extend((1.0, 1.0, 1.0, 1.0))
                else:
                    for c in cols:
                        flat.extend((float(c[0]), float(c[1]), float(c[2]), 1.0))
            attr.data.foreach_set("color", flat)
            try:
                me.color_attributes.active_color_index = 0
                me.color_attributes.render_color_index = 0
            except Exception:
                pass
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        coll.objects.link(ob)
        return ob


# ---------------------------------------------------------------------------
# Primitive helpers
# ---------------------------------------------------------------------------
_BOX_FACES = [
    [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)],
    [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)],
    [(-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)],
    [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)],
    [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)],
    [(-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)],
]


def obox(mb, c, ux, uy, uz, hx, hy, hz, mat, smooth=False):
    def P(sx, sy, sz):
        return (c[0] + ux[0] * hx * sx + uy[0] * hy * sy + uz[0] * hz * sz,
                c[1] + ux[1] * hx * sx + uy[1] * hy * sy + uz[1] * hz * sz,
                c[2] + ux[2] * hx * sx + uy[2] * hy * sy + uz[2] * hz * sz)
    for face in _BOX_FACES:
        mb.add([P(*s) for s in face], mat, smooth)


def box(mb, x0, x1, y0, y1, z0, z1, mat, smooth=False):
    obox(mb, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (1, 0, 0), (0, 1, 0), (0, 0, 1),
         abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2, mat, smooth)


def quad_h(mb, a, b, c, d, mat, hint, smooth=False, cols=None, uv=None):
    """Quad with winding auto-oriented so its normal points along hint."""
    ax = b[0] - a[0]; ay = b[1] - a[1]; az = b[2] - a[2]
    bx = c[0] - a[0]; by = c[1] - a[1]; bz = c[2] - a[2]
    nx = ay * bz - az * by
    ny = az * bx - ax * bz
    nz = ax * by - ay * bx
    if nx * hint[0] + ny * hint[1] + nz * hint[2] < 0:
        a, b, c, d = d, c, b, a
        if cols is not None:
            cols = list(reversed(cols))
        if uv is not None:
            uv = list(reversed(uv))
    return mb.quad(a, b, c, d, mat, smooth, cols, uv)


def tri_h(mb, a, b, c, mat, hint, smooth=False, cols=None, uv=None):
    ax = b[0] - a[0]; ay = b[1] - a[1]; az = b[2] - a[2]
    bx = c[0] - a[0]; by = c[1] - a[1]; bz = c[2] - a[2]
    nx = ay * bz - az * by
    ny = az * bx - ax * bz
    nz = ax * by - ay * bx
    if nx * hint[0] + ny * hint[1] + nz * hint[2] < 0:
        b, c = c, b
        if cols is not None:
            cols = [cols[0], cols[2], cols[1]]
        if uv is not None:
            uv = [uv[0], uv[2], uv[1]]
    return mb.tri(a, b, c, mat, smooth, cols, uv)


def cyl(mb, cx, cz, y0, y1, r, mat, seg=12, rtop=None, caps=True, smooth=True):
    if rtop is None:
        rtop = r
    ring0 = []
    ring1 = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        ring0.append((cx + r * math.cos(a), y0, cz + r * math.sin(a)))
        ring1.append((cx + rtop * math.cos(a), y1, cz + rtop * math.sin(a)))
    for k in range(seg):
        k2 = (k + 1) % seg
        am = 2 * math.pi * (k + 0.5) / seg
        quad_h(mb, ring0[k], ring0[k2], ring1[k2], ring1[k], mat,
               (math.cos(am), 0.0, math.sin(am)), smooth=smooth)
    if caps:
        c0 = (cx, y0, cz); c1 = (cx, y1, cz)
        for k in range(seg):
            k2 = (k + 1) % seg
            tri_h(mb, c0, ring0[k], ring0[k2], mat, (0, -1, 0))
            tri_h(mb, c1, ring1[k], ring1[k2], mat, (0, 1, 0))
    return ring0, ring1


def tube(mb, pts, radii, mat, sides=8, smooth=True, caps=True):
    """Tapered tube along a polyline with parallel-transport frames."""
    pts = [tuple(float(c) for c in p) for p in pts]
    n = len(pts)
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * n
    tangents = []
    for i in range(n):
        if i == 0:
            t = (pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2])
        elif i == n - 1:
            t = (pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1], pts[-1][2] - pts[-2][2])
        else:
            t = (pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1], pts[i + 1][2] - pts[i - 1][2])
        L = math.sqrt(t[0] ** 2 + t[1] ** 2 + t[2] ** 2) or 1.0
        tangents.append((t[0] / L, t[1] / L, t[2] / L))
    # initial normal
    t0 = tangents[0]
    if abs(t0[1]) < 0.9:
        u = (t0[1] * 0 - t0[2] * 1, t0[2] * 0 - t0[0] * 0, t0[0] * 1 - t0[1] * 0)  # t x up? fallback simple
        # compute cross(t0, (0,1,0))
        u = (t0[2], 0.0, -t0[0])
    else:
        u = (1.0, 0.0, 0.0)
    lu = math.sqrt(sum(v * v for v in u)) or 1.0
    u = (u[0] / lu, u[1] / lu, u[2] / lu)
    rings = []
    for i in range(n):
        t = tangents[i]
        d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]
        u = (u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d)
        lu = math.sqrt(sum(v * v for v in u)) or 1.0
        u = (u[0] / lu, u[1] / lu, u[2] / lu)
        v = (t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0])
        r = radii[i] if i < len(radii) else radii[-1]
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            ca, sa = math.cos(a), math.sin(a)
            ring.append((pts[i][0] + r * (ca * u[0] + sa * v[0]),
                         pts[i][1] + r * (ca * u[1] + sa * v[1]),
                         pts[i][2] + r * (ca * u[2] + sa * v[2])))
        rings.append(ring)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            a = rings[i][k]; b = rings[i][k2]; c = rings[i + 1][k2]; d = rings[i + 1][k]
            hint = (a[0] - pts[i][0], a[1] - pts[i][1], a[2] - pts[i][2])
            quad_h(mb, a, b, c, d, mat, hint, smooth=smooth)
    if caps:
        c0 = pts[0]; c1 = pts[-1]
        for k in range(sides):
            k2 = (k + 1) % sides
            tri_h(mb, c0, rings[0][k], rings[0][k2], mat, (-tangents[0][0], -tangents[0][1], -tangents[0][2]), smooth=smooth)
            tri_h(mb, c1, rings[-1][k], rings[-1][k2], mat, (tangents[-1][0], tangents[-1][1], tangents[-1][2]), smooth=smooth)
    return rings


def blob(mb, c, rx, ry, rz, mat, seg=7, rings=3, jitter=0.06, rng=None, smooth=True):
    """Lumpy ellipsoid pad (shrub / moss)."""
    cx, cy, cz = c
    pts = []
    for j in range(rings):
        t = (j + 1) / (rings + 1)
        lat = math.pi * (t - 0.5)
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.31
            jr = 1.0 + (rng.uniform(-jitter, jitter) if rng else 0.0)
            row.append((cx + math.cos(a) * rx * rr * jr, cy + yy * ry * (1 + (rng.uniform(-jitter, jitter) if rng else 0)), cz + math.sin(a) * rz * rr * jr))
        pts.append(row)
    bot = (cx, cy - ry * 1.02, cz)
    top = (cx, cy + ry * 1.02, cz)
    for k in range(seg):
        tri_h(mb, bot, pts[0][k], pts[0][(k + 1) % seg], mat, (0, -1, 0), smooth=smooth)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            quad_h(mb, pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, (0, 1, 0), smooth=smooth)
    for k in range(seg):
        tri_h(mb, pts[-1][k], pts[-1][(k + 1) % seg], top, mat, (0, 1, 0), smooth=smooth)


def rock(mb, c, size, mat, rng, seg=7, rings=3, smooth=False, jitter=0.22, yaw=0.0):
    """Irregular boulder: jittered ellipsoid, flat shaded by default."""
    cx, cy, cz = c
    sx, sy, sz = size
    ca, sa = math.cos(yaw), math.sin(yaw)
    pts = []
    for j in range(rings):
        lat = math.pi * ((j + 0.5) / rings - 0.5)
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.4
            jr = 1.0 + rng.uniform(-jitter, jitter)
            xx = math.cos(a) * sx * rr * jr
            zz = math.sin(a) * sz * rr * jr
            row.append((cx + xx * ca + zz * sa, cy + yy * sy * (0.9 + 0.2 * rng.random()), cz - xx * sa + zz * ca))
        pts.append(row)
    bot = (cx + rng.uniform(-0.2, 0.2) * sx, cy - sy, cz + rng.uniform(-0.2, 0.2) * sz)
    top = (cx + rng.uniform(-0.2, 0.2) * sx, cy + sy, cz + rng.uniform(-0.2, 0.2) * sz)
    for k in range(seg):
        tri_h(mb, bot, pts[0][k], pts[0][(k + 1) % seg], mat, (0, -1, 0), smooth=smooth)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            quad_h(mb, pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, (0, 1, 0), smooth=smooth)
    for k in range(seg):
        tri_h(mb, pts[-1][k], pts[-1][(k + 1) % seg], top, mat, (0, 1, 0), smooth=smooth)


# ---------------------------------------------------------------------------
# Text
# ---------------------------------------------------------------------------
def add_text_mb(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                extrude=0.02, align="CENTER", spacing=1.0, line_spacing=1.0):
    """Text in the local XY plane, transformed by origin + x*ax + y*ay + z*az."""
    cu = bpy.data.curves.new("tmp_text", type="FONT")
    cu.body = text
    if font not in _FONT_CACHE:
        _FONT_CACHE[font] = bpy.data.fonts.load(font)
    cu.font = _FONT_CACHE[font]
    cu.size = size
    cu.resolution_u = 2
    cu.align_x = align
    cu.align_y = "CENTER"
    cu.extrude = extrude
    cu.space_character = spacing
    cu.space_line = line_spacing
    ob = bpy.data.objects.new("tmp_text_obj", cu)
    bpy.context.scene.collection.objects.link(ob)
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    bpy.context.scene.collection.objects.unlink(ob)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(cu)
    base = len(mb.verts)
    for v in me.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        mb.verts.append((origin[0] + ax[0] * x + ay[0] * y + az[0] * z,
                         origin[1] + ax[1] * x + ay[1] * y + az[1] * z,
                         origin[2] + ax[2] * x + ay[2] * y + az[2] * z))
    for p in me.polygons:
        mb.faces.append(tuple(base + i for i in p.vertices))
        mb.fmats.append(mat)
        mb.fsmooth.append(False)
        mb.fcols.append(None)
        mb.fuv.append(None)
    bpy.data.meshes.remove(me)
    return base


def add_text_column(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                    step=None, extrude=0.02, spacing=1.0):
    chars = [c for c in text if not c.isspace()]
    n = len(chars)
    if n == 0:
        return
    if step is None:
        step = size * 1.12
    total = step * (n - 1)
    for i, ch in enumerate(chars):
        oy = total / 2 - i * step
        add_text_mb(mb, ch, size,
                    (origin[0] + ay[0] * oy, origin[1] + ay[1] * oy, origin[2] + ay[2] * oy),
                    ax, ay, az, mat, font=font, extrude=extrude, align="CENTER", spacing=spacing)


# ---------------------------------------------------------------------------
# Foliage cards
# ---------------------------------------------------------------------------
class NeedleBuilder:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.uvs = []
        self.mats = []

    def quad(self, a, b, c, d, mat, uv=None):
        i = len(self.verts)
        self.verts.extend([a, b, c, d])
        self.faces.append((i, i + 1, i + 2, i + 3))
        self.uvs.extend(uv or [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        self.mats.append(mat)

    def finalize(self, coll, mats=None):
        mats = mats or MATS
        me = bpy.data.meshes.new("Foliage_Cards")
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
        ob = bpy.data.objects.new("Foliage_Cards", me)
        coll.objects.link(ob)
        return ob


def add_spray(nb, c, size, yaw, mat, tilt=0.15, aspect=0.42, uv=None):
    """Two crossed upright needle-spray cards centred on c (card height = size)."""
    hw = size * aspect * 0.5
    hh = size * 0.5
    ex, ez = math.cos(yaw), math.sin(yaw)
    for k in range(2):
        if k == 0:
            hx, hz = ex, ez
        else:
            hx, hz = -ez, ex
        a = (c[0] - hx * hw, c[1] - hh, c[2] - hz * hw)
        b = (c[0] + hx * hw, c[1] - hh, c[2] + hz * hw)
        cc = (c[0] + hx * hw + hx * tilt * size, c[1] + hh, c[2] + hz * hw + hz * tilt * size)
        d = (c[0] - hx * hw + hx * tilt * size, c[1] + hh, c[2] - hz * hw + hz * tilt * size)
        nb.quad(a, b, cc, d, mat, uv)


def add_flat_card(nb, c, size, yaw, mat, tilt=0.25, uv=None):
    """A near-horizontal leaf card (umbrella pad) centred on c."""
    ex, ez = math.cos(yaw), math.sin(yaw)
    fx, fz = -ez, ex
    hw = size * 0.5
    a = (c[0] - ex * hw - fx * hw, c[1] - tilt * hw, c[2] - ez * hw - fz * hw)
    b = (c[0] + ex * hw - fx * hw, c[1] - tilt * hw, c[2] + ez * hw - fz * hw)
    cc = (c[0] + ex * hw + fx * hw, c[1] + tilt * hw, c[2] + ez * hw + fz * hw)
    d = (c[0] - ex * hw + fx * hw, c[1] + tilt * hw, c[2] - ez * hw + fz * hw)
    nb.quad(a, b, cc, d, mat, uv)


def add_pad(nb, c, size, rng, mat="needles_dark", n=2, flat=True):
    """A foliage pad: n crossed upright sprays + optional horizontal umbrella card."""
    for _ in range(n):
        add_spray(nb, c, size, rng.uniform(0, math.pi), mat,
                  tilt=rng.uniform(-0.12, 0.22))
    if flat:
        add_flat_card(nb, (c[0], c[1] + size * 0.06, c[2]), size * rng.uniform(0.95, 1.25),
                      rng.uniform(0, math.pi), mat, tilt=rng.uniform(0.08, 0.42))


def add_simple_pine(mb, nb, x, y, z, h, rng, light=False, detail=1.0):
    """Background pine: tapered trunk, radiating branches, needle pads."""
    base = y - 0.35
    leanx = rng.uniform(-0.13, 0.13) * h
    leanz = rng.uniform(-0.13, 0.13) * h
    npts = 5
    tp = []
    for i in range(npts):
        t = i / (npts - 1)
        tp.append((x + leanx * t + rng.uniform(-0.04, 0.04), base + h * 0.96 * t, z + leanz * t + rng.uniform(-0.04, 0.04)))
    for i in range(npts - 1):
        r = (0.075 * h * (1.0 - 0.80 * i / (npts - 1))) + 0.035
        tube(mb, [tp[i], tp[i + 1]], [r, r * 0.8], "bark", sides=5, caps=False)
    top = tp[-1]
    lightm = "needles_light" if light else "needles_dark"
    for k in range(2):
        add_pad(nb, (top[0] + rng.uniform(-0.4, 0.4), top[1] - h * 0.12, top[2] + rng.uniform(-0.4, 0.4)),
                h * rng.uniform(0.36, 0.5), rng, lightm, n=2)
    nbranch = 7 if h > 5.0 else 5
    for k in range(nbranch):
        t = 0.26 + 0.66 * k / max(1, nbranch - 1)
        ang = k * 2.39996 + rng.uniform(-0.4, 0.4)
        L = h * (0.34 - 0.14 * t) * rng.uniform(0.8, 1.25) + 0.45 * detail
        bx0 = x + leanx * t; by0 = base + h * t; bz0 = z + leanz * t
        ex = bx0 + math.cos(ang) * L
        ez = bz0 + math.sin(ang) * L
        ey = by0 + L * rng.uniform(0.14, 0.4)
        mx = (bx0 + ex) * 0.5; my = (by0 + ey) * 0.5 + 0.12; mz = (bz0 + ez) * 0.5
        tube(mb, [(bx0, by0, bz0), (mx, my, mz), (ex, ey, ez)],
             [0.032 + 0.02 * h * (1 - t), 0.024 + 0.013 * h * (1 - t), 0.016 + 0.006 * h * (1 - t)],
             "bark", sides=4, caps=True)
        for sw in (-1, 1):
            tw_ang = ang + sw * rng.uniform(0.5, 0.9)
            tl = L * rng.uniform(0.35, 0.55)
            twx = mx + math.cos(tw_ang) * tl; twz = mz + math.sin(tw_ang) * tl; twy = my + tl * 0.28
            tube(mb, [(mx, my, mz), (twx, twy, twz)], [0.02, 0.012], "bark", sides=3, caps=False)
            sz = (1.5 + 1.1 * (1 - t)) * rng.uniform(0.85, 1.2)
            add_pad(nb, (twx, twy + sz * 0.2, twz), sz, rng,
                    "needles_light" if (light and rng.random() < 0.5) else ("needles_light" if rng.random() < 0.22 else "needles_dark"),
                    n=1 if rng.random() < 0.5 else 2)
        for tt in (0.55, 0.8, 1.0):
            px = bx0 + (ex - bx0) * tt; py = by0 + (ey - by0) * tt; pz = bz0 + (ez - bz0) * tt
            sz = (1.6 + 1.3 * (1 - t)) * rng.uniform(0.85, 1.25) * (0.85 if tt < 0.6 else 1.0)
            add_pad(nb, (px, py + sz * 0.18, pz), sz, rng,
                    "needles_light" if rng.random() < 0.22 else "needles_dark", n=1 if tt < 0.6 else 2)


def add_far_pine(mb, nb, x, y, z, h, rng, mat="needles_dark"):
    """Cheap distant pine: single trunk + 3 crossed needle cards."""
    base = y - 0.25
    top = (x + rng.uniform(-0.3, 0.3), base + h * 0.96, z + rng.uniform(-0.3, 0.3))
    tube(mb, [(x, base, z), top], [0.07 + 0.012 * h, 0.04], "bark", sides=4, caps=False)
    for k in range(3):
        add_pad(nb, (x + rng.uniform(-0.35, 0.35), base + h * rng.uniform(0.45, 0.72), z + rng.uniform(-0.35, 0.35)),
                h * rng.uniform(0.58, 0.8), rng, mat, n=2, flat=(k == 0))


def add_leaf_tree(mb, nb, x, y, z, h, rng, mat=None, spread=1.0):
    """Broadleaf tree: forked trunk + green leaf-spray cards."""
    mat = mat or rng.choice(("leaf_green", "leaf_green", "leaf_dark"))
    base = y - 0.25
    tx = x + rng.uniform(-0.35, 0.35); tz = z + rng.uniform(-0.35, 0.35)
    top = (tx, base + h * 0.62, tz)
    tube(mb, [(x, base, z), (x + (tx - x) * 0.5, base + h * 0.3, z + (tz - z) * 0.5), top],
         [0.10 * h / 5 + 0.05, 0.08 * h / 5 + 0.04, 0.05], "bark", sides=5, caps=False)
    n = 5
    for k in range(n):
        a = 2 * math.pi * k / n + rng.uniform(-0.35, 0.35)
        r = spread * h * rng.uniform(0.22, 0.4)
        cx = tx + math.cos(a) * r; cz = tz + math.sin(a) * r
        cy = base + h * rng.uniform(0.58, 0.95)
        tube(mb, [top, (tx + math.cos(a) * r * 0.55, base + h * 0.72, tz + math.sin(a) * r * 0.55), (cx, cy, cz)],
             [0.05, 0.035, 0.02], "bark", sides=3, caps=False)
        for q in range(2):
            px = cx + rng.uniform(-0.5, 0.5) * spread; pz = cz + rng.uniform(-0.5, 0.5) * spread
            py = cy + rng.uniform(-0.3, 0.5) * h * 0.12
            sz = h * rng.uniform(0.26, 0.44)
            add_spray(nb, (px, py, pz), sz, rng.uniform(0, math.pi), mat, tilt=rng.uniform(-0.2, 0.25))
            add_flat_card(nb, (px, py + sz * 0.15, pz), sz * 1.15, rng.uniform(0, math.pi), mat,
                          tilt=rng.uniform(0.1, 0.5))
    add_spray(nb, (tx, base + h * 0.92, tz), h * rng.uniform(0.3, 0.42), rng.uniform(0, math.pi), mat)
    add_flat_card(nb, (tx, base + h * 0.95, tz), h * rng.uniform(0.34, 0.48), rng.uniform(0, math.pi), mat, tilt=0.25)


def add_autumn_tree(mb, nb, x, y, z, h, rng):
    """Autumn broadleaf: golden/orange leaf cards (uses autumn_spray.png)."""
    add_leaf_tree(mb, nb, x, y, z, h, rng, mat="autumn_spray", spread=0.95)


# ---------------------------------------------------------------------------
# Misc helpers
# ---------------------------------------------------------------------------
def clean_scene():
    """Remove all objects/collections/materials left from a previous build in this process."""
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)
    for cu in list(bpy.data.curves):
        bpy.data.curves.remove(cu)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for im in list(bpy.data.images):
        try:
            bpy.data.images.remove(im)
        except Exception:
            pass
    _TEX_CACHE.clear()
    MATS.clear()
    _FONT_CACHE.clear()


def new_coll(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def vnoise(x, z, seed=0.0):
    """Cheap smooth value noise in [0,1]."""
    xi = math.floor(x); zi = math.floor(z)
    fx = x - xi; fz = z - zi
    def h(a, b):
        n = (a * 374761393 + b * 668265263 + int(seed * 1442695041)) & 0x7fffffff
        n = (n ^ (n >> 13)) * 1274126177 & 0x7fffffff
        return ((n ^ (n >> 16)) & 0xffff) / 65535.0
    u = fx * fx * (3 - 2 * fx); v = fz * fz * (3 - 2 * fz)
    return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v


def fbm(x, z, oct=4, seed=0.0, gain=0.5, lac=2.0):
    s = 0.0; a = 1.0; n = 0.0
    xx, zz = x, z
    for i in range(oct):
        s += a * vnoise(xx, zz, seed + i * 17.3)
        n += a
        a *= gain; xx *= lac; zz *= lac
    return s / n


def ridge(x, z, oct=4, seed=0.0):
    return 1.0 - abs(2.0 * fbm(x, z, oct, seed) - 1.0)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else 0.0
    return t * t * (3 - 2 * t)
