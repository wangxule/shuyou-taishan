# -*- coding: utf-8 -*-
"""Alpha leaf-spray textures for Daimiao ancient trees (PIL, supersampled)."""
import os, math, random
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
S = 1024  # supersample, downscale to 512

def rgba_blank():
    return Image.new('RGBA', (S, S), (0, 0, 0, 0))

def down(im, name):
    im = im.resize((512, 512), Image.LANCZOS)
    # slightly erode alpha edge: keep
    im.save(os.path.join(OUT, name))
    print('leaf', name)

def leaf_blob(dr, x, y, L, W, ang, col):
    """Draw a pointed-oval leaf."""
    ca = math.cos(ang); sa = math.sin(ang)
    pts = []
    for k in range(10):
        t = -1 + 2 * k / 9.0
        w = W * (1 - t * t) ** 0.7
        pts.append((x + ca * L * t - sa * w, y + sa * L * t + ca * w))
    for k in range(9, -1, -1):
        t = -1 + 2 * k / 9.0
        w = W * (1 - t * t) ** 0.7
        pts.append((x + ca * L * t + sa * w, y + sa * L * t - ca * w))
    dr.polygon(pts, fill=col)

def cypress(seed=1):
    rnd = random.Random(seed)
    im = rgba_blank(); dr = ImageDraw.Draw(im)
    # a fan of 5 upward sprays from lower centre
    for fan in range(5):
        bx = S * (0.25 + 0.5 * fan / 4) + rnd.uniform(-40, 40)
        by = S * 0.93
        ang0 = -math.pi / 2 + (fan - 2) * 0.24 + rnd.uniform(-0.08, 0.08)
        # spine
        for k in range(26):
            t = k / 25.0
            L = 0.55 + 0.45 * t
            sx = bx + math.cos(ang0) * S * 0.46 * t
            sy = by + math.sin(ang0) * S * 0.46 * t
            if k > 0:
                px = bx + math.cos(ang0) * S * 0.46 * (t - 0.04)
                py = by + math.sin(ang0) * S * 0.46 * (t - 0.04)
                dr.line([(px, py), (sx, sy)], fill=(54, 74, 40, 255), width=9)
            # scale-leaf sprays left/right
            for side in (-1, 1):
                for j in range(3):
                    if rnd.random() < 0.25: continue
                    a2 = ang0 + side * (0.65 + rnd.uniform(-0.25, 0.35))
                    ll = S * (0.045 + 0.05 * rnd.random()) * (1.0 - 0.35 * t)
                    ww = ll * 0.26
                    col = rnd.choice([(44, 68, 36, 255), (58, 84, 42, 255), (72, 96, 48, 255), (36, 58, 32, 255)])
                    leaf_blob(dr, sx + rnd.uniform(-18, 18), sy + rnd.uniform(-18, 18), ll, ww, a2, col)
    # soften slightly & downscale
    im = im.filter(ImageFilter.GaussianBlur(0.7))
    down(im, 'leaf_cypress.png')

def huai(seed=2):
    rnd = random.Random(seed)
    im = rgba_blank(); dr = ImageDraw.Draw(im)
    # 5 compound-leaf stems fanning out
    for st in range(6):
        a0 = -math.pi / 2 + (st - 2.5) * 0.33 + rnd.uniform(-0.1, 0.1)
        bx, by = S * 0.5 + rnd.uniform(-40, 40), S * 0.96
        L = S * rnd.uniform(0.62, 0.86)
        ex = bx + math.cos(a0) * L; ey = by + math.sin(a0) * L
        dr.line([(bx, by), (ex, ey)], fill=(62, 78, 36, 255), width=8)
        n = 8
        for k in range(n):
            t = 0.18 + 0.82 * k / (n - 1)
            px = bx + (ex - bx) * t; py = by + (ey - by) * t
            for side in (-1, 1):
                if k == n - 1 and side < 0: continue
                la = a0 + side * rnd.uniform(0.8, 1.15)
                ll = S * rnd.uniform(0.085, 0.13)
                ww = ll * rnd.uniform(0.32, 0.44)
                col = rnd.choice([(56, 92, 40, 255), (76, 112, 48, 255), (88, 126, 54, 255), (46, 80, 34, 255), (104, 132, 52, 255)])
                leaf_blob(dr, px, py, ll, ww, la, col)
        # terminal leaflet
        leaf_blob(dr, ex, ey, S * 0.1, S * 0.05, a0, (76, 112, 48, 255))
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    down(im, 'leaf_huai.png')

def pine(seed=3):
    rnd = random.Random(seed)
    im = rgba_blank(); dr = ImageDraw.Draw(im)
    for st in range(5):
        a0 = -math.pi / 2 + (st - 2) * 0.36 + rnd.uniform(-0.1, 0.1)
        bx, by = S * 0.5, S * 0.72
        L = S * rnd.uniform(0.32, 0.46)
        ex = bx + math.cos(a0) * L; ey = by + math.sin(a0) * L
        dr.line([(bx, by), (ex, ey)], fill=(70, 62, 38, 255), width=7)
        for k in range(90):
            t = rnd.random()
            px = bx + (ex - bx) * t + rnd.uniform(-20, 20)
            py = by + (ey - by) * t + rnd.uniform(-20, 20)
            a2 = a0 + rnd.uniform(-0.85, 0.85)
            ll = S * rnd.uniform(0.06, 0.11)
            col = rnd.choice([(42, 70, 40, 255), (54, 84, 44, 255), (68, 98, 50, 255), (32, 56, 30, 255)])
            dr.line([(px, py), (px + math.cos(a2) * ll, py + math.sin(a2) * ll)], fill=col, width=4)
    im = im.filter(ImageFilter.GaussianBlur(0.5))
    down(im, 'leaf_pine.png')

if __name__ == '__main__':
    cypress(); huai(); pine()
    print('leaf textures done')
