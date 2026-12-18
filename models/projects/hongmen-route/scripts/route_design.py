"""Shared design for the Hongmen route sandbox. Pure Python + numpy (no bpy)."""
import json, math, os
import numpy as np

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(PROJECT)))

# ---------------------------------------------------------------- stops
# x = (lon-117.115)*400, z = -(lat-36.224)*460  (south=+z, north=-z, east=+x)
STOPS = [
 dict(id='daimiao', order=1, name='岱庙', x=3.4, z=12.0, alt=154.0, px=4.20, pz=10.45),
 dict(id='daizongfang', order=2, name='岱宗坊', x=3.15, z=9.5, alt=164.0, px=3.15, pz=9.50),
 dict(id='guandimiao', order=3, name='关帝庙', x=2.75, z=7.0, alt=229.0, px=2.20, pz=7.95),
 dict(id='yitianmen', order=4, name='一天门·孔子登临处', x=1.00, z=5.70, alt=240.0, px=1.00, pz=5.70),
 dict(id='hongmengong', order=5, name='红门宫', x=3.55, z=5.50, alt=243.0, px=2.45, pz=6.15),
 dict(id='wanxianlou', order=6, name='万仙楼', x=1.60, z=3.60, alt=295.0, px=1.60, pz=3.60),
 dict(id='doumugong', order=7, name='斗母宫', x=0.20, z=1.30, alt=380.0, px=0.00, pz=2.20),
 dict(id='jingshiyu', order=8, name='经石峪', x=1.45, z=-0.70, alt=452.0, px=0.60, pz=-0.05),
 dict(id='hutian', order=9, name='壶天阁', x=-1.35, z=-3.45, alt=665.0, px=-1.35, pz=-3.45),
 dict(id='huimaling', order=10, name='回马岭', x=-3.30, z=-4.40, alt=669.0, px=-3.30, pz=-4.40),
 dict(id='zhongtianmen', order=11, name='中天门', x=-1.45, z=-6.05, alt=843.0, px=-1.45, pz=-6.05),
 dict(id='kuaihuosanli', order=12, name='快活三里', x=-2.70, z=-7.70, alt=840.0, px=-2.70, pz=-7.70),
 dict(id='yunbuqiao', order=13, name='云步桥', x=-4.20, z=-9.10, alt=892.0, px=-4.20, pz=-9.10),
 dict(id='wudafusong', order=14, name='五大夫松', x=-2.40, z=-10.00, alt=914.0, px=-2.40, pz=-10.00),
 dict(id='wangrensong', order=15, name='望人松', x=-4.40, z=-10.90, alt=920.0, px=-4.40, pz=-10.90),
 dict(id='chaoyangdong', order=16, name='朝阳洞', x=-2.85, z=-11.60, alt=1000.0, px=-2.85, pz=-11.60),
 dict(id='duisongshan', order=17, name='对松山', x=-5.00, z=-12.60, alt=1120.0, px=-5.00, pz=-12.60),
 dict(id='shibapan', order=18, name='十八盘', x=-6.60, z=-13.40, alt=1228.0, px=-6.60, pz=-13.40),
 dict(id='shengxianfang', order=19, name='升仙坊', x=-7.55, z=-15.00, alt=1341.0, px=-7.55, pz=-15.00),
 dict(id='nantianmen', order=20, name='南天门', x=-8.90, z=-16.60, alt=1416.0, px=-8.90, pz=-16.60),
 dict(id='tianjie', order=21, name='天街', x=-5.90, z=-17.50, alt=1449.0, px=-5.90, pz=-17.50),
 dict(id='bixiaci', order=22, name='碧霞祠', x=-2.85, z=-17.80, alt=1477.0, px=-2.85, pz=-16.35),
 dict(id='tangmoya', order=23, name='唐摩崖', x=-0.95, z=-16.00, alt=1490.0, px=-0.95, pz=-15.60),
 dict(id='wuyueduzun', order=24, name='五岳独尊', x=-2.95, z=-15.05, alt=1511.0, px=-2.95, pz=-15.05),
 dict(id='yuhuangding', order=25, name='玉皇顶', x=-5.20, z=-14.70, alt=1532.7, px=-5.20, pz=-13.80),
 dict(id='riguanfeng', order=26, name='日观峰·拱北石', x=-1.00, z=-13.70, alt=1532.0, px=-1.00, pz=-13.70),
]

# extra control waypoints between stops: (after_stop_order, x, z)
WAYPOINTS = [
    (0, 5.60, 15.00), (0, 5.92, 13.55), (0, 5.65, 12.40), (0, 5.20, 11.30),
    (8, -0.20, -1.30), (8, -1.15, -1.70), (8, -0.85, -2.72),
    (10, -3.70, -5.05), (10, -2.78, -4.92), (10, -2.35, -5.50),
    (17, -5.84, -12.30), (17, -5.42, -13.02),
    (18, -5.93, -14.02), (18, -6.92, -14.30), (18, -6.55, -14.92),
    (19, -8.15, -15.86), (19, -7.42, -16.20),
    (25, -3.95, -13.22), (25, -2.55, -13.18),
]

# ---------------------------------------------------------------- world mapping
LON0, LAT0, XS, ZS = 117.115, 36.224, 400.0, 460.0
Y0, KY = 0.80, 0.0120
XMIN, XMAX = -13.5, 9.5
ZMIN, ZMAX = -23.0, 17.0

# ---------------------------------------------------------------- path
def catmull_rom_2d(P, n=18):
    P = np.asarray(P, dtype=float)
    out = []
    for i in range(len(P) - 1):
        p0 = P[max(i - 1, 0)]; p1 = P[i]; p2 = P[i + 1]; p3 = P[min(i + 2, len(P) - 1)]
        t = np.linspace(0, 1, n, endpoint=False)
        t2 = t * t; t3 = t2 * t
        a = -0.5 * t3 + t2 - 0.5 * t; b = 1.5 * t3 - 2.5 * t2 + 1.0
        c = -1.5 * t3 + 2.0 * t2 + 0.5 * t; d = 0.5 * t3 - 0.5 * t2
        out.append(a[:, None] * p0 + b[:, None] * p1 + c[:, None] * p2 + d[:, None] * p3)
    out.append(P[-1][None, :])
    return np.vstack(out)

def build_path():
    ctrl = []
    stop_s_ctrl = {}
    for st in STOPS:
        order = st['order']
        for (after, wx, wz) in WAYPOINTS:
            if after == order - 1:
                ctrl.append((wx, wz))
        ctrl.append((st['px'], st['pz']))
        stop_s_ctrl[order] = len(ctrl) - 1
    for (after, wx, wz) in WAYPOINTS:
        if after == 26:
            ctrl.append((wx, wz))
    dense = catmull_rom_2d(ctrl, 20)
    seg = np.linalg.norm(np.diff(dense, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    # stop positions along dense array: ctrl index maps to dense index = idx*20 (first), last special
    stop_s = {}
    for o, ci in stop_s_ctrl.items():
        di = ci * 20
        if di >= len(dense): di = len(dense) - 1
        stop_s[o] = float(s[di])
    # y from stop altitudes with smooth interpolation in s
    alts = {st['order']: st['alt'] for st in STOPS}
    orders = sorted(alts)
    ss = np.array([stop_s[o] for o in orders]); yy = np.array([alts[o] for o in orders])
    ys = np.interp(s, ss, yy)
    # ease each segment (smoothstep) so stops feel like landings
    y_ease = ys.copy()
    for i in range(len(orders) - 1):
        a = ss[i]; b = ss[i + 1]
        m = (s >= a) & (s <= b)
        if b - a < 1e-6: continue
        u = (s[m] - a) / (b - a)
        e = u * u * (3 - 2 * u)
        y_ease[m] = yy[i] + (yy[i + 1] - yy[i]) * e
    ys = 0.5 * ys + 0.5 * y_ease
    # smooth 1-2-1 for small jitter
    for _ in range(2):
        ys[1:-1] = 0.25 * ys[:-2] + 0.5 * ys[1:-1] + 0.25 * ys[2:]
    # metres above sea level -> world height (same vertical mapping as the terrain)
    yw = Y0 + (ys - 150.0) * KY
    return dict(x=dense[:, 0], z=dense[:, 1], s=s, y=yw, stop_s=stop_s)

PATH = build_path()

# ---------------------------------------------------------------- terrain
def _load_dem():
    meta = json.load(open(os.path.join(ROOT, 'data', 'terrain', 'meta.json'), encoding='utf-8'))
    hm = np.fromfile(os.path.join(ROOT, 'data', 'terrain', 'heightmap.bin'), dtype='<u2').reshape(meta['height'], meta['width']).astype(np.float32)
    return hm, meta['bbox']

def sample_dem(hm, bbox, lat, lon):
    w = hm.shape[1]; h = hm.shape[0]
    u = (lon - bbox['lonMin']) / (bbox['lonMax'] - bbox['lonMin'])
    v = (bbox['latMax'] - lat) / (bbox['latMax'] - bbox['latMin'])
    x = np.clip(u * w - 0.5, 0, w - 1); y = np.clip(v * h - 0.5, 0, h - 1)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int)
    x1 = np.minimum(x0 + 1, w - 1); y1 = np.minimum(y0 + 1, h - 1)
    fx = x - x0; fy = y - y0
    return ((1 - fx) * (1 - fy) * hm[y0, x0] + fx * (1 - fy) * hm[y0, x1] + (1 - fx) * fy * hm[y1, x0] + fx * fy * hm[y1, x1])

def _hash2(ix, iz, seed=0):
    n = np.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453
    return n - np.floor(n)

def value_noise(x, z, scale=1.0, seed=0):
    fx = x / scale; fz = z / scale
    ix = np.floor(fx).astype(int); iz = np.floor(fz).astype(int)
    tx = fx - ix; tz = fz - iz
    tx = tx * tx * (3 - 2 * tx); tz = tz * tz * (3 - 2 * tz)
    a = _hash2(ix, iz, seed); b = _hash2(ix + 1, iz, seed); c = _hash2(ix, iz + 1, seed); d = _hash2(ix + 1, iz + 1, seed)
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz

def fbm(x, z, scale=3.0, octaves=4, seed=0, ridged=False):
    v = 0.0; amp = 0.5; tot = 0.0; sc = scale
    for o in range(octaves):
        n = value_noise(x, z, sc, seed + o * 13)
        if ridged: n = 1 - np.abs(2 * n - 1)
        v = v + amp * n; tot += amp; amp *= 0.5; sc *= 0.5
    return v / tot

def nearest_path(x, z, px, pz, py):
    # x,z arrays any shape; returns d, ypath, s_idx
    sh = x.shape; xf = x.ravel(); zf = z.ravel()
    d2 = (xf[:, None] - px[None, :]) ** 2 + (zf[:, None] - pz[None, :]) ** 2
    i = np.argmin(d2, axis=1)
    return np.sqrt(d2[np.arange(len(xf)), i]).reshape(sh), py[i].reshape(sh), i.reshape(sh)

def build_height(x, z, hm=None, bbox=None):
    if hm is None: hm, bbox = _load_dem()
    lat = LAT0 - z / ZS; lon = LON0 + x / XS
    elev = sample_dem(hm, bbox, lat, lon)
    hdem = Y0 + (elev - 150.0) * KY
    d, ypath, idx = nearest_path(x, z, PATH['x'][::2], PATH['z'][::2], PATH['y'][::2])
    # warp the real DEM so that it meets the route at its official altitude
    w = np.exp(-(d / 4.0) ** 2)
    hdem_w = hdem + (ypath - hdem) * w
    # --- dragon-spine: a crest that follows the imperial walkway and falls away on both flanks
    dwarp = 0.78 + 0.50 * fbm(x, z, 2.6, 3, 41)
    dw = d * dwarp
    fall = 0.10 + 0.58 * dw ** 1.30 + 0.40 * np.maximum(dw - 2.0, 0.0) ** 1.5
    h_ridge = ypath - fall
    # carry a fraction of the real DEM residual so local knolls / hollows still read
    resid = np.clip(hdem_w - ypath, -2.4, 2.4) * 0.42 * np.clip((d - 0.6) / 1.4, 0, 1)
    h = h_ridge + resid
    # rocky relief: stronger away from the walkway; fluted gullies on the flanks
    rugged = fbm(x, z, 2.4, 4, 7, True) - 0.55
    fine = fbm(x, z, 0.72, 3, 23, False) - 0.5
    amp = 0.32 + 1.15 * np.clip((d - 0.6) / 3.5, 0, 1)
    h = h + rugged * amp + fine * 0.22 * np.clip(d / 1.5, 0, 1)
    gul = np.abs(np.sin((x * 0.55 + z * 0.30) + 3.0 * value_noise(x, z, 2.4, 31)))
    h = h - 0.22 * (1 - gul) ** 2 * np.clip((d - 1.3) / 2.5, 0, 1) * np.clip(1 - (d - 5.0) / 5.0, 0, 1)
    # far field: relax back into the real DEM so the massif keeps its natural shoulders
    wd = np.clip((d - 5.2) / 3.2, 0, 1) ** 2 * (3 - 2 * np.clip((d - 5.2) / 3.2, 0, 1))
    h = h * (1 - wd) + hdem_w * wd
    # path corridor: clamp terrain just below the stone walkway
    near = np.clip((1.05 - d) / 0.55, 0, 1)
    h = h * (1 - near) + (ypath - 0.17) * near
    # keep margins above the plinth
    h = np.maximum(h, 0.38)
    return h, d, ypath

# ---------------------------------------------------------------- grid + preview
def make_grid(nx=160, nz=240):
    xs = np.linspace(XMIN, XMAX, nx); zs = np.linspace(ZMIN, ZMAX, nz)
    return np.meshgrid(xs, zs, indexing='xy')

def hillshade(h, dx, dz, az=315.0, alt=45.0):
    gy, gx = np.gradient(h, dz, dx)
    slope = np.pi / 2 - np.arctan(np.hypot(gx, gy) * 1.0)
    aspect = np.arctan2(-gx, gy)
    azr = math.radians(360 - az + 90); altr = math.radians(alt)
    return np.clip(np.sin(altr) * np.sin(slope) + np.cos(altr) * np.cos(slope) * np.cos(azr - aspect), 0, 1)

if __name__ == '__main__':
    from PIL import Image
    X, Z = make_grid(360, 540)
    H, D, YP = build_height(X, Z)
    print('terrain h range', round(float(H.min()), 2), round(float(H.max()), 2))
    print('path len', round(float(PATH['s'][-1]), 2))
    for order in (2, 7, 11, 13, 18, 20, 22, 25):
        i = int(np.argmin(np.abs(PATH['s'] - PATH['stop_s'][order])))
        row = []
        for off in (-3.0, -2.0, -1.0, -0.4, 0.0, 0.4, 1.0, 2.0, 3.0):
            j = min(len(PATH['x']) - 1, max(0, i + int(off / 0.05)))
            # sample terrain at offset x
            hh, _, _ = build_height(np.array([PATH['x'][i] + off]), np.array([PATH['z'][i]]))
            row.append(round(float(hh[0]), 1))
        print('cross', order, 'y', round(float(PATH['y'][i]), 1), row)
    # write preview of height + path + stops
    shade = hillshade(H, X[0, 1] - X[0, 0], Z[1, 0] - Z[0, 0])
    # elevation tint
    t = np.clip((H - H.min()) / (H.max() - H.min()), 0, 1)
    col = np.zeros(H.shape + (3,), dtype=np.float32)
    col[..., 0] = (0.10 + 0.55 * t) * (0.35 + 0.9 * shade)
    col[..., 1] = (0.22 + 0.35 * t) * (0.35 + 0.9 * shade)
    col[..., 2] = (0.20 + 0.20 * t) * (0.35 + 0.9 * shade)
    img = Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)[::-1])
    from PIL import ImageDraw
    dr = ImageDraw.Draw(img); W, Hh = img.size
    def px(x): return (x - XMIN) / (XMAX - XMIN) * W
    def pz(z): return (1 - (z - ZMIN) / (ZMAX - ZMIN)) * Hh
    pts = [(px(PATH['x'][i]), pz(PATH['z'][i])) for i in range(0, len(PATH['x']), 4)]
    dr.line(pts, fill=(255, 220, 90), width=3)
    for st in STOPS:
        x, y = px(st['x']), pz(st['z']); dr.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(255, 70, 40)); dr.text((x + 8, y - 6), str(st['order']), fill=(255, 255, 255))
    img.save(os.path.join(PROJECT, 'refs', 'terrain_preview.png'))
    np.save(os.path.join(PROJECT, 'scripts', 'terrain_preview_h.npy'), H)
    print('saved preview')
