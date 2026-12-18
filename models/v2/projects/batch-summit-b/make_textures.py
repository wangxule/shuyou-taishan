# -*- coding: utf-8 -*-
"""Generate inscription panels, plaques, steles and helper textures for batch-summit-b (PIL + numpy)."""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'textures')
os.makedirs(TEX, exist_ok=True)

FONT_KAI = r'C:\Windows\Fonts\simkai.ttf'
FONT_KAI2 = r'C:\Windows\Fonts\STKAITI.TTF'
FONT_SONG = r'C:\Windows\Fonts\simsun.ttc'
FONT_XING = r'C:\Windows\Fonts\STXINGKA.TTF'

def font(path, size):
    return ImageFont.truetype(path, size)

def norm01(a):
    a = np.asarray(a, dtype=np.float32)
    lo, hi = float(a.min()), float(a.max())
    return (a - lo) / max(1e-6, hi - lo)

def fbm(h, w, scale=4.0, octaves=5, seed=0, persistence=0.5):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    total = np.zeros((h, w), dtype=np.float32); amp = 1.0; norm = 0.0
    for o in range(octaves):
        gs = max(2, int(scale * (2 ** o)))
        g = rng.random((gs + 1, gs + 1)).astype(np.float32)
        # bicubic-ish smooth interpolation via PIL
        gi = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.Resampling.BICUBIC)
        total += amp * (np.asarray(gi, dtype=np.float32) / 255.0)
        norm += amp; amp *= persistence
    return total / norm

def normal_from_height(hgt, strength=2.0):
    hgt = np.asarray(hgt, dtype=np.float32)
    gy, gx = np.gradient(hgt)
    nx = -gx * strength
    ny = gy * strength   # image y down -> green upside in tangent space
    nz = np.ones_like(hgt)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9
    out = np.stack([(nx / ln * 0.5 + 0.5), (ny / ln * 0.5 + 0.5), (nz / ln * 0.5 + 0.5)], axis=-1)
    return Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8), 'RGB')

def stone_canvas(w, h, seed=1, warm=False, bright=1.0):
    """Weathered summit gneiss slab: granite photo + procedural streaks / cracks / lichen."""
    g = Image.open(os.path.join(TEX, 'granite_base.jpg')).convert('RGB').resize((w, h), Image.Resampling.LANCZOS)
    a = np.asarray(g, dtype=np.float32) / 255.0
    if warm:
        a = a * np.array([1.08, 1.02, 0.93], dtype=np.float32)
    else:
        a = a * np.array([1.0, 0.99, 0.95], dtype=np.float32)
    n1 = fbm(h, w, 3.5, 5, seed)  # broad tone
    n2 = fbm(h, w, 14.0, 3, seed + 7)  # lichen
    a = a * (0.72 + 0.55 * n1[..., None])
    a = a + (n2[..., None] - 0.5) * np.array([0.05, 0.08, 0.02], dtype=np.float32)
    # vertical water staining
    xs = np.linspace(0, 1, w)[None, :]
    streak = np.zeros((h, w), dtype=np.float32)
    rng = np.random.default_rng(seed + 11)
    for _ in range(7):
        xc = rng.uniform(0.05, 0.95); ww = rng.uniform(0.02, 0.13)
        streak += np.exp(-((xs - xc) ** 2) / (2 * ww * ww)) * rng.uniform(0.25, 0.7)
    a = a * (1.0 - 0.22 * streak[..., None])
    img = Image.fromarray(np.clip(a * 255 * bright, 0, 255).astype(np.uint8), 'RGB')
    # hairline cracks
    dr = ImageDraw.Draw(img, 'RGBA')
    for _ in range(max(3, int(w * h / 120000))):
        x = rng.uniform(0, w); y = rng.uniform(0, h)
        pts = [(x, y)]
        for k in range(int(rng.integers(4, 12))):
            x += rng.uniform(-w * 0.05, w * 0.05); y += rng.uniform(h * 0.012, h * 0.05)
            pts.append((x, y))
        dr.line(pts, fill=(52, 45, 36, 100), width=1)
    return img

def draw_glyph_mask(w, h, char, font_path, target_w, target_h, center, angle=0.0, stroke=0):
    """Render one char into an L mask of size (w,h)."""
    fs = int(max(target_w, target_h) * 1.5)
    f = font(font_path, fs)
    tmp = Image.new('L', (fs * 2, fs * 2), 0)
    d = ImageDraw.Draw(tmp)
    bb = d.textbbox((0, 0), char, font=f, stroke_width=stroke)
    gw, gh = bb[2] - bb[0], bb[3] - bb[1]
    d.text((fs - bb[0], fs - bb[1]), char, font=f, fill=255, stroke_width=stroke, stroke_fill=255)
    if gw < 2 or gh < 2:
        return Image.new('L', (w, h), 0)
    crop = tmp.crop((fs, fs, fs + gw, fs + gh)).resize((target_w, target_h), Image.Resampling.LANCZOS)
    if angle:
        crop = crop.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    m = Image.new('L', (w, h), 0)
    m.paste(crop, (int(center[0] - crop.width / 2), int(center[1] - crop.height / 2)))
    return m

def normalize_mask(m):
    a = np.asarray(m, dtype=np.float32) / 255.0
    return a

def paint_incision(base_img, mask_img, color=(128, 28, 22), depth=1.0, chipped=True, seed=3):
    """Return RGB + normal for incised-painted characters on a stone image."""
    w, h = base_img.size
    b = np.asarray(base_img, dtype=np.float32) / 255.0
    m = np.asarray(mask_img.resize((w, h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    rng = np.random.default_rng(seed)
    if chipped:
        wear = 0.70 + 0.30 * fbm(h, w, 24.0, 2, seed + 5)
        m = np.clip(m * wear, 0, 1)
    col = np.array(color, dtype=np.float32) / 255.0
    # deep groove under-shadow, then pigment
    sh = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2)), dtype=np.float32) / 255.0
    b = b * (1.0 - 0.55 * np.clip(sh - m, 0, 1)[..., None])
    b = b * (1.0 - 0.78 * m[..., None]) + col[None, None, :] * (0.82 * m[..., None])
    # faint pale chisel lip on upper-left edge
    lip = np.clip(np.roll(sh, (2, 2), axis=(0, 1)) - sh, 0, 1)
    b = np.clip(b + lip[..., None] * 0.25, 0, 1)
    # height: negative = recessed groove
    hgt = -m * depth + 0.035 * fbm(h, w, 30.0, 3, seed + 21)
    nrm = normal_from_height(hgt, strength=2.6 * max(w, h) / 800.0)
    return Image.fromarray((b * 255).astype(np.uint8), 'RGB'), nrm

def save_pair(base_img, nrm_img, name, q=88):
    base_img.save(os.path.join(TEX, name + '_base.jpg'), quality=q)
    nrm_img.save(os.path.join(TEX, name + '_normal.jpg'), quality=q)
    print('  wrote', name)

# ---------------------------------------------------------------- 五岳独尊
def make_wuyueduzun():
    W, H = 720, 2304
    img = stone_canvas(W, H, seed=11, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    chars = '五嶽獨尊'
    for i, ch in enumerate(chars):
        cy = int(H * 0.115 + i * H * 0.203)
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.655), int(H * 0.185), (int(W * 0.50), cy), stroke=0)
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    # side inscriptions (upper right = 光緒丁未孟夏; lower left = 泰安府宗室玉構題)
    for line, cx, y0, step in (('光緒丁未孟夏', int(W * 0.875), int(H * 0.052), int(H * 0.029)),
                               ('泰安府宗室玉構題', int(W * 0.125), int(H * 0.705), int(H * 0.031))):
        for i, ch in enumerate(line):
            cy = y0 + i * step + step // 2
            g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.062), int(H * 0.025), (cx, cy))
            mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(126, 26, 19), depth=1.0, seed=5)
    save_pair(base, nrm, 'wuyueduzun')

def make_angtou():
    W, H = 512, 1536
    img = stone_canvas(W, H, seed=23, warm=True, bright=1.05)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('昂頭天外'):
        cy = int(H * 0.16 + i * H * 0.225)
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.52), int(H * 0.165), (int(W * 0.50), cy))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(124, 27, 20), depth=1.0, seed=8)
    save_pair(base, nrm, 'angtou')

# ---------------------------------------------------------------- horizontal plaques / steles
def make_plaque(name, text, w=1024, h=256, bg='stone', rtl=True, fg=(132, 28, 22), border=True, seed=2, fontpath=FONT_KAI, size=None):
    if bg == 'stone':
        img = stone_canvas(w, h, seed=seed, warm=True, bright=1.10)
    elif bg == 'dark':
        img = Image.new('RGB', (w, h), (23, 42, 39))
        n = fbm(h, w, 8.0, 4, seed) 
        a = np.asarray(img, dtype=np.float32) / 255.0 * (0.85 + 0.3 * n[..., None])
        img = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8), 'RGB')
    elif bg == 'wood':
        img = wood_canvas(w, h, seed=seed)
    else:
        img = Image.new('RGB', (w, h), bg)
    mask = Image.new('L', (w, h), 0)
    seq = text[::-1] if rtl else text
    n = len(seq); pad = int(w * 0.055); cw = (w - 2 * pad) / n
    fs = size or int(min(h * 0.66, cw * 0.92))
    for i, ch in enumerate(seq):
        cx = int(pad + cw * (i + 0.5)); cy = int(h * 0.5)
        g = draw_glyph_mask(w, h, ch, fontpath, int(fs * 0.88), int(fs * 0.88), (cx, cy))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    if border:
        dr = ImageDraw.Draw(mask)
        b = int(min(w, h) * 0.045)
        dr.rectangle([b, b, w - b, h - b], outline=255, width=max(2, int(h * 0.018)))
    if bg == 'dark' or bg == 'wood':
        # gold characters on dark lacquer plaque
        m = np.asarray(mask, dtype=np.float32) / 255.0
        b = np.asarray(img, dtype=np.float32) / 255.0
        gold = np.array(fg if fg != (132, 28, 22) else (218, 180, 96), dtype=np.float32) / 255.0
        out = b * (1 - m[..., None]) + gold[None, None, :] * m[..., None]
        hgt = m * 0.9
        nrm = normal_from_height(hgt, strength=2.0)
        base = Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8), 'RGB')
    else:
        base, nrm = paint_incision(img, mask, color=fg, depth=1.0, seed=seed + 3)
    save_pair(base, nrm, name)

def wood_canvas(w, h, seed=1):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    grain = fbm(h, w, 1.8, 4, seed) * 0.6 + 0.4 * (0.5 + 0.5 * np.sin((xx / w) * 90 + 9 * fbm(h, w, 3, 2, seed + 4)))
    a = np.stack([0.30 + 0.20 * grain, 0.12 + 0.09 * grain, 0.075 + 0.045 * grain], axis=-1)
    img = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8), 'RGB')
    dr = ImageDraw.Draw(img)
    for x in range(0, w, max(32, w // 8)):
        dr.line([(x, 0), (x, h)], fill=(36, 20, 13), width=2)
    return img

def make_stele_vertical(name, text, w=512, h=1024, fg=(128, 26, 20), top=0.10, bottom=0.92, small=None, seed=31, fontpath=FONT_KAI):
    img = stone_canvas(w, h, seed=seed, warm=True, bright=1.04)
    mask = Image.new('L', (w, h), 0)
    n = len(text); span = (bottom - top) * h; step = span / n
    for i, ch in enumerate(text):
        cy = int(top * h + step * (i + 0.5))
        g = draw_glyph_mask(w, h, ch, fontpath, int(w * 0.58), int(min(step * 0.86, w * 0.62)), (int(w * 0.5), cy))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    if small:
        for line, cx, y0 in small:
            for i, ch in enumerate(line):
                g = draw_glyph_mask(w, h, ch, FONT_KAI, int(w * 0.12), int(w * 0.12), (cx, int(y0 + i * w * 0.14)))
                mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=fg, depth=1.0, seed=seed + 2)
    save_pair(base, nrm, name)

def make_stele_horizontal(name, text, w=768, h=1024, sub=None, fg=(128, 26, 20), seed=41):
    img = stone_canvas(w, h, seed=seed, warm=True, bright=1.05)
    mask = Image.new('L', (w, h), 0)
    # vertical single column for 3-5 chars
    n = len(text); step = int(h * 0.78 / n)
    for i, ch in enumerate(text):
        cy = int(h * 0.11 + step * (i + 0.5))
        g = draw_glyph_mask(w, h, ch, FONT_KAI, int(w * 0.62), int(min(step * 0.82, w * 0.68)), (int(w * 0.5), cy))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    if sub:
        for i, ch in enumerate(sub):
            g = draw_glyph_mask(w, h, ch, FONT_KAI, int(w * 0.11), int(w * 0.11), (int(w * 0.86), int(h * 0.68 + i * w * 0.12)))
            mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=fg, depth=1.0, seed=seed + 4)
    save_pair(base, nrm, name)

def make_stele_tianxia():
    W, H = 768, 1536
    img = stone_canvas(W, H, seed=51, warm=True, bright=1.03)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('天下第一山'):
        cy = int(H * 0.09 + i * H * 0.155)
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.46), int(H * 0.125), (int(W * 0.44), cy))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    for i, ch in enumerate('丈人峰'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.10), int(W * 0.10), (int(W * 0.85), int(H * 0.73 + i * W * 0.13)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(126, 28, 20), depth=1.0, seed=54)
    save_pair(base, nrm, 'stele_tianxia')

def make_stele_gongbei():
    W, H = 1024, 640
    img = stone_canvas(W, H, seed=61, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('拱北石'):
        cx = int(W * 0.18 + i * W * 0.245); cy = int(H * 0.50)
        g = draw_glyph_mask(W, H, ch, FONT_XING, int(W * 0.21), int(H * 0.57), (cx, cy), angle=-4)
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    for i, ch in enumerate('探海石'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.045), int(W * 0.045), (int(W * 0.90), int(H * 0.50 + i * W * 0.06)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(120, 24, 18), depth=1.0, seed=64)
    save_pair(base, nrm, 'stele_gongbei')

def make_stele_jiding():
    W, H = 640, 384
    img = stone_canvas(W, H, seed=71, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('極頂'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.30), int(H * 0.62), (int(W * 0.33 + i * W * 0.34), int(H * 0.5)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(124, 26, 20), depth=1.0, seed=73)
    save_pair(base, nrm, 'stele_jiding')

def make_stele_taishanjiding():
    W, H = 768, 1024
    img = stone_canvas(W, H, seed=81, warm=True, bright=1.06)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('泰山極頂'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.27), int(H * 0.19), (int(W * 0.27 + i * W * 0.155), int(H * 0.24)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    for i, ch in enumerate('海拔1545米'):
        cw = int(W * 0.088)
        cx = int(W * 0.175 + i * W * 0.075)
        g = draw_glyph_mask(W, H, ch, FONT_SONG, cw, int(H * 0.12), (cx, int(H * 0.58)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    dr = ImageDraw.Draw(mask)
    dr.rectangle([int(W * 0.06), int(H * 0.04), int(W * 0.94), int(H * 0.96)], outline=180, width=4)
    base, nrm = paint_incision(img, mask, color=(124, 26, 20), depth=1.0, seed=83)
    save_pair(base, nrm, 'stele_taishanjiding')

def make_small_rock_inscr():
    # 果然似我 — horizontal 4-char rock inscription (t306)
    W, H = 768, 512
    img = stone_canvas(W, H, seed=91, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('果然似我'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.19), int(H * 0.46), (int(W * 0.19 + i * W * 0.205), int(H * 0.52)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(126, 26, 20), depth=1.0, seed=93)
    save_pair(base, nrm, 'stele_guoran')


def make_wood():
    W = H = 512
    a = np.asarray(wood_canvas(W, H, seed=5), dtype=np.float32) / 255.0
    hgt = fbm(H, W, 22, 4, 5) * 0.8 + 0.2 * fbm(H, W, 2, 2, 9)
    nrm = normal_from_height(hgt, strength=1.4)
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(TEX, 'wood_base.jpg'), quality=88)
    nrm.save(os.path.join(TEX, 'wood_normal.jpg'), quality=88)
    print('  wrote wood')

def make_cloudsea():
    W = H = 1024
    a = norm01(fbm(H, W, 3.0, 5, 177, 0.55))
    a = np.clip((a - 0.36) * 2.5, 0, 1) ** 1.25
    b = fbm(H, W, 9.0, 3, 188)
    alpha = np.clip(a * (0.55 + 0.65 * b), 0, 1)
    shade = 0.84 + 0.16 * fbm(H, W, 6.0, 3, 199)
    rgb = np.stack([0.93 * shade, 0.96 * shade, 1.0 * shade], axis=-1)
    out = np.concatenate([rgb, alpha[..., None]], axis=-1)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(TEX, 'cloudsea.png'))
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    r = np.sqrt((xx - 128) ** 2 + (yy - 128) ** 2) / 128.0
    glow = np.clip(1.0 - r, 0, 1) ** 2.2
    rgb = np.stack([np.ones_like(glow), 0.83 + 0.1 * glow, 0.62 + 0.2 * glow], axis=-1)
    out = np.concatenate([rgb, glow[..., None]], axis=-1)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(TEX, 'sun_glow.png'))
    print('  wrote cloudsea, sun_glow')


def main():
    print('textures ->', TEX)
    make_wuyueduzun()
    make_angtou()
    make_plaque('plaque_chixiu', '敕修玉皇頂', w=1024, h=256, bg='stone', rtl=True, seed=101)
    make_plaque('plaque_taishanjiding', '泰山極頂', w=768, h=256, bg='stone', rtl=True, seed=103)
    make_plaque('plaque_chaiwang', '柴望遺風', w=1024, h=256, bg='dark', rtl=True, fg=(218, 180, 96), seed=105)
    make_stele_vertical('stele_gudengfengtai', '古登封臺', w=512, h=1024, seed=111)
    make_stele_vertical('stele_yuhuangding', '玉皇頂', w=512, h=1024, seed=113)
    make_stele_horizontal('stele_riguanfeng', '日觀峰', w=512, h=1024, seed=115)
    make_stele_tianxia()
    make_stele_gongbei()
    make_stele_jiding()
    make_stele_taishanjiding()
    make_stele_vertical('stele_xiongzhi', '雄峙天東', w=512, h=1024, seed=117)
    make_stele_vertical('stele_kongzi', '孔子小天下處', w=512, h=1280, seed=119)
    make_stele_vertical('stele_denggao', '登高壯觀天地寬', w=640, h=1664, seed=121)
    make_stele_vertical('stele_jueding', '絕頂', w=512, h=640, seed=123)
    make_stele_vertical('stele_yangquan', '仰觀俯察', w=512, h=1024, seed=125)
    make_small_rock_inscr()
    make_wood()
    make_cloudsea()
    print('done')


if __name__ == '__main__':
    main()