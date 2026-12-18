# -*- coding: utf-8 -*-
"""Small procedural mesh kit for the 十八盘 build (bpy only; no external deps)."""
import bpy, math, random
from mathutils import Vector

FONT_KAI = r"C:\Windows\Fonts\simkai.ttf"
FONT_SONG = r"C:\Windows\Fonts\simsun.ttc"
UV_TILE = {}
UV_DEFAULT = 2.0
_FONT_CACHE = {}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(hx):
    hx = hx.lstrip("#")
    return tuple(srgb_to_lin(int(hx[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def make_material(name, hexcol, metallic=0.0, rough=0.8, emission=0.0, vertex_color=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = hex_lin(hexcol)
    if vertex_color:
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
        m.diffuse_color = (0.5, 0.48, 0.4, 1.0)
    else:
        bsdf.inputs["Base Color"].default_value = (*col, 1.0)
        m.diffuse_color = (*[c ** (1 / 2.2) for c in col], 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if emission > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*col, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission
    m.use_backface_culling = False
    return m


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
        self.fcols = []   # None or list of (r,g,b) per vertex of that face
        self.has_vcol = False

    def add(self, pts, mat, smooth=False, cols=None):
        i0 = len(self.verts)
        self.verts.extend([(float(p[0]), float(p[1]), float(p[2])) for p in pts])
        self.faces.append(tuple(range(i0, i0 + len(pts))))
        self.fmats.append(mat)
        self.fsmooth.append(bool(smooth))
        self.fcols.append(cols)
        if cols is not None:
            self.has_vcol = True
        return i0

    def quad(self, a, b, c, d, mat, smooth=False, cols=None):
        return self.add((a, b, c, d), mat, smooth, cols)

    def tri(self, a, b, c, mat, smooth=False, cols=None):
        return self.add((a, b, c), mat, smooth, cols)

    def add_quad_face(self, face, mat, smooth=False):
        i0 = len(self.verts)
        self.verts.extend(face)
        self.faces.append(tuple(range(i0, i0 + len(face))))
        self.fmats.append(mat)
        self.fsmooth.append(bool(smooth))
        self.fcols.append(None)

    def merge(self, other):
        base = len(self.verts)
        self.verts.extend(other.verts)
        self.faces.extend(tuple(i + base for i in f) for f in other.faces)
        self.fmats.extend(other.fmats)
        self.fsmooth.extend(other.fsmooth)
        self.fcols.extend(other.fcols)
        self.has_vcol = self.has_vcol or other.has_vcol

    def finalize(self, collection, mats, loc=(0, 0, 0)):
        """mats: dict name->bpy material. Build Blender mesh; vertices converted to Blender Z-up coords."""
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
                        flat.extend((c[0], c[1], c[2], 1.0))
            attr.data.foreach_set("color", flat)
            try:
                me.color_attributes.active_color_index = 0
                me.color_attributes.render_color_index = 0
            except Exception:
                pass
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        ob.location = (loc[0], -loc[2], loc[1])
        collection.objects.link(ob)
        return ob


def obox(mb, c, ux, uy, uz, hx, hy, hz, mat, cols=None):
    """Oriented box. c centre, unit axes ux/uy/uz, half sizes hx/hy/hz."""
    def P(sx, sy, sz):
        return (c[0] + ux[0] * hx * sx + uy[0] * hy * sy + uz[0] * hz * sz,
                c[1] + ux[1] * hx * sx + uy[1] * hy * sy + uz[1] * hz * sz,
                c[2] + ux[2] * hx * sx + uy[2] * hy * sy + uz[2] * hz * sz)
    F = [
        [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)],
        [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)],
        [(-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)],
        [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)],
        [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)],
        [(-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)],
    ]
    for face in F:
        mb.add([P(*s) for s in face], mat, False, cols)


def bar(mb, p0, p1, r, mat, sides=4, up_hint=(0, 1, 0)):
    """Simple prism between two world points (rectangular/round-ish)."""
    ax = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    L = math.sqrt(sum(v * v for v in ax))
    if L < 1e-6:
        return
    ax = (ax[0] / L, ax[1] / L, ax[2] / L)
    uh = up_hint
    # side = ax x up_hint
    sx = ax[1] * uh[2] - ax[2] * uh[1]
    sy = ax[2] * uh[0] - ax[0] * uh[2]
    sz = ax[0] * uh[1] - ax[1] * uh[0]
    sl = math.sqrt(sx * sx + sy * sy + sz * sz)
    if sl < 1e-6:
        sx, sy, sz = 1, 0, 0; sl = 1
    sx, sy, sz = sx / sl, sy / sl, sz / sl
    uy = (sy * ax[2] - sz * ax[1], sz * ax[0] - sx * ax[2], sx * ax[1] - sy * ax[0])
    rings = []
    for p in (p0, p1):
        ring = []
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            ca, sa = math.cos(a), math.sin(a)
            ring.append((p[0] + (sx * ca + uy[0] * sa) * r,
                         p[1] + (sy * ca + uy[1] * sa) * r,
                         p[2] + (sz * ca + uy[2] * sa) * r))
        rings.append(ring)
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.quad(rings[0][k], rings[0][k2], rings[1][k2], rings[1][k], mat)
    mb.add(list(reversed(rings[0])), mat)
    mb.add(rings[1], mat)


def add_text_mb(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                extrude=0.015, align="CENTER", spacing=1.0, line_spacing=1.0,
                shear=0.0):
    """Create a text mesh in the local XY plane, transform into world using origin + x*ax + y*ay + z*az."""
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
    cu.shear = shear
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
    bpy.data.meshes.remove(me)
    return base


def add_text_column(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                    step=None, extrude=0.015, spacing=1.0):
    """Vertical column of characters, top-down, centred around origin."""
    chars = [c for c in text if not c.isspace()]
    n = len(chars)
    if step is None:
        step = size * 1.06
    total = step * (n - 1)
    for i, ch in enumerate(chars):
        oy = total / 2 - i * step
        add_text_mb(mb, ch, size, (origin[0] + ay[0] * oy, origin[1] + ay[1] * oy, origin[2] + ay[2] * oy),
                    ax, ay, az, mat, font=font, extrude=extrude, align="CENTER", spacing=spacing)


def blob(mb, c, rx, ry, rz, mat, seg=7, rings=3, jitter=0.06, rng=None, smooth=True):
    """Lumpy ellipsoid foliage pad."""
    cx, cy, cz = c
    pts = []
    for j in range(rings):
        t = (j + 1) / (rings + 1)  # 0..1 polar-ish
        lat = math.pi * (t - 0.5)  # -pi/2..pi/2
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.31
            jr = 1.0 + (rng.uniform(-jitter, jitter) if rng else 0.0)
            row.append((cx + math.cos(a) * rx * rr * jr, cy + yy * ry * (1 + (rng.uniform(-jitter, jitter) if rng else 0)), cz + math.sin(a) * rz * rr * jr))
        pts.append(row)
    bot = (cx, cy - ry * 1.02, cz)
    top = (cx, cy + ry * 1.02, cz)
    # cap bottom
    for k in range(seg):
        mb.tri(bot, pts[0][(k + 1) % seg], pts[0][k], mat, smooth)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            mb.quad(pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, smooth)
    for k in range(seg):
        mb.tri(pts[-1][k], pts[-1][(k + 1) % seg], top, mat, smooth)


def rock(mb, c, size, mat, rng, seg=6, rings=3):
    """Irregular boulder: jittered ellipsoid."""
    cx, cy, cz = c
    sx, sy, sz = size
    pts = []
    for j in range(rings):
        lat = math.pi * ((j + 0.5) / rings - 0.5)
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.4
            jr = rng.uniform(0.78, 1.18)
            row.append((cx + math.cos(a) * sx * rr * jr, cy + yy * sy * (0.9 + 0.2 * rng.random()), cz + math.sin(a) * sz * rr * jr))
        pts.append(row)
    bot = (cx + rng.uniform(-0.2, 0.2) * sx, cy - sy, cz + rng.uniform(-0.2, 0.2) * sz)
    top = (cx + rng.uniform(-0.2, 0.2) * sx, cy + sy, cz + rng.uniform(-0.2, 0.2) * sz)
    for k in range(seg):
        mb.tri(bot, pts[0][(k + 1) % seg], pts[0][k], mat, False)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            mb.quad(pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, False)
    for k in range(seg):
        mb.tri(pts[-1][k], pts[-1][(k + 1) % seg], top, mat, False)
