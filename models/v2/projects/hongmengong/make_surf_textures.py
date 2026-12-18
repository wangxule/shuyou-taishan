# -*- coding: utf-8 -*-
"""R2 seamless PBR surface maps for 红门宫.

For each material we write three tileable PNGs (all wrapped via FFT periodic noise):
  surf_<name>.png    sRGB albedo with mottling, water stains, moss/lichen, cracks
  surf_<name>_n.png  tangent-space normal map (derived from a height field)
  surf_<name>_r.png  roughness map (Non-Color)
They are linked in build.py's mat(): BaseColor / Normal Map / Roughness and therefore
exported into the GLB (baseColorTexture + normalTexture + metallicRoughnessTexture).
Run: python make_surf_textures.py
"""
from PIL import Image, ImageFilter
import numpy as np
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
os.makedirs(OUT, exist_ok=True)
N = 256

# name: (sRGB base, style)
SPECS = {
    "red_plaster": ((158, 45, 33), "plaster"), "red_plaster_warm": ((170, 50, 33), "plaster"),
    "red_dark": ((92, 26, 18), "plaster"),
    "wood_red": ((118, 30, 20), "wood"), "wood_dark": ((44, 28, 18), "wood"),
    "wood_light": ((150, 100, 55), "wood"),
    "tile_grey": ((88, 98, 104), "tile"), "tile_dark": ((50, 58, 62), "tile"),
    "tile_hi": ((120, 130, 136), "tile"),
    "brick_grey": ((104, 112, 110), "brick"), "brick_blue": ((68, 88, 102), "brick"),
    "stone_grey": ((142, 136, 118), "stone"), "stone_light": ((182, 174, 150), "stone"),
    "stone_dark": ((82, 80, 68), "stone"), "stone_red": ((138, 78, 52), "stone"),
    "paving_a": ((148, 145, 128), "paving"), "paving_b": ((118, 118, 104), "paving"),
    "paving_c": ((176, 170, 150), "paving"), "cobble": ((98, 101, 92), "paving"),
    "grass": ((56, 74, 32), "grass"), "earth": ((68, 58, 32), "earth"),
    "leaf_dark": ((30, 50, 20), "leaf"), "leaf_mid": ((48, 78, 28), "leaf"),
    "leaf_light": ((80, 106, 44), "leaf"), "bark": ((52, 40, 28), "bark"),
    "rock_red": ((112, 62, 38), "rock"), "rock_grey": ((98, 92, 74), "rock"),
    "bronze": ((118, 96, 54), "metal"), "paint_blue": ((36, 66, 112), "paint"),
    "paint_green": ((28, 86, 58), "paint"), "paint_white": ((170, 166, 150), "paint"),
    "red_cloth": ((132, 30, 20), "cloth"), "white_cloth": ((176, 168, 142), "cloth"),
}

ROUGH = {"plaster": 0.90, "wood": 0.52, "tile": 0.66, "brick": 0.85, "stone": 0.84,
         "paving": 0.86, "grass": 0.96, "earth": 0.97, "leaf": 0.78, "bark": 0.92,
         "rock": 0.90, "metal": 0.36, "paint": 0.50, "cloth": 0.82}
NORMK = {"plaster": 0.55, "wood": 0.85, "tile": 1.05, "brick": 0.85, "stone": 0.95,
         "paving": 0.80, "grass": 1.0, "earth": 0.9, "leaf": 0.55, "bark": 1.35,
         "rock": 1.05, "metal": 0.6, "paint": 0.4, "cloth": 0.5}

def fftnoise(n, beta=2.0, seed=0, aniso=1.0):
    rng = np.random.default_rng(seed)
    f = np.fft.fftfreq(n)
    fx, fy = np.meshgrid(f, f)
    ff = np.sqrt((fx * aniso) ** 2 + fy ** 2)
    ff[0, 0] = 1.0
    amp = 1.0 / (ff ** beta)
    amp[0, 0] = 0.0
    ph = rng.uniform(0, 2 * np.pi, (n, n))
    out = np.fft.ifft2(amp * np.exp(1j * ph)).real
    out -= out.mean()
    s = out.std() + 1e-9
    return np.clip(0.5 + 0.5 * out / (3 * s), 0, 1)

def mixc(alb, col, m):
    a = alb[:, :, None] if alb.ndim == 2 else alb
    return a * (1 - m[:, :, None]) + np.array(col, dtype=np.float32)[None, None, :] * m[:, :, None]


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-9), 0, 1)
    return t * t * (3 - 2 * t)

def normal_map(height, strength=1.0):
    # wrap gradients (periodic)
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    nx = -gx * strength * 14.0
    ny = gy * strength * 14.0
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    return (np.clip(n, 0, 1) * 255).astype(np.uint8)

def make(name, rgb, style):
    rng = np.random.default_rng(abs(hash(name)) % 100000)
    base = np.array(rgb, dtype=np.float32) / 255.0
    # multi-scale periodic noise
    lo = fftnoise(N, 2.6, 11 + hash(name) % 100)
    mi = fftnoise(N, 1.7, 23 + hash(name) % 100)
    hi = fftnoise(N, 0.9, 37 + hash(name) % 100)
    an = fftnoise(N, 2.2, 51 + hash(name) % 100, aniso=0.25)   # vertical streak field
    # streaks: long in y -> use aniso on x frequency (0.25 => smeared vertically)
    st = an - 0.5

    # ---- height field (for normal) & roughness ----
    h = 0.45 * lo + 0.35 * mi + 0.20 * hi
    alb = np.ones((N, N), np.float32)

    if style == "plaster":
        # lime plaster: subtle mottling, rain streaks from top, hairline cracks, flaking patches
        alb *= 1.0 + 0.10 * (lo - 0.5) + 0.05 * (mi - 0.5) + 0.025 * (hi - 0.5) + 0.05 * st
        crack = np.abs(fftnoise(N, 1.2, 71 + len(name))) - 0.5
        crackline = smoothstep(0.10, 0.16, np.abs(crack))
        alb *= 1.0 - 0.20 * (1 - crackline)
        # flaked patches: slightly lighter, rougher
        flake = smoothstep(0.70, 0.80, fftnoise(N, 1.9, 83 + len(name)))
        alb *= 1.0 + 0.07 * flake
        h = h + 0.13 * flake - 0.10 * (1 - crackline)
        # white efflorescence at lower/streak zones
        eff = np.clip(st * 2.0, 0, 1) * 0.07
        alb = mixc(alb, [0.82, 0.78, 0.72], eff)
    elif style == "stone":
        alb *= 1.0 + 0.12 * (lo - 0.5) + 0.08 * (mi - 0.5) + 0.04 * (hi - 0.5)
        # grain speckle
        speck = smoothstep(0.86, 0.95, hi)
        alb *= 1.0 - 0.25 * speck
        # lichen / moss patches (green-grey) and dark water streaks
        moss = smoothstep(0.62, 0.78, fftnoise(N, 1.8, 97 + len(name)))
        alb = mixc(alb, [0.35, 0.40, 0.22], 0.30 * moss)
        alb = alb * (1.0 - 0.16 * np.clip(st, 0, 1))[..., None]
        h = h + 0.25 * moss - 0.25 * speck + 0.15 * (lo - 0.5)
    elif style == "tile":
        alb *= 1.0 + 0.13 * (lo - 0.5) + 0.08 * (mi - 0.5) + 0.035 * (hi - 0.5) + 0.08 * st
        dust = smoothstep(0.58, 0.8, fftnoise(N, 2.0, 103 + len(name)))
        alb = mixc(alb, [0.42, 0.40, 0.34], 0.20 * dust)
        moss = smoothstep(0.72, 0.86, fftnoise(N, 1.6, 107 + len(name)))
        alb = mixc(alb, [0.26, 0.32, 0.18], 0.30 * moss)
        h = h + 0.15 * dust + 0.12 * moss
    elif style == "brick":
        alb *= 1.0 + 0.16 * (lo - 0.5) + 0.1 * (mi - 0.5) + 0.08 * (hi - 0.5)
        # brick-sized light/dark joints (simple horizontal banding)
        yy = np.arange(N)[:, None] / N
        band = 0.5 + 0.5 * np.sin(yy * 2 * np.pi * 8)
        alb *= 1.0 - 0.10 * band
        h = h + 0.15 * band
    elif style == "wood":
        # grain along Y: anisotropic streaks + dark knots
        grain = fftnoise(N, 1.8, 43 + len(name), aniso=0.15)
        alb *= 1.0 + 0.15 * (grain - 0.5) + 0.07 * (lo - 0.5) + 0.04 * (hi - 0.5)
        h = h + 0.6 * (grain - 0.5)
        knot = smoothstep(0.80, 0.93, fftnoise(N, 1.3, 59 + len(name)))
        alb *= 1.0 - 0.4 * knot
    elif style == "paving":
        alb *= 1.0 + 0.11 * (lo - 0.5) + 0.08 * (mi - 0.5) + 0.06 * (hi - 0.5)
        # pitted stone + dust
        pit = smoothstep(0.84, 0.95, hi)
        alb *= 1.0 - 0.2 * pit
        alb *= 1.0 - 0.10 * np.clip(st, 0, 1)
        h = h - 0.2 * pit
    elif style == "grass":
        alb *= 0.85 + 0.35 * (lo - 0.5) + 0.25 * (mi - 0.5) + 0.15 * (hi - 0.5)
        h = h + 0.5 * (hi - 0.5)
    elif style == "earth":
        alb *= 1.0 + 0.22 * (lo - 0.5) + 0.16 * (mi - 0.5) + 0.1 * (hi - 0.5)
    elif style == "leaf":
        alb *= 1.0 + 0.26 * (lo - 0.5) + 0.20 * (mi - 0.5) + 0.16 * (hi - 0.5)
    elif style == "bark":
        # deep vertical fissures
        fiss = np.abs(fftnoise(N, 1.5, 67 + len(name), aniso=0.12) - 0.5)
        lines = smoothstep(0.07, 0.02, fiss)
        alb *= 1.0 - 0.55 * lines
        alb *= 1.0 + 0.25 * (mi - 0.5) + 0.2 * (lo - 0.5)
        h = h + 0.65 * (1 - lines) - 0.5 * lines
        # moss on bark
        moss = smoothstep(0.68, 0.82, fftnoise(N, 1.9, 73 + len(name)))
        alb = mixc(alb, [0.25, 0.32, 0.16], 0.35 * moss)
    elif style == "rock":
        alb *= 1.0 + 0.16 * (lo - 0.5) + 0.12 * (mi - 0.5) + 0.07 * (hi - 0.5)
        moss = smoothstep(0.66, 0.82, fftnoise(N, 1.8, 79 + len(name)))
        alb = mixc(alb, [0.28, 0.33, 0.18], 0.28 * moss)
        # stratification bands
        band = 0.5 + 0.5 * np.sin(np.arange(N)[:, None] / N * 2 * np.pi * 5 + 1.2 * mi)
        alb = alb * (0.9 + 0.2 * band)[..., None]
        h = h + 0.4 * (band - 0.5) + 0.3 * (lo - 0.5)
    elif style == "metal":
        alb *= 1.0 + 0.2 * (lo - 0.5) + 0.12 * (mi - 0.5)
        # verdigris patina patches (green)
        pat = smoothstep(0.66, 0.82, fftnoise(N, 1.8, 89 + len(name)))
        alb = mixc(alb, [0.25, 0.38, 0.30], 0.45 * pat)
        h = h + 0.15 * (mi - 0.5)
    elif style == "paint":
        alb *= 1.0 + 0.16 * (lo - 0.5) + 0.08 * (mi - 0.5)
        # flaking paint to wood/plaster ground
        fl = smoothstep(0.78, 0.9, fftnoise(N, 1.8, 101 + len(name)))
        alb = mixc(alb, [0.36, 0.28, 0.2], 0.5 * fl)
        h = h + 0.3 * fl
    elif style == "cloth":
        alb *= 1.0 + 0.14 * (lo - 0.5) + 0.08 * (mi - 0.5)
        weave = 0.5 + 0.5 * np.sin(np.arange(N)[None, :] / N * 2 * np.pi * 30) * np.sin(np.arange(N)[:, None] / N * 2 * np.pi * 30)
        alb *= 0.93 + 0.14 * weave
        h = h + 0.1 * weave

    alb = np.clip(base[None, None, :] * (alb if alb.ndim == 3 else alb[:, :, None]), 0, 1)
    # slight colour shift (weathering warmth / cool damp)
    shift = (lo - 0.5) * 0.10
    alb[:, :, 0] = np.clip(alb[:, :, 0] * (1 + shift), 0, 1)
    alb[:, :, 2] = np.clip(alb[:, :, 2] * (1 - shift * 0.8), 0, 1)

    # ---- roughness map ----
    rb = ROUGH[style]
    r = rb + (lo - 0.5) * 0.14 + (mi - 0.5) * 0.10 + (hi - 0.5) * 0.05
    if style == "metal":
        r = rb + (1 - pat) * 0.3 + (lo - 0.5) * 0.1
    if style == "plaster":
        r = r - 0.06 * flake + 0.08 * (1 - crackline)
    r = np.clip(r, 0.05, 0.99)

    # ---- write ----
    Image.fromarray((alb * 255).astype(np.uint8)).save(os.path.join(OUT, "surf_" + name + ".png"))
    nm = normal_map(h, NORMK[style])
    Image.fromarray(nm).save(os.path.join(OUT, "surf_" + name + "_n.png"))
    Image.fromarray((np.clip(r, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, "surf_" + name + "_r.png"))

for nm_, (rgb, style) in SPECS.items():
    make(nm_, rgb, style)
print("wrote", len(SPECS), "materials x 3 maps (albedo, normal, roughness)")
