"""Taishan panorama diorama — procedural Blender build (Blender 5.2).

Reads the 512x512 DEM + 1536x1536 satellite image from inputs/, builds:
  * Terrain_DEM      300x300 vertex grid, 179,400 triangles, satellite UV
  * Terrain_Skirt    cut-block walls following the boundary, strata texture
  * Plinth_Upper / Plinth_Lower   two-tier dark stone display base
  * Gold_Trim        fine gilded inlays (top rim, ledge ring, waist band)
  * Route_Taishan    glowing gold tube along the 26 stop anchors + DEM
  * Route_Nodes      small gold beads at the 9 primary hotspot stops
  * world + 3 suns + 6 cameras for the EEVEE preview (not exported)
Also writes layout.json (glTF Y-up coordinates: X east, Y up, Z south, north = -Z).
"""
from __future__ import annotations

import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector

PROJECT = Path(os.environ.get("BA_PROJECT_DIR", str(Path(__file__).resolve().parent))).resolve()
INPUT = PROJECT / "inputs"
TEXDIR = PROJECT / "textures"

# ---------------------------------------------------------------------------
# Data & design constants
# ---------------------------------------------------------------------------
terrain = json.loads((INPUT / "terrain.json").read_text(encoding="utf-8"))
bbox = terrain["bbox"]
DEM_W = int(terrain["width"])
DEM_H = int(terrain["height"])
hm = np.fromfile(INPUT / "heightmap.bin", dtype="<u2").reshape(DEM_H, DEM_W).astype(np.float64)

GRID_N = 300
W = 28.0
D = W * (float(terrain["extentKm"]["northSouth"]) / float(terrain["extentKm"]["eastWest"]))  # 27.8779
ELEV_MIN = float(terrain["minElevation"])   # 118
ELEV_MAX = float(terrain["maxElevation"])   # 1521
BASE_Y = 0.15
TOP_Y = 9.95
K = (TOP_Y - BASE_Y) / (ELEV_MAX - ELEV_MIN)
EXAGGERATION = (TOP_Y - BASE_Y) * (float(terrain["extentKm"]["eastWest"]) * 1000.0 / W) / (ELEV_MAX - ELEV_MIN)

LON_MIN = float(bbox["lonMin"]); LON_MAX = float(bbox["lonMax"])
LAT_MIN = float(bbox["latMin"]); LAT_MAX = float(bbox["latMax"])
LON_SPAN = LON_MAX - LON_MIN
LAT_SPAN = LAT_MAX - LAT_MIN
LON_MID = (LON_MIN + LON_MAX) * 0.5
LAT_MID = (LAT_MIN + LAT_MAX) * 0.5

# Base design (scene units, Blender: +Z up, +Y north, +X east)
MARGIN_UPPER = 0.95
MARGIN_LOWER = 1.55
UPPER_HALF_X = W * 0.5 + MARGIN_UPPER          # 14.95
UPPER_HALF_Y = D * 0.5 + MARGIN_UPPER          # 14.8889
LOWER_HALF_X = W * 0.5 + MARGIN_LOWER          # 15.55
LOWER_HALF_Y = D * 0.5 + MARGIN_LOWER          # 15.4889
PLINTH_TOP_Z = -0.02
UPPER_BOTTOM_Z = -0.70
LOWER_BOTTOM_Z = -1.45
SKIRT_BOTTOM_Z = -0.12
SKIRT_MAX_Z = 6.0   # texture v = (z + 0.12) / 6.0

HOTSPOT_OFFSET = 0.42
ROUTE_RADIUS = 0.04
ROUTE_LIFT = 0.10
ROUTE_STEP = 0.08
PRIMARY_IDS = ["daimiao", "daizongfang", "hongmengong", "zhongtianmen", "shibapan",
               "nantianmen", "bixiaci", "yuhuangding", "riguanfeng"]

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexlin(hexstr, alpha=1.0):
    h = hexstr.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def set_socket(node, name, value):
    sock = node.inputs.get(name)
    if sock is None:
        raise KeyError("Socket not found: %s (have %s)" % (name, [s.name for s in node.inputs]))
    sock.default_value = value
    return sock


def new_material(name, hex_color, roughness=0.8, metallic=0.0, emission=None, emission_strength=0.0,
                 backface_cull=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = hexlin(hex_color)
    set_socket(bsdf, "Base Color", col)
    set_socket(bsdf, "Roughness", roughness)
    set_socket(bsdf, "Metallic", metallic)
    if emission is not None:
        set_socket(bsdf, "Emission Color", emission)
        set_socket(bsdf, "Emission Strength", emission_strength)
    mat.diffuse_color = col
    try:
        mat.use_backface_culling = backface_cull
    except Exception:
        pass
    return mat


def texture_material(name, image_path, roughness=0.9):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(image_path), check_existing=True)
    tex.extension = "EXTEND"
    tex.interpolation = "Linear"
    tex.location = (-420, 260)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    set_socket(bsdf, "Roughness", roughness)
    set_socket(bsdf, "Metallic", 0.0)
    mat.diffuse_color = (0.30, 0.34, 0.24, 1.0)
    try:
        mat.use_backface_culling = True
    except Exception:
        pass
    return mat


def new_collection(name):
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


def link_object(name, mesh, mat, coll):
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    if mat is not None:
        mesh.materials.append(mat)
    return obj


def set_uv(mesh, loop_uvs):
    layer = mesh.uv_layers.new(name="UVMap")
    flat = np.asarray(loop_uvs, dtype=np.float32).reshape(-1)
    if flat.size != len(mesh.loops) * 2:
        raise ValueError("UV loop count mismatch: %d vs %d" % (flat.size, len(mesh.loops) * 2))
    layer.data.foreach_set("uv", flat)
    mesh.update()


def assign_smooth(mesh, smooth=True, sharp_angle_deg=None):
    if smooth:
        try:
            mesh.shade_smooth()
        except Exception:
            for p in mesh.polygons:
                p.use_smooth = True
    if sharp_angle_deg is not None:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        limit = math.radians(sharp_angle_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                try:
                    e.smooth = e.calc_face_angle(0.0) < limit
                except ValueError:
                    e.smooth = True
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()


def recalc_normals_bmesh(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def lonlat_to_xz(lon, lat):
    x = (lon - LON_MID) / LON_SPAN * W
    z = (LAT_MID - lat) / LAT_SPAN * D   # glTF z: south positive, north negative
    return x, z


def blender_from_gltf(p):
    """glTF (x east, y up, z south) -> Blender (x east, y north, z up)."""
    return (float(p[0]), -float(p[2]), float(p[1]))


# ---------------------------------------------------------------------------
# 1. DEM sampling & terrain grid
# ---------------------------------------------------------------------------
u_lin = np.linspace(0.0, 1.0, GRID_N)
v_lin = np.linspace(0.0, 1.0, GRID_N)
UU, VV = np.meshgrid(u_lin, v_lin)   # row = v (north -> south), col = u (west -> east)

SMOOTH_SIGMA = 0.65
if SMOOTH_SIGMA > 0:
    _r = max(1, int(math.ceil(SMOOTH_SIGMA * 3)))
    _k = np.exp(-0.5 * (np.arange(-_r, _r + 1, dtype=float) / SMOOTH_SIGMA) ** 2)
    _k /= _k.sum()
    _p = np.pad(hm, _r, mode="edge")
    _tmp = sum(_k[i] * _p[:, i:i + hm.shape[1]] for i in range(len(_k)))
    hm = sum(_k[i] * _tmp[i:i + hm.shape[0], :] for i in range(len(_k)))
    print("DEM gaussian smoothed sigma=%.2f px; elev range now %.1f..%.1f" % (SMOOTH_SIGMA, hm.min(), hm.max()))

dx = np.clip(UU * DEM_W - 0.5, 0.0, DEM_W - 1.0)
dy = np.clip(VV * DEM_H - 0.5, 0.0, DEM_H - 1.0)
x0 = np.floor(dx).astype(np.int32); y0 = np.floor(dy).astype(np.int32)
x1 = np.minimum(x0 + 1, DEM_W - 1); y1 = np.minimum(y0 + 1, DEM_H - 1)
fx = dx - x0; fy = dy - y0
ELEV = ((1 - fx) * (1 - fy) * hm[y0, x0] + fx * (1 - fy) * hm[y0, x1]
        + (1 - fx) * fy * hm[y1, x0] + fx * fy * hm[y1, x1])
ZGRID = BASE_Y + (ELEV - ELEV_MIN) * K        # Blender / glTF Y (up)
XGRID = (UU - 0.5) * W
ZGL = (VV - 0.5) * D                          # glTF Z (south positive)


def mesh_height(x, z):
    """Height (glTF Y / Blender Z) of the terrain triangles at glTF (x, z)."""
    x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
    u = np.clip(x / W + 0.5, 0.0, 1.0)
    v = np.clip(z / D + 0.5, 0.0, 1.0)
    fi = np.clip(u * (GRID_N - 1), 0.0, GRID_N - 1 - 1e-9)
    fj = np.clip(v * (GRID_N - 1), 0.0, GRID_N - 1 - 1e-9)
    i = fi.astype(np.int32); j = fj.astype(np.int32)
    ax = fi - i; ay = fj - j
    ha = ZGRID[j, i]; hb = ZGRID[j, i + 1]; hd = ZGRID[j + 1, i]; hc = ZGRID[j + 1, i + 1]
    # triangles are (a,d,c) for ay>=ax and (a,c,b) for ax>ay
    return np.where(ay >= ax, ha + (hd - ha) * ay + (hc - hd) * ax,
                    ha + (hb - ha) * ax + (hc - hb) * ay)


print("DEM grid sampled: elev %.1f..%.1f -> z %.2f..%.2f (exag %.2fx)" % (
    ELEV.min(), ELEV.max(), ZGRID.min(), ZGRID.max(), EXAGGERATION))

# ---------------------------------------------------------------------------
# 2. Materials
# ---------------------------------------------------------------------------
mat_terrain = texture_material("Terrain_Satellite", INPUT / "satellite.jpg", roughness=0.92)
mat_skirt = texture_material("Skirt_Strata", TEXDIR / "skirt_strata.png", roughness=0.88)
mat_upper = new_material("Plinth_Stone_Warm", "#453e35", roughness=0.68, metallic=0.0)
mat_lower = new_material("Plinth_Basalt_Dark", "#202329", roughness=0.52, metallic=0.05)
mat_gold = new_material("Gold_Trim", "#d2a048", roughness=0.30, metallic=1.0,
                        emission=(0.62, 0.36, 0.10, 1.0), emission_strength=0.35)
mat_route = new_material("Gold_Route_Emissive", "#f6c15d", roughness=0.30, metallic=0.30,
                         emission=(1.0, 0.54, 0.14, 1.0), emission_strength=1.15)
mat_bead = new_material("Gold_Node", "#ffd37b", roughness=0.25, metallic=0.55,
                        emission=(1.0, 0.60, 0.20, 1.0), emission_strength=0.95)

# ---------------------------------------------------------------------------
# 3. Collections
# ---------------------------------------------------------------------------
col_terrain = new_collection("01_Terrain")
col_base = new_collection("02_Base")
col_route = new_collection("03_Route")
col_rig = new_collection("04_Lighting_Cameras")

# ---------------------------------------------------------------------------
# 4. Terrain mesh (explicit triangles, 179,400 tris)
# ---------------------------------------------------------------------------
verts = []
for j in range(GRID_N):
    y = (0.5 - v_lin[j]) * D
    for i in range(GRID_N):
        verts.append((float(XGRID[j, i]), float(y), float(ZGRID[j, i])))

faces = []
for j in range(GRID_N - 1):
    row = j * GRID_N
    row2 = row + GRID_N
    for i in range(GRID_N - 1):
        a = row + i
        b = a + 1
        d = row2 + i
        c = d + 1
        faces.append((a, d, c))
        faces.append((a, c, b))

terrain_mesh = bpy.data.meshes.new("Terrain_DEM")
terrain_mesh.from_pydata(verts, [], faces)
terrain_mesh.update()
terrain_mesh.validate(verbose=False)

# UV per vertex: u = lon west->east, v = lat south->north (Blender UV v=0 bottom)
uv_vertex = np.empty((GRID_N * GRID_N, 2), dtype=np.float32)
uv_vertex[:, 0] = np.tile(u_lin.astype(np.float32), GRID_N)
uv_vertex[:, 1] = np.repeat((1.0 - v_lin).astype(np.float32), GRID_N)
loop_vidx = np.empty(len(terrain_mesh.loops), dtype=np.int32)
terrain_mesh.loops.foreach_get("vertex_index", loop_vidx)
loop_uv = uv_vertex[loop_vidx]
set_uv(terrain_mesh, loop_uv)
assign_smooth(terrain_mesh, True)
terrain_obj = link_object("Terrain_DEM", terrain_mesh, mat_terrain, col_terrain)

# ---------------------------------------------------------------------------
# 5. Skirt (cut-block walls along the boundary)
# ---------------------------------------------------------------------------
boundary = []
for i in range(GRID_N):                                   # south edge W->E
    boundary.append((GRID_N - 1) * GRID_N + i)
for j in range(GRID_N - 2, -1, -1):                       # east edge S->N
    boundary.append(j * GRID_N + (GRID_N - 1))
for i in range(GRID_N - 2, -1, -1):                       # north edge E->W
    boundary.append(i)
for j in range(1, GRID_N - 1):                            # west edge N->S
    boundary.append(j * GRID_N)
boundary = np.asarray(boundary, dtype=np.int32)
L = len(boundary)
bx = XGRID.reshape(-1)[boundary]
by = ((0.5 - VV) * D).reshape(-1)[boundary]
bz = ZGRID.reshape(-1)[boundary]
arc = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(bx), np.diff(by)))])
seg_len = np.concatenate([np.hypot(np.diff(bx), np.diff(by)), [np.hypot(bx[0] - bx[-1], by[0] - by[-1])]])

s_verts = []
for k in range(L):
    s_verts.append((float(bx[k]), float(by[k]), float(bz[k])))
for k in range(L):
    s_verts.append((float(bx[k]), float(by[k]), float(SKIRT_BOTTOM_Z)))

s_faces = []
s_uvs = []
for k in range(L):
    k2 = (k + 1) % L
    t0 = k; b0 = L + k; b1 = L + k2; t1 = k2
    s_faces.append((t0, b0, b1, t1))
    u0 = arc[k] / 8.0
    u1 = (arc[k] + seg_len[k]) / 8.0
    v0 = (bz[k] - SKIRT_BOTTOM_Z) / SKIRT_MAX_Z
    v1 = (bz[k2] - SKIRT_BOTTOM_Z) / SKIRT_MAX_Z
    s_uvs.extend([(u0, v0), (u0, 0.0), (u1, 0.0), (u1, v1)])

skirt_mesh = bpy.data.meshes.new("Terrain_Skirt")
skirt_mesh.from_pydata(s_verts, [], s_faces)
skirt_mesh.update()
set_uv(skirt_mesh, s_uvs)
assign_smooth(skirt_mesh, False)
skirt_obj = link_object("Terrain_Skirt", skirt_mesh, mat_skirt, col_terrain)

# ---------------------------------------------------------------------------
# 6. Stone plinth (bevelled boxes) + gilded frames
# ---------------------------------------------------------------------------
def add_beveled_box(name, half_x, half_y, z0, z1, mat, coll, bevel=0.10, segments=3,
                    sharp_angle=38.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx = 2 * half_x; sy = 2 * half_y; sz = z1 - z0
    cz = (z0 + z1) * 0.5
    for v in bm.verts:
        v.co.x = v.co.x * sx
        v.co.y = v.co.y * sy
        v.co.z = v.co.z * sz + cz
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, offset_type="OFFSET",
                    segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for e in bm.edges:
        if len(e.link_faces) == 2:
            try:
                e.smooth = e.calc_face_angle(0.0) < math.radians(sharp_angle)
            except ValueError:
                e.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    me.update()
    try:
        me.shade_smooth()
    except Exception:
        for p in me.polygons:
            p.use_smooth = True
    return link_object(name, me, mat, coll)


def add_gold_frame(name, ax, ay, width, z0, z1, mat, coll, chamfer=0.0):
    """Closed axis-aligned rectangular band (rectangular cross-section)."""
    ox, oy = ax, ay
    ix, iy = ax - width, ay - width
    # 4 corners each: outer/inner x bottom/top -> 16 verts; square (miter) corners.
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    vs = []
    for z in (z0, z1):
        for rx, ry in corners:
            vs.append((rx * ox, ry * oy, z))
        for rx, ry in corners:
            vs.append((rx * ix, ry * iy, z))
    # indices: layer z0 -> outer 0..3, inner 4..7 ; layer z1 -> outer 8..11, inner 12..15
    f = []
    for k in range(4):
        k2 = (k + 1) % 4
        ob0, ob1 = k, k2
        ot0, ot1 = 8 + k, 8 + k2
        ib0, ib1 = 4 + k, 4 + k2
        it0, it1 = 12 + k, 12 + k2
        f.append((ot0, ot1, it1, it0))   # top ring
        f.append((ob0, ib0, ib1, ob1))   # bottom ring
        f.append((ob0, ob1, ot1, ot0))   # outer wall
        f.append((ib0, it0, it1, ib1))   # inner wall
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], f)
    me.update()
    recalc_normals_bmesh(me)
    return link_object(name, me, mat, coll)


# two-tier plinth
add_beveled_box("Plinth_Upper", UPPER_HALF_X, UPPER_HALF_Y, UPPER_BOTTOM_Z, PLINTH_TOP_Z,
                mat_upper, col_base, bevel=0.09, segments=3)
add_beveled_box("Plinth_Lower", LOWER_HALF_X, LOWER_HALF_Y, LOWER_BOTTOM_Z, UPPER_BOTTOM_Z,
                mat_lower, col_base, bevel=0.16, segments=4)

# fine gold inlays: top rim (on plinth deck), ledge ring (lower tier top), waist band
add_gold_frame("Gold_Top_Rim", UPPER_HALF_X - 0.25, UPPER_HALF_Y - 0.25, 0.055,
               PLINTH_TOP_Z - 0.005, PLINTH_TOP_Z + 0.05, mat_gold, col_base)
add_gold_frame("Gold_Ledge_Ring", LOWER_HALF_X - 0.38, LOWER_HALF_Y - 0.38, 0.052,
               UPPER_BOTTOM_Z - 0.005, UPPER_BOTTOM_Z + 0.035, mat_gold, col_base)
add_gold_frame("Gold_Waist_Band", UPPER_HALF_X + 0.012, UPPER_HALF_Y + 0.012, 0.04,
               UPPER_BOTTOM_Z + 0.035, UPPER_BOTTOM_Z + 0.105, mat_gold, col_base)

# ---------------------------------------------------------------------------
# 7. Stops, route curve, hotspot anchors
# ---------------------------------------------------------------------------
stops_src = None
if (INPUT / "stops.json").exists():
    raw = json.loads((INPUT / "stops.json").read_text(encoding="utf-8"))
    stops_src = raw.get("stops", raw) if isinstance(raw, dict) else raw
    print("using stops.json: %d stops" % len(stops_src))
if stops_src is None:
    rp = json.loads((INPUT / "route-profile.json").read_text(encoding="utf-8"))
    stops_src = rp["points"]
    print("using route-profile.json points (stops.json not yet present): %d" % len(stops_src))

stops = sorted(stops_src, key=lambda s: int(s.get("order", 0)))
assert len(stops) == 26, "expected 26 stops, got %d" % len(stops)
stop_xz = []
for s in stops:
    sx, sz = lonlat_to_xz(float(s["lon"]), float(s["lat"]))
    stop_xz.append((sx, sz))


def catmull_rom_centripetal(points, step=0.08, min_sub=3, alpha=0.5):
    """Centripetal Catmull-Rom through all points; returns dense 2D polyline."""
    P = [np.asarray(p, dtype=float) for p in points]
    ext = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-9) ** alpha
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-9) ** alpha
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-9) ** alpha
        n = max(min_sub, int(math.ceil(np.linalg.norm(p2 - p1) / step)))
        for k in range(n):
            t = t1 + (t2 - t1) * (k / n)
            A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
            B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
            C = (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2
            out.append(C)
    out.append(P[-1])
    return np.asarray(out)


path_xz = catmull_rom_centripetal(stop_xz, step=ROUTE_STEP)
path_y = mesh_height(path_xz[:, 0], path_xz[:, 1]) + ROUTE_LIFT
# light smoothing of the path height, never dipping below the raw surface + 0.075
pad = np.pad(path_y, (2, 2), mode="edge")
smooth_y = (pad[:-4] + pad[1:-3] + pad[2:-2] + pad[3:-1] + pad[4:]) / 5.0
raw_y = mesh_height(path_xz[:, 0], path_xz[:, 1])
path_y = np.maximum(smooth_y, raw_y + 0.09)
path_blender = np.stack([path_xz[:, 0], -path_xz[:, 1], path_y], axis=1)  # blender x, y, z
path_gltf = np.stack([path_xz[:, 0], path_y, path_xz[:, 1]], axis=1)


def add_tube(name, pts, radius, sides, mat, coll):
    pts = np.asarray(pts, dtype=float)
    M = len(pts)
    tang = np.gradient(pts, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    n = np.array([0.0, 0.0, 1.0])
    t0 = tang[0]
    n = n - np.dot(n, t0) * t0
    if np.linalg.norm(n) < 1e-6:
        n = np.array([1.0, 0.0, 0.0]) - t0[0] * t0
    n /= np.linalg.norm(n)
    ring = np.arange(sides) * (2 * math.pi / sides)
    c = np.cos(ring)[:, None]; s = np.sin(ring)[:, None]
    vv = np.empty((M, sides, 3), dtype=float)
    for i in range(M):
        t = tang[i]
        n = n - np.dot(n, t) * t
        nn = np.linalg.norm(n)
        if nn < 1e-8:
            n = np.array([1.0, 0.0, 0.0]) - t[0] * t
            nn = np.linalg.norm(n)
        n = n / nn
        b = np.cross(t, n); b /= np.linalg.norm(b)
        vv[i] = pts[i] + radius * (c * n + s * b)
    verts_list = [tuple(map(float, vv[i, k])) for i in range(M) for k in range(sides)]
    faces_list = []
    for i in range(M - 1):
        a0 = i * sides; a1 = (i + 1) * sides
        for k in range(sides):
            k2 = (k + 1) % sides
            faces_list.append((a0 + k, a0 + k2, a1 + k2, a1 + k))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts_list, [], faces_list)
    me.update()
    assign_smooth(me, True)
    return link_object(name, me, mat, coll)


tube_obj = add_tube("Route_Taishan", path_blender, ROUTE_RADIUS, 8, mat_route, col_route)

# hotspot anchors (glTF coordinates)
hotspots = []
anchor_by_id = {}
for s in stops:
    x, z = lonlat_to_xz(float(s["lon"]), float(s["lat"]))
    surf = float(mesh_height(x, z))
    y = surf + HOTSPOT_OFFSET
    h = {"id": s["id"], "x": round(float(x), 4), "y": round(float(y), 4), "z": round(float(z), 4)}
    hotspots.append(h)
    anchor_by_id[s["id"]] = h

# gold beads at the 9 primary hotspot stops (at route centre height)
bead_objs = []
for s in stops:
    if s["id"] not in PRIMARY_IDS:
        continue
    x, z = lonlat_to_xz(float(s["lon"]), float(s["lat"]))
    y = float(mesh_height(x, z)) + ROUTE_LIFT
    bm = bmesh.new()
    try:
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.09)
    except TypeError:
        bmesh.ops.create_icosphere(bm, subdivisions=2, diameter=0.18)
    for v in bm.verts:
        v.co.x += x; v.co.y += -z; v.co.z += y
    me = bpy.data.meshes.new("Route_Node_" + s["id"])
    bm.to_mesh(me); bm.free()
    me.update()
    assign_smooth(me, True)
    o = link_object("Route_Node_" + s["id"], me, mat_bead, col_route)
    bead_objs.append(o)

# ---------------------------------------------------------------------------
# 8. Camera presets (glTF coordinates; Y up, north = -Z)
# ---------------------------------------------------------------------------
def anchor(id_):
    return anchor_by_id[id_]


def layout_pt(x, y, z):
    return [round(float(x), 3), round(float(y), 3), round(float(z), 3)]


yh = anchor("yuhuangding")
nt = anchor("nantianmen")
sp = anchor("shibapan")
zt = anchor("zhongtianmen")
hmg = anchor("hongmengong")
dm = anchor("daimiao")

cam_specs = [
    {
        "id": "overview", "name": "全景总览",
        "position": layout_pt(5.9, 25.0, 45.0),
        "target": layout_pt(0.2, 4.0, 0.0),
    },
    {
        "id": "summit", "name": "玉皇顶",
        "position": layout_pt(2.0, 15.6, 11.8),
        "target": layout_pt(yh["x"], yh["y"] - 0.95, yh["z"]),
    },
    {
        "id": "nantianmen", "name": "南天门 · 十八盘",
        "position": layout_pt(1.9, 14.2, 10.0),
        "target": layout_pt(-1.52, 8.2, -1.25),
    },
    {
        "id": "zhongtianmen", "name": "中天门",
        "position": layout_pt(3.0, 14.6, 11.3),
        "target": layout_pt(zt["x"], zt["y"] - 0.35, zt["z"]),
    },
    {
        "id": "hongmen", "name": "红门 · 山麓",
        "position": layout_pt(6.0, 12.5, 13.0),
        "target": layout_pt(0.8, 2.3, 4.4),
    },
    {
        "id": "daimiao", "name": "岱庙 · 山城",
        "position": layout_pt(6.0, 14.0, 20.5),
        "target": layout_pt(1.09, 2.24, 5.29),
    },
]
for c in cam_specs:
    c["fov"] = 36

# ---------------------------------------------------------------------------
# 9. EEVEE world, sun lights, cameras
# ---------------------------------------------------------------------------
scene = bpy.context.scene
world = bpy.data.worlds.new("Taishan_Dusk_World")
world.use_nodes = True
scene.world = world
wnt = world.node_tree
for n in list(wnt.nodes):
    wnt.nodes.remove(n)
w_out = wnt.nodes.new("ShaderNodeOutputWorld")
w_bg = wnt.nodes.new("ShaderNodeBackground")
w_env = wnt.nodes.new("ShaderNodeTexEnvironment")
w_env.image = bpy.data.images.load(str(TEXDIR / "sky_taishan_dawn.png"), check_existing=True)
wnt.links.new(w_env.outputs["Color"], w_bg.inputs["Color"])
w_bg.inputs["Strength"].default_value = 1.05
wnt.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])


def add_sun(name, energy, color, travel_dir, angle_deg):
    data = bpy.data.lights.new(name, type="SUN")
    data.energy = energy
    data.color = color
    data.angle = math.radians(angle_deg)
    obj = bpy.data.objects.new(name, data)
    col_rig.objects.link(obj)
    obj.rotation_euler = Vector(travel_dir).normalized().to_track_quat("-Z", "Y").to_euler()
    return obj


add_sun("Light_Key", 4.9, (1.0, 0.88, 0.72), (0.62, 0.36, -0.70), 5.0)   # from WSW, warm
add_sun("Light_Fill", 1.7, (0.60, 0.74, 1.0), (-0.55, -0.62, -0.55), 25.0)   # from NE, cool
add_sun("Light_Rim", 2.0, (1.0, 0.63, 0.36), (-0.05, -0.90, -0.32), 10.0)   # from N, amber rim

# overview camera stored in scene.camera for convenience (not exported)
def add_camera(spec):
    cd = bpy.data.cameras.new("Cam_" + spec["id"])
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(spec.get("fov", 36))
    cd.clip_start = 0.05
    cd.clip_end = 400.0
    co = bpy.data.objects.new("Cam_" + spec["id"], cd)
    col_rig.objects.link(co)
    loc = Vector(blender_from_gltf(spec["position"]))
    tgt = Vector(blender_from_gltf(spec["target"]))
    co.location = loc
    co.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
    return co


cam_objs = {c["id"]: add_camera(c) for c in cam_specs}
scene.camera = cam_objs["overview"]

# render settings saved in the .blend (plugin render overrides them for QA)
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1600
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
try:
    scene.eevee.taa_render_samples = 64
    scene.eevee.use_shadows = True
    scene.eevee.use_raytracing = False
except Exception as exc:
    print("eevee settings warning:", exc)
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception as exc:
    print("view settings warning:", exc)
try:
    scene.view_settings.exposure = 0.0
except Exception:
    pass

# ---------------------------------------------------------------------------
# 10. Layout (public contract) + build summary
# ---------------------------------------------------------------------------
route_line = [[round(float(p[0]), 4), round(float(p[1]), 4), round(float(p[2]), 4)]
              for p in path_gltf[::3]]
route_line.append([round(float(path_gltf[-1, 0]), 4), round(float(path_gltf[-1, 1]), 4),
                   round(float(path_gltf[-1, 2]), 4)])

bpy.context.view_layer.update()
bb_pts = []
for _ob in scene.objects:
    if _ob.type == "MESH":
        for _c in _ob.bound_box:
            _p = _ob.matrix_world @ Vector(_c)
            bb_pts.append((_p.x, _p.z, -_p.y))   # Blender -> glTF (x, up, south)
actual_min = [round(min(float(p[i]) for p in bb_pts), 4) for i in range(3)]
actual_max = [round(max(float(p[i]) for p in bb_pts), 4) for i in range(3)]
ACTUAL_BBOX = {"min": actual_min, "max": actual_max}
TERRAIN_TOP = round(float(ZGRID.max()), 4)
TERRAIN_BOTTOM = round(float(ZGRID.min()), 4)

layout = {
    "id": "taishan-panorama",
    "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    "defaultPreset": "overview",
    "hotspots": hotspots,
    "cameraPresets": cam_specs,
    "routeLine": route_line,
    "bbox": ACTUAL_BBOX,
    "world": {
        "name": "taishan-panorama",
        "coordinateSystem": "glTF / three.js right-handed: +X east, +Y up, -Z north, +Z south",
        "units": "1 world unit = 846.43 m horizontal ground (23,700.14 m / 28.0 u); 1 unit vertical = 143.11 m",
        "footprint": {"widthX": W, "depthZ": round(D, 4), "x": [-W / 2, W / 2],
                      "z": [round(-D / 2, 4), round(D / 2, 4)]},
        "terrain": {
            "gridVertices": GRID_N,
            "triangles": 2 * (GRID_N - 1) * (GRID_N - 1),
            "elevationMinM": ELEV_MIN,
            "elevationMaxM": ELEV_MAX,
            "yBase": TERRAIN_BOTTOM,
            "yTop": TERRAIN_TOP,
            "metresPerUnitVertical": round((ELEV_MAX - ELEV_MIN) / (TOP_Y - BASE_Y), 2),
            "verticalExaggeration": round(EXAGGERATION, 3),
            "elevationToY": "y = 0.15 + (elevation_m - 118) * 9.8 / 1403",
            "demSmoothing": "gaussian sigma 0.65 DEM px (~30 m) before 300-grid resampling",
        },
        "lonLatToXZ": {
            "x": "(lon - %.9f) / %.8f * %.1f" % (LON_MID, LON_SPAN, W),
            "z": "(%.9f - lat) / %.8f * %.4f" % (LAT_MID, LAT_SPAN, D),
            "north": "-Z (so latMax is at z = %.4f; south at +%.4f)" % (-D / 2, D / 2),
        },
        "bbox": {
            "latMin": LAT_MIN, "latMax": LAT_MAX, "lonMin": LON_MIN, "lonMax": LON_MAX,
        },
        "hotspotHeightOffset": HOTSPOT_OFFSET,
        "route": {"tubeRadius": ROUTE_RADIUS, "liftAboveSurface": ROUTE_LIFT,
                  "method": "centripetal Catmull-Rom through the 26 stops; y = triangulated terrain height + 0.10"},
        "northNote": "North is -Z; the app default camera sits on +Z (south) and looks north. Overview camera is on +Z.",
        "datum": "SRTM / Mapzen terrain tiles; DEM max 1521 m vs official Yuhuangding 1532.7 m (-18.6 m).",
        "attribution": terrain.get("attribution", {}),
        "preview": "EEVEE only: 1024x512 equirect dawn sky + 3 suns + 6 cameras; not exported to GLB",
    },
}

(PROJECT / "layout.json").write_text(json.dumps(layout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# scene summary for the downstream report
try:
    import bmesh as _bm  # noqa
    deps = bpy.context.evaluated_depsgraph_get()
    tri = 0
    for ob in scene.objects:
        if ob.type == "MESH":
            me = ob.evaluated_get(deps).to_mesh()
            me.calc_loop_triangles()
            tri += len(me.loop_triangles)
            ob.evaluated_get(deps).to_mesh_clear()
except Exception as exc:
    tri = -1
    print("triangle summary warning:", exc)

summary = {
    "gridN": GRID_N,
    "terrainTriangles": 2 * (GRID_N - 1) * (GRID_N - 1),
    "totalTriangles": tri,
    "objects": [o.name for o in scene.objects],
    "routeSamples": int(len(path_blender)),
    "hotspotCount": len(hotspots),
    "cameraPresetCount": len(cam_specs),
    "exaggeration": round(EXAGGERATION, 4),
    "W": W, "D": round(D, 5),
    "heightRange": [float(ZGRID.min()), float(ZGRID.max())],
}
(PROJECT / "build-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("BUILD_DONE triangles=%s objects=%d routeSamples=%d" % (tri, len(scene.objects), len(path_blender)))

