# -*- coding: utf-8 -*-
"""Interior mural (云山仙境) + banner textures for the 元君殿 art reconstruction."""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, os, random, math
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
random.seed(11)

def mural():
    W, H = 1024, 512
    im = Image.new("RGB", (W, H), (40, 20, 14))
    d = ImageDraw.Draw(im)
    # vertical gradient
    for y in range(H):
        t = y / H
        c = (int(58 - 28 * t), int(28 - 15 * t), int(18 - 10 * t))
        d.line([(0, y), (W, y)], fill=c)
    # warm sun disc
    d.ellipse([W * 0.62, H * 0.10, W * 0.62 + 150, H * 0.10 + 150], fill=(120, 84, 34))
    d.ellipse([W * 0.62 + 14, H * 0.10 + 14, W * 0.62 + 136, H * 0.10 + 136], fill=(178, 132, 58))
    # layered mountains
    for layer, (base, col) in enumerate([(0.66, (86, 48, 28)), (0.76, (68, 36, 22)), (0.86, (50, 26, 17))]):
        pts = [(0, H)]
        x = 0
        while x <= W:
            yy = H * base - (math.sin(x * 0.011 + layer * 1.7) * 0.5 + 0.5) * H * (0.20 - layer * 0.04) \
                 - random.uniform(0, 12)
            pts.append((x, yy)); x += 28
        pts.append((W, H))
        d.polygon(pts, fill=col)
    # clouds: ruyi scrolls in gold
    for k in range(20):
        cx = random.randint(60, W - 60); cy = random.randint(30, int(H * 0.62))
        r = random.randint(16, 34)
        col = (156 + random.randint(0, 40), 120 + random.randint(0, 30), 56)
        for j in range(3):
            rr = r + j * 14
            d.arc([cx - rr, cy - rr * 0.62, cx + rr, cy + rr * 0.62], 190, 350, fill=col, width=4)
        d.ellipse([cx - 6, cy - 4, cx + 8, cy + 8], fill=col)
        d.line([cx - r - 16, cy + 16, cx + r + 30, cy + 16], fill=col, width=3)
    # distant pagoda / peak hint
    d.polygon([(W * 0.30, H * 0.68), (W * 0.33, H * 0.34), (W * 0.36, H * 0.68)], fill=(92, 58, 30))
    # border
    for k in range(3):
        d.rectangle([10 + k * 8, 10 + k * 8, W - 10 - k * 8, H - 10 - k * 8],
                    outline=(170 + k * 12, 130 + k * 10, 60), width=5 if k == 0 else 2)
    im = im.filter(ImageFilter.GaussianBlur(0.5))
    im.save(os.path.join(OUT, "mural_clouds.png"))
    print("wrote mural_clouds")

def banner():
    W, H = 160, 640
    im = Image.new("RGB", (W, H), (120, 22, 14))
    d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / H
        d.line([(0, y), (W, y)], fill=(int(126 - 36 * t), int(26 - 8 * t), int(18 - 6 * t)))
    # gold cloud roundel top + lotus panel + wave hem
    d.ellipse([44, 44, 116, 116], outline=(214, 176, 82), width=5)
    d.ellipse([62, 62, 98, 98], fill=(214, 176, 82))
    for k in range(3):
        yy = 170 + k * 120
        d.arc([30, yy, 130, yy + 70], 200, 340, fill=(214, 176, 82), width=4)
        d.arc([40, yy + 22, 120, yy + 80], 20, 160, fill=(230, 200, 110), width=3)
    for i in range(6):
        xx = i * 28
        d.polygon([(xx, H), (xx + 14, H - 36), (xx + 28, H)], fill=(214, 176, 82))
    d.rectangle([8, 8, W - 8, H - 8], outline=(214, 176, 82), width=3)
    im.save(os.path.join(OUT, "banner_red.png"))
    print("wrote banner_red")

def floorflag():
    # 512x512 seamless-ish square stone flags with 8x8 grid = 0.75 m flags
    N = 512
    rng = np.random.default_rng(5)
    base = np.array([118, 112, 98], np.float32) / 255.0
    img = np.ones((N, N, 3), np.float32) * base
    step = N // 8
    for j in range(8):
        for i in range(8):
            shade = rng.uniform(0.82, 1.12)
            img[j * step:(j + 1) * step, i * step:(i + 1) * step] *= shade
    # joints
    for k in range(0, N, step):
        img[k:k + 4, :, :] *= 0.45
        img[:, k:k + 4, :] *= 0.45
    noise = rng.random((N, N, 1)).astype(np.float32) * 0.08 - 0.04
    img = np.clip(img + noise, 0, 1)
    Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(OUT, "floor_flag.png"))
    # normal from joints
    h = np.ones((N, N), np.float32) * 0.8
    for k in range(0, N, step):
        h[k:k + 4, :] = 0.1; h[:, k:k + 4] = 0.1
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx = -gx * 30; ny = gy * 30; nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    Image.fromarray((n * 255).astype(np.uint8)).save(os.path.join(OUT, "floor_flag_n.png"))
    print("wrote floor_flag (+n)")

mural(); banner(); floorflag()
