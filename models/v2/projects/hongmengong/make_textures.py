# -*- coding: utf-8 -*-
"""Generate plaque, stele and couplet textures for the Hongmen Palace model.
Run with system Python (Pillow) before build.py:  python make_textures.py
Texts follow the gazetteer transcriptions in research/v2/hongmengong-model.md.
"""
from PIL import Image, ImageDraw, ImageFont
import os, random

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
os.makedirs(OUT, exist_ok=True)
FONT_KAI = r"C:\Windows\Fonts\STKAITI.TTF"
FONT_HEI = r"C:\Windows\Fonts\simhei.ttf"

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
    # per-character placement if spacing (horizontal)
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

def plaque(name, text, W, H, bg, fg, border, margins=0.12, spacing=0, font=FONT_KAI):
    scale = 2
    im = Image.new("RGB", (W * scale, H * scale), bg)
    d = ImageDraw.Draw(im)
    # subtle edge shading + gold double border
    for t, col in [(0, border), (6, border), (16, (max(0, bg[0]-18), max(0, bg[1]-18), max(0, bg[2]-18)))]:
        d.rectangle([t*scale, t*scale, W*scale-t*scale-1, H*scale-t*scale-1], outline=col, width=(3 if t < 10 else 5)*scale)
    draw_centered(d, text, W*scale, H*scale, fg, font_path=font, margin=margins, spacing=spacing*scale)
    im = im.resize((W, H), Image.LANCZOS)
    im.save(os.path.join(OUT, name + ".png"))
    print("wrote", name)

def vertical(name, text, W, H, bg, fg, border=None, font=FONT_KAI):
    """Vertical couplet/stele: characters top to bottom."""
    scale = 2
    im = Image.new("RGB", (W*scale, H*scale), bg)
    d = ImageDraw.Draw(im)
    if border:
        d.rectangle([4*scale,4*scale,W*scale-5*scale,H*scale-5*scale], outline=border, width=3*scale)
    n = len(text)
    cell = (H*scale) / (n + 0.7)
    f = ImageFont.truetype(font, int(cell * 0.82))
    for i, c in enumerate(text):
        bb = f.getbbox(c); cw = bb[2]-bb[0]; ch = bb[3]-bb[1]
        x = (W*scale - cw)/2 - bb[0]
        y = (i + 0.35) * cell + (cell - ch)/2 - bb[1]
        d.text((x, y), c, font=f, fill=fg)
    im.resize((W, H), Image.LANCZOS).save(os.path.join(OUT, name + ".png"))
    print("wrote", name)

GOLD = (224, 180, 72)
GOLD_HI = (247, 214, 120)
RED_TXT = (150, 30, 22)
STONE = (196, 188, 168)

# --- blue / dark plaques ---
plaque("plaque_hongmen", "红门", 560, 300, (24, 54, 98), (236, 232, 214), GOLD, margins=0.10, spacing=40)
plaque("plaque_feiyun", "飞云阁", 620, 300, (20, 30, 48), GOLD_HI, GOLD, margins=0.10, spacing=24)
plaque("plaque_hongmengong", "红门宫", 640, 280, (76, 18, 12), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_zhanyan", "瞻岩初步", 640, 280, (24, 58, 104), (238, 232, 210), GOLD, margins=0.12, spacing=18)
plaque("plaque_taishanshengmu", "泰山圣母", 520, 240, (24, 54, 98), GOLD_HI, GOLD, margins=0.10, spacing=16)
plaque("plaque_xianyouwanfang", "显佑万方", 520, 240, (24, 54, 98), GOLD_HI, GOLD, margins=0.10, spacing=16)
plaque("plaque_mile", "弥勒殿", 560, 280, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_mileyuan", "弥勒院", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_yuanjun", "元君殿", 560, 280, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=24)
plaque("plaque_qiezhi", "且止亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_hejun", "合云亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_gengyi", "更衣亭", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)
plaque("plaque_nanchuan", "南穿堂", 480, 240, (20, 30, 48), GOLD_HI, GOLD, margins=0.12, spacing=20)

# --- stone carved plaques (red text on pale granite) ---
plaque("plaque_yitianmen", "一天门", 620, 300, STONE, RED_TXT, (120, 108, 88), margins=0.10, spacing=26)
plaque("plaque_kongzi", "孔子登临处", 1100, 300, STONE, RED_TXT, (120, 108, 88), margins=0.08, spacing=20)
plaque("plaque_tianjie", "天阶", 560, 300, STONE, RED_TXT, (120, 108, 88), margins=0.12, spacing=30)

# --- vertical couplets (stone posts) ---
vertical("couplet_south", "素王独步传千古", 160, 1100, STONE, RED_TXT, border=(140,126,104))
vertical("couplet_north", "圣主遥临庆万年", 160, 1100, STONE, RED_TXT, border=(140,126,104))

# --- steles ---
vertical("stele_diyishan", "第一山", 420, 900, STONE, RED_TXT, border=(150,142,122))
vertical("stele_denggaobizi", "登高必自", 420, 900, STONE, RED_TXT, border=(150,142,122))

# --- 彩画 band (simple blue/green/gold Qing-style painted architrave) ---
def caihua():
    W, H = 1024, 128
    im = Image.new("RGB", (W, H), (22, 54, 92))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 10], fill=(160, 120, 40))
    d.rectangle([0, H-10, W, H], fill=(160, 120, 40))
    # alternating lozenge panels
    for i in range(4):
        x0 = i * W // 4 + 14
        d.rectangle([x0, 16, x0 + W//4 - 28, H-16], outline=(212, 178, 88), width=3, fill=(18, 92, 68))
        cx = x0 + (W//4 - 28)//2; cy = H//2
        for k in range(3):
            r = 26 - k*6
            d.polygon([(cx, cy-r), (cx+r, cy), (cx, cy+r), (cx-r, cy)], fill=(28 + k*40, 80 + k*20, 110), outline=(230, 196, 96))
    im.save(os.path.join(OUT, "caihua.png"))
    print("wrote caihua")
caihua()
print("done")
