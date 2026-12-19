#!/usr/bin/env python3
"""Validate the M15 real-photo-pixel pack (textures-v4) against its manifest."""
from __future__ import annotations
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
TEX = ROOT / 'public' / 'v4' / 'textures-v4'
from pbr_common import seam_ratio


def sha256(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''): h.update(c)
    return h.hexdigest()


def main():
    m = json.loads((TEX / 'textures-manifest.json').read_text(encoding='utf-8'))
    errs, warns = [], []
    referenced = set(); seen = set(); max_seam = 0.0; nfiles = 0
    expected = {'stair_tread_photo_a', 'stair_tread_photo_b', 'stair_riser_photo', 'parapet_cap_photo', 'parapet_rubble_photo', 'paving_photo'}
    got = {s['id'] for s in m['sets']}
    if got != expected: errs.append(f'set ids mismatch: {sorted(got ^ expected)}')
    for s in m['sets']:
        sid = s['id']; axes = s['tilingAxes']
        for key in ('albedo', 'normal', 'roughness', 'orm'):
            if key not in s['files']: errs.append(f'{sid}: missing {key}')
        for key, meta in s['files'].items():
            nfiles += 1
            fp = ROOT / meta['path']; referenced.add(str(fp.resolve()))
            if not fp.exists(): errs.append(f'{sid}.{key}: missing {meta["path"]}'); continue
            if fp.stat().st_size != meta['bytes']: errs.append(f'{sid}.{key}: bytes')
            if sha256(fp) != meta['sha256']: errs.append(f'{sid}.{key}: sha256')
            im = Image.open(fp); arr = np.asarray(im)
            if im.size != (meta['width'], meta['height']): errs.append(f'{sid}.{key}: dims')
            if [im.width, im.height] != s['resolution']: errs.append(f'{sid}: resolution list != image dims')
            if key in ('albedo', 'normal', 'orm') and arr.ndim != 3: errs.append(f'{sid}.{key}: not RGB')
            if key == 'roughness' and arr.ndim != 2: errs.append(f'{sid}.{key}: not L')
            if key == 'normal':
                n = arr.astype(np.float32) / 127.5 - 1.0; ln = np.sqrt((n * n).sum(-1))
                if abs(float(ln.mean()) - 1.0) > 0.01: errs.append(f'{sid}.normal: mean len {ln.mean():.3f}')
                if float(ln.min()) < 0.97 or float(ln.max()) > 1.03: errs.append(f'{sid}.normal: non-unit')
                if float(n[..., 2].min()) <= 0: errs.append(f'{sid}.normal: nz<=0')
            if key == 'orm':
                rg = np.asarray(Image.open(ROOT / s['files']['roughness']['path']).convert('L'))
                if not np.array_equal(arr[..., 1], rg): errs.append(f'{sid}.orm: G!=rough')
                if int(arr[..., 2].max()) != 0 or int(arr[..., 0].min()) != 255: errs.append(f'{sid}.orm: R/B')
            rec = seam_ratio(arr)
            for ax in ('u', 'v'):
                if (axes == 'uv') or (axes == 'u' and ax == 'u'):
                    max_seam = max(max_seam, float(rec[ax]))
                    if rec[ax] > 1.5: errs.append(f'{sid}.{key}.{ax}: seam {rec[ax]:.3f} > 1.5')
            if key in s['seamRatio']:
                for ax in ('u', 'v'):
                    if abs(float(s['seamRatio'][key][ax]) - float(rec[ax])) > 0.02: errs.append(f'{sid}.{key}.{ax}: stale seam')
        srcs = s.get('photoDerivation', {}).get('sources', [])
        if not srcs: errs.append(f'{sid}: no photo sources')
        for src in srcs:
            if not (ROOT / src['photo']).exists(): errs.append(f'{sid}: missing source photo {src["photo"]}')
            cf = src.get('cropFile')
            if not cf or not (ROOT / cf).exists(): errs.append(f'{sid}: missing cropFile for {src.get("stem")}')
            else: referenced.add(str((ROOT / cf).resolve()))
    pv = m.get('preview', {})
    for k, v in pv.items():
        if isinstance(v, str) and (v.endswith('.png') or v.endswith('.jpg') or v.endswith('.html')):
            if not (ROOT / v).exists(): errs.append(f'preview missing {k}: {v}')
            referenced.add(str((ROOT / v).resolve()))
    allow = {str((TEX / 'textures-manifest.json').resolve()), str((TEX / 'README.md').resolve())}
    for fp in TEX.rglob('*'):
        if fp.is_file() and str(fp.resolve()) not in referenced and str(fp.resolve()) not in allow:
            warns.append(f'unreferenced: {fp.relative_to(TEX)}')
    print(f'sets: {len(m["sets"])}  files: {nfiles}  max seam ratio (tiling axes): {max_seam:.3f}  referenced: {len(referenced)}')
    for w in warns: print('WARN', w)
    for e in errs: print('FAIL', e)
    print('RESULT:', 'PASS' if not errs else f'FAIL ({len(errs)})')
    return 0 if not errs else 1


if __name__ == '__main__':
    raise SystemExit(main())
