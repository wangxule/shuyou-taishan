# -*- coding: utf-8 -*-
"""R2 plaque / stele / couplet / 彩画 / foliage-card textures for 红门宫.

Text audit (R2): all horizontal plaques are written RIGHT-TO-LEFT (traditional plaque
custom), using traditional glyphs.  Evidence: photo crops in .tmp/r2 (yt_plaque -> 處臨登子孔,
yt_couplet -> 階天; hm1_gate_full -> 宮門紅 / 步初巖瞻; pano).  Columns read top-to-bottom.
This script draws the glyphs in screen order (left->right = reversed phrase for RTL).
Normal maps are derived from the ink mask so plaque/stele characters read as raised relief.
Run: python make_textures.py
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
os.makedirs(OUT, exist_ok=True)
FONT_KAI = r"C:\Windows\Fonts\STKAITI.TTF"
FONT_SONG = r"C:\Windows\Fonts\simsun.ttc"

def fit_font(text, target_w, target_h, path=FONT_KAI, max_size=400):
    size = max_size
    while size > 12:
        f = ImageFont.truetype(path, size)
        box = f.getbbox(text)
        w = box[2] - box[0]; h = box[3] - box[1]
        if w <= target_w and h <= target_h:
            return f, box
        size -= 2
    return ImageFont.truetype(path, 12), (0, 0, 0, 0)

def draw_centered(d, text, W, H, fill, font_path=FONT_KAI, margin=0.10, spacing=0.0):
    target_w = W * (1 - 2 * margin); target_h = H * (1 - 2 * margin)
    f, box = fit_font(text, target_w, target_h, font_path)
    w = box[2] - box[0]; h = box[3] - box[1]
    if spacing and len(text) > 1:
        chars = list(text)
        widths = [f.getbbox(c)[2] - f.getbbox(c)[0] for c in chars]
        total = sum(widths) + spacing * (len(chars) - 1)
        x = (W - total) / 2
        for c, cw in zip(chars, widths):
            bb = f.getbbox(c)
            y = (H - (bb[3] - bb[1])) / 2 - bb[1]
            d.text((x - bb[0], y), c, font=f, fill=fill)
            x += cw + spacing
    else:
        x = (W - w) / 2 - box[0]
        y = (H - h) / 2 - box[1]
        d.text((x, y), text, font=f, fill=fill)

def normal_from_ink(rgb_path, out_path, strength=3.2, blur=1.6):
    """Raised relief normal map from ink mask (text = high)."""
    im = Image.open(rgb_path).convert("RGB")
    a = np.asarray(im).astype(np.float32) / 255.0
    # ink mask = distance from the most common (background) colour
    h, w = a.shape[:2]
    med = np.median(a.reshape(-1, 3), axis=0)
    dist = np.sqrt(((a - med) ** 2).sum(axis=2))
    ink = np.clip(dist * 2.4, 0, 1)
    him = Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    hh = np.asarray(him).astype(np.float32) / 255.0
    gx = np.zeros_like(hh); gy = np.zeros_like(hh)
    gx[:, 1:-1] = (hh[:, 2:] - hh[:, :-2]) * 0.5
    gy[1:-1, :] = (hh[2:, :] - hh[:-2, :]) * 0.5
    nx = -gx * strength * 6.0
    ny = gy * strength * 6.0
    nz = np.ones_like(hh)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    Image.fromarray((np.clip(n, 0, 1) * 255).astype(np.uint8)).save(out_path)

def plaque(name, text, W, H, bg, fg, border, margins=0.12, spacing=0, font=FONT_KAI,
           rtl=True, normal=True):
    """text is the semantic phrase. rtl=True draws it in screen order right->left."""
    screen = "".join(reversed(text)) if rtl else text
    scale = 2
    im = Image.new("RGB", (W * scale, H * scale), bg)
    d = ImageDraw.Draw(im)
    dark = (max(0, bg[0] - 22), max(0, bg[1] - 22), max(0, bg[2] - 22))
    light = (min(255, bg[0] + 20), min(255, bg[1] + 20), min(255, bg[2] + 20))
    for t, col, wd in [(0, border, 5), (7, light, 2), (14, dark, 4), (20, border, 2)]:
        d.rectangle([t * scale, t * scale, W * scale - t * scale - 1, H * scale - t * scale - 1],
                    outline=col, width=wd * scale)
    # corner bosses
    for cx in (24, W - 24):
        for cy in (24, H - 24):
            d.ellipse([(cx - 8) * scale, (cy - 8) * scale, (cx + 8) * scale, (cy + 8) * scale],
                      fill=border)
    draw_centered(d, screen, W * scale, H * scale, fg, font_path=font, margin=margins, spacing=spacing * scale)
    im = im.resize((W, H), Image.LANCZOS)
    im.save(os.path.join(OUT, name + ".png"))
    if normal:
        normal_from_ink(os.path.join(OUT, name + ".png"), os.path.join(OUT, name + "_n.png"))
    print("wrote", name, screen)

def vertical(name, text, W, H, bg, fg, border=None, font=FONT_KAI, normal=True, size_scale=0.82):
    scale = 2
    im = Image.new("RGB", (W * scale, H * scale), bg)
    d = ImageDraw.Draw(im)
    if border:
        d.rectangle([4 * scale, 4 * scale, W * scale - 5 * scale, H * scale - 5 * scale], outline=border, width=3 * scale)
    n = len(text)
    cell = (H * scale) / (n + 0.7)
    f = ImageFont.truetype(font, int(cell * size_scale))
    for i, c in enumerate(text):
        bb = f.getbbox(c); cw = bb[2] - bb[0]; ch = bb[3] - bb[1]
        x = (W * scale - cw) / 2 - bb[0]
        y = (i + 0.35) * cell + (cell - ch) / 2 - bb[1]
        d.text((x, y), c, font=f, fill=fg)
    im.resize((W, H), Image.LANCZOS).save(os.path.join(OUT, name + ".png"))
    if normal:
        normal_from_ink(os.path.join(OUT, name + ".png"), os.path.join(OUT, name + "_n.png"))
    print("wrote", name, text)

GOLD = (224, 180, 72); GOLD_HI = (247, 214, 120); RED_TXT = (150, 30, 22)
STONE = (196, 188, 168); WHITE_PANEL = (214, 206, 184)

# ---- blue / dark plaques (all RTL) -------------------------------------------
plaque("plaque_hongmen", "紅門", 560, 300, (24, 54, 98), (238, 234, 220), GOLD, margins=0.10, spacing=40)
plaque("plaque_feiyun", "飛雲閣", 620, 300, (20, 30, 48), GOLD_HI, GOLD, margins=0.10, spacing=24)
plaque("plaque_hongmengong", "紅門宮", 640, 280, (76, 18, 12), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_zhanyan", "瞻巖初步", 640, 280, WHITE_PANEL, RED_TXT, (145, 118, 80), margins=0.12, spacing=18)
plaque("plaque_taishanshengmu", "泰山聖母", 520, 240, (24, 54, 98), GOLD_HI, GOLD, margins=0.10, spacing=16)
plaque("plaque_xianyouwanfang", "顯佑萬方", 520, 240, (24, 54, 98), GOLD_HI, GOLD, margins=0.10, spacing=16)
plaque("plaque_mile", "彌勒殿", 560, 280, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_mileyuan", "彌勒院", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_yuanjun", "元君殿", 560, 280, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_qiezhi", "且止亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_hejun", "合雲亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_gengyi", "更衣亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_nanchuan", "南穿堂", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)

# ---- stone carved plaques (red text on pale granite, RTL) -------------------
plaque("plaque_yitianmen", "一天門", 620, 300, STONE, RED_TXT, (120, 108, 88), margins=0.10, spacing=26)
plaque("plaque_kongzi", "孔子登臨處", 1100, 300, STONE, RED_TXT, (120, 108, 88), margins=0.08, spacing=20)
plaque("plaque_tianjie", "天階", 560, 300, STONE, RED_TXT, (120, 108, 88), margins=0.12, spacing=30)

# ---- vertical couplets (top -> bottom). 上联 = 素王… on the RIGHT (east) ----
vertical("couplet_south", "素王獨步傳千古", 160, 1100, STONE, RED_TXT, border=(140, 126, 104))
vertical("couplet_north", "聖主遙臨慶萬年", 160, 1100, STONE, RED_TXT, border=(140, 126, 104))

# ---- steles (vertical, top -> bottom) --------------------------------------
vertical("stele_diyishan", "第一山", 420, 900, STONE, RED_TXT, border=(150, 142, 122))
vertical("stele_denggaobizi", "登高必自", 420, 900, STONE, RED_TXT, border=(150, 142, 122))

# ---- 彩画带: 旋子 + 枋心 (blue/green/gold, Qing style) ----------------------
def caihua():
    W, H = 1024, 128
    im = Image.new("RGB", (W, H), (22, 48, 82))
    d = ImageDraw.Draw(im)
    darkb = (16, 34, 60)
    # 箍头 (end bands) with gold/blue/green stripes
    for x0 in (0, W - 90):
        d.rectangle([x0, 0, x0 + 90, H], fill=(24, 88, 68))
        for k, col in enumerate([(204, 168, 78), (24, 52, 92), (204, 168, 78), (24, 88, 68)]):
            d.rectangle([x0 + 8 + k * 20, 8, x0 + 22 + k * 20, H - 8], fill=col)
        d.rectangle([x0, 0, x0 + 90, H], outline=(214, 178, 88), width=4)
    # 藻头: 旋子 circles (both sides)
    for side in (0, 1):
        cx0 = 160 + side * 500
        for k in range(3):
            cx = cx0 + k * 76
            r = 34 - k * 6
            cy = H // 2
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(24, 88, 68), outline=(214, 178, 88), width=3)
            d.ellipse([cx - r + 9, cy - r + 9, cx + r - 9, cy + r - 9], fill=(28, 56, 100), outline=(228, 196, 108), width=2)
            d.ellipse([cx - r + 18, cy - r + 18, cx + r - 18, cy + r - 18], fill=(212, 170, 76))
    # 枋心: central long panel with 云龙-ish gold curls on dark blue
    xa, xb = 310, 714
    d.rectangle([xa, 12, xb, H - 12], fill=darkb, outline=(214, 178, 88), width=4)
    d.rectangle([xa + 6, 18, xb - 6, H - 18], outline=(86, 152, 124), width=2)
    for k in range(6):
        cx = xa + 40 + k * 58
        cy = H // 2 + (10 if k % 2 else -10)
        d.arc([cx - 30, cy - 26, cx + 30, cy + 26], 200, 340, fill=(236, 200, 96), width=5)
        d.arc([cx - 18, cy - 12, cx + 18, cy + 12], 20, 160, fill=(240, 212, 122), width=4)
        d.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=(240, 208, 110))
    # gold top/bottom trim
    d.rectangle([0, 0, W, 8], fill=(204, 168, 78))
    d.rectangle([0, H - 8, W, H], fill=(204, 168, 78))
    im.save(os.path.join(OUT, "caihua.png"))
    # small band for 平板枋
    im2 = Image.new("RGB", (512, 64), (22, 48, 82))
    d2 = ImageDraw.Draw(im2)
    for i in range(8):
        x = i * 64
        d2.rectangle([x + 4, 6, x + 60, 58], outline=(214, 178, 88), width=3)
        d2.ellipse([x + 18, 14, x + 46, 46], fill=(24, 88, 68), outline=(214, 178, 88), width=2)
        d2.ellipse([x + 26, 22, x + 38, 36], fill=(212, 170, 76))
    im2.save(os.path.join(OUT, "caihua_small.png"))
    print("wrote caihua")

caihua()

# ---- foliage card textures (RGBA, alpha clip) -------------------------------
import random
random.seed(42)

def _leafcard(draw, W, H, kind):
    cx = W // 2
    if kind == "cypress":
        # dense fan of 侧柏 scale-leaf sprays (two layers)
        fronds = []
        for layer in range(2):
            n = 9 if layer == 0 else 8
            for k in range(n):
                ang = -1.18 + 2.36 * (k + 0.5 * layer) / n + random.uniform(-0.07, 0.07)
                L = H * random.uniform(0.66, 0.94)
                fronds.append((cx + math_sin(ang) * 22, H * 0.95, cx + math_sin(ang) * L,
                               H * 0.95 - math_cos(ang) * L * 0.94, ang))
        for (x0, y0, x1, y1, ang) in fronds:
            draw.line([x0, y0, x1, y1], fill=(56, 46, 28, 255), width=6)
            n = 32
            for i in range(1, n + 1):
                t = i / n
                px = x0 + (x1 - x0) * t; py = y0 + (y1 - y0) * t
                w = (1 - t * 0.5) * 26
                for s in (-1, 1):
                    g = random.randint(0, 24)
                    col = (34 + g, 66 + g + random.randint(0, 20), 22 + g // 2, 255)
                    ex = px + s * w * random.uniform(0.55, 1.0)
                    ey = py - w * random.uniform(0.25, 0.75)
                    draw.line([px, py, ex, ey], fill=col, width=random.randint(6, 11))
                    draw.ellipse([ex - 6, ey - 5, ex + 6, ey + 5], fill=col)
                    draw.ellipse([px + s * w * .35 - 4, py - 4, px + s * w * .35 + 4, py + 3], fill=col)
        for k in range(26):
            a = random.uniform(-1.25, 1.25)
            l = random.uniform(50, 110)
            bx, by = cx + math_sin(a) * H * 0.12, H * 0.72 + random.uniform(-40, 60)
            draw.line([bx, by, bx + math_sin(a) * l, by - math_cos(a) * l * 0.8],
                      fill=(40 + random.randint(0, 22), 78 + random.randint(0, 26), 28, 255), width=random.randint(5, 9))
        for k in range(16):
            a = random.uniform(-1.0, 1.0)
            l = random.uniform(46, 90)
            draw.line([cx, H * 0.16, cx + math_sin(a) * l, H * 0.16 - math_cos(a) * l],
                      fill=(48 + random.randint(0, 22), 86 + random.randint(0, 24), 30, 255), width=random.randint(5, 8))
    elif kind == "pine":
        # 5 main branchlets, each ending in dense needle fans
        tips = [(W * 0.20, H * 0.40), (W * 0.38, H * 0.27), (W * 0.55, H * 0.25),
                (W * 0.72, H * 0.33), (W * 0.84, H * 0.48), (W * 0.30, H * 0.55), (W * 0.62, H * 0.47)]
        for (tx, ty) in tips:
            mx, my = cx + (tx - cx) * 0.45 + random.uniform(-18, 18), H * 0.9 - (H * 0.9 - ty) * 0.42
            draw.line([cx, H * 0.94, mx, my], fill=(64, 46, 30, 255), width=7)
            draw.line([mx, my, tx, ty], fill=(64, 46, 30, 255), width=5)
            for k in range(120):
                a = random.uniform(0, 6.2832)
                l = random.uniform(30, 84)
                g = random.randint(0, 26)
                col = (22 + g, 58 + g, 32 + g // 2, 255)
                draw.line([tx, ty, tx + math_sin(a) * l, ty - math_cos(a) * l * 0.86], fill=col,
                          width=random.choice([3, 3, 4]))
            # short needles along branchlet
            for t in (0.35, 0.55, 0.75):
                px = mx + (tx - mx) * t; py = my + (ty - my) * t
                for k in range(26):
                    a = random.uniform(0, 6.2832); l = random.uniform(22, 50)
                    draw.line([px, py, px + math_sin(a) * l, py - math_cos(a) * l],
                              fill=(26 + random.randint(0, 20), 64 + random.randint(0, 22), 34, 255), width=2)
    elif kind == "huai":
        # 5 pinnate compound leaves (国槐) with paired oval leaflets
        for st in range(5):
            bx = W * (0.16 + 0.17 * st); by = H * 0.98
            ang = -0.62 + st * 0.31 + random.uniform(-0.07, 0.07)
            L = H * random.uniform(0.72, 0.92)
            ex = bx + math_sin(ang) * L; ey = by - math_cos(ang) * L
            draw.line([bx, by, ex, ey], fill=(72, 94, 44, 255), width=5)
            for i in range(1, 11):
                t = i / 11.0
                px = bx + (ex - bx) * t; py = by + (ey - by) * t
                for s in (-1, 1):
                    lx = px + s * 54 * (1 - t * 0.25); ly = py - 30 * (1 - t * 0.2)
                    g = random.randint(0, 22)
                    col = (56 + g, 102 + g, 34 + g // 2, 255)
                    ell = Image.new("RGBA", (76, 44), (0, 0, 0, 0))
                    ed = ImageDraw.Draw(ell)
                    ed.ellipse([2, 8, 74, 38], fill=col)
                    ed.line([8, 23, 66, 23], fill=(40 + g, 78 + g, 30, 255), width=2)
                    ell = ell.rotate(random.uniform(-58, 58), expand=True)
                    draw._image.alpha_composite(ell, (int(lx - ell.width / 2), int(ly - ell.height / 2)))
            draw.ellipse([ex - 22, ey - 16, ex + 22, ey + 16], fill=(62, 110, 38, 255))
        for k in range(30):
            ex = W * 0.5 + random.randint(-150, 150); ey = H * 0.18 + random.randint(-70, 90)
            draw.ellipse([ex, ey, ex + 40, ey + 22], fill=(56 + random.randint(0, 20), 104, 40, 255))
    return True

import math
def math_sin(a): return math.sin(a)
def math_cos(a): return math.cos(a)

for kind in ("cypress", "pine", "huai"):
    S = 1024
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    _leafcard(d, S, S, kind)
    # soften & slight colour bloom
    im = im.resize((512, 512), Image.LANCZOS)
    im.save(os.path.join(OUT, "leaf_" + kind + ".png"))
    print("wrote leaf_" + kind)

# ---- fx: smoke wisp, halo glow, light shaft (RGBA) --------------------------
def fx_smoke():
    W, H = 256, 512
    yy = np.linspace(0, 1, H)[:, None]
    xx = np.linspace(0, 1, W)[None, :]
    n = np.random.rand(12, 6).astype(np.float32)
    ni = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255
    wob = 0.5 + 0.22 * np.sin(yy * 7 + ni * 2.2) * yy
    radial = np.exp(-((xx - wob) ** 2) / (0.008 + 0.12 * yy))
    alpha = np.clip(radial * np.clip(1 - yy, 0, 1) * (0.35 + 0.65 * ni), 0, 1) * 0.55
    rgb = np.ones((H, W, 3), np.float32) * np.array([0.9, 0.86, 0.78])
    arr = np.dstack([rgb * 255, alpha * 255]).astype(np.uint8)
    Image.fromarray(arr, "RGBA").save(os.path.join(OUT, "fx_smoke.png"))

def fx_halo():
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S * 2 - 1
    r = np.sqrt(xx * xx + yy * yy)
    a = np.clip(1 - r, 0, 1) ** 2.2
    a = a * 0.85
    glow = np.zeros((S, S, 4), np.float32)
    glow[:, :, 0] = 1.0; glow[:, :, 1] = 0.82; glow[:, :, 2] = 0.42
    glow[:, :, 3] = a
    Image.fromarray((glow * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "fx_halo.png"))

def fx_shaft():
    W, H = 128, 512
    xx = np.linspace(-1, 1, W)[None, :]
    yy = np.linspace(0, 1, H)[:, None]
    a = np.exp(-(xx ** 2) / (0.25 + 0.5 * (1 - yy))) * (1 - yy) ** 1.2 * 0.5
    arr = np.zeros((H, W, 4), np.float32)
    arr[:, :, 0] = 1.0; arr[:, :, 1] = 0.86; arr[:, :, 2] = 0.6; arr[:, :, 3] = a
    Image.fromarray((arr * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "fx_shaft.png"))

fx_smoke(); fx_halo(); fx_shaft()
print("done")


# ---- R2 audit-additions: 红门宫坊联 / 天阶坊联 / 一天门侧碑 / 飞云阁三额 -----
vertical("couplet_fang_upper", "萬壑泉聲沉寶磬", 160, 1100, (146, 72, 48), GOLD_HI, border=None, size_scale=0.78)
vertical("couplet_fang_lower", "千峰雲影護禪關", 160, 1100, (146, 72, 48), GOLD_HI, border=None, size_scale=0.78)
vertical("couplet_tj_upper", "人間靈應無雙境", 160, 1100, STONE, RED_TXT, border=(140, 126, 104))
vertical("couplet_tj_lower", "天下巍巖第一山", 160, 1100, STONE, RED_TXT, border=(140, 126, 104))
vertical("stele_tianxiaqiguan", "天下奇觀", 420, 900, STONE, RED_TXT, border=(150, 142, 122))
vertical("stele_panluqigongchu", "盤路起工處", 420, 900, STONE, RED_TXT, border=(150, 142, 122))
plaque("plaque_pumen", "普門圓應", 620, 280, (20, 30, 48), GOLD_HI, GOLD, margins=0.11, spacing=22)
plaque("plaque_pengyuan", "蓬元洞天", 640, 280, STONE, RED_TXT, (120, 108, 88), margins=0.10, spacing=24)
vertical("plaque_tiyun", "梯雲", 260, 560, (20, 30, 48), GOLD_HI, border=GOLD, size_scale=0.78)
print("wrote R2 audit extra plaques")



def fang_luokuan():
    """红门宫坊落款（据 tsgw 2023 页）: 康熙癸己秋月吉立 / 山西汾州府汾阳县 — two small vertical columns."""
    from PIL import ImageFont
    W, H = 360, 640
    im = Image.new("RGB", (W, H), (214, 206, 184))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT_KAI, 38)
    col1 = "康熙癸己秋月吉立"
    col2 = "山西汾州府汾阳县"
    for i, c in enumerate(col1):
        d.text((250, 24 + i * 48), c, font=f, fill=(120, 30, 20))
    for i, c in enumerate(col2):
        d.text((70, 70 + i * 48), c, font=f, fill=(120, 30, 20))
    im.save(os.path.join(OUT, "fang_luokuan.png"))
    normal_from_ink(os.path.join(OUT, "fang_luokuan.png"), os.path.join(OUT, "fang_luokuan_n.png"))
    print("wrote fang_luokuan")

fang_luokuan()
vertical("stele_ruyunyoulu", "入雲有路", 420, 900, STONE, RED_TXT, border=(150, 142, 122))

