"""M14 photo-derived microdetail helpers: rectify -> luminance high-pass -> patch quilt.

Source photos are official Taishan scenic-area images in public/media/images.
High-pass detail and chroma are computed from real pixels (not palette-only).
"""
from __future__ import annotations

import numpy as np
from PIL import Image

from pbr_common import gauss_blur, norm01, smoothstep

ROOT = None  # set by build_textures_v3 via init()
PHOTO_DIR = None


def init(root, photo_dir):
    global ROOT, PHOTO_DIR
    ROOT = root
    PHOTO_DIR = photo_dir


def _load(photo, box=None, quad=None, out=(512, 512)):
    im = Image.open(PHOTO_DIR / f'{photo}.jpg').convert('RGB')
    if quad is not None:
        # PIL QUAD order: NW, SW, SE, NE
        im = im.transform(out, Image.Transform.QUAD, data=tuple(quad), resample=Image.Resampling.BICUBIC)
    else:
        im = im.crop(box).resize(out, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def photo_detail(photo, box=None, quad=None, out=(512, 512), sig_lo=22.0, sig_hi=2.6, whi=0.55):
    """Return (detail, chroma): detail is zero-mean unit-std luminance high-pass;
    chroma is per-channel colour deviation from luminance (signed, near zero mean)."""
    arr = _load(photo, box, quad, out)
    w = np.array([0.299, 0.587, 0.114], dtype=np.float32)
    lum = arr @ w
    d_lo = lum - gauss_blur(lum, sig_lo)
    d_hi = lum - gauss_blur(lum, sig_hi)
    d_lo = d_lo / (float(d_lo.std()) + 1e-6)
    d_hi = d_hi / (float(d_hi.std()) + 1e-6)
    d = (whi * d_lo + (1.0 - whi) * d_hi).astype(np.float32)
    d = d / (float(d.std()) + 1e-6)
    chroma = arr - lum[..., None]
    chroma = gauss_blur(chroma, sig_hi)
    chroma = chroma - chroma.mean(axis=(0, 1), keepdims=True)
    chroma = chroma / (float(chroma.std()) + 1e-6)
    return d.astype(np.float32), chroma.astype(np.float32)


def quilt(fields, N: int = 1024, tile: int = 384, stride: int | None = None, seed: int = 1, flip: bool = True):
    """Seamless (toroidal) random-patch quilt by feathered additive blending.
    fields: list of arrays same shape (tile, tile[, C]). Returns same channel count, shape (N,N[,C])."""
    rng = np.random.default_rng(seed)
    f0 = fields[0]
    ch = 1 if f0.ndim == 2 else f0.shape[-1]
    acc = np.zeros((N, N, ch), dtype=np.float32)
    wacc = np.zeros((N, N), dtype=np.float32)
    if stride is None:
        stride = tile // 2
    h = np.hanning(tile).astype(np.float32)
    win = np.outer(h, h) + 0.035
    win = win / win.max()
    starts = list(range(-tile // 2, N, stride))
    for gy in starts:
        for gx in starts:
            p = fields[int(rng.integers(len(fields)))].astype(np.float32).copy()
            if p.shape[0] != tile:
                # nearest/bilinear resize fallback via PIL per channel
                pass
            if flip:
                if rng.random() < 0.5: p = p[:, ::-1]
                if rng.random() < 0.5: p = p[::-1, :]
            if ch == 1:
                p2 = p[:, :, None]
            else:
                p2 = p
            iy = (gy + np.arange(tile)) % N
            ix = (gx + np.arange(tile)) % N
            ww = win[:, :, None]
            acc[np.ix_(iy, ix)] += p2 * ww
            wacc[np.ix_(iy, ix)] += win
    out = acc / np.maximum(wacc, 1e-5)[..., None]
    return out[..., 0] if ch == 1 else out


def resize_field(a, N: int):
    """Bicubic resize of a 2D float field to N x N (keeps sign)."""
    mn, mx = float(a.min()), float(a.max())
    den = (mx - mn) or 1.0
    im = Image.fromarray(((a - mn) / den * 255.0).astype(np.uint8), 'L')
    out = np.asarray(im.resize((N, N), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    return out * den + mn


def normalize_detail(d):
    d = d - float(d.mean())
    return (d / (float(d.std()) + 1e-6)).astype(np.float32)

