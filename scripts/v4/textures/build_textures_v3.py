#!/usr/bin/env python3
"""M14 / textures-v3: photo-derived natural Chinese granite rebuild.

Replaces the palette-only r2 set with albedo/normal microdetail actually
derived from official Taishan photo crops (luminance high-pass -> patch quilt),
irregular flagstone paving (no brick grid), chipped/worn stair nosings, plain
chiselled balustrade stone, fractured cliff rock, plus 2-3 tile variants.
"""
from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
import sys
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures'
PHOTO_DIR = ROOT / 'public' / 'media' / 'images'
PHOTO_REL = 'public/media/images'
TZ = timezone(timedelta(hours=8))

import m14_photo as ph
from pbr_common import (fft_field, fft_noise, gauss_blur, lerp, norm01, normal_from_height,
                        seam_ratio, slab_layout, smoothstep, to_hex, to_u8, voronoi, crack_mask)

ph.init(ROOT, PHOTO_DIR)


# --------------------------------------------------------------------------- #
# photo detail sources (all boxes are px in the 1200-wide copies)
# --------------------------------------------------------------------------- #
DETAIL_SOURCES = {
    # (photo, kwargs, role, n_patches) — weights bias toward granular rock / slab
    # grain and away from stair-band edges so the result reads as granite, not strata.
    'paving': [
        ('daimiao-8', dict(box=(0, 610, 380, 684)), 'daimiao plaza paving slab grain (clean left field)', 5),
        ('daimiao-8', dict(box=(720, 610, 1040, 684)), 'daimiao plaza paving slab grain (clean right field)', 5),
        ('daimiao-8', dict(box=(200, 620, 500, 684)), 'daimiao plaza paving slab grain', 4),
        ('yunbuqiao-3', dict(box=(600, 300, 932, 650)), 'wet granite rock grain', 10),
        ('hongmengong-1', dict(box=(0, 700, 150, 800)), 'weathered granite base block grain', 6),
    ],
    'stair': [
        ('yitianmen-1', dict(quad=(720, 630, 700, 850, 980, 850, 810, 630)), 'yitianmen steps, rectified', 3),
        ('yitianmen-1', dict(box=(250, 660, 470, 850)), 'yitianmen steps, worn tread grain', 3),
        ('shengxianfang-1', dict(quad=(155, 330, 120, 800, 560, 800, 480, 330)), 'shengxianfang steps, rectified', 3),
        ('yunbuqiao-3', dict(box=(600, 300, 932, 650)), 'granite grain (granular, isotropic)', 11),
    ],
    'balustrade': [
        ('yitianmen-1', dict(box=(700, 300, 830, 560)), 'weathered granite gate column', 5),
        ('daimiao-8', dict(box=(0, 430, 260, 560)), 'pale stone balustrade grain', 5),
        ('yunbuqiao-3', dict(box=(600, 300, 932, 650)), 'granite rock grain (granular)', 10),
        ('hongmengong-1', dict(box=(0, 700, 150, 800)), 'weathered granite base block', 5),
        ('hongmengong-1', dict(box=(0, 470, 110, 560)), 'carved stone grain (dressing)', 4),
    ],
    'cliff': [
        ('yunbuqiao-3', dict(box=(600, 300, 932, 650)), 'wet granite cliff grain', 8),
        ('yunbuqiao-1', dict(box=(600, 240, 900, 580)), 'wet cliff grain', 8),
        ('shibapan-1', dict(box=(800, 180, 921, 400)), 'shibapan crag rock grain', 7),
        ('shibapan-1', dict(box=(620, 280, 830, 500)), 'shibapan cliff grain', 7),
        ('yitianmen-1', dict(box=(700, 300, 830, 560)), 'weathered granite grain', 4),
    ],
}

SOURCE_PHOTOS = {
    'paving': [
        ('daimiao-8', [0, 610, 380, 684], 'plaza slab grain (high-pass, clean left field)'),
        ('daimiao-8', [720, 610, 1040, 684], 'plaza slab grain (high-pass, clean right field)'),
        ('yunbuqiao-3', [600, 300, 932, 650], 'wet granite rock grain (high-pass)'),
        ('hongmengong-1', [0, 700, 150, 800], 'weathered granite base block grain'),
    ],
    'stair': [
        ('yitianmen-1', [650, 630, 980, 850], 'yitianmen stair run, rectified + high-pass'),
        ('shengxianfang-1', [120, 330, 560, 800], 'shengxianfang worn slab courses, rectified + high-pass'),
        ('yunbuqiao-3', [600, 300, 932, 650], 'granite rock grain'),
    ],
    'balustrade': [
        ('yitianmen-1', [700, 300, 830, 560], 'weathered granite gate column grain'),
        ('daimiao-8', [0, 430, 260, 560], 'pale stone balustrade tone'),
        ('hongmengong-1', [0, 470, 190, 800], 'carved stone dressing grain + base block'),
        ('yunbuqiao-3', [600, 300, 932, 650], 'granite rock grain'),
    ],
    'cliff': [
        ('shibapan-1', [620, 180, 921, 500], 'shibapan crag rock grain'),
        ('yunbuqiao-3', [600, 300, 932, 650], 'wet granite cliff grain'),
        ('yunbuqiao-1', [600, 240, 900, 580], 'wet cliff grain'),
        ('yitianmen-1', [700, 300, 830, 560], 'weathered granite grain'),
    ],
}

FAMILY_KEY = {'granite_paving': 'paving', 'stair_tread': 'stair', 'stone_balustrade': 'balustrade', 'cliff_rock': 'cliff'}

PHOTO_META = json.loads((ROOT / 'data' / 'media.json').read_text(encoding='utf-8'))
PHOTO_INDEX = {im['id']: im for im in PHOTO_META['images']}


def measure_crop(photo_id, box):
    im = Image.open(PHOTO_DIR / f'{photo_id}.jpg').convert('RGB')
    x0, y0, x1, y1 = [int(v) for v in box]
    arr = np.asarray(im.crop((x0, y0, x1, y1)), dtype=np.float32).reshape(-1, 3)
    lum = arr.mean(axis=1)
    med = np.median(arr, axis=0)
    p = PHOTO_INDEX.get(photo_id, {})
    return {
        'photoId': photo_id, 'file': f'{PHOTO_REL}/{photo_id}.jpg',
        'cropBoxPx': [x0, y0, x1, y1], 'cropSizePx': [x1 - x0, y1 - y0],
        'title': p.get('title'), 'credit': p.get('credit'),
        'sourcePage': p.get('sourcePage'), 'sourceUrl': p.get('sourceUrl'),
        'licenseNote': p.get('licenseNote'),
        'measured': {'medianSrgb': [int(round(float(v))) for v in med],
                     'medianHex': to_hex(med),
                     'p10Lum': int(round(float(np.percentile(lum, 10)))),
                     'p90Lum': int(round(float(np.percentile(lum, 90))))},
    }


def make_detail(family: str, seed: int):
    """Quilted photo high-pass grain + a warm/cool scalar from photo chroma."""
    rng = np.random.default_rng(seed)
    patches, wpatches = [], []
    for (pid, kw, role, npt) in DETAIL_SOURCES[FAMILY_KEY[family]]:
        d, c = ph.photo_detail(pid, out=(512, 512), sig_lo=30.0, sig_hi=2.0, whi=0.14, **kw)
        d = np.clip(d, -1.6, 1.6).astype(np.float32)
        warm = (c[..., 0] - c[..., 2]).astype(np.float32)
        for _ in range(npt):
            ox = int(rng.integers(0, 512 - 192)); oy = int(rng.integers(0, 512 - 192))
            patches.append(d[oy:oy + 192, ox:ox + 192].copy())
            wpatches.append(warm[oy:oy + 192, ox:ox + 192].copy())
    dq = ph.normalize_detail(ph.quilt(patches, 1024, 192, 96, seed=seed + 3))
    wq = ph.normalize_detail(ph.quilt(wpatches, 1024, 192, 96, seed=seed + 4))
    return dq.astype(np.float32), wq.astype(np.float32)


def roll_origin(out):
    """Roll the tile origin to the smoothest wrap point (min seam ratio over maps)."""
    arrs = [out['albedo'], out['normal'], out['roughness']]
    def best(axis):
        ratios = []
        for a in arrs:
            a32 = a.astype(np.float32)
            if a32.ndim == 3:
                a32 = a32.mean(-1)
            d = np.abs(np.diff(a32, axis=axis, append=np.take(a32, [0], axis=axis))).mean(axis=1 - axis)
            r = d / (0.5 * (np.roll(d, 1) + np.roll(d, -1)) + 1e-6)
            ratios.append(r)
        return int(np.argmin(np.stack(ratios).max(0)))
    by = best(0); bx = best(1)
    for k in ('albedo', 'normal', 'roughness'):
        out[k] = np.roll(out[k], (by, bx), axis=(0, 1))
    return out


def prep_fields(N: int, seed: int, detail1024, warm1024):
    d = ph.resize_field(detail1024, N)
    d = (d - float(d.mean())) / (float(d.std()) + 1e-6)
    w = ph.resize_field(warm1024, N)
    w = (w - float(w.mean())) / (float(w.std()) + 1e-6)
    w = np.clip(w, -1.4, 1.4).astype(np.float32)
    return d.astype(np.float32), w.astype(np.float32)


# --------------------------------------------------------------------------- #
# builders
# --------------------------------------------------------------------------- #

def build_paving(N: int, seed: int, detail, warm):
    rng = np.random.default_rng(seed)
    f1, f2, idx = voronoi(N, 4, 4, seed + 1, jitter=1.0)
    warp = fft_field((N, N), seed + 2, beta=1.4, fmin=12, fmax=90) - 0.5
    e = np.clip((f2 - f1) + warp * 0.045, 0.0, None)
    ew = e * (N / 4.0)
    joint = 1.0 - smoothstep(0.0, 3.4, ew)
    bevel = smoothstep(0.0, 26.0, ew)
    patch = fft_field((N, N), seed + 3, beta=1.0, fmin=18, fmax=90)
    chip = smoothstep(0.66, 0.86, patch) * (1.0 - smoothstep(8.0, 42.0, ew))
    crack = smoothstep(0.88, 0.97, fft_field((N, N), seed + 4, beta=1.3, fmin=4, fmax=12)) * (0.35 + 0.65 * smoothstep(24.0, 90.0, ew))
    nc = 16
    ct = rng.uniform(-1, 1, nc).astype(np.float32)[idx]
    cw = rng.uniform(-1, 1, nc).astype(np.float32)[idx]
    tx = rng.uniform(-1, 1, nc).astype(np.float32)[idx]
    ty = rng.uniform(-1, 1, nc).astype(np.float32)[idx]
    ch = rng.uniform(-1, 1, nc).astype(np.float32)[idx]
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N; v = (yy + 0.5) / N
    tilt = (tx * (u - 0.5) + ty * (v - 0.5)) * 0.05 * bevel
    mott = fft_field((N, N), seed + 11, beta=2.2, fmin=1.5, fmax=22)
    mott2 = fft_field((N, N), seed + 12, beta=1.8, fmin=6, fmax=45)
    micro = fft_field((N, N), seed + 13, beta=1.0, fmin=60, fmax=500)
    crystal = fft_noise((N, N), seed + 41, sigma=1.1)
    crystal2 = fft_noise((N, N), seed + 42, sigma=2.2)
    h = (0.55 + 0.22 * bevel + 0.06 * (mott - 0.5) + 0.02 * (mott2 - 0.5)
         + 0.040 * detail + 0.018 * crystal + 0.016 * crystal2 + 0.010 * (micro - 0.5)
         + tilt + 0.05 * ch - 0.30 * joint - 0.10 * chip - 0.05 * crack)
    normal_rgb, nstats = normal_from_height(h, 38.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([129.0, 127.0, 121.0], dtype=np.float32)
    col *= (1.0 + 0.075 * ct)[..., None]
    col[..., 0] += cw * 4.5; col[..., 2] -= cw * 4.5
    col *= (0.92 + 0.16 * mott)[..., None]
    col += detail[..., None] * 8.5
    col += crystal[..., None] * 4.5 + crystal2[..., None] * 3.0
    col += warm[..., None] * np.array([2.4, 0.0, -2.4], dtype=np.float32)
    col *= (0.87 + 0.13 * smoothstep(0.0, 24.0, ew))[..., None]
    ochre = smoothstep(0.62, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=14)) * 0.14
    col = lerp(col, np.array([148.0, 130.0, 104.0], dtype=np.float32), ochre[..., None])
    damp = smoothstep(0.64, 0.92, fft_field((N, N), seed + 22, beta=2.0, fmin=3, fmax=16)) * 0.18
    col = lerp(col, np.array([92.0, 93.0, 88.0], dtype=np.float32), damp[..., None])
    streak = fft_field((N, N), seed + 23, beta=1.8, fmin=2, fmax=16, fscale=(1.0, 3.4))
    sw = smoothstep(0.62, 0.90, streak) * np.exp(-ew / 70.0) * 0.55
    col = lerp(col, np.array([92.0, 94.0, 90.0], dtype=np.float32), sw[..., None])
    lch = smoothstep(0.86, 0.96, fft_field((N, N), seed + 24, beta=1.9, fmin=10, fmax=70)) * 0.16
    col = lerp(col, np.array([152.0, 152.0, 137.0], dtype=np.float32), lch[..., None])
    col = lerp(col, np.array([54.0, 52.0, 48.0], dtype=np.float32), (joint * 0.90)[..., None])
    mossn = fft_field((N, N), seed + 25, beta=1.6, fmin=10, fmax=70)
    moss = np.clip(joint * smoothstep(0.66, 0.86, mossn) * 1.2, 0.0, 0.85)
    col = lerp(col, np.array([80.0, 90.0, 58.0], dtype=np.float32), moss[..., None])
    col = lerp(col, np.array([150.0, 146.0, 134.0], dtype=np.float32), (chip * 0.38)[..., None])
    col *= (1.0 - 0.28 * crack)[..., None]
    albedo = to_u8(col)

    rough = 0.64 + 0.05 * ct + 0.06 * (mott - 0.5) * 2.0 + 0.025 * crystal
    rough = lerp(rough, 0.52, 0.35 * smoothstep(28.0, 110.0, ew))
    rough = lerp(rough, 0.72, damp * 1.6)
    rough = lerp(rough, 0.80, sw * 0.8)
    rough = lerp(rough, 0.86, joint)
    rough = lerp(rough, 0.82, moss)
    rough = lerp(rough, 0.74, chip * 0.5)
    rough_u8 = np.clip(np.clip(rough, 0.44, 0.90) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return roll_origin({'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats})


def build_stair(N: int, seed: int, detail, warm):
    rng = np.random.default_rng(seed)
    row_fracs = np.array([0.25, 0.25, 0.25, 0.25])
    widths, offsets = [], []
    for r in range(4):
        if r % 2 == 0:
            widths.append([1.0])
            offsets.append(float(rng.uniform(0.0, 1.0)))
        else:
            cut = float(rng.uniform(0.34, 0.66))
            widths.append([cut, 1.0 - cut])
            offsets.append(float(rng.uniform(0.0, 1.0)))
    lay = slab_layout(N, row_fracs, widths, offsets, seed + 7, wobble_amp=6.0)
    edge, slab, u, v, row = lay['edge'], lay['slab'], lay['u'], lay['v'], lay['row']
    nsl = int(slab.max()) + 1
    srng = np.random.default_rng(seed + 99)
    tone = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    tx = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    ty = srng.uniform(-1, 1, nsl).astype(np.float32)[slab]
    row_start = (row * 0.25).astype(np.float32)
    dy_top = v - row_start

    band = np.exp(-((dy_top - 0.036) / 0.020) ** 2) * (0.6 + 0.4 * fft_field((N, N), seed + 16, beta=1.5, fmin=6, fmax=40))
    nose_core = np.exp(-((dy_top - 0.026) / 0.011) ** 2)
    nose = np.clip(np.maximum(band, 0.80 * nose_core), 0.0, 1.0)
    cw = np.exp(-((u - 0.5 - 0.03 * np.sin(2 * np.pi * v * 2.0 + 0.6)) / 0.23) ** 2)
    cw *= 0.6 + 0.4 * fft_field((N, N), seed + 17, beta=1.6, fmin=4, fmax=30)
    nchip = smoothstep(0.60, 0.82, fft_field((N, N), seed + 15, beta=1.0, fmin=16, fmax=80))
    nchip *= (1.0 - smoothstep(2.0, 22.0, dy_top * N))
    chip = nchip + 0.6 * smoothstep(0.70, 0.88, fft_field((N, N), seed + 18, beta=1.0, fmin=18, fmax=70)) * (1.0 - smoothstep(5.0, 28.0, edge))
    chip = np.clip(chip, 0.0, 1.0)

    joint = 1.0 - smoothstep(0.0, 2.7, edge)
    bevel = smoothstep(0.0, 22.0, edge)
    crack = crack_mask(N, seed + 31, count=2, steps=12, step_px=5.0, width=1) * 0.8
    tilt = (tx * (u - 0.5) + ty * (v - 0.5)) * 0.04 * bevel
    mott = fft_field((N, N), seed + 11, beta=2.2, fmin=1.5, fmax=22)
    micro = fft_field((N, N), seed + 13, beta=1.0, fmin=50, fmax=500)
    crystal = fft_noise((N, N), seed + 41, sigma=1.1)
    crystal2 = fft_noise((N, N), seed + 42, sigma=2.2)
    h = (0.55 + 0.21 * bevel + 0.05 * (mott - 0.5) + 0.040 * detail + 0.018 * crystal
         + 0.016 * crystal2 + 0.010 * (micro - 0.5) + tilt
         - 0.28 * joint - 0.032 * nose - 0.015 * cw - 0.08 * chip - 0.05 * crack)
    normal_rgb, nstats = normal_from_height(h, 36.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([130.0, 127.0, 120.0], dtype=np.float32)
    col *= (1.0 + 0.06 * tone)[..., None]
    col[..., 0] += tone * 2.0
    col *= (0.92 + 0.16 * mott)[..., None]
    col += detail[..., None] * 7.5
    col += crystal[..., None] * 4.5 + crystal2[..., None] * 3.0
    col += warm[..., None] * np.array([2.2, 0.0, -2.2], dtype=np.float32)
    keep = 1.0 - 0.65 * nose
    ochre = smoothstep(0.62, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=14)) * 0.15 * keep
    col = lerp(col, np.array([148.0, 130.0, 104.0], dtype=np.float32), ochre[..., None])
    damp = smoothstep(0.64, 0.92, fft_field((N, N), seed + 22, beta=2.0, fmin=3, fmax=18)) * 0.16 * keep
    col = lerp(col, np.array([94.0, 93.0, 86.0], dtype=np.float32), damp[..., None])
    streak = fft_field((N, N), seed + 23, beta=1.8, fmin=2, fmax=16, fscale=(1.0, 3.4))
    sw = smoothstep(0.64, 0.90, streak) * np.exp(-edge / 60.0) * 0.50 * keep
    col = lerp(col, np.array([94.0, 95.0, 90.0], dtype=np.float32), sw[..., None])
    col = lerp(col, np.array([151.0, 144.0, 131.0], dtype=np.float32), (nose * 0.32)[..., None])
    col = lerp(col, np.array([139.0, 134.0, 123.0], dtype=np.float32), (cw * 0.12)[..., None])
    lch = smoothstep(0.86, 0.96, fft_field((N, N), seed + 24, beta=1.9, fmin=12, fmax=70)) * 0.14 * keep
    col = lerp(col, np.array([152.0, 152.0, 137.0], dtype=np.float32), lch[..., None])
    col *= (0.87 + 0.13 * smoothstep(0.0, 20.0, edge))[..., None]
    col = lerp(col, np.array([53.0, 51.0, 47.0], dtype=np.float32), (joint * 0.90)[..., None])
    mossn = fft_field((N, N), seed + 25, beta=1.6, fmin=12, fmax=70)
    moss = np.clip(joint * smoothstep(0.68, 0.86, mossn) * 1.1, 0.0, 0.80)
    col = lerp(col, np.array([80.0, 90.0, 58.0], dtype=np.float32), moss[..., None])
    col = lerp(col, np.array([152.0, 146.0, 133.0], dtype=np.float32), (chip * 0.34)[..., None])
    col *= (1.0 - 0.26 * crack)[..., None]
    albedo = to_u8(col)

    rough = 0.62 + 0.04 * tone + 0.05 * (mott - 0.5) * 2.0 + 0.025 * crystal
    rough = lerp(rough, 0.45, nose * 0.85)
    rough = lerp(rough, 0.52, cw * 0.5)
    rough = lerp(rough, 0.70, damp * 1.6)
    rough = lerp(rough, 0.78, sw * 0.7)
    rough = lerp(rough, 0.84, joint)
    rough = lerp(rough, 0.80, moss)
    rough = lerp(rough, 0.73, chip * 0.5)
    rough_u8 = np.clip(np.clip(rough, 0.40, 0.88) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return roll_origin({'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats})


def build_balustrade(N: int, seed: int, detail, warm):
    rng = np.random.default_rng(seed)
    mott = fft_field((N, N), seed + 11, beta=2.0, fmin=1.5, fmax=24)
    mott2 = fft_field((N, N), seed + 12, beta=1.8, fmin=6, fmax=40)
    chisel = fft_field((N, N), seed + 13, beta=0.9, fmin=24, fmax=140, fscale=(0.28, 1.0))
    micro = fft_field((N, N), seed + 14, beta=1.0, fmin=50, fmax=500)
    crystal = fft_noise((N, N), seed + 41, sigma=1.1)
    crystal2 = fft_noise((N, N), seed + 42, sigma=2.2)
    pred = fft_field((N, N), seed + 15, beta=1.0, fmin=20, fmax=90)
    pit = smoothstep(0.84, 0.95, pred)
    # sparse chipped spots / dressing flaws
    flaw = smoothstep(0.88, 0.97, fft_field((N, N), seed + 16, beta=1.2, fmin=10, fmax=50))
    h = (0.50 + 0.06 * (mott - 0.5) + 0.032 * detail + 0.012 * (chisel - 0.5)
         + 0.016 * crystal + 0.014 * crystal2 + 0.010 * (micro - 0.5)
         - 0.055 * pit - 0.05 * flaw)
    normal_rgb, nstats = normal_from_height(h, 36.0)

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([153.0, 150.0, 142.0], dtype=np.float32)
    col *= (0.90 + 0.20 * mott)[..., None]
    col += detail[..., None] * 8.0
    col += (chisel - 0.5)[..., None] * 2.6
    col += crystal[..., None] * 4.5 + crystal2[..., None] * 3.0
    col += warm[..., None] * np.array([2.6, 0.0, -2.6], dtype=np.float32)
    streak = fft_field((N, N), seed + 23, beta=1.8, fmin=2, fmax=18, fscale=(1.0, 3.2))
    sw = smoothstep(0.64, 0.90, streak) * 0.24
    col = lerp(col, np.array([120.0, 119.0, 111.0], dtype=np.float32), sw[..., None])
    damp = smoothstep(0.66, 0.92, fft_field((N, N), seed + 22, beta=2.0, fmin=3, fmax=16)) * 0.16
    col = lerp(col, np.array([116.0, 114.0, 104.0], dtype=np.float32), damp[..., None])
    lch = smoothstep(0.84, 0.95, fft_field((N, N), seed + 24, beta=1.9, fmin=10, fmax=70)) * 0.22
    col = lerp(col, np.array([166.0, 166.0, 147.0], dtype=np.float32), lch[..., None])
    col = lerp(col, np.array([104.0, 102.0, 94.0], dtype=np.float32), (pit * 0.5 + flaw * 0.35)[..., None])
    col = lerp(col, np.array([176.0, 172.0, 160.0], dtype=np.float32), (flaw * 0.20)[..., None])
    albedo = to_u8(col)

    rough = 0.62 + 0.05 * (mott - 0.5) * 2.0 + 0.03 * (chisel - 0.5) + 0.02 * crystal
    rough = lerp(rough, 0.58, damp * 1.5)
    rough = lerp(rough, 0.72, sw * 0.8)
    rough = lerp(rough, 0.82, pit)
    rough = lerp(rough, 0.75, flaw * 0.5)
    rough_u8 = np.clip(np.clip(rough, 0.42, 0.88) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return roll_origin({'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats})


def build_cliff(N: int, seed: int, detail, warm):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
    u = (xx + 0.5) / N; v = (yy + 0.5) / N
    big = fft_field((N, N), seed + 1, beta=2.25, fmin=1, fmax=5)
    med = fft_field((N, N), seed + 2, beta=1.8, fmin=4, fmax=26)
    r1 = 1.0 - np.abs(2.0 * fft_field((N, N), seed + 3, beta=1.55, fmin=3, fmax=11) - 1.0)
    r2 = 1.0 - np.abs(2.0 * fft_field((N, N), seed + 4, beta=1.25, fmin=10, fmax=42) - 1.0)
    strata = fft_field((N, N), seed + 5, beta=1.6, fmin=2, fmax=16, fscale=(3.0, 0.55))
    strata_r = 1.0 - np.abs(2.0 * strata - 1.0)
    fine = fft_field((N, N), seed + 6, beta=0.9, fmin=50, fmax=500)
    crystal = fft_noise((N, N), seed + 61, sigma=1.1)
    crystal2 = fft_noise((N, N), seed + 62, sigma=2.2)

    f1, f2, idx = voronoi(N, 4, 3, seed + 7, jitter=1.0)
    e1 = (f2 - f1) + 0.045 * (fft_field((N, N), seed + 71, beta=1.4, fmin=18, fmax=110) - 0.5)
    jm1 = smoothstep(0.40, 0.66, fft_field((N, N), seed + 72, beta=1.6, fmin=2, fmax=10))
    crack1 = (1.0 - smoothstep(0.0, 0.040, e1)) * jm1
    f1b, f2b, idxb = voronoi(N, 9, 7, seed + 8, jitter=1.0)
    e2 = (f2b - f1b) + 0.060 * (fft_field((N, N), seed + 73, beta=1.4, fmin=18, fmax=110) - 0.5)
    jm2 = smoothstep(0.56, 0.80, fft_field((N, N), seed + 74, beta=1.5, fmin=3, fmax=14))
    crack2 = (1.0 - smoothstep(0.0, 0.060, e2)) * jm2

    cell_off = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    cell_gx = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    cell_gy = rng.uniform(-1.0, 1.0, 12).astype(np.float32)[idx]
    facet = cell_gx * (u - 0.5) + cell_gy * (v - 0.5)

    h = 0.50
    h += 0.14 * (big - 0.5) + 0.07 * (med - 0.5) + 0.08 * (r1 - 0.5) + 0.04 * (r2 - 0.5)
    h += 0.15 * (strata_r - 0.5) + 0.09 * cell_off + 0.09 * facet + 0.025 * (fine - 0.5)
    h += 0.045 * detail + 0.018 * crystal + 0.016 * crystal2
    h -= 0.17 * crack1 + 0.06 * crack2
    normal_rgb, nstats = normal_from_height(h, 42.0)

    ochre = smoothstep(0.60, 0.90, fft_field((N, N), seed + 21, beta=2.2, fmin=2, fmax=16)) * (0.45 + 0.55 * strata_r) * 0.24
    streak_n = fft_field((N, N), seed + 22, beta=1.8, fmin=3, fmax=22, fscale=(1.0, 3.6))
    streak = smoothstep(0.62, 0.90, streak_n) * 0.32
    lichen_n = fft_field((N, N), seed + 23, beta=1.8, fmin=8, fmax=60)
    lichen = smoothstep(0.78, 0.95, lichen_n) * (0.35 + 0.65 * strata_r) * 0.26
    moss_n = fft_field((N, N), seed + 24, beta=1.7, fmin=5, fmax=40)
    moss = smoothstep(0.70, 0.90, moss_n) * np.clip(0.25 + 0.75 * crack1 + 0.20 * (1.0 - strata_r), 0, 1) * 0.42

    col = np.empty((N, N, 3), dtype=np.float32)
    col[:] = np.array([117.0, 114.0, 104.0], dtype=np.float32)
    col *= (0.88 + 0.24 * big)[..., None]
    col *= (0.94 + 0.12 * med)[..., None]
    col *= (0.94 + 0.12 * ((cell_off + 1.0) * 0.5))[..., None]
    col[..., 0] += cell_gx * 3.5; col[..., 2] -= cell_gx * 3.5
    col += detail[..., None] * 9.0
    col += crystal[..., None] * 4.5 + crystal2[..., None] * 3.0
    col += warm[..., None] * np.array([2.4, 0.0, -2.4], dtype=np.float32)
    col = lerp(col, np.array([158.0, 148.0, 126.0], dtype=np.float32), (smoothstep(0.60, 0.95, strata_r) * 0.22)[..., None])
    col = lerp(col, np.array([148.0, 130.0, 100.0], dtype=np.float32), ochre[..., None])
    col = lerp(col, np.array([88.0, 90.0, 84.0], dtype=np.float32), streak[..., None])
    col = lerp(col, np.array([154.0, 154.0, 138.0], dtype=np.float32), lichen[..., None])
    col = lerp(col, np.array([100.0, 108.0, 76.0], dtype=np.float32), moss[..., None])
    hn = norm01(h)
    col *= (0.82 + 0.18 * hn)[..., None]
    crev = np.clip(crack1 * 0.60 + crack2 * 0.20, 0.0, 0.75)
    col = lerp(col, np.array([58.0, 58.0, 52.0], dtype=np.float32), crev[..., None])
    albedo = to_u8(col)

    rough = 0.65 + 0.04 * (med - 0.5) * 2.0 + 0.02 * (fine - 0.5) * 2.0
    rough = lerp(rough, 0.54, streak * 0.7)
    rough = lerp(rough, 0.78, moss)
    rough = lerp(rough, 0.74, lichen * 0.8)
    rough = lerp(rough, 0.80, np.clip(crack1 + 0.5 * crack2, 0, 1) * 0.8)
    rough_u8 = np.clip(np.clip(rough, 0.44, 0.86) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return roll_origin({'albedo': albedo, 'normal': normal_rgb, 'roughness': rough_u8, 'normalStats': nstats})


# --------------------------------------------------------------------------- #
# family / variant definitions
# --------------------------------------------------------------------------- #
FAMILIES = [
    dict(family='granite_paving',
         title='自然花岗岩乱石铺地 · Photo-derived natural granite flagstone paving',
         resolution=2048, repeatMeters=[4.0, 4.0], tilingAxes='uv', builder=build_paving,
         variants=[('granite_paving', 3101), ('granite_paving_b', 3102), ('granite_paving_c', 3103)],
         mapping='M14: 1 UV repeat = 4.0 m x 4.0 m. Irregular warped-Voronoi flagstones (no rectangular grid), chipped edges, photo high-pass granite grain, thin dark joints, water darkening + moss only in seams. UV: u=lat/4, v=s/4. Variants _b / _c are independent layouts for alternating by position/hash.',
         tags=['paving', 'granite', 'flagstone', 'photo-grain', 'variants']),
    dict(family='stair_tread',
         title='带磨痕踏鼻的石阶踏面 · Worn-nosing granite stair tread (photo grain)',
         resolution=2048, repeatMeters=[4.0, 2.0], tilingAxes='uv', builder=build_stair,
         variants=[('stair_tread', 3201), ('stair_tread_b', 3202)],
         mapping='M14: 1 UV repeat = 4.0 m (u) x 2.0 m (v), four 0.5 m tread rows (row starts v=0,.25,.5,.75). Row top = worn/chipped nosing -> front edge. UV: u=(lat+2.62)/4 (+ hash jitter), v=0.25*(step%4)+0.25*(sB-s)/RUN. Variant _b = different slab splits/nosing chips.',
         tags=['stairs', 'tread', 'nosing', 'granite', 'photo-grain']),
    dict(family='stone_balustrade',
         title='素面錾凿花岗岩石栏 · Plain chiselled granite balustrade stone',
         resolution=1024, repeatMeters=[1.42, 0.90], tilingAxes='uv', builder=build_balustrade,
         variants=[('stone_balustrade', 3301)],
         mapping='M14: PLAIN chiselled granite, no medallion/relief. 1.42 m x 0.90 m tileable both axes (U=V repeats). Use on 栏板 / 望柱 / 寻杖 / 地栿. UV unchanged: u=s/1.42 (or along rail), v=1-(y-ground)/0.90.',
         tags=['balustrade', 'granite', 'chiselled', 'plain', 'photo-grain']),
    dict(family='cliff_rock',
         title='裂隙花岗岩崖壁 · Photo-grain fractured granite cliff rock',
         resolution=2048, repeatMeters=[4.0, 4.0], tilingAxes='uv', builder=build_cliff,
         variants=[('cliff_rock', 3401), ('cliff_rock_b', 3402)],
         mapping='M14: 4.0 m x 4.0 m neutral grey granite cliff: partial Voronoi block joints, strata ridges, photo high-pass grain, thin crevices with moss only there, subtle water streaks. Tile both ways / rotate. Variant _b = alternative fracture layout.',
         tags=['cliff', 'rock', 'granite', 'photo-grain', 'fracture']),
]


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def save_png(path, arr, mode):
    Image.fromarray(arr, mode).save(path, compress_level=6)


def main():
    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    results = {}
    entries = []
    for fam in FAMILIES:
        family = fam['family']
        for (vid, seed) in fam['variants']:
            set_dir = OUT / family
            set_dir.mkdir(parents=True, exist_ok=True)
            print(f'[build] {vid} ...', flush=True)
            d1024, w1024 = make_detail(family, seed)
            detail, warm = prep_fields(fam['resolution'], seed, d1024, w1024)
            out = fam['builder'](fam['resolution'], seed, detail, warm)
            files = {}
            fnames = {'albedo': f'{vid}_albedo.png', 'normal': f'{vid}_normal.png',
                      'roughness': f'{vid}_roughness.png'}
            for key in ('albedo', 'normal', 'roughness'):
                fp = set_dir / fnames[key]
                save_png(fp, out[key], 'L' if key == 'roughness' else 'RGB')
                files[key] = f'{family}/{fnames[key]}'
            orm = np.empty(out['roughness'].shape + (3,), dtype=np.uint8)
            orm[..., 0] = 255; orm[..., 1] = out['roughness']; orm[..., 2] = 0
            save_png(set_dir / f'{vid}_orm.png', orm, 'RGB')
            files['orm'] = f'{family}/{vid}_orm.png'

            alb = np.asarray(Image.open(OUT / files['albedo']).convert('RGB'))
            nrm = np.asarray(Image.open(OUT / files['normal']).convert('RGB'))
            rgh = np.asarray(Image.open(OUT / files['roughness']).convert('L'))
            nn = nrm.astype(np.float32) / 127.5 - 1.0
            nlen = np.sqrt((nn * nn).sum(-1))
            lum = alb.mean(-1).astype(np.float32)
            lp10 = float(np.percentile(lum, 10)); lp90 = float(np.percentile(lum, 90))
            stats = {
                'albedoMeanSrgb': [int(round(float(v))) for v in alb.reshape(-1, 3).mean(axis=0)],
                'albedoMedianHex': to_hex(np.median(alb.reshape(-1, 3), axis=0)),
                'albedoLumP10': int(round(lp10)), 'albedoLumP90': int(round(lp90)),
                'albedoLumSpan': int(round(lp90 - lp10)), 'albedoLumStd': round(float(lum.std()), 2),
                'roughnessMean': round(float(rgh.mean() / 255.0), 3),
                'roughnessP5': round(float(np.percentile(rgh, 5) / 255.0), 3),
                'roughnessP95': round(float(np.percentile(rgh, 95) / 255.0), 3),
                'normalUnitLenMean': round(float(nlen.mean()), 3),
            }
            seam = {'albedo': seam_ratio(alb), 'normal': seam_ratio(nrm), 'roughness': seam_ratio(rgh)}
            file_meta = {}
            for key, rel in files.items():
                fp = OUT / rel
                w, h = Image.open(fp).size
                file_meta[key] = {'path': f'public/v4/textures/{rel}', 'width': w, 'height': h,
                                  'bytes': fp.stat().st_size, 'sha256': sha256_file(fp)}
            results[vid] = {'normalStats': out['normalStats'], 'stats': stats, 'seam': seam, 'files': file_meta}
            entries.append({
                'id': vid, 'family': family, 'variant': 'primary' if vid == fam['variants'][0][0] else vid.split('_')[-1],
                'title': fam['title'], 'resolution': fam['resolution'], 'repeatMeters': fam['repeatMeters'],
                'tilingAxes': fam['tilingAxes'], 'files': file_meta,
                'mapping': fam['mapping'], 'tags': fam['tags'],
                'normalConvention': 'OpenGL (+Y up / green up), tangent space; flat = #8080FF; normalTexture.scale = 1.0',
                'normalStats': out['normalStats'], 'stats': stats, 'seamRatio': seam,
                'photoDerivation': {'method': 'rectified crop -> luminance high-pass (sigma_lo 30 / sigma_hi 2 px) -> 20x20 192px patch quilt (toroidal feathered); photo chroma (R-B) low-sat scalar; no direct photo pixels pasted' if vid == fam['variants'][0][0] else 'same photo-grain pipeline, independent seed/layout', 'sources': [] if vid != fam['variants'][0][0] else SOURCE_PHOTOS[FAMILY_KEY[family]]},
            })
            print(f'[done] {vid} {time.time() - t0:.1f}s  span {stats["albedoLumSpan"]} tilt {out["normalStats"]["p95TiltDeg"]} seam {max(max(seam["albedo"].values()), max(seam["normal"].values()), max(seam["roughness"].values()))}', flush=True)

    # ---- source photo records only on primary (first variant) entries
    for e in entries:
        if e['variant'] == 'primary':
            e['sourcePhotos'] = []
            for (pid, box, role) in SOURCE_PHOTOS[FAMILY_KEY[e['family']]]:
                m = measure_crop(pid, box)
                m['role'] = role
                e['sourcePhotos'].append(m)
        else:
            e.pop('photoDerivation', None)
            e['photoDerivation'] = {'method': 'same photo-grain pipeline as primary, independent seed/layout'}
            e['sourcePhotos'] = []

    now = datetime.now(TZ).isoformat(timespec='seconds')
    manifest = {
        'schema': 'shuyou-taishan.textures-manifest/v3',
        'project': '数游泰山 M14 照片颗粒自然花岗岩贴图（全量重做，替代 r2）',
        'revision': 'M14 photo-derived natural granite rebuild (v3 / 2026-12-19)',
        'generatedAt': now,
        'generator': 'scripts/v4/textures/build_textures_v3.py (+ m14_photo.py)',
        'outputRoot': 'public/v4/textures',
        'replaces': 'r1 14:43 · r2 14:49 (palette-only / low-contrast), rejected as too stiff / no stone grain — fully replaced, no r2 maps reused',
        'conventions': {
            'albedo': 'sRGB 8-bit RGB PNG; photo-derived luminance grain + chroma scalar, mild weather staining; no directional lighting baked',
            'normal': 'tangent-space OpenGL (+Y up, green up), flat=(128,128,255); derived from height = layout + photo high-pass grain; keep normalTexture.scale=1.0',
            'roughness': 'linear 8-bit grayscale PNG',
            'orm': 'R=255 (neutral AO), G=roughness, B=0 (metallic): use metallicRoughnessTexture + metallicFactor=1 + roughnessFactor=1.0',
            'tiling': 'all M14 sets tile in U and V (balustrade now plain, both axes); seam ratios in each set seamRatio',
            'uv': 'u -> right, v -> down; UV = world metres / repeatMeters',
        },
        'sets': entries,
        'families': [
            {'family': f['family'], 'resolution': f['resolution'], 'repeatMeters': f['repeatMeters'],
             'variants': [v[0] for v in f['variants']], 'primary': f['variants'][0][0], 'tilingAxes': f['tilingAxes'],
             'mapping': f['mapping']} for f in FAMILIES
        ],
        'sourcePhotos': {'dir': PHOTO_REL, 'count': sum(len(e.get('sourcePhotos', [])) for e in entries),
                         'usage': 'Photo pixels are used for high-pass luminance grain and a low-saturation chroma scalar (rectified + patch-quilted), not pasted directly; crops kept for evidence.'},
        'preview': {},
        'licensing': {
            'photos': 'Third-party media, copyright original rights holders (泰山风景名胜区管理委员会 / official Taishan scenic area site). Non-commercial demo/study only; no sublicense.',
            'textures': 'Procedurally re-synthesised from photo-derived detail; same non-commercial research/demo usage; source crops kept for attribution.',
        },
        'validation': {'note': 'run scripts/v4/textures/validate_textures_v3.py' },
    }
    print(f'[manifest prewrite] {time.time() - t0:.1f}s', flush=True)
    # temporary manifest so preview/validator can be added after; write now
    (OUT / 'textures-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('[manifest] written; total', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    main()
