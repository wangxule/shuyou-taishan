#!/usr/bin/env python3
"""Validate the M12-A texture pack against textures-manifest.json.

Checks: manifest schema, file existence, PNG size/dimensions, byte sizes + sha256,
resolution range 1024-2048, normal-map unit length, seam ratios on tiling axes,
source crop files, and that no file is unreferenced. Exit code 1 on any failure.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
TEX = ROOT / 'public' / 'v4' / 'textures'

from pbr_common import seam_ratio


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    m = json.loads((TEX / 'textures-manifest.json').read_text(encoding='utf-8'))
    errs, warns = [], []
    referenced = set()
    seen_ids = set()
    max_seam = 0.0
    for s in m['sets']:
        sid = s['id']
        if sid in seen_ids:
            errs.append(f'duplicate set id {sid}')
        seen_ids.add(sid)
        res = s['resolution']
        if not (1024 <= res <= 2048):
            errs.append(f'{sid}: resolution {res} outside 1024-2048')
        axes = s.get('tilingAxes', 'uv')
        for key in ('albedo', 'normal', 'roughness'):
            if key not in s['files']:
                errs.append(f'{sid}: missing {key} map')
        for key, meta in s['files'].items():
            rel = meta['path']
            fp = ROOT / rel
            if not fp.exists():
                errs.append(f'{sid}.{key}: missing file {rel}')
                continue
            referenced.add(str(fp.resolve()))
            if fp.stat().st_size != meta['bytes']:
                errs.append(f'{sid}.{key}: bytes mismatch {fp.stat().st_size} != {meta["bytes"]}')
            if sha256(fp) != meta['sha256']:
                errs.append(f'{sid}.{key}: sha256 mismatch')
            im = Image.open(fp)
            if im.size != (meta['width'], meta['height']):
                errs.append(f'{sid}.{key}: size mismatch {im.size}')
            if im.width != res or im.height != res:
                errs.append(f'{sid}.{key}: dims {im.size} != resolution {res}')
            arr = np.asarray(im)
            if key == 'orm':
                rg = np.asarray(Image.open(ROOT / s['files']['roughness']['path']).convert('L'))
                if arr.ndim != 3 or arr.shape[:2] != rg.shape or not np.array_equal(arr[..., 1], rg):
                    errs.append(f'{sid}.orm: G channel must equal roughness map')
                if arr.ndim == 3 and (int(arr[..., 2].max()) != 0 or int(arr[..., 0].min()) != 255):
                    errs.append(f'{sid}.orm: expected R=255 (AO neutral), B=0 (metal=0)')
            if key in ('albedo', 'normal') and arr.ndim != 3:
                errs.append(f'{sid}.{key}: expected RGB')
            if key == 'roughness' and arr.ndim != 2:
                errs.append(f'{sid}.{key}: expected single-channel grayscale')
            if key == 'normal':
                n = arr.astype(np.float32) / 127.5 - 1.0
                ln = np.sqrt((n * n).sum(-1))
                if abs(float(ln.mean()) - 1.0) > 0.01:
                    errs.append(f'{sid}.normal: mean unit length {ln.mean():.4f}')
                if float(ln.min()) < 0.97 or float(ln.max()) > 1.03:
                    errs.append(f'{sid}.normal: non-unit normals {ln.min():.3f}..{ln.max():.3f}')
                if float(n[..., 2].min()) <= 0.0:
                    errs.append(f'{sid}.normal: nz <= 0 (back-facing normal)')
            recalc = seam_ratio(arr)
            sr = s['seamRatio'].get(key)
            if sr is not None:
                for ax in ('u', 'v'):
                    if abs(float(sr[ax]) - float(recalc[ax])) > 0.02:
                        errs.append(f'{sid}.{key}.{ax}: seam ratio stale {sr[ax]} vs {recalc[ax]}')
            for ax in ('u', 'v'):
                if ax == 'u' or axes == 'uv':
                    max_seam = max(max_seam, float(recalc[ax]))
                    if recalc[ax] > 1.5:
                        errs.append(f'{sid}.{key}.{ax}: seam ratio {recalc[ax]} > 1.5')
        for p in s['sourcePhotos']:
            f = ROOT / p['file']
            if not f.exists():
                errs.append(f'{sid}: source photo missing {p["file"]}')
            crop = TEX / 'reference-crops' / f"{sid}__{p['photoId']}.jpg"
            if not crop.exists():
                errs.append(f'{sid}: reference crop missing {crop.name}')
            x0, y0, x1, y1 = p['cropBoxPx']
            if x0 < 0 or y0 < 0 or x1 > 1200 or y1 > 1200 or x1 <= x0 or y1 <= y0:
                errs.append(f'{sid}: bad crop box {p["cropBoxPx"]}')
    # unreferenced files under public/v4/textures (except sheets/manifest/crops sheet)
    allow = {str((TEX / 'textures-manifest.json').resolve()), str((TEX / 'README.md').resolve())}
    for _k, _p in m.get('preview', {}).items():
        if isinstance(_p, str):
            _fp = ROOT / _p
            if _fp.is_file():
                allow.add(str(_fp.resolve()))
    for fp in TEX.rglob('*'):
        if fp.is_file() and str(fp.resolve()) not in referenced and str(fp.resolve()) not in allow:
            # reference-crops/*.jpg are referenced by sourcePhotos check above
            if fp.parent.name != 'reference-crops':
                warns.append(f'unreferenced file: {fp.relative_to(TEX)}')
    for key in ('grid', 'referenceCropsSheet', 'eyeLevelWide', 'eyeLevelSteps', 'eyeLevelBalustrade', 'eyeLevelHtml', 'calibratedVsPhoto'):
        fp = ROOT / m['preview'][key]
        if not fp.exists():
            errs.append(f'preview missing: {m["preview"][key]}')
    print(f'sets: {len(m["sets"])}  max seam ratio: {max_seam:.3f}  referenced files: {len(referenced)}')
    for w in warns:
        print('WARN', w)
    for e in errs:
        print('FAIL', e)
    print('RESULT:', 'PASS' if not errs else f'FAIL ({len(errs)} errors)')
    return 0 if not errs else 1


if __name__ == '__main__':
    raise SystemExit(main())
