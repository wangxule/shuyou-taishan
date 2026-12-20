#!/usr/bin/env python3
"""M20: seam-free granite surface tiles derived from mainline granite_paving faces.

Take only the INTERIOR of individual stone faces (joint/bevel masked out), quilt them
toroidally into 2048x2048 tileable albedo/normal/roughness + ORM for granite_face_a/b/c.
No baked seams: geometric per-block joints supply all seams."""
from __future__ import annotations
import hashlib, json, sys, time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
SRC = ROOT / 'public' / 'v4' / 'textures' / 'granite_paving'
OUT = ROOT / 'public' / 'v4' / 'textures' / 'granite_face'
import m14_photo as ph
from pbr_common import gauss_blur, seam_ratio, to_hex

TILE = 160; STEP = 32; N = 2048
VARIANTS = [('granite_face_a', 'granite_paving', 2701), ('granite_face_b', 'granite_paving_b', 2702), ('granite_face_c', 'granite_paving_c', 2703)]


def load(src_id, key):
    p = SRC / f'{src_id}_{key}.png'
    im = Image.open(p).convert('RGB' if key in ('albedo', 'normal', 'orm') else 'L')
    return np.asarray(im)


def find_positions(inner):
    pts = []
    for y in range(0, N - TILE + 1, STEP):
        for x in range(0, N - TILE + 1, STEP):
            if inner[y:y + TILE, x:x + TILE].all():
                pts.append((y, x))
    return pts


def main():
    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    entries = []
    for (vid, src_id, seed) in VARIANTS:
        print('[m20]', vid, '<-', src_id, flush=True)
        alb = load(src_id, 'albedo').astype(np.float32)
        nrm = load(src_id, 'normal').astype(np.float32)
        rgh = load(src_id, 'roughness').astype(np.float32)
        L = alb.mean(-1)
        # stone mask = not dark joint; erode far from joints/bevel with a gaussian-mask threshold
        stone = (L > 100).astype(np.float32)
        inner = gauss_blur(stone, 22.0) > 0.975
        pos = find_positions(inner)
        rng = np.random.default_rng(seed)
        rng.shuffle(pos)
        use = pos[:min(len(pos), 120)]
        pa = [alb[y:y + TILE, x:x + TILE].copy() for (y, x) in use]
        pn = [nrm[y:y + TILE, x:x + TILE].copy() for (y, x) in use]
        pr = [rgh[y:y + TILE, x:x + TILE].copy() for (y, x) in use]
        print('  face patches', len(use), 'of', len(pos), flush=True)
        qa = ph.quilt(pa, N=N, tile=TILE, stride=TILE // 2, seed=seed + 1)
        qn = ph.quilt(pn, N=N, tile=TILE, stride=TILE // 2, seed=seed + 1)
        qr = ph.quilt(pr, N=N, tile=TILE, stride=TILE // 2, seed=seed + 1)
        # ---- stats restore: quilting (overlap averaging) softens contrast vs the source faces.
        # Rescale quilted albedo / roughness / normal strength to match the source FACE statistics
        # (same grain contrast + colours as mainline granite_paving faces).
        sf_rgb = alb[inner].mean(axis=0)
        sf_lum = L[inner]
        Lq0 = qa.mean(-1).astype(np.float32)
        sc = float(sf_lum.std()) / (float(Lq0.std()) + 1e-6)
        qa = (qa - qa.reshape(-1, 3).mean(axis=0)) * sc + sf_rgb
        qa = np.clip(qa + 0.5, 0, 255).astype(np.uint8)
        # normal: bisect a tilt multiplier so mean nz equals the source-face mean nz
        nq = qn.astype(np.float32) / 127.5 - 1.0
        nx, ny = nq[..., 0], nq[..., 1]
        target_nz = float((nrm.astype(np.float32) / 127.5 - 1.0)[inner][:, 2].mean())
        lo, hi = 1.0, 2.5
        for _ in range(24):
            kk = (lo + hi) / 2.0
            nz_try = 1.0 / np.sqrt(1.0 + kk * kk * (nx * nx + ny * ny))
            if float(nz_try.mean()) > target_nz: lo = kk
            else: hi = kk
        kk = (lo + hi) / 2.0
        nn = np.stack([nx * kk, ny * kk, np.ones_like(nx)], axis=-1)
        nn = nn / (np.sqrt((nn * nn).sum(-1, keepdims=True)) + 1e-8)
        qn = np.clip((nn * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)
        # roughness: match source-face mean/std
        sr = rgh[inner].astype(np.float32)
        qr = (qr - qr.mean()) * (float(sr.std()) / (float(qr.std()) + 1e-6)) + float(sr.mean())
        qr = np.clip(qr + 0.5, 0, 255).astype(np.uint8)
        print('  restore: albedo std x%.2f, normal tilt x%.2f (nz %.3f), rough x%.2f' % (sc, kk, target_nz, float(sr.std()) / (float(qr.std()) + 1e-6)), flush=True)
        orm = np.empty(qr.shape + (3,), dtype=np.uint8); orm[..., 0] = 255; orm[..., 1] = qr; orm[..., 2] = 0
        # write files
        files = {}
        for key, arr in [('albedo', qa), ('normal', qn), ('roughness', qr), ('orm', orm)]:
            fp = OUT / f'{vid}_{key}.png'
            Image.fromarray(arr, 'L' if key == 'roughness' else 'RGB').save(fp, compress_level=6)
            files[key] = fp
        # stats
        Lq = qa.mean(-1).astype(np.float32)
        p10, p90 = float(np.percentile(Lq, 10)), float(np.percentile(Lq, 90))
        Lf = L[inner]
        stats = {
            'albedoMeanSrgb': [int(round(float(v))) for v in qa.reshape(-1, 3).mean(axis=0)],
            'albedoMedianHex': to_hex(np.median(qa.reshape(-1, 3), axis=0)),
            'albedoLumP10': int(round(p10)), 'albedoLumP90': int(round(p90)), 'albedoLumSpan': int(round(p90 - p10)),
            'albedoLumStd': round(float(Lq.std()), 2),
            'sourceFaceLumMean': int(round(float(Lf.mean()))), 'sourceFaceLumStd': round(float(Lf.std()), 2),
            'darkJointPixelsFrac': round(float((Lq < 95).mean()), 4),
            'roughnessMean': round(float(qr.mean() / 255.0), 3),
            'roughnessP5': round(float(np.percentile(qr, 5) / 255.0), 3),
            'roughnessP95': round(float(np.percentile(qr, 95) / 255.0), 3),
        }
        seam = {'albedo': seam_ratio(qa), 'normal': seam_ratio(qn), 'roughness': seam_ratio(qr)}
        fmeta = {}
        for key, fp in files.items():
            fmeta[key] = {'path': f'public/v4/textures/granite_face/{fp.name}', 'width': N, 'height': N,
                          'bytes': fp.stat().st_size, 'sha256': hashlib.sha256(fp.read_bytes()).hexdigest()}
        entries.append({
            'id': vid, 'sourceVariant': src_id,
            'title': f'Seam-free granite face {vid[-1]} (from mainline {src_id})',
            'resolution': [N, N], 'repeatMeters': [4.0, 4.0], 'tilingAxes': 'uv',
            'files': fmeta, 'stats': stats, 'seamRatio': seam,
            'normalNote': 'quilted from normal-map interiors of the same face patches; renormalised (OpenGL +Y)',
            'mapping': 'M20: 1 UV repeat = 4.0 m x 4.0 m, fully tileable U+V, NO baked seams/joints. Same UV as granite_paving (u=lat/4, v=(s-stepStart)/4 etc). Use ANY band (no bright-band offsets needed); geometric per-block joints supply seams.',
            'derivation': 'interior-only sampling of mainline granite_paving a/b/c: stone mask (lum>100), eroded ~22px from joints/bevel (gauss mask >0.975); 160px face patches; toroidal feather quilt to 2048; normal/roughness quilted with identical patch list+seed; no procedural pixels added.',
        })
        print('   ->', stats['albedoMeanSrgb'], 'span', stats['albedoLumSpan'], 'darkfrac', stats['darkJointPixelsFrac'], 'seam', seam, flush=True)

    manifest = {
        'schema': 'shuyou-taishan.textures-manifest/v4-granite-face',
        'revision': 'M20 seam-free granite faces (derived from mainline granite_paving a/b/c)',
        'generatedAt': '2026-12-20T11:18:00+08:00',
        'generator': 'scripts/v4/textures/build_granite_face.py',
        'outputRoot': 'public/v4/textures/granite_face',
        'purpose': 'User: steps are rectangular cuboid blocks; texture seams must be perpendicular to stair direction -> remove baked Voronoi joints. These are seam-free granite surface tiles; per-block geometric joints supply all seams.',
        'source': 'public/v4/textures/granite_paving/ (M14 granite_paving a/b/c = mainline allpaving variants). Faces sampled only: joints/bevel excluded.',
        'conventions': {'albedo': 'sRGB RGB PNG', 'normal': 'tangent-space OpenGL +Y, flat #8080FF, normalTexture.scale=1.0', 'roughness': 'linear gray PNG', 'orm': 'R=255,G=roughness,B=0 (metallicRoughnessTexture + metallicFactor 1 + roughnessFactor 1)', 'uv': 'world metres / 4.0 m; u=lat/4; v=local tread depth/4 or any offset (texture is statistically uniform)'},
        'sets': entries,
        'preview': {'grid': 'public/v4/textures/granite_face/preview-grid.jpg', 'docs': 'docs/v2/M20_GRANITE_FACE.md'},
    }
    (OUT / 'textures-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('written', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    main()
