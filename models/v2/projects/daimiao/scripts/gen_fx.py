# -*- coding: utf-8 -*-
"""Round-2 FX textures: halo mandorla, aura glow, incense smoke (RGBA)."""
import os, math
import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')

def fbm(w, h, seed, cells=(3, 6, 12, 24, 48), weights=(0.45, 0.25, 0.16, 0.09, 0.05)):
    out = np.zeros((h, w), np.float32)
    for i, (c, wgt) in enumerate(zip(cells, weights)):
        g = np.random.default_rng(seed + i * 17).random((c, c)).astype(np.float32)
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += (np.asarray(im).astype(np.float32) / 255.0) * wgt
    return out / sum(weights)

def save_rgba(name, rgb, a):
    arr = np.dstack([np.clip(rgb, 0, 1), np.clip(a, 0, 1)[..., None]])
    arr = (arr * 255 + 0.5).astype(np.uint8)
    Image.fromarray(arr, 'RGBA').save(os.path.join(OUT, name))
    print('fx', name)

def halo():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx = (xx - S / 2) / (S * 0.48); dy = (yy - S * 0.52) / (S * 0.48)
    r = np.sqrt(dx * dx + dy * dy)
    th = np.arctan2(-dy, dx)
    # flame rays beyond main disc
    ray = 0.5 + 0.5 * np.cos(24 * th + 0.3 * np.sin(5 * th))
    flame = np.clip((r - 0.80) * 10, 0, 1) * np.clip((1.10 - r) * 7, 0, 1) * (0.25 + 0.75 * ray ** 2)
    # lotus petal band
    pet = 0.5 + 0.5 * np.cos(16 * th)
    petal = np.clip((r - 0.50) / 0.10, 0, 1) * np.clip((0.92 - r) / 0.12, 0, 1) * (0.35 + 0.65 * pet ** 2)
    # inner disc
    disc = np.clip((0.72 - r) * 8, 0, 1)
    rings = np.exp(-((r - 0.30) ** 2) * 260) + 0.8 * np.exp(-((r - 0.44) ** 2) * 280) + 0.6 * np.exp(-((r - 0.66) ** 2) * 400)
    core = np.exp(-(r ** 2) * 30)
    a = np.clip(flame * 0.95 + petal * 0.9 + disc * 0.85, 0, 1)
    # colour: deep orange edge -> gold -> pale core
    col = np.zeros((S, S, 3), np.float32)
    col[..., 0] = 0.95 + 0.05 * core
    col[..., 1] = 0.62 + 0.28 * np.clip(1 - r, 0, 1) + 0.08 * rings
    col[..., 2] = 0.20 + 0.42 * np.clip(1 - r * 1.2, 0, 1) ** 2 + 0.25 * rings
    col = np.clip(col + rings[..., None] * 0.25, 0, 1)
    # radial cutout near rim
    a *= np.clip((1.02 - r) * 8, 0, 1)
    im = Image.fromarray((np.dstack([np.clip(col, 0, 1), np.clip(a, 0, 1)[..., None]]) * 255).astype(np.uint8), 'RGBA')
    im = im.filter(ImageFilter.GaussianBlur(1.0))
    im.save(os.path.join(OUT, 'fx_halo.png'))
    print('fx fx_halo.png')

def aura():
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.sqrt(((xx - S / 2) / (S / 2)) ** 2 + ((yy - S * 0.5) / (S / 2)) ** 2)
    a = np.clip(1 - r, 0, 1) ** 2.2 * 0.75
    col = np.ones((S, S, 3), np.float32) * np.array([1.0, 0.84, 0.55], np.float32)
    col[..., 0] = 1.0
    save_rgba('fx_aura.png', col, a)

def smoke():
    W, H = 256, 512
    n = fbm(W, H, 5001, (3, 7, 15, 30, 60)) * 0.6 + fbm(W, H, 5011, (2, 5, 11, 22)) * 0.4
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = yy / H
    # column mask: narrow at bottom, widens and fades upward
    cx = W * 0.5 + (fbm(W, H, 5021, (3, 6)) - 0.5) * W * 0.5
    width = W * (0.12 + 0.42 * v)
    m = np.exp(-((xx - cx) / (width + 1e-3)) ** 2 * 2.2)
    a = np.clip((n - 0.42) * 3.0, 0, 1) * m * np.clip(1.1 - v, 0, 1) * np.clip(v * 8, 0, 1)
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.0))).astype(np.float32) / 255.0
    col = np.ones((H, W, 3), np.float32) * np.array([0.95, 0.93, 0.90], np.float32)
    save_rgba('fx_smoke.png', col, a * 0.85)

if __name__ == '__main__':
    halo(); aura(); smoke()
    print('fx done')
