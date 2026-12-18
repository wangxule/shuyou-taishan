# -*- coding: utf-8 -*-
"""Generate the batch-mid-b specific procedural textures (PIL + numpy)."""
import os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, 'textures')
os.makedirs(TEX, exist_ok=True)
rng = np.random.default_rng(20261218)


def save_rgba(arr, name):
    a = np.clip(arr, 0, 1)
    Image.fromarray((a * 255).astype(np.uint8), 'RGBA').save(os.path.join(TEX, name))
    print('wrote', name, a.shape)


def save_rgb(arr, name, q=90):
    a = np.clip(arr, 0, 1)
    Image.fromarray((a * 255).astype(np.uint8), 'RGB').save(os.path.join(TEX, name), quality=q)
    print('wrote', name, a.shape)


# ---------------------------------------------------------------------------
# 1. green foliage spray from autumn_spray.png (keep alpha mask)
# ---------------------------------------------------------------------------
im = Image.open(os.path.join(TEX, 'autumn_spray.png')).convert('RGBA')
a = np.asarray(im).astype(np.float32) / 255.0
lum = (a[..., 0] * 0.45 + a[..., 1] * 0.45 + a[..., 2] * 0.10)
lum = np.clip(lum * 1.15, 0, 1)
# lush pine/deciduous green ramp, slightly different from needle green
c0 = np.array([0.055, 0.115, 0.045], dtype=np.float32)
c1 = np.array([0.30, 0.46, 0.15], dtype=np.float32)
c2 = np.array([0.56, 0.68, 0.28], dtype=np.float32)
t = lum[..., None]
out = np.where(t < 0.5, c0 + (c1 - c0) * (t / 0.5), c1 + (c2 - c1) * ((t - 0.5) / 0.5))
out = np.concatenate([out, a[..., 3:4]], axis=2)
save_rgba(out, 'leaf_green.png')
# darker variant for distant foliage
out2 = out.copy(); out2[..., :3] *= 0.62
save_rgba(out2, 'leaf_dark.png')

# ---------------------------------------------------------------------------
# 2. waterfall streaks (RGBA, alpha carries the falling water)
# ---------------------------------------------------------------------------
W, H = 512, 1024
yy = np.linspace(0, 1, H)[:, None]
xx = np.linspace(0, 1, W)[None, :]
alpha = np.zeros((H, W), dtype=np.float32)
for k in range(34):
    cx = rng.uniform(-0.05, 1.05)
    w = rng.uniform(0.004, 0.030) * (0.7 + 0.8 * rng.random())
    amp = rng.uniform(0.32, 1.0)
    f1 = rng.uniform(0.7, 2.2); p1 = rng.uniform(0, 1)
    sway = 0.010 * np.sin(2 * np.pi * (yy * f1 + p1)) + 0.006 * np.sin(2 * np.pi * (yy * f1 * 2.3 + p1 * 1.7))
    band = np.exp(-((xx - cx - sway) / w) ** 2)
    f2 = rng.uniform(1.4, 5.0); p2 = rng.uniform(0, 1)
    mod = 0.40 + 0.60 * (0.5 + 0.5 * np.sin(2 * np.pi * (yy * f2 + p2)))
    # break up into droplets top and bottom
    mod *= 0.72 + 0.28 * np.sin(2 * np.pi * (yy * rng.uniform(3.0, 7.0) + rng.uniform(0, 1)))
    alpha += amp * band * mod
# fine vertical grain
grain = rng.random((H, 64)).astype(np.float32)
grain = np.asarray(Image.fromarray((grain * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)).astype(np.float32) / 255.0
alpha = alpha * (0.72 + 0.55 * grain)
alpha = np.clip(alpha * 1.28, 0, 1) ** 0.85
alpha = alpha * np.clip(0.10 + 1.4 * yy, 0, 1)  # fade in at lip
# white-cyan water colour, brighter where dense
col = np.zeros((H, W, 3), dtype=np.float32)
col[..., 0] = 0.80 + 0.20 * alpha
col[..., 1] = 0.88 + 0.12 * alpha
col[..., 2] = 0.93 + 0.07 * alpha
save_rgba(np.dstack([col, np.clip(alpha * 0.94, 0, 0.97)]), 'waterfall.png')

# ---------------------------------------------------------------------------
# 3. water surface (dark jade pool, tiling-ish ripples)
# ---------------------------------------------------------------------------
W2 = 1024
y2 = np.linspace(0, 1, W2)[:, None]; x2 = np.linspace(0, 1, W2)[None, :]
rip = (np.sin(2 * np.pi * (3 * x2 + 2 * y2) + 1.1 * np.sin(2 * np.pi * (2 * x2 - y2))) * 0.5
       + np.sin(2 * np.pi * (6 * x2 - 4 * y2 + 0.4)) * 0.28
       + np.sin(2 * np.pi * (11 * x2 + 7 * y2)) * 0.12)
n1 = rng.random((32, 32)).astype(np.float32)
n1 = np.asarray(Image.fromarray((n1 * 255).astype(np.uint8)).resize((W2, W2), Image.BICUBIC)).astype(np.float32) / 255.0
val = np.clip(0.5 + 0.22 * rip + 0.35 * (n1 - 0.5), 0, 1)
dark = np.array([0.055, 0.135, 0.135], dtype=np.float32)
mid = np.array([0.11, 0.26, 0.255], dtype=np.float32)
hi = np.array([0.42, 0.58, 0.55], dtype=np.float32)
t = val[..., None]
wc = np.where(t < 0.55, dark + (mid - dark) * (t / 0.55), mid + (hi - mid) * ((t - 0.55) / 0.45))
save_rgb(wc, 'water_base.jpg', 92)

# ---------------------------------------------------------------------------
# 4. foam (RGBA bubble flecks)
# ---------------------------------------------------------------------------
W3 = 512
f = rng.random((64, 64)).astype(np.float32)
f = np.asarray(Image.fromarray((f * 255).astype(np.uint8)).resize((W3, W3), Image.BICUBIC)).astype(np.float32) / 255.0
f2 = rng.random((128, 128)).astype(np.float32)
f2 = np.asarray(Image.fromarray((f2 * 255).astype(np.uint8)).resize((W3, W3), Image.BICUBIC)).astype(np.float32) / 255.0
fa = np.clip((f * 0.65 + f2 * 0.35 - 0.42) * 5.2, 0, 1)
fa = fa ** 0.8
fc = np.ones((W3, W3, 3), dtype=np.float32) * 0.96
fc[..., 2] = 0.99
save_rgba(np.dstack([fc, fa * 0.88]), 'foam.png')

# ---------------------------------------------------------------------------
# 5. cave back-wall line carving of Bixia Yuanjun (schematic, clearly a drawing)
# ---------------------------------------------------------------------------
Wc, Hc = 512, 768
bg = np.zeros((Hc, Wc, 3), dtype=np.float32)
base = np.array([0.66, 0.60, 0.48], dtype=np.float32)
nz = rng.random((24, 16)).astype(np.float32)
nz = np.asarray(Image.fromarray((nz * 255).astype(np.uint8)).resize((Wc, Hc), Image.BICUBIC)).astype(np.float32) / 255.0
bg[:] = base * (0.72 + 0.55 * nz[..., None])
img = Image.fromarray((np.clip(bg, 0, 1) * 255).astype(np.uint8), 'RGB').convert('RGBA')
d = ImageDraw.Draw(img)
ink = (52, 38, 22, 255)
ink2 = (92, 66, 34, 235)
# halo: double ring + flame rays
cx, cy = 256, 232
for r, wd in ((132, 7), (118, 3), (102, 2)):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=ink, width=wd)
for k in range(28):
    an = 2 * math.pi * k / 28
    r0, r1 = 134, 150 + (10 if k % 2 == 0 else 0)
    d.line((cx + r0 * math.cos(an), cy + r0 * math.sin(an), cx + r1 * math.cos(an), cy + r1 * math.sin(an)), fill=ink2, width=4)
# crown / hair
d.arc((cx - 46, cy - 118, cx + 46, cy - 28), 200, 340, fill=ink, width=8)
d.ellipse((cx - 33, cy - 92, cx + 33, cy - 22), outline=ink, width=7)
d.polygon([(cx - 54, cy - 88), (cx - 38, cy - 124), (cx - 16, cy - 96)], fill=ink2)
d.polygon([(cx + 54, cy - 88), (cx + 38, cy - 124), (cx + 16, cy - 96)], fill=ink2)
# face
d.arc((cx - 20, cy - 70, cx + 20, cy - 30), 20, 160, fill=ink, width=5)
d.line((cx - 12, cy - 58, cx - 4, cy - 58), fill=ink, width=4)
d.line((cx + 4, cy - 58, cx + 12, cy - 58), fill=ink, width=4)
# shoulders and robe
d.line([(cx - 26, cy - 22), (cx - 78, cy + 20), (cx - 112, cy + 108), (cx - 124, cy + 268)], fill=ink, width=8)
d.line([(cx + 26, cy - 22), (cx + 78, cy + 20), (cx + 112, cy + 108), (cx + 124, cy + 268)], fill=ink, width=8)
d.line([(cx - 50, cy + 10), (cx - 22, cy + 78), (cx, cy + 96), (cx + 22, cy + 78), (cx + 50, cy + 10)], fill=ink, width=6)
d.line([(cx - 30, cy + 40), (cx - 6, cy + 96)], fill=ink2, width=5)
d.line([(cx + 30, cy + 40), (cx + 6, cy + 96)], fill=ink2, width=5)
# robe folds
for s in (-1, 1):
    for k in range(4):
        x0 = cx + s * (74 + 10 * k)
        x1 = cx + s * (92 + 16 * k)
        d.line([(x0, cy + 92 + 16 * k), (x1, cy + 258)], fill=ink2, width=4)
# hands in lap + tablet
d.ellipse((cx - 42, cy + 112, cx + 42, cy + 152), outline=ink, width=6)
d.rectangle((cx - 14, cy + 108, cx + 14, cy + 152), outline=ink, width=5)
d.line((cx - 38, cy + 150, cx - 12, cy + 186), fill=ink, width=7)
d.line((cx + 38, cy + 150, cx + 12, cy + 186), fill=ink, width=7)
# cross-legged base + lotus petals
d.arc((cx - 128, cy + 206, cx + 128, cy + 336), 0, 180, fill=ink, width=9)
d.arc((cx - 128, cy + 206, cx + 128, cy + 336), 180, 360, fill=ink, width=9)
d.line((cx - 8, cy + 206, cx - 8, cy + 336), fill=ink2, width=4)
d.line((cx + 8, cy + 206, cx + 8, cy + 336), fill=ink2, width=4)
for k in range(7):
    xk = 64 + 64 * k
    d.arc((xk - 40, 596, xk + 40, 748), 180, 360, fill=ink, width=8)
# border
d.rectangle((18, 18, Wc - 19, Hc - 19), outline=ink, width=6)
d.rectangle((30, 30, Wc - 31, Hc - 31), outline=ink2, width=3)
img = img.filter(ImageFilter.GaussianBlur(0.35))
img.convert('RGB').save(os.path.join(TEX, 'deity_line.jpg'), quality=92)
print('wrote deity_line.jpg')

print('textures done')
