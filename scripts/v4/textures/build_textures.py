#!/usr/bin/env python3
"""M12-A: photo-grounded seamless PBR stone texture pack for 数游泰山 (Shuyou Taishan).

Writes public/v4/textures/ with five tileable PBR sets (albedo / OpenGL normal /
roughness), source-crop evidence, preview sheets, validation and a manifest.
Requires numpy + Pillow (both in the workspace Python runtime).

  python scripts/v4/textures/build_textures.py            # build all + manifest
  python scripts/v4/textures/build_textures.py --only granite_paving
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import sys
import textwrap
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures'
PHOTO_REL = 'public/media/images'
PHOTO_DIR = ROOT / PHOTO_REL
TZ = timezone(timedelta(hours=8))

from pbr_common import (crack_mask, fft_field, fft_noise, gauss_blur, lerp, norm01,
                        normal_from_height, seam_ratio, slab_layout, smoothstep,
                        to_hex, to_u8, voronoi)


# --------------------------------------------------------------------------- #
# builders
# --------------------------------------------------------------------------- #

def build_granite_paving(N: int = 2048, seed: int = 2201):
    """M12 r2 (realism pass): 4 m x 4 m weathered grey granite slab paving.
    Low-contrast neutral grey-warm albedo, thin dark joints, subtle grain,
    soft bevels, gentle normal (p95 30 deg)."""
    rng = np.random.default_rng(seed)
    row_fracs = np.array([0.155, 0.135, 0.145, 0.130, 0.150, 0.140, 0.145])
    row_fracs /= row_fracs.sum()
    widths = [
        [0.30, 0.36, 0.34],
        [0.24, 0.28, 0.24, 0.24],
        [0.54, 0.46],
        [0.34, 0.30, 0.36],
        [0.44, 0.56],
        [0.28, 0.34, 0.38],
        [0.36, 0.33, 0.31],
    ]
    offsets = rng.uniform(0.0, 1.0, len(row_fracs)).tolist()
    lay = slab_layout(N, row_fracs, widths, offsets, seed + 7, wobble_amp=5.0)
    edge, slab, u, v = lay['edge'], lay['slab'], lay['u'], lay['v']
    nsl = int(slab.max()) + 1
    srng = np.random.default_rng(seed + 99)
    tone = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    warm = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    tx = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    ty = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]

    mott = fft_field((N, N), seed + 11, beta=2.2, fmin=1.5, fmax=18)
    mott2 = fft_field((N, N), seed + 12, beta=1.8, fmin=6, fmax=40)
    micro = fft_field((N, N), seed + 13, beta=1.0, fmin=60, fmax=500)
    grain = fft_field((N, N), seed + 14, beta=0.6, fmin=180, fmax=1024)
    patch = fft_field((N, N), seed + 15, beta=1.0, fmin=20, fmax=90)

    bevel = smoothstep(0.0, 20.0, edge)
    joint = 1.0 - smoothstep(0.0, 3.2, edge)          # thin dark joint (~6 px = ~12 mm at 4 m/2048)
    chip = smoothstep(0.70, 0.90, patch) * (1.0 - smoothstep(6.0, 26.0, edge))
    crack = crack_mask(N, seed + 31, count=3, steps=16, step_px=6.0, width=1)
    tilt = (tx * (u - 0.5) + ty * (v - 0.5)) * 0.04 * smoothstep(0.0, 24.0, edge)

    h = (0.535 + 0.20 * bevel + 0.045 * (mott - 0.5) + 0.02 * (mott2 - 0.5)
         + 0.012 * (micro - 0.5) + 0.008 * (grain - 0.5) + tilt
         - 0.20 * joint - 0.05 * chip - 0.04 * crack)
    normal_rgb, nstats = normal_from_height(h, 30.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([139.0, 135.0, 125.0], dtype=np.float32)
    col *= (1.0 + 0.035 * tone)[..., None]
    col[..., 0] += warm * 2.6
    col[..., 2] -= warm * 2.6
    col *= (0.955 + 0.09 * mott + 0.035 * (mott2 - 0.5))[..., None]
    col += ((grain - 0.5) * 2.0)[..., None] * 3.5
    crystal = fft_noise((N, N), seed + 41, sigma=1.3)
    col += smoothstep(0.90, 1.60, crystal)[..., None] * 9.0
    col -= smoothstep(0.90, 1.60, -crystal)[..., None] * 8.0

    # subtle ochre warmth + faint damp + rare pale lichen (no sepia clouds)
    ochre = smoothstep(0.60, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=14)) * 0.16
    col = lerp(col, np.array([146.0, 129.0, 104.0], dtype=np.float32), ochre[..., None])
    damp = smoothstep(0.62, 0.92, fft_field((N, N), seed + 22, beta=2.0, fmin=3, fmax=20)) * 0.16
    col = lerp(col, np.array([112.0, 110.0, 102.0], dtype=np.float32), damp[..., None])
    lch = smoothstep(0.84, 0.96, fft_field((N, N), seed + 23, beta=1.9, fmin=14, fmax=70)) * 0.12
    col = lerp(col, np.array([155.0, 155.0, 139.0], dtype=np.float32), lch[..., None])

    col *= (0.86 + 0.14 * smoothstep(0.0, 22.0, edge))[..., None]
    col = lerp(col, np.array([70.0, 67.0, 60.0], dtype=np.float32), (joint * 0.88)[..., None])
    moss_n = fft_field((N, N), seed + 25, beta=1.6, fmin=16, fmax=90)
    moss = joint * smoothstep(0.78, 0.92, moss_n) * np.exp(-edge / 8.0)
    moss = np.clip(moss * 1.1, 0.0, 0.7)
    col = lerp(col, np.array([92.0, 99.0, 68.0], dtype=np.float32), moss[..., None])
    col *= (1.0 - 0.22 * crack)[..., None]
    col = lerp(col, np.array([150.0, 146.0, 134.0], dtype=np.float32), (chip * 0.28)[..., None])
    albedo = to_u8(col)

    rough = 0.565 + 0.028 * tone + 0.035 * (micro - 0.5) * 2.0 + 0.02 * (grain - 0.5) * 2.0
    worn = smoothstep(20.0, 80.0, edge) * (0.5 + 0.5 * mott)
    rough = lerp(rough, 0.50, worn * 0.4)
    rough = lerp(rough, 0.60, damp * 2.0)
    rough = lerp(rough, 0.68, lch * 2.0)
    rough = lerp(rough, 0.72, chip * 0.6)
    rough = lerp(rough, 0.74, joint)
    rough = lerp(rough, 0.66, moss)
    rough_u8 = np.clip(np.clip(rough, 0.40, 0.86) * 255.0 + 0.5, 0, 255).astype(np.uint8)

    best_x = int(np.argmax(edge.mean(axis=0)))
    best_y = int(np.argmax(edge.mean(axis=1)))
    albedo = np.roll(albedo, (best_y, best_x), axis=(0, 1))
    normal_rgb = np.roll(normal_rgb, (best_y, best_x), axis=(0, 1))
    rough_u8 = np.roll(rough_u8, (best_y, best_x), axis=(0, 1))
    return {'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats}


def build_stair_tread(N: int = 2048, seed: int = 2301):
    """M12 r2: 4.0 m (u) x 2.0 m (v) with four 0.5 m tread rows.
    Worn nosing band at the top of each row (v = row start), low-contrast
    neutral grey-warm granite, thin joints, gentle normal (p95 30 deg)."""
    rng = np.random.default_rng(seed)
    row_fracs = np.array([0.25, 0.25, 0.25, 0.25])
    widths = [[1.0], [0.57, 0.43], [1.0], [0.36, 0.64]]
    offsets = [float(rng.uniform(0, 1)) for _ in range(4)]
    lay = slab_layout(N, row_fracs, widths, offsets, seed + 7, wobble_amp=4.0)
    edge, slab, u, v, row = lay['edge'], lay['slab'], lay['u'], lay['v'], lay['row']
    nsl = int(slab.max()) + 1
    srng = np.random.default_rng(seed + 99)
    tone = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    tx = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    ty = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    row_start = (row * 0.25).astype(np.float32)
    dy_top = v - row_start

    mott = fft_field((N, N), seed + 11, beta=2.2, fmin=1.5, fmax=18)
    mott2 = fft_field((N, N), seed + 12, beta=1.8, fmin=6, fmax=40)
    micro = fft_field((N, N), seed + 13, beta=1.0, fmin=50, fmax=500)
    grain = fft_field((N, N), seed + 14, beta=0.6, fmin=160, fmax=1024)
    patch = fft_field((N, N), seed + 15, beta=1.0, fmin=18, fmax=80)

    band = np.exp(-((dy_top - 0.036) / 0.020) ** 2)
    band *= 0.65 + 0.35 * fft_field((N, N), seed + 16, beta=1.5, fmin=6, fmax=40)
    nose_core = np.exp(-((dy_top - 0.024) / 0.010) ** 2)
    nose = np.clip(np.maximum(band, 0.80 * nose_core), 0.0, 1.0)
    cw = np.exp(-((u - 0.5 - 0.03 * np.sin(2 * np.pi * v * 2.0 + 0.6)) / 0.23) ** 2)
    cw *= 0.65 + 0.35 * fft_field((N, N), seed + 17, beta=1.6, fmin=4, fmax=30)

    bevel = smoothstep(0.0, 18.0, edge)
    joint = 1.0 - smoothstep(0.0, 3.2, edge)
    chip = smoothstep(0.72, 0.90, patch) * (1.0 - smoothstep(5.0, 22.0, edge))
    crack = crack_mask(N, seed + 31, count=2, steps=12, step_px=5.0, width=1)
    tilt = (tx * (u - 0.5) + ty * (v - 0.5)) * 0.035 * smoothstep(0.0, 20.0, edge)

    h = (0.535 + 0.18 * bevel + 0.04 * (mott - 0.5) + 0.02 * (mott2 - 0.5)
         + 0.012 * (micro - 0.5) + 0.008 * (grain - 0.5) + tilt
         - 0.20 * joint - 0.035 * nose - 0.015 * cw - 0.04 * chip - 0.04 * crack)
    normal_rgb, nstats = normal_from_height(h, 30.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([135.0, 129.0, 118.0], dtype=np.float32)
    col *= (1.0 + 0.035 * tone)[..., None]
    col[..., 0] += tone * 1.5
    col *= (0.955 + 0.09 * mott + 0.035 * (mott2 - 0.5))[..., None]
    col += ((grain - 0.5) * 2.0)[..., None] * 3.5
    crystal = fft_noise((N, N), seed + 41, sigma=1.3)
    col += smoothstep(0.90, 1.60, crystal)[..., None] * 8.5
    col -= smoothstep(0.90, 1.60, -crystal)[..., None] * 7.5

    keep = 1.0 - 0.65 * nose
    ochre = smoothstep(0.60, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=14)) * 0.16 * keep
    col = lerp(col, np.array([146.0, 128.0, 103.0], dtype=np.float32), ochre[..., None])
    damp = smoothstep(0.62, 0.92, fft_field((N, N), seed + 22, beta=2.0, fmin=3, fmax=18)) * 0.14 * keep
    col = lerp(col, np.array([111.0, 105.0, 93.0], dtype=np.float32), damp[..., None])
    lch = smoothstep(0.84, 0.96, fft_field((N, N), seed + 23, beta=1.9, fmin=14, fmax=60)) * 0.10 * keep
    col = lerp(col, np.array([155.0, 154.0, 138.0], dtype=np.float32), lch[..., None])
    col = lerp(col, np.array([153.0, 146.0, 132.0], dtype=np.float32), (nose * 0.30)[..., None])
    col = lerp(col, np.array([140.0, 134.0, 122.0], dtype=np.float32), (cw * 0.12)[..., None])

    col *= (0.86 + 0.14 * smoothstep(0.0, 20.0, edge))[..., None]
    col = lerp(col, np.array([68.0, 64.0, 57.0], dtype=np.float32), (joint * 0.88)[..., None])
    moss_n = fft_field((N, N), seed + 25, beta=1.6, fmin=12, fmax=70)
    moss = joint * smoothstep(0.78, 0.92, moss_n) * np.exp(-edge / 7.0)
    moss = np.clip(moss * 1.05, 0.0, 0.65)
    col = lerp(col, np.array([92.0, 99.0, 68.0], dtype=np.float32), moss[..., None])
    col *= (1.0 - 0.22 * crack)[..., None]
    col = lerp(col, np.array([152.0, 146.0, 133.0], dtype=np.float32), (chip * 0.26)[..., None])
    albedo = to_u8(col)

    rough = 0.545 + 0.028 * tone + 0.035 * (micro - 0.5) * 2.0 + 0.02 * (grain - 0.5) * 2.0
    rough = lerp(rough, 0.41, nose * 0.85)
    rough = lerp(rough, 0.47, cw * 0.5)
    rough = lerp(rough, 0.56, damp * 2.0)
    rough = lerp(rough, 0.66, lch * 2.0)
    rough = lerp(rough, 0.70, chip * 0.6)
    rough = lerp(rough, 0.72, joint)
    rough = lerp(rough, 0.64, moss)
    rough_u8 = np.clip(np.clip(rough, 0.36, 0.82) * 255.0 + 0.5, 0, 255).astype(np.uint8)

    best_x = int(np.argmax(edge.mean(axis=0)))
    best_y = int(np.argmax(edge.mean(axis=1)))
    albedo = np.roll(albedo, (best_y, best_x), axis=(0, 1))
    normal_rgb = np.roll(normal_rgb, (best_y, best_x), axis=(0, 1))
    rough_u8 = np.roll(rough_u8, (best_y, best_x), axis=(0, 1))
    return {'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats}


def build_stone_balustrade(N: int = 1024, seed: int = 2401):
    """M12 r2: carved warm-grey balustrade panel with much softer relief and
    lower-contrast albedo (handrail / neck / framed field with ruyi-cloud
    medallion, corner clouds, lotus petals, bead border / plinth moulding)."""
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N
    v = (yy + 0.5) / N

    rel_im = Image.new('L', (N, N), 0)
    dr = ImageDraw.Draw(rel_im)

    def stroke(pts, width):
        pts = [(float(x), float(y)) for x, y in pts]
        dr.line(pts, fill=255, width=int(width), joint='curve')
        r = width / 2.0
        for x, y in (pts[0], pts[-1]):
            dr.ellipse([x - r, y - r, x + r, y + r], fill=255)

    def spiral(cx, cy, r0, r1, turns, a0, direction=1, steps=200):
        t = np.linspace(0.0, 1.0, steps)
        ang = a0 + direction * t * turns * 2.0 * np.pi
        rad = r0 + (r1 - r0) * t
        return np.stack([cx + rad * np.cos(ang), cy + rad * np.sin(ang)], axis=1)

    def mirror(pts):
        return np.stack([2.0 * 512.0 - pts[:, 0], pts[:, 1]], axis=1)

    cx, cy = 512.0, 545.0
    dr.ellipse([cx - 166, cy - 166, cx + 166, cy + 166], outline=255, width=22)
    dr.ellipse([cx - 136, cy - 136, cx + 136, cy + 136], outline=255, width=8)
    lsp = spiral(cx - 74, cy + 6, 86, 12, 1.22, math.radians(196), 1)
    stroke(lsp, 20)
    stroke(mirror(lsp), 20)
    lsp2 = spiral(cx - 36, cy - 74, 42, 8, 1.05, math.radians(160), -1)
    stroke(lsp2, 15)
    stroke(mirror(lsp2), 15)
    dr.ellipse([cx - 30, cy + 26 - 30, cx + 30, cy + 26 + 30], fill=255)
    dr.ellipse([cx - 52, cy + 26 - 52, cx + 52, cy + 26 + 52], outline=255, width=8)

    for sx in (-1, 1):
        for sy in (-1, 1):
            ccx = cx + sx * 326
            ccy = cy + sy * 232
            to_c = math.atan2(cy - ccy, cx - ccx)
            sp = spiral(ccx, ccy, 50, 9, 1.08, to_c + math.pi, 1 if sx * sy > 0 else -1)
            stroke(sp, 17)
            sp2 = spiral(ccx + sx * 44, ccy - sy * 34, 28, 6, 0.95, to_c, -1 if sx * sy > 0 else 1)
            stroke(sp2, 12)

    for sx in (-1, 1):
        bx = cx + sx * 350
        for sy in (-1, 1):
            a0 = math.radians(90 if sy > 0 else 270) + (0.0 if sx > 0 else math.pi)
            sp = spiral(bx, cy + sy * 78, 48, 8, 1.05, a0, sx)
            stroke(sp, 15)

    tsp = spiral(512 - 30, 286, 34, 7, 1.05, math.radians(200), 1)
    stroke(tsp, 13)
    stroke(mirror(tsp), 13)
    dr.ellipse([512 - 11, 286 - 11, 512 + 11, 286 + 11], fill=255)

    for k in range(-3, 4):
        pcx = 512 + k * 84
        base_y, hgt, halfw = 846.0, 70.0, 27.0
        pts = []
        for tt in np.linspace(0, 1, 24):
            w = halfw * (math.sin(math.pi * tt) ** 0.65)
            pts.append((pcx - w, base_y - tt * hgt))
        for tt in np.linspace(1, 0, 24):
            w = halfw * (math.sin(math.pi * tt) ** 0.65)
            pts.append((pcx + w, base_y - tt * hgt))
        dr.polygon(pts, fill=255)

    for bx in np.arange(86, 940, 46):
        dr.ellipse([bx - 6, 203 - 6, bx + 6, 203 + 6], fill=255)
        dr.ellipse([bx - 6, 882 - 6, bx + 6, 882 + 6], fill=255)
    for by in np.arange(250, 840, 46):
        dr.ellipse([86 - 6, by - 6, 86 + 6, by + 6], fill=255)
        dr.ellipse([938 - 6, by - 6, 938 + 6, by + 6], fill=255)

    raw = np.asarray(rel_im, dtype=np.float32) / 255.0
    rel = gauss_blur(raw, 2.6)
    rel = smoothstep(0.06, 0.55, rel)

    rail = 1.0 - smoothstep(0.120, 0.155, v)
    neck = smoothstep(0.120, 0.155, v) * (1.0 - smoothstep(0.160, 0.195, v))
    plinth = smoothstep(0.870, 0.900, v)
    panel = np.clip(1.0 - rail - neck - plinth, 0.0, 1.0)
    rail_h = 0.60 + 0.26 * np.cos(np.clip(v / 0.14, 0, 1) * np.pi - np.pi / 2)
    neck_h = np.full_like(v, 0.34)
    dfield = np.minimum.reduce([xx - 118.0, 906.0 - xx, yy - 230.0, 855.0 - yy])
    infield = smoothstep(-12.0, 12.0, dfield)
    panel_h = lerp(0.60, 0.36, infield)
    plinth_t = np.clip((v - 0.885) / 0.115, 0.0, 1.0)
    plinth_h = 0.60 + 0.14 * np.sin(np.pi * plinth_t)
    h = rail * rail_h + neck * neck_h + panel * panel_h + plinth * plinth_h
    h = h + rel * (0.155 * infield + 0.032) * panel        # softer carving relief

    mott = fft_field((N, N), seed + 11, beta=2.0, fmin=1.5, fmax=24)
    micro = fft_field((N, N), seed + 12, beta=1.0, fmin=30, fmax=300)
    grain = fft_field((N, N), seed + 13, beta=0.5, fmin=90, fmax=512)
    patch = fft_field((N, N), seed + 14, beta=1.0, fmin=12, fmax=70)
    h += 0.030 * (mott - 0.5) + 0.014 * (micro - 0.5) + 0.008 * (grain - 0.5)
    chip = smoothstep(0.72, 0.90, patch) * np.exp(-((np.abs(dfield)) / 20.0) ** 2) * 0.8
    h -= 0.035 * chip
    crack = crack_mask(N, seed + 31, count=2, steps=12, step_px=5.0, width=1) * 0.8
    h -= 0.04 * crack
    normal_rgb, nstats = normal_from_height(h, 33.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([170.0, 164.0, 150.0], dtype=np.float32)
    col *= (0.93 + 0.13 * mott)[..., None]
    drift = fft_field((N, N), seed + 21, beta=2.0, fmin=2, fmax=16) - 0.5
    col[..., 0] += drift * 7.0
    col[..., 2] -= drift * 7.0
    col += (rel * 8.0 * panel)[..., None]
    recess = infield * (1.0 - rel) * panel
    dirt_n = fft_field((N, N), seed + 22, beta=1.8, fmin=5, fmax=60)
    dirt = np.clip(recess * (0.35 + 0.65 * dirt_n), 0.0, 1.0)
    col = lerp(col, np.array([128.0, 120.0, 104.0], dtype=np.float32), (dirt * 0.30)[..., None])
    col *= (1.0 - 0.12 * infield * panel * (1.0 - rel))[..., None]
    col *= (1.0 - 0.20 * neck)[..., None]
    streak_n = fft_field((N, N), seed + 23, beta=1.7, fmin=4, fmax=30, fscale=(1.0, 3.0))
    streak = smoothstep(0.66, 0.90, streak_n) * smoothstep(0.1, 0.4, v) * 0.24
    col = lerp(col, np.array([140.0, 134.0, 120.0], dtype=np.float32), streak[..., None])
    lch = smoothstep(0.80, 0.95, fft_field((N, N), seed + 24, beta=1.9, fmin=8, fmax=70)) * 0.20
    col = lerp(col, np.array([162.0, 162.0, 143.0], dtype=np.float32), lch[..., None])
    col = lerp(col, np.array([182.0, 176.0, 160.0], dtype=np.float32), (chip * 0.25)[..., None])
    col *= (1.0 - 0.22 * crack)[..., None]
    albedo = to_u8(col)

    rough = 0.52 + 0.035 * (mott - 0.5) * 2.0 + 0.025 * (micro - 0.5) * 2.0 + 0.015 * (grain - 0.5) * 2.0
    rough = lerp(rough, 0.47, rel * 0.4 * panel)
    rough = lerp(rough, 0.66, dirt * 0.8)
    rough = lerp(rough, 0.64, lch * 0.8)
    rough = lerp(rough, 0.66, np.clip(neck + 0.4 * streak, 0, 1) * 0.5)
    rough = lerp(rough, 0.65, chip * 0.6)
    rough = lerp(rough, 0.68, crack * 0.5)
    rough_u8 = np.clip(np.clip(rough, 0.40, 0.80) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return {'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats}


def build_cliff_rock(N: int = 2048, seed: int = 2501):
    """M12 r2: neutral grey fractured granite cliff; lower contrast, thinner
    fractures, gentle strata, subtle moss/lichen, softer normal (p95 40 deg)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N
    v = (yy + 0.5) / N
    big = fft_field((N, N), seed + 1, beta=2.25, fmin=1, fmax=5)
    med = fft_field((N, N), seed + 2, beta=1.8, fmin=4, fmax=26)
    r1 = 1.0 - np.abs(2.0 * fft_field((N, N), seed + 3, beta=1.55, fmin=3, fmax=11) - 1.0)
    r2 = 1.0 - np.abs(2.0 * fft_field((N, N), seed + 4, beta=1.25, fmin=10, fmax=42) - 1.0)
    strata = fft_field((N, N), seed + 5, beta=1.6, fmin=2, fmax=16, fscale=(3.0, 0.55))
    strata_r = 1.0 - np.abs(2.0 * strata - 1.0)
    fine = fft_field((N, N), seed + 6, beta=0.9, fmin=50, fmax=500)
    grain = fft_field((N, N), seed + 61, beta=0.5, fmin=140, fmax=900)

    f1, f2, idx = voronoi(N, 4, 3, seed + 7, jitter=1.0)
    e1 = (f2 - f1) + 0.045 * (fft_field((N, N), seed + 71, beta=1.4, fmin=18, fmax=110) - 0.5)
    jm1 = smoothstep(0.42, 0.68, fft_field((N, N), seed + 72, beta=1.6, fmin=2, fmax=10))
    crack1 = (1.0 - smoothstep(0.0, 0.040, e1)) * jm1
    f1b, f2b, idxb = voronoi(N, 9, 7, seed + 8, jitter=1.0)
    e2 = (f2b - f1b) + 0.060 * (fft_field((N, N), seed + 73, beta=1.4, fmin=18, fmax=110) - 0.5)
    jm2 = smoothstep(0.58, 0.82, fft_field((N, N), seed + 74, beta=1.5, fmin=3, fmax=14))
    crack2 = (1.0 - smoothstep(0.0, 0.060, e2)) * jm2

    cell_off = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    cell_gx = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    cell_gy = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    facet = cell_gx * (u - 0.5) + cell_gy * (v - 0.5)

    h = 0.50
    h += 0.14 * (big - 0.5)
    h += 0.07 * (med - 0.5)
    h += 0.08 * (r1 - 0.5)
    h += 0.04 * (r2 - 0.5)
    h += 0.16 * (strata_r - 0.5)
    h += 0.09 * cell_off
    h += 0.09 * facet
    h += 0.025 * (fine - 0.5)
    h -= 0.16 * crack1
    h -= 0.06 * crack2
    normal_rgb, nstats = normal_from_height(h, 40.0)

    ochre = smoothstep(0.60, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=16))
    ochre *= (0.45 + 0.55 * strata_r) * 0.22
    streak_n = fft_field((N, N), seed + 22, beta=1.8, fmin=3, fmax=22, fscale=(1.0, 3.6))
    streak = smoothstep(0.64, 0.90, streak_n) * 0.28
    lichen_n = fft_field((N, N), seed + 23, beta=1.8, fmin=8, fmax=60)
    lichen = smoothstep(0.78, 0.95, lichen_n) * (0.35 + 0.65 * strata_r) * 0.24
    moss_n = fft_field((N, N), seed + 24, beta=1.7, fmin=5, fmax=40)
    moss = smoothstep(0.72, 0.92, moss_n) * np.clip(0.25 + 0.75 * crack1 + 0.20 * (1.0 - strata_r), 0, 1) * 0.36

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([127.0, 122.0, 110.0], dtype=np.float32)
    col *= (0.90 + 0.20 * big)[..., None]
    col *= (0.94 + 0.12 * med)[..., None]
    col *= (0.93 + 0.14 * ((cell_off + 1.0) * 0.5))[..., None]
    col[..., 0] += cell_gx * 3.0
    col[..., 2] -= cell_gx * 3.0
    col += ((fine - 0.5) * 2.0)[..., None] * 3.0
    col += ((grain - 0.5) * 2.0)[..., None] * 4.0
    crystal = fft_noise((N, N), seed + 62, sigma=1.2)
    col += smoothstep(0.90, 1.60, crystal)[..., None] * 7.0
    col -= smoothstep(0.90, 1.60, -crystal)[..., None] * 6.5
    col = lerp(col, np.array([166.0, 156.0, 134.0], dtype=np.float32), (smoothstep(0.60, 0.95, strata_r) * 0.22)[..., None])
    col = lerp(col, np.array([151.0, 131.0, 100.0], dtype=np.float32), ochre[..., None])
    col = lerp(col, np.array([92.0, 92.0, 84.0], dtype=np.float32), streak[..., None])
    col = lerp(col, np.array([158.0, 158.0, 140.0], dtype=np.float32), lichen[..., None])
    col = lerp(col, np.array([104.0, 112.0, 78.0], dtype=np.float32), moss[..., None])
    hn = norm01(h)
    col *= (0.82 + 0.18 * hn)[..., None]
    crev = np.clip(crack1 * 0.55 + crack2 * 0.18, 0.0, 0.72)
    col = lerp(col, np.array([58.0, 58.0, 52.0], dtype=np.float32), crev[..., None])
    albedo = to_u8(col)

    rough = 0.66 + 0.04 * (med - 0.5) * 2.0 + 0.02 * (fine - 0.5) * 2.0
    rough = lerp(rough, 0.55, streak * 0.7)
    rough = lerp(rough, 0.78, moss)
    rough = lerp(rough, 0.74, lichen * 0.8)
    rough = lerp(rough, 0.80, np.clip(crack1 + 0.5 * crack2, 0, 1) * 0.8)
    rough_u8 = np.clip(np.clip(rough, 0.44, 0.86) * 255.0 + 0.5, 0, 255).astype(np.uint8)

    # choose the wrap origin where albedo is smoothest, so no fissure is cut by the tile seam
    def _best_shift(a, axis, step=128):
        n = a.shape[axis]
        best_i, best_v = 0, 1e9
        for i in range(0, n, step):
            r = np.roll(a, i, axis=axis).astype(np.float32)
            v = float(np.abs(r[:, 0] - r[:, -1]).mean()) if axis == 1 else float(np.abs(r[0, :] - r[-1, :]).mean())
            if v < best_v:
                best_i, best_v = i, v
        return best_i
    shx = _best_shift(albedo, 1)
    shy = _best_shift(albedo, 0)
    albedo = np.roll(albedo, (shy, shx), axis=(0, 1))
    normal_rgb = np.roll(normal_rgb, (shy, shx), axis=(0, 1))
    rough_u8 = np.roll(rough_u8, (shy, shx), axis=(0, 1))
    return {'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats}


def build_moss_dirt(N: int = 1024, seed: int = 2601):
    """M12 r2: low-contrast moss/soil overlay; muted greens, subtle normal."""
    rng = np.random.default_rng(seed)
    m = fft_field((N, N), seed + 1, beta=2.0, fmin=2, fmax=12)
    m2 = fft_field((N, N), seed + 2, beta=1.8, fmin=7, fmax=44)
    tuft = fft_field((N, N), seed + 3, beta=1.0, fmin=28, fmax=220)
    fine = fft_field((N, N), seed + 4, beta=0.8, fmin=80, fmax=500)
    cover = smoothstep(0.36, 0.58, m)
    bump = smoothstep(0.35, 0.75, m2)

    f1, f2, idx = voronoi(N, 26, 26, seed + 5, jitter=0.95)
    cellpeb = rng.uniform(0.0, 1.0, 26 * 26).astype(np.float32)[idx] > 0.74
    peb = (1.0 - smoothstep(0.14, 0.30, f1)) * cellpeb

    h = (0.42 + 0.16 * cover * (0.45 + 0.55 * bump) + 0.06 * (tuft - 0.5)
         + 0.05 * (m2 - 0.5) + 0.02 * (fine - 0.5) + 0.05 * peb)
    normal_rgb, nstats = normal_from_height(h, 34.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([68.0, 59.0, 46.0], dtype=np.float32)
    col *= (0.86 + 0.28 * m2)[..., None]
    moss_col = lerp(np.array([64.0, 76.0, 47.0], dtype=np.float32),
                    np.array([102.0, 108.0, 70.0], dtype=np.float32),
                    smoothstep(0.2, 0.8, tuft)[..., None])
    moss_col *= (0.90 + 0.20 * m2)[..., None]
    col = lerp(col, moss_col, cover[..., None])
    tip = smoothstep(0.78, 0.96, tuft) * cover
    col = lerp(col, np.array([118.0, 116.0, 78.0], dtype=np.float32), (tip * 0.30)[..., None])
    leaf_n = fft_field((N, N), seed + 11, beta=1.4, fmin=6, fmax=40, fscale=(0.6, 1.0))
    leaf = smoothstep(0.78, 0.92, leaf_n) * (0.55 + 0.45 * cover) * 0.4
    col = lerp(col, np.array([104.0, 86.0, 58.0], dtype=np.float32), leaf[..., None])
    col = lerp(col, np.array([120.0, 114.0, 100.0], dtype=np.float32), (peb * 0.7)[..., None])
    damp_n = fft_field((N, N), seed + 12, beta=2.0, fmin=2, fmax=20)
    damp = smoothstep(0.66, 0.90, damp_n) * (1.0 - cover) * 0.45
    col = lerp(col, np.array([48.0, 43.0, 34.0], dtype=np.float32), damp[..., None])
    col *= (0.90 + 0.18 * norm01(h))[..., None]
    albedo = to_u8(col)

    rough = 0.84 + 0.04 * (tuft - 0.5) * 2.0 - 0.03 * cover
    rough = lerp(rough, 0.74, damp * 0.7)
    rough = lerp(rough, 0.68, peb * 0.8)
    rough = lerp(rough, 0.86, cover * 0.25)
    rough_u8 = np.clip(np.clip(rough, 0.55, 0.95) * 255.0 + 0.5, 0, 255).astype(np.uint8)

    cov_mask = smoothstep(0.28, 0.62, m * 0.75 + 0.25 * tuft + 0.10 * cover)
    mask_u8 = np.clip(cov_mask * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return {'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8,
            'mask': mask_u8, 'normalStats': nstats}


# --------------------------------------------------------------------------- #
# set definitions (sources are real photo crops, cited + palette sampled)
# --------------------------------------------------------------------------- #

SET_DEFS = [
    {
        'id': 'granite_paving',
        'title': '风化灰花岗岩铺石 · Weathered grey granite slab paving',
        'resolution': 2048, 'repeatMeters': [4.0, 4.0], 'builder': build_granite_paving, 'orm': True,
        'tags': ['paving', 'granite', 'slab-joints', 'path', 'plaza'],
        'mapping': 'M12 r2: 1 UV repeat = 4.0 m x 4.0 m (was 2 m). Seven slab rows (0.52-0.62 m deep), 2-4 slabs per row with randomized widths and staggered offsets; ~10-12 mm thin dark joints, soft 4 cm bevel, subtle grain, faint ochre/damp only. UV: u=lat/4, v=s/4 (world metres / 4). Tile both ways.',
        'design': 'Low-contrast neutral grey-warm granite (mean ~#8c877d; lum p10-p90 ~121-152), per-slab tone only +/-3.5%, thin dark joints, sparse moss flecks in joints only, 3 hairline cracks, fine crystal flecks; normal p95 tilt 30 deg; roughness mean ~0.57 (0.50-0.66). 4 m tile with 7-row irregular ashlar breaks the old obvious 2 m repeat.',
        'sources': [
            ('daimiao-8', [120, 500, 980, 680], 'plaza granite slab scale + sunlit grey palette'),
            ('shengxianfang-1', [120, 330, 560, 800], 'path slab proportions + weathered grey-brown tone'),
        ],
    },
    {
        'id': 'stair_tread',
        'title': '磨损石阶踏面 · Worn granite stair tread with nosing wear',
        'resolution': 2048, 'repeatMeters': [4.0, 2.0], 'builder': build_stair_tread, 'orm': True,
        'tags': ['stairs', 'tread', 'nosing', 'granite', 'worn'],
        'mapping': 'M12 r2: 1 UV repeat = 4.0 m (u, along stair edge) x 2.0 m (v, across FOUR 0.5 m tread rows; row starts v=0, .25, .5, .75). Image top of each row is the worn nosing band -> place toward the front edge of the tread. UV: u=(lat+2.62)/4.0; v = 0.25*(step%4) + 0.25*(sB-s)/RUN. For per-step quads use v in [row, row+0.25].',
        'design': 'Four 0.5 m rows (alternating full-width slab / two-slab splits) => 4-step variation cycle instead of 2. Low-contrast neutral grey-warm granite; subtle nosing band (albedo +6-8, roughness ~0.42), soft centre wear, thin dark joints, sparse joint moss, 2 hairline cracks; normal p95 30 deg; roughness mean ~0.55.',
        'sources': [
            ('shengxianfang-1', [120, 330, 560, 800], 'main worn tread reference: long slabs, grey-brown palette, nosing wear'),
            ('yitianmen-1', [300, 640, 900, 850], 'sunlit warm ochre-granite steps'),
            ('nantianmen-2', [360, 640, 760, 1160], 'steep stair run proportions / tread joints'),
        ],
    },
    {
        'id': 'stone_balustrade',
        'title': '雕花石栏板 · Carved warm-grey stone balustrade panel',
        'resolution': 1024, 'repeatMeters': [1.42, 0.90], 'builder': build_stone_balustrade, 'tilingAxes': 'u', 'orm': True,
        'tags': ['balustrade', 'carving', 'ruyi-cloud', 'lotus', 'railing'],
        'mapping': '1 UV repeat = 1.42 m (u, along panel) x 0.90 m (v, height). v 0-0.135 handrail (寻杖), 0.135-0.17 shadow neck, 0.17-0.885 carved panel (raised frame + recessed field with ruyi-cloud medallion, corner clouds, lotus petals), 0.885-1.0 plinth moulding. Frame band u<0.115 or u>0.885 is suitable for 望柱 plain-stone crops.',
        'design': 'M12 r2: same carving layout but relief amplitude cut to 0.155 and normal p95 33 deg (was 56); pale warm-grey palette (#aaa596 mean) with light recess dirt, faint rain streaks, subtle lichen; soft chips and cracks. Low contrast, no dark recess clouding.',
        'sources': [
            ('daimiao-8', [0, 430, 260, 600], 'pale stone balustrade colour + rail/post proportions'),
            ('hongmengong-1', [0, 400, 260, 700], 'warm grey carved stone column / drum-stone relief'),
            ('yunbuqiao-2', [110, 300, 470, 760], 'stone bridge railing running along the path'),
        ],
    },
    {
        'id': 'cliff_rock',
        'title': '裂隙花岗岩崖壁 · Fractured granite cliff rock',
        'resolution': 2048, 'repeatMeters': [4.0, 4.0], 'builder': build_cliff_rock, 'orm': True,
        'tags': ['cliff', 'rock', 'granite', 'strata', 'moss', 'lichen'],
        'mapping': '1 UV repeat = 4.0 m x 4.0 m. Neutral grey fractured granite cliff face; tile both ways and rotate 90/180 degrees for variation. Good for cliff backdrop shells, boulders and retaining walls; optional triplanar mapping.',
        'design': 'M12 r2: neutral grey granite (mean ~#7f7a6e), blocky Voronoi facets with partial masked joints (thinner), gentle strata ridges; subtle ochre warmth, faint water streaks, sparse lichen and crevice moss; normal p95 40 deg (was 62), roughness mean ~0.66.',
        'sources': [
            ('shibapan-1', [650, 230, 910, 560], 'cliff crag silhouette + granite tone'),
            ('yunbuqiao-1', [600, 240, 900, 580], 'wet granite rock face with moss'),
            ('tangmoya-1', [280, 220, 760, 620], 'ochre weathered cliff face / strata'),
            ('jingshiyu-1', [100, 380, 900, 800], 'pale granite rock grain + weathering'),
        ],
    },
    {
        'id': 'moss_dirt',
        'title': '苔藓与腐殖土 · Moss and forest-floor moss/dirt overlay',
        'resolution': 1024, 'repeatMeters': [1.5, 1.5], 'builder': build_moss_dirt,
        'tags': ['moss', 'dirt', 'overlay', 'ground', 'cliff-edge'],
        'mapping': '1 UV repeat = 1.5 m x 1.5 m. Opaque moss/soil ground cover; moss_dirt_mask.png is a grayscale coverage mask (255 = moss cover) for blending this set over stone/cliff in a shader. Tile both ways.',
        'design': 'M12 r2: muted low-contrast moss/soil overlay: softened greens, subtle yellow tips, dead leaves, small stones, damp soil; normal p95 34 deg; roughness mean ~0.84. For cliff edges / joints / crack fills only (optional).',
        'sources': [
            ('yunbuqiao-1', [600, 240, 900, 580], 'moss on wet cliff / waterfall rock'),
            ('shengxianfang-1', [0, 0, 300, 330], 'mossy cliff verge along the stair path'),
            ('shibapan-1', [650, 230, 910, 560], 'vegetated cliff crag tones'),
        ],
    },
]


# --------------------------------------------------------------------------- #
# photo helpers
# --------------------------------------------------------------------------- #

def load_photos():
    media = json.loads((ROOT / 'data' / 'media.json').read_text(encoding='utf-8'))
    return {im['id']: im for im in media['images']}


def measure_crop(photo_id, box, photos):
    im = Image.open(PHOTO_DIR / (photo_id + '.jpg')).convert('RGB')
    x0, y0, x1, y1 = box
    arr = np.asarray(im.crop((x0, y0, x1, y1)), dtype=np.float32).reshape(-1, 3)
    lum = arr.mean(axis=1)
    med = np.median(arr, axis=0)
    mean = arr.mean(axis=0)
    p = photos.get(photo_id, {})
    return {
        'photoId': photo_id,
        'file': f'{PHOTO_REL}/{photo_id}.jpg',
        'cropBoxPx': [int(v) for v in box],
        'cropSizePx': [int(x1 - x0), int(y1 - y0)],
        'title': p.get('title'),
        'credit': p.get('credit'),
        'sourcePage': p.get('sourcePage'),
        'sourceUrl': p.get('sourceUrl'),
        'licenseNote': p.get('licenseNote'),
        'measured': {
            'medianSrgb': [int(round(float(v))) for v in med],
            'medianHex': to_hex(med),
            'meanSrgb': [int(round(float(v))) for v in mean],
            'p10Lum': int(round(float(np.percentile(lum, 10)))),
            'p90Lum': int(round(float(np.percentile(lum, 90)))),
        },
    }


def hex_of(rgb):
    return to_hex(rgb)


# --------------------------------------------------------------------------- #
# previews
# --------------------------------------------------------------------------- #

def load_font(size, bold=False):
    cands = []
    if bold:
        cands += ['C:/Windows/Fonts/msyhbd.ttc', 'C:/Windows/Fonts/segoeuib.ttf']
    cands += ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf']
    for c in cands:
        try:
            return ImageFont.truetype(c, size)
        except Exception:
            continue
    return ImageFont.load_default()


def _tile2(im: Image.Image) -> Image.Image:
    w, h = im.size
    out = Image.new('RGB', (w * 2, h * 2))
    for ox in (0, w):
        for oy in (0, h):
            out.paste(im, (ox, oy))
    return out


def _lit_preview(albedo, normal, roughness):
    """Simple directional-light preview built from the saved maps (not a renderer)."""
    a = albedo.astype(np.float32) / 255.0
    n = normal.astype(np.float32) / 127.5 - 1.0
    r = roughness.astype(np.float32) / 255.0
    L = np.array([-0.48, 0.58, 0.66], dtype=np.float32)
    L /= np.linalg.norm(L)
    ndl = np.clip(n[..., 0] * L[0] + n[..., 1] * L[1] + n[..., 2] * L[2], 0.0, 1.0)
    shade = 0.46 + 0.78 * ndl
    h = np.clip(ndl * 0.5 + 0.5, 0, 1)
    spec = np.power(h, 40.0) * (1.0 - r) ** 2 * 0.55
    out = a * shade[..., None] + spec[..., None]
    return np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)


def make_preview_grid(results, sets, out_path):
    W = 1680
    name_w, cell, gap, cap_h = 300, 300, 18, 28
    col_x = [name_w + gap + i * (cell + gap) for i in range(4)]
    header_h, row_h = 112, cell + cap_h + 24
    H = header_h + len(sets) * row_h + 66
    sheet = Image.new('RGB', (W, H), (25, 26, 28))
    d = ImageDraw.Draw(sheet)
    f_title = load_font(30, bold=True)
    f_h = load_font(17, bold=True)
    f_name = load_font(21, bold=True)
    f_small = load_font(14)
    f_tiny = load_font(12)
    d.text((24, 14), '数游泰山 · M12 photo-grounded PBR stone texture pack', font=f_title, fill=(240, 238, 230))
    d.text((24, 54), 'seamless tileable sets | albedo sRGB | normal OpenGL (+Y, green up) | roughness linear grayscale', font=f_small, fill=(160, 168, 176))
    labels = ['ALBEDO  (2x2 tiled)', 'NORMAL  (OpenGL +Y)', 'ROUGHNESS  (linear)', 'LIT PREVIEW  (2x2 tiled)']
    for i, lab in enumerate(labels):
        d.text((col_x[i] + 4, header_h - 26), lab, font=f_h, fill=(208, 214, 220))

    for si, st in enumerate(sets):
        sid = st['id']
        top = header_h + si * row_h
        alb = Image.open(OUT / sid / f'{sid}_albedo.png').convert('RGB')
        nrm = Image.open(OUT / sid / f'{sid}_normal.png').convert('RGB')
        rgh = Image.open(OUT / sid / f'{sid}_roughness.png').convert('L').convert('RGB')
        arr_a = np.asarray(alb)
        arr_n = np.asarray(nrm)
        arr_r = np.asarray(rgh)[..., 0]
        lit = Image.fromarray(_lit_preview(arr_a, arr_n, arr_r), 'RGB')
        tiles = [_tile2(alb.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 _tile2(nrm.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 rgh.resize((cell, cell), Image.Resampling.LANCZOS),
                 _tile2(lit.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS))]
        for i, im in enumerate(tiles):
            sheet.paste(im, (col_x[i], top))
        # name block
        d.text((24, top + 6), sid, font=f_name, fill=(245, 240, 224))
        d.text((24, top + 40), st['title'].split(' · ')[0], font=f_small, fill=(196, 200, 198))
        meta = [f"{st['resolution']} x {st['resolution']} px",
                f"repeat {st['repeatMeters'][0]} m x {st['repeatMeters'][1]} m",
                f"normal p95 tilt {results[sid]['normalStats']['p95TiltDeg']} deg (strength {results[sid]['normalStats']['strength']})",
                f"mean rough {results[sid]['stats']['roughnessMean']:.2f}  |  albedo lum span p10-p90 {results[sid]['stats']['albedoLumSpan']}",
                f"{', '.join(st['tags'][:4])}"]
        for i, line in enumerate(meta):
            d.text((24, top + 76 + i * 20), line, font=f_tiny, fill=(142, 150, 158))
        if si < len(sets) - 1:
            d.line([(20, top + row_h - 8), (W - 20, top + row_h - 8)], fill=(52, 55, 60), width=1)

    foot = 'All maps wrap seamlessly (toroidal synthesis). Source crops + photo palette measurements: see reference-crops.jpg and textures-manifest.json.'
    d.text((24, H - 40), foot, font=f_tiny, fill=(140, 146, 154))
    sheet.save(out_path, quality=88, subsampling=1)
    return sheet.size


def make_reference_sheet(sets, photos, out_path, crop_dir):
    crop_dir.mkdir(parents=True, exist_ok=True)
    entries = []
    for st in sets:
        for photo_id, box, role in st['sources']:
            entries.append((st['id'], photo_id, tuple(box), role))
    cell_w, cell_h = 360, 250
    cap_h = 72
    cols = 4
    rows = (len(entries) + cols - 1) // cols
    W = cols * cell_w + 24
    H = 100 + rows * (cell_h + cap_h + 14) + 24
    sheet = Image.new('RGB', (W, H), (25, 26, 28))
    d = ImageDraw.Draw(sheet)
    d.text((20, 16), 'M12 reference photo crops (evidence, not texture scans)', font=load_font(28, bold=True), fill=(240, 238, 230))
    d.text((20, 58), 'Source: public/media/images, official Mount Tai scenic-area photos (all rights reserved; non-commercial research/demo use only). Crop boxes are px in the 1200px-wide copy.', font=load_font(13), fill=(160, 168, 176))
    f_cap = load_font(14)
    f_small = load_font(12)
    for i, (sid, pid, box, role) in enumerate(entries):
        im = Image.open(PHOTO_DIR / (pid + '.jpg')).convert('RGB')
        crop = im.crop(box)
        crop.save(crop_dir / f'{sid}__{pid}.jpg', quality=90)
        cw = cell_w - 8
        thumb = crop.copy()
        thumb.thumbnail((cw, cell_h), Image.Resampling.LANCZOS)
        r, c = divmod(i, cols)
        x = 12 + c * cell_w
        y = 100 + r * (cell_h + cap_h + 14)
        sheet.paste(thumb, (x, y))
        d.text((x, y + cell_h + 2), f'{sid}  <-  {pid}.jpg  {list(box)}', font=f_cap, fill=(232, 226, 206))
        for li, ln in enumerate(textwrap.wrap(role, 50)[:2]):
            d.text((x, y + cell_h + 22 + li * 16), ln, font=f_small, fill=(150, 156, 162))
    sheet.save(out_path, quality=86, subsampling=1)
    return sheet.size, entries


# --------------------------------------------------------------------------- #
# main
# --------------------------------------------------------------------------- #

def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default=None)
    args = ap.parse_args()
    t_start = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    photos = load_photos()
    sets = SET_DEFS if args.only is None else [s for s in SET_DEFS if s['id'] == args.only]
    results = {}
    manifest_sets = []
    for st in sets:
        sid = st['id']
        set_dir = OUT / sid
        set_dir.mkdir(parents=True, exist_ok=True)
        t0 = time.time()
        print(f'[build] {sid} ...', flush=True)
        out = st['builder'](N=st['resolution'])
        files = {}
        for key in ('albedo', 'normal', 'roughness', 'mask'):
            if key not in out:
                continue
            fname = f'{sid}_{key}.png'
            path = set_dir / fname
            if key == 'roughness' or key == 'mask':
                img = Image.fromarray(out[key], 'L')
            else:
                img = Image.fromarray(out[key], 'RGB')
            img.save(path, compress_level=6)
            files[key] = f'{sid}/{fname}'

        if st.get('orm'):
            orm = np.empty(out['roughness'].shape + (3,), dtype=np.uint8)
            orm[..., 0] = 255
            orm[..., 1] = out['roughness']
            orm[..., 2] = 0
            orm_path = set_dir / f'{sid}_orm.png'
            Image.fromarray(orm, 'RGB').save(orm_path, compress_level=6)
            files['orm'] = f'{sid}/{sid}_orm.png'

        # validation against the saved files
        alb = np.asarray(Image.open(OUT / files['albedo']).convert('RGB'))
        nrm = np.asarray(Image.open(OUT / files['normal']).convert('RGB'))
        rgh = np.asarray(Image.open(OUT / files['roughness']).convert('L'))
        if 'mask' in files:
            msk = np.asarray(Image.open(OUT / files['mask']).convert('L'))
        meas = []
        for pid, box, role in st['sources']:
            m = measure_crop(pid, box, photos)
            m['role'] = role
            meas.append(m)

        nn = nrm.astype(np.float32) / 127.5 - 1.0
        nlen = np.sqrt((nn * nn).sum(-1))
        lum = alb.mean(-1).astype(np.float32)
        lp10 = float(np.percentile(lum, 10)); lp90 = float(np.percentile(lum, 90))
        rstd = float(rgh.std() / 255.0)
        stats = {
            'albedoMeanSrgb': [int(round(float(v))) for v in alb.reshape(-1, 3).mean(axis=0)],
            'albedoMedianHex': to_hex(np.median(alb.reshape(-1, 3), axis=0)),
            'albedoLumP10': int(round(lp10)),
            'albedoLumP90': int(round(lp90)),
            'albedoLumSpan': int(round(lp90 - lp10)),
            'albedoLumStd': round(float(lum.std()), 2),
            'roughnessMean': round(float(rgh.mean() / 255.0), 3),
            'roughnessP5': round(float(np.percentile(rgh, 5) / 255.0), 3),
            'roughnessP95': round(float(np.percentile(rgh, 95) / 255.0), 3),
            'roughnessStd': round(rstd, 3),
            'normalUnitLenMean': round(float(nlen.mean()), 3),
        }
        seam = {
            'albedo': seam_ratio(alb),
            'normal': seam_ratio(nrm),
            'roughness': seam_ratio(rgh),
        }
        file_meta = {}
        for key, rel in files.items():
            fp = OUT / rel
            w, h = Image.open(fp).size
            file_meta[key] = {
                'path': f'public/v4/textures/{rel}',
                'width': w, 'height': h,
                'bytes': fp.stat().st_size,
                'sha256': sha256_file(fp),
            }
        results[sid] = {'normalStats': out['normalStats'], 'stats': stats, 'seam': seam, 'files': file_meta}
        entry = {
            'id': sid,
            'title': st['title'],
            'resolution': st['resolution'],
            'repeatMeters': st['repeatMeters'],
            'alphaMode': 'opaque' if 'mask' not in files else 'opaque + coverage mask',
            'files': file_meta,
            'mapping': st['mapping'],
            'design': st['design'],
            'tags': st['tags'],
            'normalConvention': 'OpenGL (+Y up / green up), tangent space; flat = #8080FF',
            'tilingAxes': st.get('tilingAxes', 'uv'),
            'normalStats': out['normalStats'],
            'stats': stats,
            'seamRatio': seam,
            'sourcePhotos': meas,
        }
        if 'mask' in files:
            entry['maskNote'] = 'moss_dirt_mask.png (L, 0-255): 255 = moss cover, 0 = bare soil; use as blend weight when layering over stone/cliff.'
        manifest_sets.append(entry)
        print(f'[done] {sid} in {time.time() - t0:.1f}s  files: {list(files)}', flush=True)

    # when --only is used, keep the previous manifest/previews untouched
    if args.only is not None:
        print('--only run: manifest, previews not regenerated')
        return

    prev_size = make_preview_grid(results, SET_DEFS, OUT / 'preview-grid.jpg')
    ref_size, entries = make_reference_sheet(SET_DEFS, photos, OUT / 'reference-crops.jpg', OUT / 'reference-crops')
    shots = ROOT / 'docs' / 'v2' / 'screenshots'
    if shots.exists():
        shutil.copyfile(OUT / 'preview-grid.jpg', shots / 'm12-textures-preview.jpg')
        shutil.copyfile(OUT / 'reference-crops.jpg', shots / 'm12-texture-source-crops.jpg')

    now = datetime.now(TZ).isoformat(timespec='seconds')
    manifest = {
        'schema': 'shuyou-taishan.textures-manifest/v1',
        'project': '数游泰山 M12-A 照片依据 PBR 石材贴图包',
        'generatedAt': now,
        'revision': 'M12 r2 realism pass (2026-12-19)',
        'revisionNotes': [
            'albedo contrast cut hard: neutral grey-warm granite anchored on yitianmen / shengxianfang / shibapan daylight references; removed large sepia & damp clouds and moss blotches (moss = sparse flecks in joints only)',
            'normal strength reduced to ~0.40-0.50x: p95 tilt paving 30, stair 30, balustrade 33, cliff 40, moss 34 deg (was 52/52/56/62/56)',
            'joints darker but thin (~6 px at 4 m/2048 versus 17-19 px wide grooves before); roughness smoother (mean ~0.50-0.66, narrower range)',
            'anti-repeat: granite_paving now 4.0 m x 4.0 m with 7 irregular slab rows (2-4 slabs each); stair_tread now 4.0 m x 2.0 m with 4 tread rows; multi-scale mottle + per-slab tone only +/-3.5%',
            'added glTF-ready <set>_orm.png (R=255, G=roughness, B=0) for granite_paving / stair_tread / stone_balustrade / cliff_rock: wire as metallicRoughnessTexture with metallicFactor=1, roughnessFactor=1.0',
            'calibrated eye-level lighting preview + photo comparison: public/v4/textures/calibrated-vs-photo.jpg; preview-grid.jpg regenerated',
        ],
        'generator': 'scripts/v4/textures/build_textures.py',
        'runtime': 'Python 3.12 + numpy 2.3.5 + Pillow 12.3.0',
        'outputRoot': 'public/v4/textures',
        'conventions': {
            'albedo': 'sRGB 8-bit RGB PNG; baked diffuse weathering only (no lighting, no pure AO bake)',
            'normal': 'tangent-space normal map, OpenGL convention: R=+X right, G=+Y up (green up), B=+Z out; flat per-pixel normal = (128,128,255); decode n = rgb/127.5 - 1',
            'roughness': 'linear 8-bit single-channel grayscale PNG (R=G=B when read as RGB); 0=smooth, 255=rough; multiply by roughnessFactor',
            'mask': 'optional 8-bit grayscale coverage mask (moss_dirt only); 255 = full cover',
            'orm': 'glTF-ready packed map (granite_paving, stair_tread, stone_balustrade, cliff_rock): R=255 (neutral AO), G=roughness, B=0 (metallic). Use as metallicRoughnessTexture with metallicFactor=1, roughnessFactor=1.0; three.js reads roughness=G, metalness=B=0. (A bare grayscale roughness map must NOT be used as metallicRoughnessTexture because its B would read as metalness.)',
            'tiling': 'seamless in U and V for granite_paving / stair_tread / cliff_rock / moss_dirt (periodic FFT noise, periodic Voronoi, toroidal slab layout); stone_balustrade repeats seamlessly in U only (V = full panel height); see seamRatio validation',
            'uv': 'u -> right, v -> down in image pixels; flip V where the consumer uses v-up',
            'physicalScale': 'UV repeat = world size in metres / repeatMeters; use repeatMeters[u] along the stair/path edge, [v] across it',
        },
        'sets': manifest_sets,
        'preview': {
            'grid': 'public/v4/textures/preview-grid.jpg',
            'gridSize': list(prev_size),
            'referenceCropsSheet': 'public/v4/textures/reference-crops.jpg',
            'referenceCropsSheetSize': list(ref_size),
            'referenceCropsDir': 'public/v4/textures/reference-crops/',
            'docsScreenshot': 'docs/v2/screenshots/m12-textures-preview.jpg',
            'docsSourceCropsScreenshot': 'docs/v2/screenshots/m12-texture-source-crops.jpg',
            'eyeLevelWide': 'public/v4/textures/preview-eye-level.png',
            'eyeLevelSteps': 'public/v4/textures/preview/eye-level-steps.png',
            'eyeLevelBalustrade': 'public/v4/textures/preview/eye-level-balustrade.png',
            'eyeLevelHtml': 'public/v4/textures/preview/eye-level.html',
            'eyeLevelCaptureScript': 'scripts/v4/textures/eye_level_preview.mjs',
            'calibratedVsPhoto': 'public/v4/textures/calibrated-vs-photo.jpg',
            'docsEyeLevelScreenshot': 'docs/v2/screenshots/m12r2-eye-level.png',
            'docsCalibratedVsPhotoScreenshot': 'docs/v2/screenshots/m12r2-calibrated-vs-photo.jpg',
        },
        'eyeLevelCalibration': {
            'renderer': 'three.js r187 WebGLRenderer, antialias, 1440x900, pixelRatio 1',
            'camera': 'PerspectiveCamera fov 50 deg, 1.62 m eye height; wide view at (0.42,1.62,2.62) looking at (0,1.05,-3.2)',
            'lighting': 'HemisphereLight(sky #dce8f5, ground #8d8779, 1.55) + DirectionalLight sun (#fff2dc, 2.35) at (6.5,16,8.5) with 2048 PCFSoft shadows + fill (#c4d5e6, 0.65) at (-12,8,5)',
            'toneMapping': 'ACESFilmicToneMapping exposure 1.0, outputColorSpace sRGB; fog #c3d5e2 14-72',
            'geometry': 'procedural calibration scene: 4 m paving ground, 8 steps (run 0.55 m, rise 0.17 m, 3.2 m wide), 3 balustrade panels per side (1.42 x 0.90 m at y=0..0.90), cliff backdrop at z=-26 m',
            'textures': 'native sets at native repeatMeters; roughnessMap + normalMap at scale 1.0; no post colour grading',
            'limits': 'calibration scene is NOT the v4 corridor mesh (it matches stair run/rise proportions); for in-world evidence see docs/v2/screenshots/m12b-v4-*.png from world-builder',
        },
        'sourcePhotos': {
            'dir': PHOTO_REL,
            'usage': 'Crops are evidence/palette references only; texture pixels are procedurally synthesized (not direct photo copies).',
            'count': len(entries),
        },
        'licensing': {
            'photos': 'Third-party media: copyright belongs to the original rights holders (mainly 泰山风景名胜区管理委员会 / official Taishan scenic area site). Used only for this project\'s non-commercial demo and study; no sublicense; do not use commercially or redistribute.',
            'textures': 'Procedurally generated derivatives grounded in the photo palettes; same non-commercial research/demo usage as the source project; source crops kept for attribution/evidence.',
            'attribution': 'See sourcePhotos[].credit / sourcePage / sourceUrl and docs/CREDITS.md.',
        },
        'validation': {
            'seamCheck': 'computed after build: every tiling-axis seam ratio <= 1.5 (u for all maps; v for uv sets only)',
            'seamRatioMeaning': 'mean abs diff across the U/V wrap seam divided by the mean abs diff between the two pixel pairs adjacent to that border; ~1.0 means the seam is as smooth as its neighbouring pixels (<=1.5 passes). stone_balustrade tiles in U only; its V axis is the full panel height (handrail -> plinth), not a repeat axis.',
            'resolutionRange': '1024-2048 as required',
            'normalConvention': 'OpenGL +Y (green up); for DirectX flip green channel (255 - G)',
        },
    }
    def _json_default(o):
        if isinstance(o, np.generic):
            return o.item()
        raise TypeError(f'not JSON serializable: {type(o)!r}')

    # find any residual numpy scalar so the manifest stays plain JSON
    def _plain(o, where='root'):
        if isinstance(o, dict):
            return {str(k): _plain(v, f'{where}.{k}') for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [_plain(v, f'{where}[{i}]') for i, v in enumerate(o)]
        if isinstance(o, np.generic):
            print(f'[json] converting numpy scalar at {where}: {type(o).__name__}')
            return o.item()
        return o

    seam_failures = []
    for ms in manifest['sets']:
        for mk, mv in ms['seamRatio'].items():
            if mv['u'] > 1.5:
                seam_failures.append(f"{ms['id']}.{mk}.u={mv['u']}")
            if ms.get('tilingAxes', 'uv') == 'uv' and mv['v'] > 1.5:
                seam_failures.append(f"{ms['id']}.{mk}.v={mv['v']}")
    manifest['validation']['allTilingAxesPassSeamCheck'] = len(seam_failures) == 0
    manifest['validation']['seamCheckFailures'] = seam_failures
    if seam_failures:
        print('[seam] FAILURES:', seam_failures)
    manifest = _plain(manifest)
    (OUT / 'textures-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2, default=_json_default) + '\n', encoding='utf-8')
    print(f'[manifest] {OUT / "textures-manifest.json"}')
    print(f'[preview] {prev_size} {OUT / "preview-grid.jpg"}')
    print(f'[crops] {ref_size} {OUT / "reference-crops.jpg"}')
    print(f'[total] {time.time() - t_start:.1f}s')


if __name__ == '__main__':
    main()
