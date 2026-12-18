# -*- coding: utf-8 -*-
"""Site-specific textures for batch-lower-b (doumugong / jingshiyu / hutian).
Run with system python (Pillow + numpy). Reuses R2 surf_* / leaf_* textures copied
from models/v2/projects/hongmengong/textures. Outputs to ./textures."""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

BASE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(BASE, 'textures')
FONT_LI = r'C:\Windows\Fonts\SIMLI.TTF'      # 隶书
FONT_KAI = r'C:\Windows\Fonts\STKAITI.TTF'    # 楷体
FONT_SONG = r'C:\Windows\Fonts\STSONG.TTF'
rng = np.random.default_rng(20261218)
random.seed(20261218)

def load(name):
    return Image.open(os.path.join(TEX, name)).convert('RGB')

def noise_img(w, h, scale=8.0, seed=0, octaves=4):
    """Tileable-ish fractal value noise in 0..1."""
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), dtype=np.float32)
    amp = 1.0; tot = 0.0
    for o in range(octaves):
        gw = max(2, int(w / scale * (2 ** o)))
        gh = max(2, int(h / scale * (2 ** o)))
        g = r.random((gh, gw)).astype(np.float32)
        gi = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BICUBIC)
        out += np.asarray(gi).astype(np.float32) / 255.0 * amp
        tot += amp; amp *= 0.5
    return out / tot

def save(arr_or_img, name, quality=90):
    if isinstance(arr_or_img, np.ndarray):
        a = np.clip(arr_or_img, 0, 255).astype(np.uint8)
        im = Image.fromarray(a)
    else:
        im = arr_or_img
    p = os.path.join(TEX, name)
    if name.lower().endswith(('.jpg', '.jpeg')):
        im.convert('RGB').save(p, quality=quality, optimize=True)
    else:
        im.save(p, optimize=True)
    print('wrote', name, im.size, os.path.getsize(p) // 1024, 'KB')

def normal_from_height(h, strength=6.0):
    """h float 0..1 (higher = closer to viewer). returns RGB uint8 PIL image."""
    gy, gx = np.gradient(h.astype(np.float32))
    nx = -gx * strength * 40.0
    ny = gy * strength * 40.0     # image y down -> normal +Y (OpenGL)
    nz = np.ones_like(h, dtype=np.float32)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], axis=-1)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8), 'RGB')

# --------------------------------------------------------------------------
# 1) re-tinted roof tiles: green glaze (斗母殿) + yellow glaze (壶天阁 三清殿)
# --------------------------------------------------------------------------
def make_tiles():
    for base, out, dark, light in [
        ('surf_tile_grey.png', 'tile_green.png', (12, 30, 22), (92, 132, 96)),
        ('surf_tile_hi.png', 'tile_yellow.png', (38, 24, 6), (224, 168, 44)),
    ]:
        im = load(base)
        g = ImageOps.grayscale(im)
        g = ImageOps.autocontrast(g, cutoff=2)
        col = ImageOps.colorize(g, dark, light)
        save(col, out, 92)
    # normals copied from the R2 tiles
    for a, b in [('surf_tile_grey_n.png', 'tile_green_n.png'), ('surf_tile_hi_n.png', 'tile_yellow_n.png')]:
        Image.open(os.path.join(TEX, a)).save(os.path.join(TEX, b))

# --------------------------------------------------------------------------
# 2) ashlar masonry (壶天阁 blue-grey 条石) 512 base+normal
# --------------------------------------------------------------------------
def make_ashlar():
    # 3 courses over 512 px -> ~0.46 m courses at world UV scale 0.72/m
    W = H = 512
    rows = 3; rh = H // rows
    img = np.zeros((H, W, 3), dtype=np.float32)
    hgt = np.zeros((H, W), dtype=np.float32)
    r = np.random.default_rng(77)
    base_col = np.array([112.0, 120.0, 125.0])
    img[:] = base_col * 0.7
    for row in range(rows):
        y0 = row * rh
        widths = []; xs = 0
        while xs < W:
            w = int(r.integers(110, 230)); widths.append(w); xs += w
        widths[-1] -= (xs - W)
        x = -int(r.integers(0, 80))
        for w in widths:
            shade = float(r.uniform(0.93, 1.06))
            col = base_col * shade + r.normal(0, 3.0, 3)
            xa, xb = max(0, x + 4), min(W, x + w - 4)
            if xb > xa:
                img[y0 + 4:y0 + rh - 4, xa:xb] = col
                hgt[y0 + 4:y0 + rh - 4, xa:xb] = 0.72 + 0.16 * r.random()
            x += w
    grime = noise_img(W, H, 60, 5, 4)
    fine = noise_img(W, H, 3, 9, 3)
    img *= (0.88 + 0.22 * grime)[..., None]
    img += (fine[..., None] - 0.5) * 14.0
    hgt = hgt * 0.82 + fine * 0.12 + grime * 0.08
    hgt = hgt * 0.9 + 0.05
    save(img, 'ashlar_blue.png')
    normal_from_height(hgt, 6.0).save(os.path.join(TEX, 'ashlar_blue_n.png'))
    print('wrote ashlar_blue_n.png')
    # faded cinnabar paint on arch voussoirs: desaturate R2 stone_red
    sr = np.asarray(load('surf_stone_red.png')).astype(np.float32)
    g = sr.mean(axis=2, keepdims=True)
    tint = np.array([158.0, 92.0, 72.0])
    out = g * 0.45 + sr * 0.25 + tint * 0.30
    out = out * 0.85 + 30
    save(out, 'stone_cinnabar.png')
    Image.open(os.path.join(TEX, 'surf_stone_red_n.png')).save(os.path.join(TEX, 'stone_cinnabar_n.png'))

# --------------------------------------------------------------------------
# 3) granite (经石峪 rock) + hill ground + water
# --------------------------------------------------------------------------
def make_granite():
    W = H = 512
    r = np.random.default_rng(21)
    n1 = noise_img(W, H, 70, 3, 4)
    n2 = noise_img(W, H, 18, 4, 4)
    speck = r.normal(0, 1, (H, W)).astype(np.float32)
    # warm grey-pink granite
    base = np.zeros((H, W, 3), dtype=np.float32)
    base[..., 0] = 132 + (n1 - 0.5) * 40 + (n2 - 0.5) * 24 + speck * 9
    base[..., 1] = 123 + (n1 - 0.5) * 36 + (n2 - 0.5) * 22 + speck * 8
    base[..., 2] = 114 + (n1 - 0.5) * 34 + (n2 - 0.5) * 22 + speck * 8
    # lichen stains + dark water streaks
    lich = noise_img(W, H, 90, 8, 3)
    m = (lich > 0.64).astype(np.float32) * (lich - 0.64) * 4
    base *= (1 - 0.35 * m[..., None])
    base[..., 0] += 16 * m; base[..., 1] += 22 * m; base[..., 2] += 4 * m
    save(base, 'granite_warm.png')
    normal_from_height(n1 * 0.45 + n2 * 0.35 + speck * 0.04, 5.0).save(os.path.join(TEX, 'granite_warm_n.png'))
    print('wrote granite_warm_n.png')

def make_hill():
    W = H = 512
    n1 = noise_img(W, H, 90, 31, 4)
    n2 = noise_img(W, H, 22, 32, 4)
    n3 = noise_img(W, H, 6, 33, 2)
    arr = np.zeros((H, W, 3), dtype=np.float32)
    # dark mossy earth / pine-needle duff
    arr[..., 0] = 58 + (n1 - 0.5) * 30 + (n2 - 0.5) * 26 + (n3 - 0.5) * 16
    arr[..., 1] = 66 + (n1 - 0.5) * 30 + (n2 - 0.5) * 26 + (n3 - 0.5) * 16
    arr[..., 2] = 38 + (n1 - 0.5) * 20 + (n2 - 0.5) * 18 + (n3 - 0.5) * 12
    # greener grass patches
    gp = np.clip((n2 - 0.48) * 3, 0, 1)
    arr[..., 0] += -12 * gp; arr[..., 1] += 20 * gp; arr[..., 2] += -8 * gp
    save(arr, 'hill_ground.png')
    normal_from_height(n1 * 0.5 + n2 * 0.35 + n3 * 0.15, 6.0).save(os.path.join(TEX, 'hill_ground_n.png'))
    print('wrote hill_ground_n.png')

def make_water():
    W = H = 512
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    # ripple bands stretched along x, warped
    n = noise_img(W, H, 64, 55, 4)
    n2 = noise_img(W, H, 14, 56, 3)
    ph = y / 15.0 + n * 7.0 + x / 110.0
    rip = 0.5 + 0.5 * np.sin(ph)
    h = 0.55 * n + 0.25 * n2 + 0.20 * rip
    arr = np.zeros((H, W, 3), dtype=np.float32)
    arr[..., 0] = 32 + 26 * rip + 20 * n
    arr[..., 1] = 68 + 34 * rip + 22 * n
    arr[..., 2] = 70 + 28 * rip + 22 * n
    # pale foam streaks at high points
    fm = np.clip((rip * 0.6 + n2 * 0.6 - 0.72) * 7, 0, 1)
    arr = arr * (1 - fm[..., None] * 0.8) + 225 * fm[..., None] * 0.8
    save(arr, 'water_base.png')
    normal_from_height(h, 8.0).save(os.path.join(TEX, 'water_normal.png'))
    print('wrote water_normal.png')

# --------------------------------------------------------------------------
# 4) text plaque / stele generators
# --------------------------------------------------------------------------
def _grain_bg(w, h, c0, c1, seed=1, vertical=True, speckle=9):
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = (y / h) if vertical else (x / w)
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for i in range(3):
        arr[..., i] = c0[i] + (c1[i] - c0[i]) * t
    if vertical:
        bands = r.normal(0, 1, w).astype(np.float32)
        bands = np.convolve(bands, np.ones(9) / 9.0, mode='same')
        arr += bands[None, :, None] * speckle * 1.6
    n = noise_img(w, h, 40, seed + 5, 3) - 0.5
    arr += n[..., None] * speckle * 2.2
    arr += r.normal(0, 1, (h, w, 1)).astype(np.float32) * speckle * 0.55
    return np.clip(arr, 0, 255)

def _draw_shadowed(draw, xy, ch, font, color, shadow=(0, 0, 0), off=3, alpha_sh=150):
    x, y = xy
    draw.text((x + off, y + off), ch, font=font, fill=shadow + (alpha_sh,))
    draw.text((x, y), ch, font=font, fill=color)

def _center_char(draw, ch, cx, cy, font):
    bb = draw.textbbox((0, 0), ch, font=font)
    return cx - (bb[0] + bb[2]) / 2.0, cy - (bb[1] + bb[3]) / 2.0

def plaque_h(path, chars, w=1024, h=320, style='stone', seed=3, seal=None):
    """Horizontal plaque, read right-to-left (traditional). chars is reading order."""
    if style == 'wood':
        bg = _grain_bg(w, h, (150, 100, 44), (104, 62, 22), seed, True, 12)
        ink = (42, 25, 10, 255); edge = (48, 28, 12, 255); trim = (196, 152, 70, 255)
    elif style == 'dark':
        bg = _grain_bg(w, h, (22, 30, 38), (10, 14, 19), seed, True, 4)
        ink = (228, 190, 96, 255); edge = (12, 8, 4, 255); trim = (178, 136, 58, 255)
    else:
        bg = _grain_bg(w, h, (166, 161, 148), (111, 107, 96), seed, True, 8)
        ink = (40, 32, 26, 255); edge = (58, 52, 44, 255); trim = (92, 84, 72, 255)
    arr = np.array(bg, dtype=np.uint8)
    im = Image.fromarray(arr).filter(ImageFilter.GaussianBlur(0.4))
    d = ImageDraw.Draw(im, 'RGBA')
    # border
    for i, wd in enumerate([8, 3, 2]):
        m = 10 + i * 5
        d.rectangle([m, m, w - m, h - m], outline=trim, width=wd)
    n = len(chars)
    mx = 78; my = 54
    size = int(min((h - 2 * my), (w - 2 * mx) / n * 0.94))
    font = ImageFont.truetype(FONT_LI if style != 'dark' else FONT_KAI, size)
    gap = (w - 2 * mx - size * n) / max(1, n - 1) if n > 1 else 0
    for i, ch in enumerate(chars):
        cx = w - mx - size / 2 - i * (size + gap)
        cy = h / 2 - 4
        tx, ty = _center_char(d, ch, cx, cy, font)
        _draw_shadowed(d, (tx, ty), ch, font, ink, shadow=(0, 0, 0), off=max(2, size // 26), alpha_sh=150)
    if seal:
        sx, sy, ss = 26, h - 92, 58
        d.rectangle([sx, sy, sx + ss, sy + ss], fill=(126, 22, 18, 230), outline=(190, 60, 40, 230), width=3)
        fs = ImageFont.truetype(FONT_KAI, 24)
        for i, ch in enumerate(seal[:2]):
            d.text((sx + 12, sy + i * 24 + 1), ch, font=fs, fill=(248, 228, 205, 240))
    im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=70))
    save(im, path, 93)

def couplet_v(path, chars, w=256, h=1280, style='marble', seed=5):
    """Vertical couplet board, top to bottom."""
    if style == 'marble':
        bg = _grain_bg(w, h, (186, 181, 168), (124, 119, 107), seed, False, 7)
        ink = (96, 25, 18, 255); trim = (104, 96, 84, 255)
    else:
        bg = _grain_bg(w, h, (154, 144, 122), (104, 97, 82), seed, False, 7)
        ink = (42, 28, 20, 255); trim = (88, 78, 62, 255)
    im = Image.fromarray(np.array(bg, dtype=np.uint8))
    d = ImageDraw.Draw(im, 'RGBA')
    d.rectangle([7, 7, w - 7, h - 7], outline=trim, width=5)
    d.rectangle([17, 17, w - 17, h - 17], outline=trim, width=2)
    n = len(chars)
    top = 44; bot = h - 44
    step = (bot - top) / n
    size = int(min(w - 62, step * 0.94))
    font = ImageFont.truetype(FONT_KAI, size)
    for i, ch in enumerate(chars):
        cx = w / 2; cy = top + step * (i + 0.5)
        tx, ty = _center_char(d, ch, cx, cy, font)
        _draw_shadowed(d, (tx, ty), ch, font, ink, shadow=(30, 25, 20), off=2, alpha_sh=90)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=60))
    save(im, path, 93)

def stele_v(path, chars, w=512, h=1024, seed=9):
    bg = _grain_bg(w, h, (50, 54, 56), (24, 27, 29), seed, True, 5)
    im = Image.fromarray(np.array(bg, dtype=np.uint8))
    d = ImageDraw.Draw(im, 'RGBA')
    d.rectangle([14, 14, w - 14, h - 14], outline=(150, 128, 74, 255), width=5)
    n = len(chars); step = (h - 120) / n
    size = int(min(w - 100, step * 0.88))
    font = ImageFont.truetype(FONT_KAI, size)
    for i, ch in enumerate(chars):
        tx, ty = _center_char(d, ch, w / 2, 60 + step * (i + 0.5), font)
        _draw_shadowed(d, (tx, ty), ch, font, (224, 192, 116, 255), shadow=(0, 0, 0), off=3, alpha_sh=200)
    save(im, path, 93)

def decal_text(path, chars, w=1536, h=512, color=(64, 33, 24), font_path=FONT_LI, seed=1, alpha=0.86, rtl=False, spacing=0.04):
    """Transparent decal with chiselled text (for rock inscriptions)."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    n = len(chars)
    size = int(min(h * 0.88, (w * 0.94) / n * (1 - spacing)))
    font = ImageFont.truetype(font_path, size)
    gap = (w * 0.94 - n * size) / max(1, n - 1) if n > 1 else 0
    for i, ch in enumerate(chars):
        j = (n - 1 - i) if rtl else i
        cx = (w * 0.03) + size / 2 + (n - 1 - i) * (size + gap) if rtl else (w * 0.03) + size / 2 + i * (size + gap)
        tx, ty = _center_char(d, ch, w / 2 - (w * 0.94) / 2 + size / 2 + i * (size + gap), h / 2, font)
        # darker chiselled body with soft pale lip
        d.text((tx + 3, ty + 4), ch, font=font, fill=(210, 196, 178, 90))
        d.text((tx, ty), ch, font=font, fill=color + (int(255 * alpha),))
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    im.save(os.path.join(TEX, path))
    print('wrote', path, im.size)

# --------------------------------------------------------------------------
# 5) the 经石峪 inscription: 44 columns, Diamond Sutra excerpt 2794 chars
# --------------------------------------------------------------------------
def make_inscription():
    chars = open(os.path.join(BASE, '_diamond_excerpt_zh.txt'), encoding='utf-8').read().strip()
    N = len(chars)
    assert N == 2794, N
    r = np.random.default_rng(431)
    # --- column lengths: 44 cols, sum = N, 28..76, irregular
    ncol = 44
    lens = [0] * ncol
    remaining = N
    for i in range(ncol - 1):
        left = ncol - i - 1
        lo = max(28, remaining - left * 76)
        hi = min(76, remaining - left * 28)
        target = int(round(remaining / (left + 1) + r.normal(0, 5.0)))
        lens[i] = max(lo, min(hi, target))
        remaining -= lens[i]
    lens[-1] = remaining
    assert min(lens) >= 28 and max(lens) <= 76
    print('inscription column lengths', lens[:12], '... min', min(lens), 'max', max(lens), 'sum', sum(lens))
    # --- image geometry
    W = 3328; H = 4096
    # texture covers 32.0 m x 40.0 m on the slab (x east, z south)
    TW, TH = 32.0, 40.0
    ppm_x = W / TW; ppm_y = H / TH       # px per metre
    cell_h = 0.50                          # m per glyph along column
    col_w = 0.68                           # m between column centres
    txt_w = (ncol - 1) * col_w + 0.56      # ~30.4 m
    x_start = -18.3 + (TW - txt_w) / 2.0   # left edge of text block in metres (world x)
    z_top = -22.2
    # --- rock base: granite-like, grey-pink, cracked, stained
    base = np.zeros((H, W, 3), dtype=np.float32)
    n1 = noise_img(W // 4, H // 4, 70, 11, 4)
    n1 = np.asarray(Image.fromarray((n1 * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BICUBIC)).astype(np.float32) / 255
    n2 = np.asarray(Image.fromarray((noise_img(W // 2, H // 2, 16, 12, 4) * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BICUBIC)).astype(np.float32) / 255
    n3 = np.asarray(Image.fromarray((noise_img(W // 2, H // 2, 4, 13, 2) * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BICUBIC)).astype(np.float32) / 255
    speck = r.normal(0, 1, (H, W)).astype(np.float32)
    base[..., 0] = 136 + (n1 - 0.5) * 46 + (n2 - 0.5) * 22 + speck * 9
    base[..., 1] = 128 + (n1 - 0.5) * 42 + (n2 - 0.5) * 20 + speck * 8
    base[..., 2] = 118 + (n1 - 0.5) * 38 + (n2 - 0.5) * 20 + speck * 8
    # dark weathering streaks flowing down the slope (image +y = south/down-slope)
    streak = noise_img(W, H, 90, 14, 3)
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).resize((W // 3, H), Image.Resampling.BICUBIC)).resize((W, H), Image.Resampling.BICUBIC).__array__() / 255.0 if False else streak
    base *= (0.86 + 0.28 * n1)[..., None]
    # lichen: greenish-yellow patches at edges & cracks
    lich = np.clip((n2 * 0.65 + noise_img(W // 4, H // 4, 46, 15, 3).repeat(4, 0).repeat(4, 1)[:H, :W] * 0.5 - 0.68) * 5, 0, 1) if False else np.clip((n2 - 0.62) * 4, 0, 1)
    base[..., 0] = base[..., 0] * (1 - 0.3 * lich) + 24 * lich
    base[..., 1] = base[..., 1] * (1 - 0.3 * lich) + 30 * lich
    base[..., 2] = base[..., 2] * (1 - 0.3 * lich) + 4 * lich
    # --- glyph mask + text colour layer
    mask = Image.new('L', (W, H), 0)
    md = ImageDraw.Draw(mask)
    color_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(color_layer)
    font = ImageFont.truetype(FONT_LI, int(cell_h * ppm_y * 0.98))
    # map world (x,z) -> px: u=0 at x=-18.3+... ; use texture bounds x0=-18.3, z0=-22.2.
    x0w = -18.3; z0w = -22.2
    def px(xm, zm):
        return (xm - x0w) * ppm_x, (zm - z0w) * ppm_y
    idx = 0
    col_x = []
    for c in range(ncol):
        # first (rightmost) column is at the EAST side
        xc = x0w + 0.62 + (ncol - 1 - c) * col_w + 0.28
        col_x.append(round(xc, 2))
        ln = lens[c]
        # variation: last char of a column shifted; slight ragged wiggle
        for j in range(ln):
            ch = chars[idx]; idx += 1
            gx, gy = px(xc, z0w + 1.55 + j * cell_h)
            bb = md.textbbox((0, 0), ch, font=font)
            tx = gx - (bb[0] + bb[2]) / 2.0
            ty = gy - (bb[1] + bb[3]) / 2.0 - 4
            md.text((tx, ty), ch, font=font, fill=255)
    # alpha: fade a few glyphs near the column ends to suggest erosion/残泐
    mask_np = np.asarray(mask).astype(np.float32) / 255.0
    fade = np.ones_like(mask_np, dtype=np.float32)
    # 8 randomly chosen edge bands get faded 35-65%
    rr = np.random.default_rng(99)
    fade_rects = []
    for k in range(14):
        cc = int(rr.integers(0, ncol)); st = int(rr.integers(0, 2))
        ln = lens[cc]; l = int(rr.integers(4, 16))
        z_a = z0w + 1.55 + (0 if st == 0 else ln - l) * cell_h
        z_b = z_a + l * cell_h
        xc = col_x[cc]
        ax, ay = px(xc - 0.34, z_a); bx, by = px(xc + 0.34, z_b)
        fade[max(0, int(ay)):min(H, int(by)), max(0, int(ax)):min(W, int(bx))] = float(rr.uniform(0.25, 0.6))
    alpha = mask_np * fade
    # --- draw glyph colour (oxidised cinnabar / dark brown, semi transparent)
    ink = np.zeros((H, W, 4), dtype=np.float32)
    # vary ink: dark red-brown patches
    inkr = 72 + 26 * n2 + 8 * (n3 - 0.5)
    inkg = 32 + 12 * n2
    inkb = 24 + 10 * n2
    ink[..., 0] = inkr; ink[..., 1] = inkg; ink[..., 2] = inkb
    ink[..., 3] = alpha * 255.0 * 0.78
    ink_img = Image.fromarray(np.clip(ink, 0, 255).astype(np.uint8), 'RGBA')
    # soft halo around glyphs (weathering / chisel edge)
    halo = np.asarray(mask.filter(ImageFilter.GaussianBlur(4))).astype(np.float32) / 255.0
    base *= (1 - 0.24 * np.clip(halo * 1.3, 0, 1))[..., None]
    base_im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    comp = Image.alpha_composite(base_im, ink_img).convert('RGB')
    # gentle unsharp
    comp = comp.filter(ImageFilter.UnsharpMask(radius=1.0, percent=55))
    comp.save(os.path.join(TEX, 'inscr_jingshiyu_base.jpg'), quality=86, optimize=True)
    print('wrote inscr_jingshiyu_base.jpg', os.path.getsize(os.path.join(TEX, 'inscr_jingshiyu_base.jpg')) // 1024, 'KB')
    # --- normal map from glyph mask + rock relief (half resolution PNG)
    hgt = 0.55 * n1 + 0.28 * n2 + 0.10 * n3 - 0.62 * (mask_np * fade) + 0.04 * speck
    hgt = hgt + 0.18 * halo
    hsm = np.asarray(Image.fromarray((hgt * 255).astype(np.uint8)).resize((W // 2, H // 2), Image.Resampling.BICUBIC)).astype(np.float32) / 255
    nm = normal_from_height(hsm, 9.0)
    nm.save(os.path.join(TEX, 'inscr_jingshiyu_normal.png'), optimize=True)
    print('wrote inscr_jingshiyu_normal.png', nm.size, os.path.getsize(os.path.join(TEX, 'inscr_jingshiyu_normal.png')) // 1024, 'KB')
    # store layout metadata for the builder
    import json
    json.dump({'x0w': x0w, 'z0w': z0w, 'TW': TW, 'TH': TH, 'col_x': col_x, 'lens': lens},
              open(os.path.join(BASE, '_scratch', 'inscr_layout.json'), 'w'), ensure_ascii=False)
    print('inscription columns x:', col_x[:3], '...', col_x[-3:])

# --------------------------------------------------------------------------
def main():
    os.makedirs(TEX, exist_ok=True)
    make_tiles(); make_ashlar(); make_granite(); make_hill(); make_water()
    # --- 斗母宫 plaques
    plaque_h('plaque_doumugong.png', '斗母宮', style='wood', seed=3)
    plaque_h('plaque_doumudian.png', '斗母殿', style='dark', seed=4)
    plaque_h('plaque_guanyintang.png', '觀音堂', style='dark', seed=5)
    plaque_h('plaque_tingquan.png', '聽泉山房', style='dark', seed=6, w=1024, h=256)
    plaque_h('plaque_jiyunlou.png', '寄雲樓', style='dark', seed=7, w=896, h=256)
    stele_v('stele_doumugong.png', '斗母宮', w=512, h=768)
    # --- 壶天阁 plaques + couplets
    plaque_h('plaque_hutian.png', '壺天閣', style='stone', seed=12, seal='泰山')
    plaque_h('plaque_sanqing.png', '三清殿', style='dark', seed=13, w=768, h=256)
    plaque_h('plaque_yuanjun.png', '瓊霄珠照', style='dark', seed=14, w=1024, h=256)
    couplet_v('couplet_hutian_r.png', '登此山一半已是壺天', seed=21)
    couplet_v('couplet_hutian_l.png', '造極頂千重尚多福地', seed=22)
    couplet_v('couplet_hutian_outer_r.png', '壺天日月開靈境', w=256, h=1024, seed=23)
    couplet_v('couplet_hutian_outer_l.png', '盤路風雲入翠微', w=256, h=1024, seed=24)
    # --- 经石峪
    plaque_h('plaque_gs_source.png', '源頭活水', style='stone', seed=31, w=1024, h=300)
    couplet_v('couplet_gs_r.png', '天門傾瀉一簾雨', w=224, h=1024, seed=32, style='stone')
    couplet_v('couplet_gs_l.png', '梵石靈呵千載文', w=224, h=1024, seed=33, style='stone')
    decal_text('decal_pujingshi.png', '曝經石', w=1536, h=512, color=(58, 30, 22), rtl=True)
    decal_text('decal_jingti.png', '金剛般若波羅蜜經', w=2048, h=256, color=(58, 30, 22), rtl=True)
    decal_text('decal_shijianshi.png', '試劍石', w=1024, h=384, color=(56, 32, 24), rtl=True)
    stele_v('stele_jingshiyu.png', '經石峪', w=384, h=768)
    make_inscription()
    print('ALL TEXTURES DONE')

if __name__ == '__main__':
    main()
