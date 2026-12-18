# -*- coding: utf-8 -*-
"""Round-2 inscription textures per independent audit (research/v2/inscriptions.md, 2026-12-18).
Traditional characters, right-to-left horizontal (traditional), vertical top-bottom; couplets upper-right.
"""
import os, math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
KAI = r'C:\Windows\Fonts\STKAITI.TTF'
XING = r'C:\Windows\Fonts\STXINGKA.TTF'
SONG = r'C:\Windows\Fonts\STSONG.TTF'

def plaque(name, text, vertical=False, size=None, bg=(24, 38, 62), fg=(228, 194, 108), stone=False):
    """text = 规范释文 (reading order). Horizontal: drawn RTL (reversed); vertical: top->bottom."""
    if size is None:
        size = (256, 512) if vertical else (512, 256)
    W, H = size
    if stone:
        bg = (128, 132, 128)
        fg = (40, 42, 40)
    im = Image.new('RGB', (W, H), bg)
    dr = ImageDraw.Draw(im)
    if not stone:
        for i in range(H):
            dr.line([(0, i), (W, i)], fill=(bg[0] + int(12 * i / H), bg[1] + int(10 * i / H), bg[2] + int(8 * i / H)))
    # ornate frame
    if stone:
        dr.rectangle([4, 4, W - 5, H - 5], outline=(70, 72, 68), width=6)
        dr.rectangle([12, 12, W - 13, H - 13], outline=(96, 98, 92), width=2)
    else:
        dr.rectangle([6, 6, W - 7, H - 7], outline=(170, 128, 54), width=10)
        dr.rectangle([16, 16, W - 17, H - 17], outline=(236, 200, 112), width=3)
    n = len(text)
    seq = list(text)
    if not vertical:
        seq = seq[::-1]          # right-to-left
    if vertical:
        fs = min(int((H - 70) / n * 0.92), int(W * 0.72))
        f = ImageFont.truetype(KAI, fs)
        for i, ch in enumerate(seq):
            bb = dr.textbbox((0, 0), ch, font=f)
            tw = bb[2] - bb[0]; th = bb[3] - bb[1]
            dr.text(((W - tw) / 2 - bb[0], 30 + i * (H - 60) / n + ((H - 60) / n - th) / 2 - bb[1]), ch, font=f, fill=fg)
    else:
        fs = min(int(W * 0.82 / n), int(H * 0.68))
        f = ImageFont.truetype(KAI, fs)
        for i, ch in enumerate(seq):
            bb = dr.textbbox((0, 0), ch, font=f)
            tw = bb[2] - bb[0]; th = bb[3] - bb[1]
            dr.text((W * (i + 0.5) / n - tw / 2 - bb[0], (H - th) / 2 - bb[1]), ch, font=f, fill=fg)
    im = im.filter(ImageFilter.GaussianBlur(0.4))
    im.save(os.path.join(OUT, name + '.png'))
    print('plaque', name, text)

def couplet(name, text):
    W, H = 128, 1024
    im = Image.new('RGB', (W, H), (30, 26, 22))
    dr = ImageDraw.Draw(im)
    dr.rectangle([3, 3, W - 4, H - 4], outline=(132, 104, 66), width=4)
    n = len(text); fs = int((H - 20) / n * 0.82); f = ImageFont.truetype(KAI, fs)
    for i, ch in enumerate(text):
        bb = dr.textbbox((0, 0), ch, font=f)
        dr.text(((W - (bb[2] - bb[0])) / 2 - bb[0], 12 + i * (H - 20) / n), ch, font=f, fill=(220, 192, 120))
    im.save(os.path.join(OUT, name + '.png'))
    print('couplet', name, text)

def stele(name, title, lines, note=None):
    """Vertical steles: title on the right, body columns right->left. 'lines' are full column strings."""
    W, H = 384, 768
    im = Image.new('RGB', (W, H), (64, 66, 63)); dr = ImageDraw.Draw(im)
    rnd = random.Random(hash(name) & 0xffff)
    px = im.load()
    for y in range(H):
        for x in range(W):
            n = rnd.randint(-14, 14); px[x, y] = (64 + n, 66 + n, 63 + n)
    dr.rectangle([12, 12, W - 13, H - 13], outline=(150, 150, 140), width=3)
    ft = ImageFont.truetype(KAI, 42)
    for i, ch in enumerate(title):
        dr.text((W - 60, 28 + i * 46), ch, font=ft, fill=(214, 208, 188))
    fb = ImageFont.truetype(SONG, 23)
    for ci, col in enumerate(lines):
        x = W - 112 - ci * 42
        if x < 14: break
        for ri, ch in enumerate(col[:27]):
            dr.text((x, 30 + ri * 26), ch, font=fb, fill=(180, 176, 154))
    if note:
        fn = ImageFont.truetype(SONG, 18)
        dr.text((18, H - 42), note, font=fn, fill=(160, 156, 138))
    im = im.filter(ImageFilter.GaussianBlur(0.35))
    im.save(os.path.join(OUT, name + '.png'))
    print('stele', name, title)

def weathered():
    W, H = 384, 768
    im = Image.new('RGB', (W, H), (70, 72, 68)); dr = ImageDraw.Draw(im)
    rnd = random.Random(4242)
    px = im.load()
    for y in range(H):
        for x in range(W):
            n = rnd.randint(-16, 16); px[x, y] = (70 + n, 72 + n, 68 + n)
    dr.rectangle([12, 12, W - 13, H - 13], outline=(140, 140, 130), width=3)
    # eroded traces: faint broken columns, unreadable
    for c in range(6):
        x = W - 60 - c * 44
        for r in range(24):
            if rnd.random() < 0.55:
                w = rnd.randint(10, 22); h = rnd.randint(3, 9)
                fn = ImageFont.truetype(SONG, rnd.randint(16, 26))
                dr.text((x + rnd.randint(-4, 4), 40 + r * 27), rnd.choice('一二三山天人在大德'),
                        font=fn, fill=(92 + rnd.randint(-8, 8), 94 + rnd.randint(-8, 8), 88))
    im = im.filter(ImageFilter.GaussianBlur(0.8))
    im.save(os.path.join(OUT, 'stele_weathered.png'))
    print('stele weathered')

def relief_dragon():
    """Carved stone relief panel for 岱庙坊 centre (audit D-09: no inscription board exists)."""
    W, H = 512, 256
    im = Image.new('RGB', (W, H), (126, 128, 120)); dr = ImageDraw.Draw(im); rnd = random.Random(88)
    dr.rectangle([3, 3, W - 4, H - 4], outline=(84, 86, 80), width=8)
    dr.rectangle([16, 16, W - 17, H - 17], outline=(168, 168, 156), width=3)
    # cloud scrolls + coiled dragon body
    for k in range(5):
        cx = 60 + k * 98; cy = 130 + (k % 2) * 30 - 15
        for j in range(3):
            r = 22 + j * 14
            dr.arc([cx - r, cy - r, cx + r, cy + r], 20 + j * 60, 300 + j * 40, fill=(88, 90, 84), width=5)
    pts = [(60, 150), (120, 80), (190, 120), (250, 70), (320, 120), (390, 75), (450, 130), (420, 180), (330, 160), (250, 195), (160, 165), (90, 190)]
    dr.line(pts, fill=(84, 86, 80), width=18, joint='curve')
    dr.line(pts, fill=(154, 156, 144), width=10, joint='curve')
    dr.ellipse([380, 70, 470, 150], fill=(96, 98, 90), outline=(150, 152, 140), width=4)
    dr.ellipse([410, 94, 428, 112], fill=(40, 42, 38)); dr.ellipse([446, 94, 464, 112], fill=(40, 42, 38))
    # scale hatch
    for k in range(40):
        x = 70 + k * 9; y = 120 + 18 * math.sin(k * 0.6)
        dr.arc([x - 8, y - 8, x + 8, y + 8], 180, 360, fill=(72, 74, 68), width=3)
    im = im.filter(ImageFilter.GaussianBlur(0.5))
    im.save(os.path.join(OUT, 'relief_dragon.png'))
    print('relief dragon')

if __name__ == '__main__':
    # --- evidence-backed plaques (audit §2.1) ---
    plaque('plaque_daimiao', '岱廟', False)                 # D-01 五凤楼: RTL blue plaque
    plaque('plaque_zhengyang', '正陽門', False, stone=True)   # D-02 gate arch stone tablet: RTL
    plaque('plaque_tiankuang', '宋天貺殿', True)            # D-03 vertical
    plaque('plaque_peitian', '配天門', False)               # D-04 (RTL by convention)
    plaque('plaque_renan', '仁安門', True, size=(256, 512)) # D-05 vertical (B: 檐下竖匾)
    plaque('plaque_tianxiaguiren', '天下歸仁', False)        # D-06 门楣横匾
    plaque('plaque_houzai', '厚載門', False)               # D-07
    plaque('plaque_houqin', '後寢宮', False)               # D-08
    plaque('plaque_taishanxinggong', '泰山第一行宮', False)  # D-11 遥参亭山门
    plaque('plaque_zishengpurun', '資生普潤', False)        # D-12 遥参亭正殿
    plaque('plaque_yaocan', '遙參亭', False)               # D-10 遥参坊额
    plaque('plaque_bingling', '炳靈門', False)             # D-14
    plaque('plaque_dongyuzuo', '東御座', False)            # D-15
    plaque('plaque_peitianzuozhen', '配天作鎮', False)      # D-16
    plaque('plaque_dadeyuesheng', '大德曰生', False)        # D-17
    # --- 岱庙坊 柱联 (audit §2.2; upper on viewer's right = east for south face) ---
    couplet('couplet_south_a', '峻極于天贊化體元生萬物')
    couplet('couplet_south_b', '帝出乎震赫聲濯靈鎮東方')
    couplet('couplet_north_a', '為眾嶽之統宗萬國具瞻巍巍乎德何可尚')
    couplet('couplet_north_b', '撡群靈之總攝九州待命蕩蕩乎功孰于京')
    # 遥参亭 山门 内联 (audit D-13, B)
    couplet('couplet_yaocan_a', '倚山踞城無雙地')
    couplet('couplet_yaocan_b', '奉神祈福第一宮')
    # --- steles ---
    stele('stele_xuanhe', '宣和重修泰岳廟碑',
          ['詔命屢降增治宮宇繚垣外周罘罳分翼巋然如清都紫極望之者知其為神靈所宅',
           '凡為殿寢堂閣門亭庫館樓觀廊廡合八百一十三楹'],
          '《泰山志》引宋宣和碑文節錄')
    stele('stele_fengsi', '大宋封祀壇頌',
          ['大宋封祀壇頌'],
          '額篆大宋封祀壇頌（碑文未錄）')
    stele('stele_qin', '秦泰山刻石',
          ['臣去疾臣請矣臣', '斯昧死'],
          '存十字（七字完整三字殘）')
    weathered()
    relief_dragon()
    print('inscriptions done')
