"""红门御道 · 二十六站 — 泰山长卷沙盘.  Run via blender_anything_run build (Blender 5.2, bpy)."""
import bpy, bmesh, math, os, sys, random, time, json
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'scripts'))
import geo, route_design as rd, models
from geo import Acc, box, boxc, cyl, cone, sphere, rock, hip, gable, roof, bar, rod, arch_wall, quad, ribbon

T0 = time.time()
rng = random.Random(20261218)
NX, NZ = 150, 236

# =============================================================== materials
def s2l(hexv):
    h = hexv.lstrip('#'); out = []
    for i in (0, 2, 4):
        c = int(h[i:i+2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)

# name: (hex, metallic, roughness, emission, alpha)
MATDEF = {
    'ink':          ('#0c201e', 0.10, 0.42, 0.0, 1.0),
    'ink_light':    ('#173b36', 0.10, 0.40, 0.0, 1.0),
    'gold':         ('#dfb45c', 0.80, 0.28, 0.0, 1.0),
    'gold_deep':    ('#a97f32', 0.60, 0.40, 0.0, 1.0),
    'stone_light':  ('#c8bb9e', 0.00, 0.72, 0.0, 1.0),
    'stone_warm':   ('#b8a98a', 0.00, 0.74, 0.0, 1.0),
    'stone_mid':    ('#958b75', 0.00, 0.76, 0.0, 1.0),
    'stone_dark':   ('#5d5a4e', 0.00, 0.80, 0.0, 1.0),
    'brick_red':    ('#9e3a2b', 0.00, 0.72, 0.0, 1.0),
    'vermilion':    ('#c9462e', 0.00, 0.62, 0.0, 1.0),
    'roof_teal':    ('#33564c', 0.15, 0.42, 0.0, 1.0),
    'roof_grey':    ('#63675e', 0.05, 0.62, 0.0, 1.0),
    'roof_gold':    ('#c8943a', 0.60, 0.30, 0.0, 1.0),
    'wood':         ('#5f3d25', 0.00, 0.75, 0.0, 1.0),
    'wood_dark':    ('#3a271a', 0.00, 0.80, 0.0, 1.0),
    'pine_dark':    ('#143c30', 0.00, 0.85, 0.0, 1.0),
    'pine_mid':     ('#245a42', 0.00, 0.82, 0.0, 1.0),
    'pine_light':   ('#3e744e', 0.00, 0.80, 0.0, 1.0),
    'rock':         ('#7d7565', 0.00, 0.88, 0.0, 1.0),
    'rock_dark':    ('#4c4f45', 0.00, 0.90, 0.0, 1.0),
    'rock_light':   ('#a99d84', 0.00, 0.84, 0.0, 1.0),
    'cliff_warm':   ('#a68d63', 0.00, 0.82, 0.0, 1.0),
    'cliff_cut':    ('#253732', 0.00, 0.86, 0.0, 1.0),
    'water':        ('#39808b', 0.30, 0.12, 0.10, 1.0),
    'foam':         ('#d7e9e4', 0.00, 0.55, 0.12, 1.0),
    'lantern':      ('#e6432c', 0.00, 0.40, 1.9, 1.0),
    'flag_red':     ('#b83024', 0.00, 0.78, 0.0, 1.0),
    'flag_gold':    ('#d8ac56', 0.30, 0.52, 0.0, 1.0),
    'white':        ('#ded5bf', 0.00, 0.76, 0.0, 1.0),
    'bronze':       ('#7c653a', 0.55, 0.45, 0.0, 1.0),
    'metal_dark':   ('#39423f', 0.65, 0.38, 0.0, 1.0),
    'seal_red':     ('#e0442c', 0.00, 0.55, 0.55, 1.0),
    'cloud':        ('#e7eee9', 0.00, 0.95, 0.15, 0.42),
    'terrain':      ('#ffffff', 0.00, 0.88, 0.0, 1.0),
}
SMOOTH_MATS = {'pine_dark', 'pine_mid', 'pine_light', 'cloud', 'lantern', 'water', 'foam', 'terrain'}


def make_material(name):
    hexv, metal, rough, emit, alpha = MATDEF[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    col = s2l(hexv)
    if name == 'terrain':
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
        m.diffuse_color = (0.32, 0.40, 0.28, 1.0)
    else:
        bsdf.inputs['Base Color'].default_value = (*col, 1.0)
        m.diffuse_color = (*[v ** (1/2.2) for v in col], 1.0)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*col, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emit
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'DITHERED'
        except Exception: pass
        try: m.blend_method = 'BLEND'
        except Exception: pass
    try: m.use_backface_culling = False
    except Exception: pass
    return m


MATS = {name: make_material(name) for name in MATDEF}

A = Acc()

# =============================================================== terrain
XMIN, XMAX, ZMIN, ZMAX = rd.XMIN, rd.XMAX, rd.ZMIN, rd.ZMAX
xs = np.linspace(XMIN, XMAX, NX); zs = np.linspace(ZMIN, ZMAX, NZ)
X, Z = np.meshgrid(xs, zs, indexing='xy')
H, D, YP = rd.build_height(X, Z)

# --- 云步桥 ravine: carve a gorge across the path at stop 13
s13 = rd.PATH['stop_s'][13]
i13 = int(np.argmin(np.abs(rd.PATH['s'] - s13)))
tx13 = rd.PATH['x'][min(i13+2, len(rd.PATH['x'])-1)] - rd.PATH['x'][max(i13-2, 0)]
tz13 = rd.PATH['z'][min(i13+2, len(rd.PATH['z'])-1)] - rd.PATH['z'][max(i13-2, 0)]
L13 = math.hypot(tx13, tz13); tx13 /= L13; tz13 /= L13
cx13 = float(rd.PATH['x'][i13]); cz13 = float(rd.PATH['z'][i13]); cy13 = float(rd.PATH['y'][i13])
along13 = (X - cx13) * tx13 + (Z - cz13) * tz13
across13 = -(X - cx13) * tz13 + (Z - cz13) * tx13
rav = np.where(np.abs(along13) < 0.80, np.cos(np.pi * along13 / 1.60) ** 2, 0.0) * np.clip(1.0 - np.abs(across13) / 2.6, 0.0, 1.0) ** 1.1
H = H - 1.22 * rav

dx = xs[1] - xs[0]; dz = zs[1] - zs[0]

def h_at(x, z):
    fx = (x - XMIN) / dx; fz = (z - ZMIN) / dz
    i = int(np.clip(round(fx), 0, NX-1)); j = int(np.clip(round(fz), 0, NZ-1))
    return float(H[j, i])

# ---- terrain vertex colours
def _mixc(a, b, k): return a + (b - a) * k[..., None]
tcol = np.clip((H - 0.60) / 16.4, 0.0, 1.0)
gy, gx = np.gradient(H, dz, dx)
slope = np.hypot(gx, gy)
c_low = np.array(s2l('#1d4a3d'), dtype=np.float32)
c_mid = np.array(s2l('#2d5d41'), dtype=np.float32)
c_hi = np.array(s2l('#76714c'), dtype=np.float32)
c_peak = np.array(s2l('#b7aa8b'), dtype=np.float32)
c_rock = np.array(s2l('#978b70'), dtype=np.float32)
col = _mixc(c_low, c_mid, np.clip(tcol / 0.42, 0, 1))
col = _mixc(col, c_hi, np.clip((tcol - 0.42) / 0.36, 0, 1))
col = _mixc(col, c_peak, np.clip((tcol - 0.78) / 0.22, 0, 1) * 0.82)
rk = np.clip((slope - 1.05) / 1.25, 0, 1) * 0.82
col = _mixc(col, c_rock, rk)
# forest mottling
fn = rd.fbm(X, Z, 2.6, 3, 77)
col = col * (0.76 + 0.46 * fn)[..., None]
# slightly warm rim at the crest corridor (reads as the stone/trail shoulder)
warm = np.clip(1.0 - D / 1.5, 0, 1) * 0.16
col = _mixc(col, np.array(s2l('#9a8d70'), dtype=np.float32), warm)
col = np.clip(col, 0.0, 1.0)

# ---- terrain mesh (world coords)
tverts = np.stack([X.ravel(), H.ravel(), Z.ravel()], axis=1)
tfaces = []
for j in range(NZ - 1):
    for i in range(NX - 1):
        a_ = j * NX + i; b_ = a_ + 1; c_ = b_ + NX; d_ = a_ + NX
        tfaces.append((a_, d_, c_, b_))

def to_bl(v): return (float(v[0]), float(-v[2]), float(v[1]))

tmesh = bpy.data.meshes.new('terrain_mesh')
tmesh.from_pydata([to_bl(v) for v in tverts], [], tfaces)
tmesh.update()
tmesh.materials.append(MATS['terrain'])
try:
    tmesh.polygons.foreach_set('use_smooth', [True] * len(tmesh.polygons))
except Exception as e: print('smooth fail', e)
attr = tmesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
rgba = np.concatenate([col.reshape(-1, 3), np.ones((NX * NZ, 1), dtype=np.float32)], axis=1)
attr.data.foreach_set('color', rgba.ravel())
try: tmesh.color_attributes.active_color = attr
except Exception: pass
tobj = bpy.data.objects.new('Terrain_Longji', tmesh)
bpy.context.scene.collection.objects.link(tobj)
tobj['part'] = 'terrain'

# ---- terrain cut skirt + gold rim
def skirt_edge(top, flip=False):
    bot = [(p[0], -0.02, p[2]) for p in top]
    n = len(top)
    vs = list(top) + list(bot)
    fs = []
    for k in range(n - 1):
        a_, b_ = k, k + 1; c_, d_ = n + k + 1, n + k
        f = (a_, b_, c_, d_) if not flip else (a_, d_, c_, b_)
        fs.append(f); fs.append(tuple(reversed(f)))
    A.add('cliff_cut', vs, fs)

# south edge (z = ZMAX), north edge, west, east
skirt_edge([(float(xs[i]), float(H[NZ-1, i]), ZMAX) for i in range(NX)])
skirt_edge([(float(xs[i]), float(H[0, i]), ZMIN) for i in range(NX)], flip=True)
skirt_edge([(XMIN, float(H[j, 0]), float(zs[j])) for j in range(NZ)], flip=True)
skirt_edge([(XMAX, float(H[j, NX-1]), float(zs[j])) for j in range(NZ)])

# gold rim line around the terrain cut
def gold_rim(pts):
    for k in range(len(pts) - 1):
        (x0, y0, z0), (x1, y1, z1) = pts[k], pts[k+1]
        dm = 0.05
        quad(A, 'gold', [(x0, y0 + 0.005, z0), (x1, y1 + 0.005, z1), (x1, y1 + 0.045, z1), (x0, y0 + 0.045, z0)], double=True)
gold_rim([(float(xs[i]), float(H[NZ-1, i]), ZMAX + 0.004) for i in range(0, NX, 2)])
gold_rim([(float(xs[i]), float(H[0, i]), ZMIN - 0.004) for i in range(0, NX, 2)])
gold_rim([(XMIN - 0.004, float(H[j, 0]), float(zs[j])) for j in range(0, NZ, 2)])
gold_rim([(XMAX + 0.004, float(H[j, NX-1]), float(zs[j])) for j in range(0, NZ, 2)])

# =============================================================== plinth
PLX0, PLX1, PLZ0, PLZ1 = -14.10, 10.10, -21.60, 18.10
PL_TOP = 0.0

def rounded_rect(x0, x1, z0, z1, r=0.8, n=5):
    pts = []
    arcs = [((x1 - r, z1 - r), 0, 90), ((x0 + r, z1 - r), 90, 180), ((x0 + r, z0 + r), 180, 270), ((x1 - r, z0 + r), 270, 360)]
    for (cx_, cz_), a0, a1 in arcs:
        for k in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * k / n)
            pts.append((cx_ + r * math.cos(a), cz_ + r * math.sin(a)))
    return pts

def prism(a, mat, poly, y0, y1):
    n = len(poly); vs = [(x, y0, z) for x, z in poly] + [(x, y1, z) for x, z in poly]
    fs = []
    for k in range(n):
        k2 = (k + 1) % n
        fs.append((k, n + k, n + k2, k2))
    fs.append(tuple(range(n)))              # bottom (CCW in xz -> -y)
    fs.append(tuple(reversed(range(n, 2 * n))))   # top (reversed -> +y)
    a.add(mat, [(v[0], v[1], v[2]) for v in vs], fs)

pp = rounded_rect(PLX0, PLX1, PLZ0, PLZ1, 0.9, 6)
prism(A, 'ink', pp, -1.55, PL_TOP)
# top inlay plate
pp2 = rounded_rect(PLX0 + 0.22, PLX1 - 0.22, PLZ0 + 0.22, PLZ1 - 0.22, 0.72, 6)
prism(A, 'ink_light', pp2, PL_TOP - 0.02, PL_TOP + 0.035)
# gold frame line
for (inset, wd) in ((0.42, 0.045),):
    o = rounded_rect(PLX0 + inset, PLX1 - inset, PLZ0 + inset, PLZ1 - inset, 0.75, 6)
    i_ = rounded_rect(PLX0 + inset + wd, PLX1 - inset - wd, PLZ0 + inset + wd, PLZ1 - inset - wd, 0.75, 6)
    for k in range(len(o) - 1):
        quad(A, 'gold', [(o[k][0], PL_TOP + 0.04, o[k][1]), (i_[k][0], PL_TOP + 0.04, i_[k][1]), (i_[k+1][0], PL_TOP + 0.04, i_[k+1][1]), (o[k+1][0], PL_TOP + 0.04, o[k+1][1])], double=True)

# scroll rollers (south + north) with gold end caps
for zz in (PLZ1 + 0.55, PLZ0 - 0.55):
    rod(A, 'ink', (PLX0 + 0.55, -1.38, zz), (PLX1 - 0.55, -1.38, zz), 0.30, 12)
    for sx, xx in ((-1, PLX0 + 0.38), (1, PLX1 - 0.38)):
        rod(A, 'gold_deep', (xx - 0.26, -1.38, zz), (xx + 0.26, -1.38, zz), 0.36, 12)
        rod(A, 'gold', (xx - 0.06, -1.38, zz), (xx + 0.06, -1.38, zz), 0.41, 12)

# title on the south face of the plinth
models.add_text(A, 'gold', '红门御道 · 二十六站', -2.8, -0.56, PLZ1 + 0.012, 0.50, font='xing', res=2)
models.add_text(A, 'gold_deep', '泰山数字长卷沙盘  ·  数游泰山', 2.1, -0.96, PLZ1 + 0.012, 0.18, font='song', res=1)
box(A, 'seal_red', 4.85, -1.10, PLZ1 + 0.008, 0.44, 0.44, 0.035)
models.add_text(A, 'white', '泰', 4.85, -0.82, PLZ1 + 0.03, 0.19, font='kai', res=1)
models.add_text(A, 'white', '山', 4.85, -1.05, PLZ1 + 0.03, 0.19, font='kai', res=1)

# =============================================================== path / stairs
PS = rd.PATH['s']; PXS = rd.PATH['x']; PZS = rd.PATH['z']; PYS = rd.PATH['y']
SPATH = float(PS[-1])
STOP_S = rd.PATH['stop_s']
SY = {st['order']: rd.Y0 + (st['alt'] - 150.0) * rd.KY for st in rd.STOPS}

def path_at(s):
    s = min(max(float(s), 0.0), SPATH)
    i = int(np.searchsorted(PS, s, side='right') - 1)
    i = max(0, min(i, len(PS) - 2))
    t = (s - PS[i]) / max(1e-9, PS[i+1] - PS[i])
    x = float(PXS[i] + (PXS[i+1] - PXS[i]) * t); z = float(PZS[i] + (PZS[i+1] - PZS[i]) * t); y = float(PYS[i] + (PYS[i+1] - PYS[i]) * t)
    ax = float(PXS[min(i+2, len(PXS)-1)] - PXS[max(i-1, 0)]); az = float(PZS[min(i+2, len(PZS)-1)] - PZS[max(i-1, 0)])
    L = math.hypot(ax, az) or 1.0; tx, tz = ax / L, az / L
    return x, y, z, tx, tz, -tz, tx

# ---- stairs: one box per tread
DS = 0.088; STEP_W = 0.52
BR_S0, BR_S1 = s13 - 0.86, s13 + 0.86
nsteps = 0; s = 0.0
while s < SPATH - 1e-4:
    s2 = min(SPATH, s + DS)
    if not (s2 <= BR_S0 or s >= BR_S1):
        s = s2; continue
    xm, ym, zm, tx, tz, nx, nz = path_at((s + s2) * 0.5)
    ya = path_at(s)[1]; yb = path_at(s2)[1]
    rise = max(0.0, yb - ya); top = yb
    thick = max(0.30, rise + 0.16)
    mat = 'stone_light' if (nsteps * 7919 % 100) < 24 else 'stone_warm'
    box(A, mat, xm, top - thick, zm, DS * 1.14, thick, STEP_W, math.degrees(math.atan2(tz, tx)))
    nsteps += 1; s = s2
print('STAIRS', nsteps)

# ---- kerbs + side faces (broken at the bridge)
def kerb_run(s0, s1):
    if s1 - s0 < 0.1: return
    ss = np.arange(s0, s1, 0.22)
    for side in (1, -1):
        inner = []; outer = []; low = []
        for sv in ss:
            x, y, z, tx, tz, nx, nz = path_at(sv)
            inner.append((x + nx * side * 0.255, y + 0.045, z + nz * side * 0.255))
            outer.append((x + nx * side * 0.35, y + 0.045, z + nz * side * 0.35))
            low.append((x + nx * side * 0.35, y - 0.30, z + nz * side * 0.35))
        ribbon(A, 'stone_mid', inner, outer, double=True)
        ribbon(A, 'stone_dark', outer, low, double=True)
kerb_run(0.0, BR_S0 - 0.10)
kerb_run(BR_S1 + 0.10, SPATH)

# ---- railings (from stop 8 upward), skipping stop platforms and the bridge
NEAR_STOP_S = [STOP_S[o] for o in STOP_S]
def near_stop(sv, rad=0.95):
    return any(abs(sv - ss) < rad for ss in NEAR_STOP_S)
def build_rails(s0, s1):
    for side in (1, -1):
        prev = None; sv = s0
        while sv <= s1:
            if not near_stop(sv) and not (BR_S0 - 0.15 < sv < BR_S1 + 0.15):
                x, y, z, tx, tz, nx, nz = path_at(sv)
                lx = x + nx * side * 0.30; lz = z + nz * side * 0.30
                box(A, 'stone_light', lx, y + 0.01, lz, 0.052, 0.27, 0.052, math.degrees(math.atan2(tz, tx)))
                box(A, 'gold', lx, y + 0.28, lz, 0.065, 0.045, 0.065)
                if prev is not None:
                    bar(A, 'stone_light', (prev[0], prev[1] + 0.225, prev[2]), (lx, y + 0.235, lz), 0.05, 0.045)
                prev = (lx, y, lz)
            else:
                prev = None
            sv += 0.62
build_rails(STOP_S[8], SPATH)

# ---- way-side flags / pennants
flag_s = [4.0, 10.5, 16.8, 23.5, 30.0, 36.0, 42.0, 48.5, 55.0, 60.5, 65.5]
for i, sv in enumerate(flag_s):
    x, y, z, tx, tz, nx, nz = path_at(sv)
    side = 1 if i % 2 == 0 else -1
    fx = x + nx * side * 0.62; fz = z + nz * side * 0.62
    fy = min(y, h_at(fx, fz) + 0.06)
    models.flag(A, fx, fy, fz, 0.72, 'flag_red' if i % 3 else 'flag_gold')

# ---- 云步桥 bridge: deck, arch ribs, parapets
bd_y = cy13
ss_b = np.arange(BR_S0 + 0.03, BR_S1 - 0.02, 0.10)
bl = []; br = []; bl2 = []; br2 = []
for sv in ss_b:
    x, y, z, tx, tz, nx, nz = path_at(sv)
    bl.append((x + nx * 0.33, bd_y + 0.005, z + nz * 0.33)); br.append((x - nx * 0.33, bd_y + 0.005, z - nz * 0.33))
    bl2.append((x + nx * 0.33, bd_y - 0.16, z + nz * 0.33)); br2.append((x - nx * 0.33, bd_y - 0.16, z - nz * 0.33))
ribbon(A, 'stone_light', bl, br, double=True)
ribbon(A, 'stone_mid', bl, bl2, double=True)
ribbon(A, 'stone_mid', br, br2, double=True)
# arch ribs (two side arcs)
for side in (1, -1):
    pts = []
    for k in range(13):
        t = -1 + 2 * k / 12.0
        sv = s13 + t * 0.78
        x, y, z, tx, tz, nx, nz = path_at(sv)
        yy = bd_y - 0.16 - 0.50 * math.cos(math.pi * t * 0.5) ** 1.0
        pts.append((x + nx * side * 0.30, yy, z + nz * side * 0.30))
    for k in range(len(pts) - 1):
        p0 = pts[k]; p1 = pts[k+1]
        quad(A, 'stone_mid', [p0, p1, (p1[0], p1[1] - 0.11, p1[2]), (p0[0], p0[1] - 0.11, p0[2])], double=True)
# parapets
for side in (1, -1):
    top = []; mid = []
    for sv in ss_b[::2]:
        x, y, z, tx, tz, nx, nz = path_at(sv)
        top.append((x + nx * side * 0.33, bd_y + 0.32, z + nz * side * 0.33))
        mid.append((x + nx * side * 0.33, bd_y + 0.04, z + nz * side * 0.33))
    ribbon(A, 'stone_light', mid, top, double=True)
    for sv in (BR_S0 + 0.12, BR_S1 - 0.12):
        x, y, z, tx, tz, nx, nz = path_at(sv)
        box(A, 'stone_mid', x + nx * side * 0.33, bd_y + 0.0, z + nz * side * 0.33, 0.10, 0.40, 0.10)
        models.lantern(A, x + nx * side * 0.33, bd_y + 0.46, z + nz * side * 0.33, 0.05)
# waterfall from the ravine floor to the east flank
# direction: pick lateral side with lower terrain at 2.4 units
p_e = (cx13 + tx13 * 0 + (-tz13) * 2.3, cz13 + tx13 * 0 + tx13 * 2.3)
p_w = (cx13 + tz13 * 2.3, cz13 + tx13 * -2.3)
east = (cx13 - tz13 * 2.3, cz13 + tx13 * 2.3)
west = (cx13 + tz13 * 2.3, cz13 - tx13 * 2.3)
fdir = 1.0 if h_at(*east) < h_at(*west) else -1.0
nx_w = -tz13 * fdir; nz_w = tx13 * fdir
wf_pts = []
for k in range(9):
    t = k / 8.0
    dist = 0.72 + 1.35 * t
    wx = cx13 + nx_w * dist; wz = cz13 + nz_w * dist
    if k < 2: wy = bd_y - 0.86 - 0.05 * k
    else:
        wy = bd_y - 0.86 - 0.18 * (k - 2)
    wf_pts.append((wx, wy, wz))
wl = [(p[0] + tx13 * 0.19, p[1], p[2] + tz13 * 0.19) for p in wf_pts]
wr = [(p[0] - tx13 * 0.19, p[1], p[2] - tz13 * 0.19) for p in wf_pts]
ribbon(A, 'water', wl, wr, double=True)
for k in (3, 5, 7):
    p = wf_pts[k]
    quad(A, 'foam', [(p[0] + tx13*0.14, p[1] + 0.01, p[2] + tz13*0.14), (p[0] - tx13*0.14, p[1] + 0.01, p[2] - tz13*0.14), (p[0] - tx13*0.10, p[1] - 0.24, p[2] - tz13*0.10), (p[0] + tx13*0.10, p[1] - 0.24, p[2] + tz13*0.10)], double=True)
# pool at the ravine floor
pool = [(cx13 - tx13*0.55 - nx_w*0.8, bd_y - 0.95, cz13 - tz13*0.55 - nz_w*0.8), (cx13 + tx13*0.55 - nx_w*0.8, bd_y - 0.95, cz13 + tz13*0.55 - nz_w*0.8), (cx13 + tx13*0.55 - nx_w*1.9, bd_y - 0.95, cz13 + tz13*0.55 - nz_w*1.9), (cx13 - tx13*0.55 - nx_w*1.9, bd_y - 0.95, cz13 - tz13*0.55 - nz_w*1.9)]
quad(A, 'water', pool, double=True)

# =============================================================== platforms + stop models
PLAT = {
    'daimiao': (3.4, 2.5), 'daizongfang': (2.3, 1.15), 'guandimiao': (2.3, 1.75),
    'yitianmen': (2.4, 1.5), 'hongmengong': (2.6, 1.95), 'wanxianlou': (2.2, 1.6),
    'doumugong': (2.5, 1.85), 'jingshiyu': (2.4, 1.75), 'hutian': (2.2, 1.55),
    'huimaling': (1.9, 1.15), 'zhongtianmen': (3.1, 2.2), 'kuaihuosanli': (2.6, 1.6),
    'wudafusong': (2.4, 1.6), 'wangrensong': (2.1, 1.65), 'chaoyangdong': (2.1, 1.6),
    'duisongshan': (2.5, 1.8), 'shibapan': (2.0, 1.8), 'shengxianfang': (1.75, 1.15),
    'nantianmen': (2.9, 1.9), 'tianjie': (3.0, 1.8), 'bixiaci': (3.3, 2.55),
    'tangmoya': (2.5, 1.35), 'wuyueduzun': (1.95, 1.4), 'yuhuangding': (2.7, 2.05),
    'riguanfeng': (2.3, 1.65),
}

for st in rd.STOPS:
    cid = st['id']; cx = st['x']; cz = st['z']; y0 = SY[st['order']]
    if cid in PLAT:
        w, d = PLAT[cid]
        box(A, 'stone_dark', cx, y0 - 1.60, cz, w - 0.26, 1.38, d - 0.26)
        box(A, 'stone_mid', cx, y0 - 0.24, cz, w, 0.235, d)
        box(A, 'stone_light', cx, y0 - 0.02, cz, w - 0.14, 0.02, d - 0.14)
        # gold inlay corners
        for sx in (-1, 1):
            for sz in (-1, 1):
                box(A, 'gold_deep', cx + sx*(w/2 - 0.10), y0 - 0.035, cz + sz*(d/2 - 0.10), 0.10, 0.02, 0.10)
    if cid == 'yunbuqiao':
        # support pad for the bridge pavilion & stele on the ravine flank
        pxc = cx + 0.92; pzc = cz + 0.62
        hh = h_at(pxc, pzc)
        box(A, 'rock_dark', pxc - 0.06, hh - 0.35, pzc - 0.04, 1.15, max(0.25, y0 - 0.14 - hh + 0.35), 1.05)
        box(A, 'stone_mid', cx + 0.82, y0 - 0.16, cz + 0.60, 1.26, 0.16, 1.1)
        box(A, 'stone_light', cx + 0.82, y0 - 0.02, cz + 0.60, 1.12, 0.025, 0.96)
    models.MODELS[cid](A, cx, y0, cz)
print('models done', round(time.time() - T0, 1))

# =============================================================== forest / rocks / clouds
def in_platform(x, z, margin=0.2):
    for st in rd.STOPS:
        if st['id'] in PLAT:
            w, d = PLAT[st['id']]
            if abs(x - st['x']) < w/2 + margin and abs(z - st['z']) < d/2 + margin: return True
    if abs(x - cx13) < 1.1 and abs(z - cz13) < 1.1: return True
    return False

def scatter(count, margin, band=(1.0, 16.5), max_slope=2.2):
    out = []; tries = 0
    while len(out) < count and tries < count * 80:
        tries += 1
        x = XMIN + 2.0 + rng.random() * (XMAX - XMIN - 4.0)
        z = ZMIN + 1.0 + rng.random() * (ZMAX - ZMIN - 2.0)
        hh = h_at(x, z)
        if not (band[0] <= hh <= band[1]): continue
        if in_platform(x, z, margin): continue
        # distance to path (cheap: dense subsample)
        i = int(np.argmin((PXS[::4] - x) ** 2 + (PZS[::4] - z) ** 2))
        dd = math.hypot(PXS[::4][i] - x, PZS[::4][i] - z)
        if dd < 0.62: continue
        # density: favour groves around a few famous pine zones
        grove = 0.0
        for gx_, gz_, gr in ((-4.9, -12.5, 3.0), (-2.6, -10.0, 2.6), (-4.4, -10.8, 2.4), (1.3, -0.8, 2.4), (0.2, 1.2, 2.0), (-2.7, -17.5, 2.4)):
            grove = max(grove, math.exp(-((x-gx_)**2 + (z-gz_)**2) / (gr*gr)))
        dens = 0.30 + 0.70 * grove + 0.35 * float(rd.value_noise(np.array([x]), np.array([z]), 1.5, 9)[0])
        dens *= 0.65 + 0.35 * math.sin(min(1.0, hh / 15.0) * math.pi)
        if rng.random() > dens: continue
        out.append((x, z, hh))
    return out

trees = scatter(330, 0.16, (1.1, 15.8))
print('trees', len(trees))
for i, (tx_, tz_, th) in enumerate(trees):
    hh = 0.55 + 0.62 * rng.random() + (0.12 if th > 9 else 0.0)
    tcur = rng.randrange(3)
    style = 0 if (i % 5 in (0, 1, 3)) else 1
    models.mix_pine(A, tx_, th - 0.04, tz_, h=hh, seed=1000 + i, tone=tcur, style=style)

# scattered boulders
rocks = scatter(96, 0.22, (1.2, 16.0))
for i, (rx, rz, rh) in enumerate(rocks):
    s = 0.26 + 0.46 * rng.random()
    mat = ['rock', 'rock_dark', 'rock_light', 'rock'][i % 4]
    rock(A, mat, rx, rh - 0.10, rz, s * 1.3, s, s * 1.15, seed=2000 + i, seg=7, rings=4)

# stylised cloud bands around the upper flanks (kept clear of stop cameras' sight lines)
clusters = [(8.3, 4.6, 0.0, 0.9, 5), (8.6, -6.0, 0.0, 1.0, 4), (-12.3, 7.0, 0.0, 0.8, 4), (7.6, 10.5, 0.0, 0.9, 4), (-12.6, -8.0, 0.0, 0.8, 4)]
for ci, (ccx, ccz, _, spread, npuff) in enumerate(clusters):
    base_y = h_at(ccx, ccz) + 0.8
    for k in range(npuff):
        ox = (rng.random() - 0.5) * 2.4 * spread; oz = (rng.random() - 0.5) * 1.4 * spread
        oy = (rng.random() - 0.5) * 0.45
        rr = 0.42 + 0.36 * rng.random()
        sphere(A, 'cloud', ccx + ox, base_y + oy, ccz + oz, rr * 1.5, rr * 0.55, rr * 1.1, seg=8, rings=4, jitter=0.08, seed=3000 + ci*10 + k)

# =============================================================== build objects
coll = bpy.context.scene.collection
for mname, data in A.b.items():
    if not data['v']: continue
    verts_bl = [to_bl(v) for v in data['v']]
    mesh = bpy.data.meshes.new('mesh_' + mname)
    mesh.from_pydata(verts_bl, [], [tuple(f) for f in data['f']])
    mesh.validate(verbose=False)
    mesh.update()
    mesh.materials.append(MATS[mname])
    if mname in SMOOTH_MATS:
        try: mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons)); mesh.update()
        except Exception as e: print('smooth fail', mname, e)
    ob = bpy.data.objects.new('HM_' + mname, mesh)
    coll.objects.link(ob)
    ob['part'] = mname

# =============================================================== world + lights (EEVEE preview)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

w = bpy.data.worlds.new('HM_DuskWorld')
w.use_nodes = True
wnt = w.node_tree; wnt.nodes.clear()
wout = wnt.nodes.new('ShaderNodeOutputWorld')
wbg = wnt.nodes.new('ShaderNodeBackground')
wtc = wnt.nodes.new('ShaderNodeTexCoord')
wsep = wnt.nodes.new('ShaderNodeSeparateXYZ')
wramp = wnt.nodes.new('ShaderNodeValToRGB')
wramp.color_ramp.elements[0].position = 0.30; wramp.color_ramp.elements[0].color = (0.030, 0.065, 0.080, 1.0)
wramp.color_ramp.elements[1].position = 0.85; wramp.color_ramp.elements[1].color = (0.006, 0.012, 0.020, 1.0)
wnt.links.new(wtc.outputs['Generated'], wsep.inputs['Vector'])
wnt.links.new(wsep.outputs['Z'], wramp.inputs['Fac'])
wnt.links.new(wramp.outputs['Color'], wbg.inputs['Color'])
wbg.inputs['Strength'].default_value = 1.2
wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])
scene.world = w

def add_sun(name, energy, color, travel, angle_deg=2.0):
    ld = bpy.data.lights.new(name, 'SUN'); ld.energy = energy; ld.color = color
    try: ld.angle = math.radians(angle_deg)
    except Exception: pass
    ob = bpy.data.objects.new(name, ld); coll.objects.link(ob)
    # world (x east, y up, z south) -> Blender (x, -z, y)
    tbl = (travel[0], -travel[2], travel[1])
    ob.rotation_euler = Vector(tbl).to_track_quat('-Z', 'Y').to_euler()
    return ob

add_sun('HM_KeySun', 6.0, (1.0, 0.86, 0.68), (0.78, -1.05, -0.58), 2.2)
add_sun('HM_FillSun', 2.0, (0.60, 0.74, 0.95), (-0.75, -0.42, -0.55), 14.0)
add_sun('HM_RimSun', 2.6, (1.0, 0.80, 0.60), (0.20, -0.42, 1.0), 9.0)

try:
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e: print('view settings', e)
try:
    scene.eevee.taa_render_samples = 48
except Exception: pass

print('BUILD OK  tris=', A.tris() + (NX-1)*(NZ-1)*2, ' verts=', A.verts() + NX*NZ, ' secs=', round(time.time() - T0, 1))
bpy.context.view_layer.update()