"""Shared numpy/Pillow helpers for the M12 photo-grounded PBR texture pack."""
from __future__ import annotations

import math

import numpy as np


def smoothstep(a: float, b: float, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def norm01(a, lo: float = 0.5, hi: float = 99.5):
    l, h = np.percentile(a, [lo, hi])
    return np.clip((a - l) / (h - l + 1e-9), 0.0, 1.0).astype(np.float32)


def gauss_blur(a, sigma: float):
    """Periodic Gaussian blur through the FFT (keeps tile edges seamless)."""
    a = np.asarray(a, dtype=np.float32)
    if a.ndim == 3:
        return np.stack([gauss_blur(a[..., c], sigma) for c in range(a.shape[2])], axis=-1)
    fy = np.fft.fftfreq(a.shape[0])[:, None]
    fx = np.fft.rfftfreq(a.shape[1])[None, :]
    g = np.exp(-2.0 * np.pi ** 2 * sigma ** 2 * (fx * fx + fy * fy))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape).astype(np.float32)


def fft_field(shape, seed: int, beta: float = 1.8, fmin: float = 1.0,
              fmax: float | None = None, fscale=(1.0, 1.0), norm: bool = True):
    """Periodic spectral-synthesis noise. fscale > 1 on an axis suppresses that
    axis' high frequencies, i.e. elongates features along that axis.
    Returns 0..1 (percentile clipped) when norm=True."""
    n, m = shape
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.rfftfreq(m)[None, :] * m
    k = np.sqrt((fx * fscale[0]) ** 2 + (fy * fscale[1]) ** 2)
    amp = np.zeros_like(k)
    ok = k >= fmin
    if fmax is not None:
        ok &= k <= fmax
    amp[ok] = np.power(k[ok], -float(beta))
    spec = amp * np.exp(1j * rng.uniform(0.0, 2.0 * np.pi, size=amp.shape))
    out = np.fft.irfft2(spec, s=(n, m)).astype(np.float32)
    return norm01(out) if norm else out


def fft_noise(shape, seed: int, sigma: float = 1.0):
    """Unit-variance periodic gaussian noise (grain / speckle base)."""
    rng = np.random.default_rng(seed)
    a = rng.standard_normal(shape).astype(np.float32)
    a = gauss_blur(a, sigma)
    s = float(a.std()) + 1e-9
    return a / s


def voronoi(n: int, nx: int, ny: int, seed: int, jitter: float = 0.92):
    """Periodic jittered-grid Voronoi. Returns (f1, f2, cell_index) in cell units."""
    rng = np.random.default_rng(seed)
    jx = (rng.uniform(-0.5, 0.5, (ny, nx)) * jitter + 0.5).astype(np.float32)
    jy = (rng.uniform(-0.5, 0.5, (ny, nx)) * jitter + 0.5).astype(np.float32)
    X = (((np.arange(n) + 0.5) / n) * nx).astype(np.float32)
    Y = (((np.arange(n) + 0.5) / n) * ny).astype(np.float32)
    i0 = np.floor(X).astype(np.int32)[None, :]
    j0 = np.floor(Y).astype(np.int32)[:, None]
    f1 = np.full((n, n), 1e9, dtype=np.float32)
    f2 = np.full((n, n), 1e9, dtype=np.float32)
    idx = np.zeros((n, n), dtype=np.int32)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            ci = i0 + di
            cj = j0 + dj
            ciw = np.mod(ci, nx)
            cjw = np.mod(cj, ny)
            sx = (ci + jx[cjw, ciw]).astype(np.float32)
            sy = (cj + jy[cjw, ciw]).astype(np.float32)
            d = np.sqrt((X[None, :] - sx) ** 2 + (Y[:, None] - sy) ** 2)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            idx = np.where(closer, cjw * nx + ciw, idx)
            f1 = np.where(closer, d, f1)
    return f1, f2, idx


def slab_layout(n: int, row_fracs, widths, offsets, wobble_seed: int, wobble_amp: float = 3.0):
    """Periodic ashlar slab layout. Each row spans the full tile; widths per row sum to 1.
    Returns edge (px to nearest joint), slab id (0..), row id, plus float u/v grids."""
    xs = (np.arange(n) + 0.5) / n
    ys = (np.arange(n) + 0.5) / n
    rb = np.concatenate([[0.0], np.cumsum(row_fracs)])
    rb[-1] = 1.0
    row_of = np.clip(np.searchsorted(rb[1:], ys, side='right'), 0, len(row_fracs) - 1)
    dy = np.min(np.abs(ys[:, None] - rb[None, :]), axis=1)
    dy = np.minimum(dy, 1.0 - dy)
    dx = np.zeros(n, dtype=np.float32)
    slab_of = np.zeros(n, dtype=np.int32)
    for r in range(len(row_fracs)):
        m = row_of == r
        ws = np.asarray(widths[r], dtype=float)
        ws = ws / ws.sum()
        bs = np.sort(np.mod(offsets[r] + np.cumsum(ws), 1.0))
        dd = np.abs(xs[:, None] - bs[None, :])
        dd = np.minimum(dd, 1.0 - dd)
        dx[m] = dd.min(axis=1)[m].astype(np.float32)
        loc = np.searchsorted(bs, xs, side='right') % len(bs)
        slab_of[m] = (r * 10 + loc)[m]
    edge = (np.minimum(dx[None, :], dy[:, None]) * n).astype(np.float32)
    wob = (fft_field((n, n), wobble_seed, beta=1.6, fmin=6, fmax=70) - 0.5) * wobble_amp
    edge = np.clip(edge + wob, 0.0, None)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    return {'edge': edge, 'slab': slab_of[None, :].repeat(n, axis=0), 'row': row_of[:, None].repeat(n, axis=1),
            'u': (xx + 0.5) / n, 'v': (yy + 0.5) / n, 'xx': xx, 'yy': yy}


def normal_from_height(h, target_p95_deg: float = 52.0):
    """Tangent-space OpenGL normal (+X right, +Y up, +Z out); 8-bit RGB.
    Image rows go down, so n_y = +dH/drow for an OpenGL green-up map."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    slope = np.hypot(gx, gy)
    p95 = float(np.percentile(slope, 95)) + 1e-9
    strength = math.tan(math.radians(target_p95_deg)) / p95
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(h, dtype=np.float32)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx * inv, ny * inv, nz * inv], -1).astype(np.float32)
    rgb = np.clip((n * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    stats = {
        'strength': round(float(strength), 3),
        'meanNz': round(float(n[..., 2].mean()), 3),
        'p95TiltDeg': round(target_p95_deg, 1),
        'maxTiltDeg': round(float(math.degrees(math.acos(max(-1.0, min(1.0, float(n[..., 2].min())))))), 1),
    }
    return rgb, stats


def crack_mask(n: int, seed: int, count: int = 4, steps: int = 16,
               step_px: float = 7.0, width: int = 2, margin: float = 0.06):
    """Short wandering hairline cracks kept away from the tile edges (so tiling stays clean)."""
    from PIL import Image, ImageDraw
    rng = np.random.default_rng(seed)
    im = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(im)
    lo, hi = margin * n, (1.0 - margin) * n
    for _ in range(count):
        x = float(rng.uniform(lo + 0.12 * n, hi - 0.12 * n))
        y = float(rng.uniform(lo + 0.12 * n, hi - 0.12 * n))
        ang = float(rng.uniform(0, 2 * math.pi))
        pts = [(x, y)]
        for _i in range(steps):
            ang += float(rng.normal(0, 0.33))
            x = float(np.clip(x + math.cos(ang) * step_px, lo, hi))
            y = float(np.clip(y + math.sin(ang) * step_px, lo, hi))
            pts.append((x, y))
        d.line(pts, fill=255, width=width, joint='curve')
    m = np.asarray(im, dtype=np.float32) / 255.0
    return gauss_blur(m, 1.2)


def seam_ratio(arr):
    """Wrap-seam discontinuity vs the adjacent pixel pairs on either side of the border.
    ~1 = the seam is as smooth as its neighbours; <=1.5 is acceptable."""
    a = arr.astype(np.float32)
    if a.ndim == 3:
        a = a.mean(axis=-1)
    lu = 0.5 * (np.abs(a[:, 1] - a[:, 0]).mean() + np.abs(a[:, -1] - a[:, -2]).mean()) + 1e-6
    lv = 0.5 * (np.abs(a[1, :] - a[0, :]).mean() + np.abs(a[-1, :] - a[-2, :]).mean()) + 1e-6
    su = float(np.abs(a[:, 0] - a[:, -1]).mean())
    sv = float(np.abs(a[0, :] - a[-1, :]).mean())
    return {'u': round(float(su / lu), 3), 'v': round(float(sv / lv), 3)}


def to_u8(a):
    return np.clip(a + 0.5, 0, 255).astype(np.uint8)


def to_hex(rgb):
    return '#%02x%02x%02x' % tuple(int(round(max(0, min(255, v)))) for v in rgb)

