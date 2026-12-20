#!/usr/bin/env python3
"""M20 previews: seam-free granite_face a/b/c grid + source (granite_paving) comparison."""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures' / 'granite_face'
SRC = ROOT / 'public' / 'v4' / 'textures' / 'granite_paving'
SHOTS = ROOT / 'docs' / 'v2' / 'screenshots'


def font(sz, bold=False):
    for c in (['C:/Windows/Fonts/msyhbd.ttc', 'C:/Windows/Fonts/segoeuib.ttf'] if bold else []) + ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf']:
        try: return ImageFont.truetype(c, sz)
        except Exception: pass
    return ImageFont.load_default()


def tile2(im):
    w, h = im.size; o = Image.new('RGB', (w * 2, h * 2))
    for ox in (0, w):
        for oy in (0, h): o.paste(im, (ox, oy))
    return o


def lit_preview(a, n, r):
    a = a.astype(np.float32) / 255.0; n = n.astype(np.float32) / 127.5 - 1.0; r = r.astype(np.float32) / 255.0
    L = np.array([-0.48, 0.58, 0.66], dtype=np.float32); L /= np.linalg.norm(L)
    ndl = np.clip(n[..., 0] * L[0] + n[..., 1] * L[1] + n[..., 2] * L[2], 0, 1)
    out = a * (0.46 + 0.78 * ndl)[..., None] + (np.power(np.clip(ndl * 0.5 + 0.5, 0, 1), 40) * (1 - r) ** 2 * 0.55)[..., None]
    return np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8)


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im2 = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.Resampling.LANCZOS)
    x = (im2.width - w) // 2; y = (im2.height - h) // 2
    return im2.crop((x, y, x + w, y + h))


def main():
    m = json.loads((OUT / 'textures-manifest.json').read_text(encoding='utf-8'))
    sets = m['sets']
    W = 1680; name_w, cell, gap, cap_h = 300, 300, 18, 28
    col_x = [name_w + gap + i * (cell + gap) for i in range(4)]
    header_h, row_h = 112, cell + cap_h + 24
    H = header_h + len(sets) * row_h + 66
    sheet = Image.new('RGB', (W, H), (25, 26, 28)); d = ImageDraw.Draw(sheet)
    d.text((24, 14), '数游泰山 · M20 seam-free granite faces (from mainline granite_paving faces)', font=font(30, True), fill=(240, 238, 230))
    d.text((24, 54), 'NO baked seams/joints: interior-only face sampling -> toroidal quilt 2048²; same grain/colours as granite_paving a/b/c; tiles U+V; per-block geometry supplies seams', font=font(14), fill=(160, 168, 176))
    for i, lab in enumerate(['ALBEDO  (2x2 tiled)', 'NORMAL  (OpenGL +Y)', 'ROUGHNESS  (linear)', 'LIT PREVIEW  (2x2 tiled)']):
        d.text((col_x[i] + 4, header_h - 26), lab, font=font(17, True), fill=(208, 214, 220))
    for si, s in enumerate(sets):
        top = header_h + si * row_h
        alb = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        nrm = Image.open(ROOT / s['files']['normal']['path']).convert('RGB')
        rgh = Image.open(ROOT / s['files']['roughness']['path']).convert('L').convert('RGB')
        lit = Image.fromarray(lit_preview(np.asarray(alb), np.asarray(nrm), np.asarray(rgh)[..., 0]), 'RGB')
        tiles = [tile2(alb.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 tile2(nrm.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 rgh.resize((cell, cell), Image.Resampling.LANCZOS),
                 tile2(lit.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS))]
        for i, im in enumerate(tiles): sheet.paste(im, (col_x[i], top))
        d.text((24, top + 6), s['id'], font=font(20, True), fill=(245, 240, 224))
        d.text((24, top + 36), 'seam-free granite face · ' + s['sourceVariant'], font=font(13), fill=(196, 200, 198))
        st = s['stats']; sm = max(max(v.values()) for v in s['seamRatio'].values())
        meta = ['2048 x 2048 px | repeat 4.0 x 4.0 m | uv',
                'normal p95 tilt 34 deg | albedo lum span %d' % st['albedoLumSpan'],
                'mean rough %.2f | dark(<95) %.3f | seam max %.2f' % (st['roughnessMean'], st['darkJointPixelsFrac'], sm),
                'no baked joints; uniform (any v band OK)',
                'src face mean lum %d / std %.1f' % (st['sourceFaceLumMean'], st['sourceFaceLumStd'])]
        for i, line in enumerate(meta): d.text((24, top + 70 + i * 20), line, font=font(12), fill=(146, 154, 162))
        if si < len(sets) - 1: d.line([(20, top + row_h - 8), (W - 20, top + row_h - 8)], fill=(52, 55, 60), width=1)
    d.text((24, H - 40), 'M20: granite_face_a/b/c -> public/v4/textures/granite_face/granite_face_{a,b,c}_{albedo,normal,roughness,orm}.png | same mapping as granite_paving (u=lat/4, v=local depth/4)', font=font(12), fill=(140, 146, 154))
    sheet.save(OUT / 'preview-grid.jpg', quality=88, subsampling=1)
    print('preview-grid', sheet.size)

    # source compare: granite_paving (with baked Voronoi joints) -> granite_face (seam-free)
    cw, chh = 480, 360
    sheet2 = Image.new('RGB', (2 * cw + 24, 96 + len(sets) * (chh + 34) + 26), (24, 26, 29)); d2 = ImageDraw.Draw(sheet2)
    d2.text((16, 12), 'M20 source comparison — granite_paving (baked Voronoi joints)  ->  granite_face (seam-free, face interiors only)', font=font(24, True), fill=(242, 238, 226))
    d2.text((16, 50), 'Left: source variant. Right: granite_face tile (same grain/colours; joints/bevel excluded before quilting; contrast/normal strength restored to source-face stats).', font=font(12), fill=(160, 168, 176))
    for ri, s in enumerate(sets):
        y = 96 + ri * (chh + 34)
        src = Image.open(SRC / f"{s['sourceVariant']}_albedo.png").convert('RGB')
        dst = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        sheet2.paste(cover(src, cw, chh), (12, y))
        sheet2.paste(cover(dst, cw, chh), (12 + cw, y))
        d2.text((12, y + chh + 2), f"source: {s['sourceVariant']}_albedo.png  (Voronoi + baked joints)", font=font(11), fill=(180, 188, 196))
        d2.text((12 + cw, y + chh + 2), f"OURS: {s['id']}_albedo.png  (seam-free)", font=font(12, True), fill=(255, 220, 150))
    sheet2.save(OUT / 'source-compare.jpg', quality=88, subsampling=1)
    print('source-compare', sheet2.size)
    for n in ['preview-grid.jpg', 'source-compare.jpg']:
        SHOTS.joinpath('m20-' + n).write_bytes((OUT / n).read_bytes())

    m['preview'] = {'grid': 'public/v4/textures/granite_face/preview-grid.jpg', 'gridSize': list(sheet.size),
                    'sourceCompare': 'public/v4/textures/granite_face/source-compare.jpg', 'sourceCompareSize': list(sheet2.size),
                    'docsPreviewGrid': 'docs/v2/screenshots/m20-preview-grid.jpg',
                    'docsSourceCompare': 'docs/v2/screenshots/m20-source-compare.jpg'}
    (OUT / 'textures-manifest.json').write_text(json.dumps(m, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    # also point to it from the textures-v4 manifest (where world-builder was looking)
    v4 = ROOT / 'public' / 'v4' / 'textures-v4' / 'textures-manifest.json'
    if v4.exists():
        mv = json.loads(v4.read_text(encoding='utf-8'))
        mv['m20GraniteFace'] = {
            'note': 'M20 seam-free granite faces (derived from mainline granite_paving a/b/c). Use instead of granite_paving a/b/c for M20 blocks; no baked seams, per-block geometry supplies joints.',
            'dir': 'public/v4/textures/granite_face/',
            'manifest': 'public/v4/textures/granite_face/textures-manifest.json',
            'files': {v: [f"public/v4/textures/granite_face/granite_face_{v}_{k}.png" for k in ('albedo', 'normal', 'roughness', 'orm')] for v in ('a', 'b', 'c')},
            'repeatMeters': [4.0, 4.0], 'tilingAxes': 'uv',
        }
        v4.write_text(json.dumps(mv, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('manifest updated')


if __name__ == '__main__':
    main()
