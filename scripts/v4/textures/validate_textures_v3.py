#!/usr/bin/env python3
"""Validate the M14 (textures-v3) photo-derived granite texture pack against its manifest."""
from __future__ import annotations
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
TEX = ROOT / 'public' / 'v4' / 'textures'
from pbr_common import seam_ratio


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for c in iter(lambda: f.read(1 << 20), b''): h.update(c)
    return h.hexdigest()


def main():
    m = json.loads((TEX / 'textures-manifest.json').read_text(encoding='utf-8'))
    errs, warns = [], []
    referenced = set(); seen = set(); max_seam = 0.0; nfiles = 0
    for s in m['sets']:
        sid = s['id']
        if sid in seen: errs.append(f'duplicate id {sid}')
        seen.add(sid)
        if not (1024 <= s['resolution'] <= 2048): errs.append(f'{sid}: res {s["resolution"]}')
        for key in ('albedo', 'normal', 'roughness'):
            if key not in s['files']: errs.append(f'{sid}: missing {key}')
        axes = s.get('tilingAxes', 'uv')
        for key, meta in s['files'].items():
            nfiles += 1
            fp = ROOT / meta['path']; referenced.add(str(fp.resolve()))
            if not fp.exists(): errs.append(f'{sid}.{key}: missing {meta["path"]}'); continue
            if fp.stat().st_size != meta['bytes']: errs.append(f'{sid}.{key}: bytes')
            if sha256(fp) != meta['sha256']: errs.append(f'{sid}.{key}: sha256')
            im = Image.open(fp)
            if im.size != (meta['width'], meta['height']) or im.width != s['resolution']: errs.append(f'{sid}.{key}: dims {im.size}')
            arr = np.asarray(im)
            if key in ('albedo', 'normal') and arr.ndim != 3: errs.append(f'{sid}.{key}: not RGB')
            if key == 'roughness' and arr.ndim != 2: errs.append(f'{sid}.{key}: not L')
            if key == 'normal':
                n = arr.astype(np.float32) / 127.5 - 1.0
                ln = np.sqrt((n * n).sum(-1))
                if abs(float(ln.mean()) - 1.0) > 0.01: errs.append(f'{sid}.normal: mean len {ln.mean():.3f}')
                if float(ln.min()) < 0.97 or float(ln.max()) > 1.03: errs.append(f'{sid}.normal: non-unit')
                if float(n[..., 2].min()) <= 0: errs.append(f'{sid}.normal: nz<=0')
            if key == 'orm':
                rg = np.asarray(Image.open(ROOT / s['files']['roughness']['path']).convert('L'))
                if arr.ndim != 3 or arr.shape[:2] != rg.shape or not np.array_equal(arr[..., 1], rg): errs.append(f'{sid}.orm: G!=rough')
                if int(arr[..., 2].max()) != 0 or int(arr[..., 0].min()) != 255: errs.append(f'{sid}.orm: R/B')
            rec = seam_ratio(arr)
            sr = s['seamRatio'].get(key)
            if sr is not None:
                for ax in ('u', 'v'):
                    if abs(float(sr[ax]) - float(rec[ax])) > 0.02: errs.append(f'{sid}.{key}.{ax}: stale {sr[ax]} vs {rec[ax]}')
            for ax in ('u', 'v'):
                if ax == 'u' or axes == 'uv':
                    max_seam = max(max_seam, float(rec[ax]))
                    if rec[ax] > 1.5: errs.append(f'{sid}.{key}.{ax}: seam {rec[ax]:.3f} > 1.5')
        for p in s.get('sourcePhotos', []):
            if not (ROOT / p['file']).exists(): errs.append(f'{sid}: missing source {p["file"]}')
            cf = p.get('cropFile')
            if not cf or not (ROOT / cf).exists(): errs.append(f'{sid}: missing cropFile for {p["photoId"]}')
            else: referenced.add(str((ROOT / cf).resolve()))
            x0, y0, x1, y1 = p['cropBoxPx']
            if not (0 <= x0 < x1 <= 1200 and 0 <= y0 < y1 <= 1200): errs.append(f'{sid}: bad crop {p["cropBoxPx"]}')
    # previews + extras
    pv = m.get('preview', {})
    for k, v in pv.items():
        if isinstance(v, str) and (v.endswith('.png') or v.endswith('.jpg') or v.endswith('.html')):
            if not (ROOT / v).exists(): errs.append(f'preview missing {k}: {v}')
            referenced.add(str((ROOT / v).resolve()))
        if isinstance(v, list):
            for it in v:
                if isinstance(it, str) and (ROOT / it).exists(): referenced.add(str((ROOT / it).resolve()))
    allow = {str((TEX / 'textures-manifest.json').resolve()), str((TEX / 'README.md').resolve()),
             str((TEX / 'preview-eye-level.png').resolve())}
    for fp in TEX.rglob('*'):
        if fp.is_file() and str(fp.resolve()) not in referenced and str(fp.resolve()) not in allow:
            warns.append(f'unreferenced: {fp.relative_to(TEX)}')
    got = [s['id'] for s in m['sets']]
    expect = [v for f in m['families'] for v in f['variants']]
    if got != expect: errs.append(f'families variants mismatch: {got} != {expect}')
    if len(m['families']) != 4: errs.append('expected 4 families')
    if len(m['families']) and not all(len(f['variants']) >= 2 for f in m['families'] if f['family'] != 'stone_balustrade'): errs.append('expected >=2 variants for paving/stair/cliff')
    print(f'sets: {len(m["sets"])}  files: {nfiles}  max seam ratio: {max_seam:.3f}  referenced: {len(referenced)}')
    print('families:', ', '.join(f"{f['family']}[{len(f['variants'])}]" for f in m['families']))
    for w in warns: print('WARN', w)
    for e in errs: print('FAIL', e)
    print('RESULT:', 'PASS' if not errs else f'FAIL ({len(errs)})')
    return 0 if not errs else 1


if __name__ == '__main__':
    raise SystemExit(main())
