# -*- coding: utf-8 -*-
"""Round-2 PBR texture generator for Daimiao: base colour + normal + roughness/metallic.
All arrays are original procedural noise / drawn patterns (numpy + Pillow).
Outputs into ../textures:  <name>.png (base), <name>_n.jpg (normal), <name>_r.jpg (ORM: G=rough, B=metal).
"""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'textures')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(20261218)


def arr_from(im):
    return np.asarray(im.convert('RGB')).astype(np.float32) / 255.0

def to_img(a):
    return Image.fromarray(np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8))

def blur(a, r):
    if r <= 0: return a
    if a.ndim == 2:
        return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255.0
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255.0

def noise(w, h, cells, seed):
    """smooth value noise 0..1 with wrap."""
    g = np.random.default_rng(seed).random((cells, cells)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im).astype(np.float32) / 255.0

def fbm(w, h, seed, cells=(3, 6, 12, 24, 48), weights=(0.45, 0.25, 0.16, 0.09, 0.05)):
    out = np.zeros((h, w), np.float32)
    for i, (c, wgt) in enumerate(zip(cells, weights)):
        out += noise(w, h, c, seed + i * 17) * wgt
    return out / sum(weights)

def normal_map(h, strength=6.0):
    """h: float 2D height 0..1 → RGB normal map (OpenGL / glTF convention)."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx = -gx; ny = gy; nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5
    return n

def save_all(name, base, height, rough, metal=0.0, nstr=6.0, separate_normal_name=None):
    """base: RGB float array (or PIL); height: float 2D; rough: float 2D or scalar; metal: scalar or 2D."""
    if isinstance(base, Image.Image):
        base = arr_from(base)
    to_img(base).save(os.path.join(OUT, name + '.png'))
    nm = normal_map(height, nstr)
    to_img(nm).save(os.path.join(OUT, name + '_n.jpg'), quality=92)
    r = np.asarray(rough, np.float32)
    if r.ndim == 0: r = np.full(height.shape, float(r), np.float32)
    m = np.asarray(metal, np.float32)
    if m.ndim == 0: m = np.full(height.shape, float(m), np.float32)
    orm = np.stack([np.ones_like(r), r, m], axis=-1)
    to_img(orm).save(os.path.join(OUT, name + '_r.jpg'), quality=92)
    print('PBR:', name, 'rough %.2f..%.2f' % (r.min(), r.max()))

# ------------------------------------------------------------------ ROOF TILES
def roof(name, base_rgb, seed, blue=0):
    W = H = 512
    # 8 tile ridges across (subtle; geometry now carries the corrugation), 12 courses down
    tube = W // 8; course = H // 12
    r = np.random.default_rng(seed)
    base = np.zeros((H, W, 3), np.float32) + np.array(base_rgb, np.float32) / 255.0
    hgt = np.zeros((H, W), np.float32)
    # per-tile-column and per-course tone variation
    col_tone = r.normal(0, 0.06, (1, 8)); row_tone = r.normal(0, 0.04, (12, 1))
    for i in range(12):
        for j in range(8):
            base[i*course:(i+1)*course, j*tube:(j+1)*tube] *= (1 + col_tone[0, j] + row_tone[i, 0])
    # subtle ridge bump (kept low: geometry has the 3D ridges)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    ph = (xx % tube) / tube
    ridge = (0.5 + 0.5 * np.cos(ph * 2 * np.pi)) ** 2
    base *= (0.92 + 0.12 * ridge[..., None])
    # course seams: dark overlap band at bottom of each course
    seam = ((yy % course) > course - 6).astype(np.float32)
    base *= (1 - 0.28 * seam[..., None])
    hgt += 0.55 * ridge + 0.08 * (1 - seam)
    hgt += 0.15 * fbm(W, H, seed + 3, (8, 16, 32))
    # weathering: soot, bird lime, moss
    w = fbm(W, H, seed + 10, (3, 6, 12, 24))
    soot = np.clip((w - 0.55) * 3.0, 0, 1)
    base *= (1 - 0.35 * soot[..., None])
    moss = np.clip((fbm(W, H, seed + 21, (4, 9, 18)) - 0.62) * 4.0, 0, 1)
    base = base * (1 - 0.5 * moss[..., None]) + np.array([0.32, 0.37, 0.20]) * 0.5 * moss[..., None]
    lime = np.clip((fbm(W, H, seed + 31, (10, 20, 40)) - 0.72) * 5.0, 0, 1)
    base = base * (1 - lime[..., None] * 0.6) + 0.82 * lime[..., None] * 0.6
    base = np.clip(base + r.normal(0, 0.012, (H, W, 1)), 0, 1)
    rough = 0.30 + 0.28 * fbm(W, H, seed + 5, (4, 8, 16, 32)) + 0.28 * moss + 0.25 * soot
    save_all(name, base, hgt, np.clip(rough, 0.15, 0.85), 0.0, nstr=7.0)

# ------------------------------------------------------------------ BRICK
def brick():
    W = H = 512
    r = np.random.default_rng(77)
    bh, bw = 32, 96
    base = np.zeros((H, W, 3), np.float32); hgt = np.zeros((H, W), np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    row = yy // bh
    off = (row % 2) * (bw // 2)
    col = ((xx + off) // bw) % (W // bw)
    bi = (row.astype(int) * 7 + col) % 97
    tone = (np.sin(bi * 12.9898) * 43758.5453) % 1.0
    cols = np.array([[0.44, 0.44, 0.41], [0.49, 0.48, 0.44], [0.38, 0.39, 0.38], [0.52, 0.49, 0.44], [0.42, 0.41, 0.36]], np.float32)
    ci = (bi % 5).astype(int)
    base = cols[ci] * (0.85 + 0.3 * tone[..., None])
    # mortar lines
    mx = ((xx + off) % bw < 4) | (yy % bh < 4)
    base[mx] = np.array([0.55, 0.54, 0.50]) * (0.85 + 0.2 * fbm(W, H, 4)[..., None][mx])
    hgt = np.where(mx, 0.18, 0.62 + 0.22 * tone + 0.08 * fbm(W, H, 9)[..., :])
    # mortar recess & brick bevel
    bevel = (np.minimum.reduce([((xx + off) % bw), (bw - 1 - (xx + off) % bw), yy % bh, bh - 1 - yy % bh]) < 7) & (~mx)
    hgt = np.where(bevel, hgt * 0.72, hgt)
    # weather: dark streaks from top, moss, salt bloom
    f = fbm(W, H, 11, (3, 6, 12, 24, 48))
    base *= (0.78 + 0.42 * f[..., None])
    moss = np.clip((fbm(W, H, 15, (4, 9, 18, 36)) - 0.60) * 4.0, 0, 1) * (1 - 0.6 * (~mx))
    base = base * (1 - moss[..., None] * 0.55) + np.array([0.30, 0.36, 0.22]) * moss[..., None] * 0.55
    streak = fbm(W, H, 22, (2, 5, 11)) ** 2
    base *= (1 - 0.28 * streak[..., None])
    salt = np.clip((fbm(W, H, 41, (10, 20)) - 0.73) * 5, 0, 1)
    base = base * (1 - salt[..., None] * 0.5) + 0.72 * salt[..., None] * 0.5
    hgt += 0.12 * fbm(W, H, 5, (8, 16, 32))
    rough = 0.72 + 0.22 * fbm(W, H, 33, (4, 8, 16)) + 0.15 * moss
    save_all('brick_grey', np.clip(base, 0, 1), hgt / 1.1, np.clip(rough, 0.5, 0.97), 0.0, nstr=7.0)

# ------------------------------------------------------------------ RED WALL
def redwall():
    W = H = 512
    r = np.random.default_rng(55)
    f = fbm(W, H, 5, (3, 6, 12, 24, 48))
    f2 = fbm(W, H, 15, (4, 8, 16, 32))
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.58 + 0.10 * f
    base[..., 1] = 0.215 + 0.05 * f2
    base[..., 2] = 0.17 + 0.04 * f2
    # vertical drip stains
    streak = fbm(W, H, 23, (40, 90)) * fbm(W, H, 27, (2, 6))
    base *= (1 - 0.35 * np.clip(streak * 1.5, 0, 1)[..., None])
    # worn patches (plaster gone, lighter pink/grey)
    worn = np.clip((fbm(W, H, 31, (3, 7, 14)) - 0.66) * 5, 0, 1)
    base = base * (1 - worn[..., None] * 0.7) + np.array([0.56, 0.42, 0.37]) * worn[..., None] * 0.7
    # hairline cracks
    hgt = 0.5 + 0.2 * f2
    cracks = np.clip((fbm(W, H, 37, (20, 40)) - 0.66) * 6, 0, 1)
    base *= (1 - 0.5 * cracks[..., None])
    hgt -= 0.5 * cracks
    hgt += 0.15 * f
    rough = 0.74 + 0.16 * f2 - 0.12 * worn
    save_all('wall_red', np.clip(base, 0, 1), hgt, np.clip(rough, 0.5, 0.95), 0.0, nstr=5.0)

# ------------------------------------------------------------------ STONE PAVING / FLOOR / PLAIN / MARBLE
def paving(name, seed, slabs=4, tint=(0.62, 0.60, 0.55), jitter=0.12, dark=0.0):
    W = H = 512
    r = np.random.default_rng(seed)
    bg = np.zeros((H, W, 3), np.float32) + np.array(tint, np.float32) * (1 - dark)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    s = W / slabs
    si = (yy // s).astype(int); sj = (xx // s).astype(int)
    # stagger rows
    xj = (xx + (si % 2) * (s / 2)) % W
    sj = (xj // s).astype(int)
    tone = (np.sin((si * 13 + sj * 7) * 4.13) * 43758.5) % 1.0
    base = bg * (0.82 + 0.36 * tone[..., None])
    jx = (xj % s < 4) | (yy % s < 4)
    base[jx] = np.array([0.28, 0.27, 0.24], np.float32)
    hgt = np.where(jx, 0.15, 0.62 + 0.2 * tone)
    # slab wear, stains, moss at joints
    f = fbm(W, H, seed + 2, (3, 6, 12, 24, 48))
    base *= (0.75 + 0.5 * f[..., None])
    stain = np.clip((fbm(W, H, seed + 7, (5, 11, 22)) - 0.55) * 3, 0, 1)
    base *= (1 - 0.25 * stain[..., None])
    moss = np.clip((fbm(W, H, seed + 9, (4, 10, 22)) - 0.63) * 4, 0, 1) * (jx.astype(np.float32) * 0.7 + 0.3)
    base = base * (1 - 0.4 * moss[..., None]) + np.array([0.30, 0.35, 0.20]) * 0.4 * moss[..., None]
    # chips / cracks
    crack = np.clip((fbm(W, H, seed + 19, (16, 40)) - 0.7) * 8, 0, 1)
    base *= (1 - 0.45 * crack[..., None])
    hgt -= 0.4 * crack
    hgt += 0.12 * fbm(W, H, seed + 23, (6, 12, 24))
    rough = 0.70 + 0.2 * f[..., ] if False else 0.70 + 0.2 * f + 0.12 * moss
    save_all(name, np.clip(base, 0, 1), hgt, np.clip(rough, 0.45, 0.95), 0.0, nstr=6.0)

def stone_plain():
    W = H = 512
    r = np.random.default_rng(401)
    f = fbm(W, H, 4, (3, 6, 12, 24, 48))
    f2 = fbm(W, H, 14, (5, 10, 20, 40))
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.69 + 0.14 * f - 0.05 * f2
    base[..., 1] = 0.67 + 0.14 * f - 0.05 * f2
    base[..., 2] = 0.61 + 0.13 * f - 0.05 * f2
    # stone block joints every 128px
    yy, xx = np.mgrid[0:H, 0:W]
    joint = ((xx % 128) < 3) | ((yy % 128) < 3)
    base[joint] *= 0.6
    hgt = 0.55 + 0.2 * f2 + 0.12 * f
    hgt[joint] = 0.15
    # dark water stains & lichen
    st = np.clip((fbm(W, H, 21, (3, 7, 15)) - 0.56) * 3, 0, 1)
    base *= (1 - 0.25 * st[..., None])
    lich = np.clip((fbm(W, H, 26, (8, 20, 40)) - 0.68) * 5, 0, 1)
    base = base * (1 - 0.35 * lich[..., None]) + np.array([0.42, 0.44, 0.33]) * 0.35 * lich[..., None]
    rough = 0.66 + 0.2 * f2 + 0.1 * lich
    save_all('stone_plain', np.clip(base, 0, 1), hgt, np.clip(rough, 0.45, 0.95), 0.0, nstr=5.0)

def marble():
    W = H = 512
    f = fbm(W, H, 501, (3, 7, 14, 28, 56))
    v = fbm(W, H, 511, (2, 5, 11))
    # vein = ridged
    vein = np.clip(1 - np.abs(v * 2 - 1) * 14, 0, 1)
    base = np.zeros((H, W, 3), np.float32) + 0.80
    base *= (0.92 + 0.13 * f[..., None])
    base -= (0.16 * vein)[..., None] * np.array([1, 1, 0.95])
    hgt = 0.5 + 0.2 * f - 0.1 * vein
    save_all('marble', np.clip(base, 0, 1), hgt, np.clip(0.42 + 0.2 * f, 0.3, 0.7), 0.0, nstr=3.0)

# ------------------------------------------------------------------ WOOD
def wood(name, seed, tone, grain=0.5, rough0=0.5, lacquer=True):
    W = H = 512
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # vertical grain: stretched noise along y
    g = np.zeros((H, W), np.float32)
    for i, (cx, cy) in enumerate([(2, 1), (4, 2), (8, 3), (16, 6), (32, 10), (64, 20)]):
        n = np.random.default_rng(seed + i * 31).random((cy, cx)).astype(np.float32)
        im = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255.0
        g += im * (0.45, 0.25, 0.15, 0.08, 0.05, 0.02)[i]
    g = (g - g.min()) / (g.max() - g.min() + 1e-6)
    base = np.zeros((H, W, 3), np.float32) + np.array(tone, np.float32)
    base *= (0.78 + 0.42 * g[..., None])
    # cracks
    crack = np.clip((fbm(W, H, seed + 4, (20, 40)) - 0.7) * 8, 0, 1)
    base *= (1 - 0.5 * crack[..., None])
    hgt = 0.5 + 0.35 * g - 0.4 * crack
    if lacquer:
        # worn patches: brighter exposed wood
        wear = np.clip((fbm(W, H, seed + 9, (4, 9, 18)) - 0.58) * 3.5, 0, 1)
        base = base * (1 - 0.5 * wear[..., None]) + np.array([0.50, 0.33, 0.20]) * 0.5 * wear[..., None]
    rough = rough0 + 0.28 * g + 0.15 * crack
    save_all(name, np.clip(base, 0, 1), hgt, np.clip(rough, 0.2, 0.95), 0.0,
             nstr=4.0 + 5.0 * grain)

# ------------------------------------------------------------------ METALS
def gold():
    W = H = 512
    f = fbm(W, H, 601, (3, 6, 12, 24, 48))
    f2 = fbm(W, H, 611, (8, 16, 32))
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.80 + 0.14 * f
    base[..., 1] = 0.64 + 0.12 * f
    base[..., 2] = 0.28 + 0.08 * f
    pat = np.clip((f2 - 0.52) * 2.2, 0, 1)
    base = base * (1 - 0.35 * pat[..., None]) + np.array([0.42, 0.33, 0.16]) * 0.35 * pat[..., None]
    hgt = 0.45 + 0.3 * f2 + 0.1 * f
    rough = 0.22 + 0.35 * pat + 0.15 * f
    save_all('gold', np.clip(base, 0, 1), hgt, np.clip(rough, 0.12, 0.7), 1.0, nstr=5.0)

def bronze():
    W = H = 512
    f = fbm(W, H, 701, (3, 6, 12, 24, 48))
    f2 = fbm(W, H, 711, (6, 14, 28, 56))
    pat = np.clip((f2 - 0.42) * 2.4, 0, 1)
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.34 + 0.16 * f
    base[..., 1] = 0.30 + 0.12 * f
    base[..., 2] = 0.20 + 0.08 * f
    verd = np.array([0.26, 0.42, 0.33], np.float32)
    base = base * (1 - 0.7 * pat[..., None]) + verd * 0.7 * pat[..., None]
    hgt = 0.45 + 0.22 * f2 + 0.16 * pat
    rough = 0.30 + 0.5 * pat + 0.1 * f
    save_all('bronze', np.clip(base, 0, 1), hgt, np.clip(rough, 0.2, 0.9), 1.0, nstr=6.0)

def iron():
    W = H = 512
    f = fbm(W, H, 801, (3, 6, 12, 24, 48)); f2 = fbm(W, H, 811, (7, 15, 30))
    rust = np.clip((f2 - 0.5) * 2.5, 0, 1)
    base = np.zeros((H, W, 3), np.float32) + 0.13 + 0.06 * f[..., None]
    base = base * (1 - 0.7 * rust[..., None]) + np.array([0.40, 0.22, 0.12]) * 0.7 * rust[..., None]
    hgt = 0.45 + 0.25 * f2 + 0.2 * rust
    rough = 0.36 + 0.3 * rust + 0.2 * f
    save_all('iron', np.clip(base, 0, 1), hgt, np.clip(rough, 0.2, 0.95), 0.85, nstr=6.0)

# ------------------------------------------------------------------ BARK
def bark():
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # elongated furrows along v (vertical)
    g = np.zeros((H, W), np.float32)
    for i, (cx, cy) in enumerate([(3, 1), (6, 2), (12, 4), (24, 8), (48, 16)]):
        n = np.random.default_rng(900 + i * 31).random((cy, cx)).astype(np.float32)
        im = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255.0
        g += im * (0.30, 0.25, 0.2, 0.15, 0.1)[i]
    g = (g - g.min()) / (g.max() - g.min() + 1e-6)
    ridged = np.abs(g * 2 - 1) ** 0.7
    hgt = 0.25 + 0.75 * (ridged ** 1.4)
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.30 + 0.18 * ridged
    base[..., 1] = 0.26 + 0.15 * ridged
    base[..., 2] = 0.21 + 0.11 * ridged
    # moss/lichen on bark
    m = np.clip((fbm(W, H, 77, (4, 9, 18)) - 0.6) * 4, 0, 1)
    base = base * (1 - 0.4 * m[..., None]) + np.array([0.28, 0.35, 0.24]) * 0.4 * m[..., None]
    hgt += 0.1 * fbm(W, H, 91, (10, 20, 40))
    rough = 0.8 + 0.15 * fbm(W, H, 81, (4, 8))
    save_all('bark', np.clip(base, 0, 1), hgt, np.clip(rough, 0.6, 0.98), 0.0, nstr=6.5)

# ------------------------------------------------------------------ GRASS / ground cover
def grass():
    W = H = 512
    f = fbm(W, H, 1001, (3, 7, 14, 28, 56)); f2 = fbm(W, H, 1011, (16, 32, 64))
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.30 + 0.16 * f
    base[..., 1] = 0.38 + 0.18 * f
    base[..., 2] = 0.16 + 0.09 * f
    dry = np.clip((f2 - 0.5) * 2, 0, 1)
    base = base * (1 - 0.5 * dry[..., None]) + np.array([0.44, 0.41, 0.22]) * 0.5 * dry[..., None]
    hgt = 0.4 + 0.5 * f2
    save_all('grass', np.clip(base, 0, 1), hgt, np.clip(0.85 + 0.1 * f, 0.7, 0.98), 0.0, nstr=5.0)

# ------------------------------------------------------------------ normal-only for existing pattern textures
def normal_from_existing(name, strength=5.0, blur_r=0.6, invert=False):
    p = os.path.join(OUT, name + '.png')
    im = Image.open(p).convert('RGB')
    a = arr_from(im)
    lum = a[..., 0] * 0.3 + a[..., 1] * 0.55 + a[..., 2] * 0.15
    h = lum if not invert else (1 - lum)
    if blur_r: h = blur(h, blur_r)
    hm = np.asarray(Image.fromarray(np.clip(h * 255, 0, 255).astype(np.uint8)).resize((512, 512))).astype(np.float32) / 255.0
    nm = normal_map(hm, strength)
    to_img(nm).save(os.path.join(OUT, name + '_n.jpg'), quality=92)
    print('normal-only:', name)


if __name__ == '__main__':
    roof('roof_yellow', (178, 122, 40), 101)
    roof('roof_grey', (95, 99, 102), 102)
    brick()
    redwall()
    paving('stone_paving', 201, 4, (0.62, 0.60, 0.55), 0.12)
    paving('stone_floor', 202, 6, (0.44, 0.42, 0.38), 0.10, dark=0.12)
    stone_plain()
    marble()
    wood('wood_red', 301, (0.52, 0.17, 0.13), 0.5, 0.45, True)
    wood('wood_dark', 302, (0.21, 0.14, 0.10), 0.6, 0.60, False)
    wood('wood_light', 303, (0.55, 0.41, 0.26), 0.5, 0.58, False)
    gold(); bronze(); iron(); bark(); grass()
    for nm, st in [('lattice', 5.0), ('door_red', 6.0), ('caihua', 3.0), ('ceiling', 3.0)]:
        normal_from_existing(nm, st)
    # plaque / couplet / stele: raised characters
    for fn in sorted(os.listdir(OUT)):
        if fn.endswith('.png') and (fn.startswith('plaque_') or fn.startswith('couplet_') or fn.startswith('stele_')):
            stem = fn[:-4]
            normal_from_existing(stem, 7.0 if stem.startswith('plaque_') else 6.0, 0.5)
    print('PBR textures done')
