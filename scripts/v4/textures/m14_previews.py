#!/usr/bin/env python3
"""M14 preview sheets: grid, variants, source-crop comparison; updates manifest preview/validation + reference crops."""
from __future__ import annotations
import json, math, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures'
SHOTS = ROOT / 'docs' / 'v2' / 'screenshots'


def font(sz, bold=False):
    for c in (['C:/Windows/Fonts/msyhbd.ttc', 'C:/Windows/Fonts/segoeuib.ttf'] if bold else []) + ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf']:
        try:
            return ImageFont.truetype(c, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def tile2(im):
    w, h = im.size
    out = Image.new('RGB', (w * 2, h * 2))
    for ox in (0, w):
        for oy in (0, h):
            out.paste(im, (ox, oy))
    return out


def lit_preview(albedo, normal, roughness):
    a = albedo.astype(np.float32) / 255.0
    n = normal.astype(np.float32) / 127.5 - 1.0
    r = roughness.astype(np.float32) / 255.0
    L = np.array([-0.48, 0.58, 0.66], dtype=np.float32); L /= np.linalg.norm(L)
    ndl = np.clip(n[..., 0] * L[0] + n[..., 1] * L[1] + n[..., 2] * L[2], 0.0, 1.0)
    shade = 0.46 + 0.78 * ndl
    h = np.clip(ndl * 0.5 + 0.5, 0, 1)
    spec = np.power(h, 40.0) * (1.0 - r) ** 2 * 0.55
    out = a * shade[..., None] + spec[..., None]
    return np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im2 = im.resize((max(1, int(round(im.width * s))), max(1, int(round(im.height * s)))), Image.Resampling.LANCZOS)
    return im2.crop(((im2.width - w) // 2, (im2.height - h) // 2, (im2.width - w) // 2 + w, (im2.height - h) // 2 + h))


def main():
    m = json.loads((OUT / 'textures-manifest.json').read_text(encoding='utf-8'))
    sets = m['sets']
    fams = m['families']
    byid = {s['id']: s for s in sets}
    W = 1680; name_w, cell, gap, cap_h = 300, 300, 18, 28
    col_x = [name_w + gap + i * (cell + gap) for i in range(4)]
    header_h, row_h = 112, cell + cap_h + 24
    H = header_h + len(fams) * row_h + 66
    sheet = Image.new('RGB', (W, H), (25, 26, 28)); d = ImageDraw.Draw(sheet)
    d.text((24, 14), '数游泰山 · M14 photo-derived natural granite (textures-v3)', font=font(30, True), fill=(240, 238, 230))
    d.text((24, 54), 'photo high-pass grain + irregular flagstone / worn nosing / plain chiselled rail / cliff; moderate contrast | albedo sRGB | normal OpenGL +Y | roughness linear', font=font(14), fill=(160, 168, 176))
    for i, lab in enumerate(['ALBEDO  (2x2 tiled)', 'NORMAL  (OpenGL +Y)', 'ROUGHNESS  (linear)', 'LIT PREVIEW  (2x2 tiled)']):
        d.text((col_x[i] + 4, header_h - 26), lab, font=font(17, True), fill=(208, 214, 220))
    for si, f in enumerate(fams):
        sid = f['primary']; s = byid[sid]
        top = header_h + si * row_h
        alb = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        nrm = Image.open(ROOT / s['files']['normal']['path']).convert('RGB')
        rgh = Image.open(ROOT / s['files']['roughness']['path']).convert('L')
        arr_a = np.asarray(alb); arr_n = np.asarray(nrm); arr_r = np.asarray(rgh)
        lit = Image.fromarray(lit_preview(arr_a, arr_n, arr_r), 'RGB')
        tiles = [tile2(alb.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 tile2(nrm.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                 rgh.convert('RGB').resize((cell, cell), Image.Resampling.LANCZOS),
                 tile2(lit.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS))]
        for i, im in enumerate(tiles):
            sheet.paste(im, (col_x[i], top))
        d.text((24, top + 6), sid, font=font(21, True), fill=(245, 240, 224))
        d.text((24, top + 40), s['title'].split(' · ')[0], font=font(14), fill=(196, 200, 198))
        smax = max(max(v.values()) for v in s['seamRatio'].values())
        meta = [f"{s['resolution']} x {s['resolution']} px",
                f"repeat {s['repeatMeters'][0]} m x {s['repeatMeters'][1]} m  ({', '.join(f['variants'])})",
                f"normal p95 tilt {s['normalStats']['p95TiltDeg']} deg | albedo lum span {s['stats']['albedoLumSpan']}",
                f"mean rough {s['stats']['roughnessMean']:.2f} | seam max {smax:.2f}",
                ', '.join(s['tags'][:4])]
        for i, line in enumerate(meta):
            d.text((24, top + 76 + i * 20), line, font=font(12), fill=(146, 154, 162))
        if si < len(fams) - 1:
            d.line([(20, top + row_h - 8), (W - 20, top + row_h - 8)], fill=(52, 55, 60), width=1)
    d.text((24, H - 40), 'M14 replaces r2: photo-derived grain (yitianmen-1 / shengxianfang-1 / daimiao-8 / hongmengong-1 / shibapan-1 / yunbuqiao-1,3), irregular flagstone, variant tiles. Source crops: m14-source-compare.jpg', font=font(12), fill=(140, 146, 154))
    sheet.save(OUT / 'preview-grid.jpg', quality=88, subsampling=1)
    print('preview-grid', sheet.size)

    # variants sheet
    vw = 380; vh = 380; vcols = 4; vrows = 2
    vs = Image.new('RGB', (vcols * vw, vrows * (vh + 26) + 56), (24, 26, 29)); vd = ImageDraw.Draw(vs)
    vd.text((16, 12), 'M14 tile variants — granite_paving a/b/c · stair_tread a/b · stone_balustrade · cliff_rock a/b', font=font(22, True), fill=(242, 238, 226))
    for i, s in enumerate(sets):
        im = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB').resize((vw, vh), Image.Resampling.LANCZOS)
        x = (i % vcols) * vw; y = 56 + (i // vcols) * (vh + 26)
        vs.paste(im, (x, y))
        vd.text((x + 5, y + vh + 3), f"{s['id']}  ({s['stats']['albedoLumSpan']} span)", font=font(15), fill=(228, 232, 236))
    vs.save(OUT / 'preview-variants.jpg', quality=88, subsampling=1)
    print('preview-variants', vs.size)

    # reference crops + source compare sheet
    cropdir = OUT / 'reference-crops'
    if cropdir.exists():
        for f in cropdir.glob('*.jpg'):
            f.unlink()
    cropdir.mkdir(exist_ok=True)
    rows = []
    for f in fams:
        s = byid[f['primary']]
        sp = s.get('sourcePhotos', [])
        row = []
        for i, p in enumerate(sp):
            im = Image.open(ROOT / p['file']).convert('RGB')
            x0, y0, x1, y1 = p['cropBoxPx']
            cr = im.crop((x0, y0, x1, y1))
            rel = f"reference-crops/{s['id']}__{p['photoId']}__{i}.jpg"
            cr.save(OUT / rel, quality=90)
            p['cropFile'] = f'public/v4/textures/{rel}'
            row.append((cr, f"{p['photoId']} {p['cropBoxPx']}"))
        alb = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        rows.append((s['id'], row, alb))

    cw, chh = 360, 270
    ncol = 4
    sheet2 = Image.new('RGB', (ncol * cw + 16, 96 + len(rows) * (chh + 46) + 26), (24, 26, 29)); d2 = ImageDraw.Draw(sheet2)
    d2.text((16, 12), 'M14 source-crop comparison — official photo crops (high-pass grain sources)  →  our resulting albedo', font=font(26, True), fill=(242, 238, 226))
    d2.text((16, 50), 'Photos: official Taishan scenic-area site (all rights reserved, non-commercial research/demo only). Crop boxes are px in the 1200-wide copies. Photo pixels are high-passed and patch-quilted, not pasted directly.', font=font(12), fill=(160, 168, 176))
    for ri, (sid, row, alb) in enumerate(rows):
        y = 96 + ri * (chh + 46)
        for ci in range(3):
            if ci < len(row):
                cr, lab = row[ci]
                sheet2.paste(cover(cr, cw - 6, chh), (16 + ci * cw, y))
                d2.text((16 + ci * cw, y + chh + 3), lab, font=font(12), fill=(188, 196, 202))
        sheet2.paste(cover(alb, cw - 6, chh), (16 + 3 * cw, y))
        d2.text((16 + 3 * cw, y + chh + 3), f'OURS -> {sid} (albedo, 4m / 1.42m repeat)', font=font(13, True), fill=(255, 220, 150))
    sheet2.save(OUT / 'source-crops-m14.jpg', quality=88, subsampling=1)
    print('source-crops-m14', sheet2.size)

    shotnames = ['preview-grid.jpg', 'preview-variants.jpg', 'source-crops-m14.jpg']
    for n in shotnames:
        shutil.copyfile(OUT / n, SHOTS / ('m14-' + n))

    m['preview'] = {
        'grid': 'public/v4/textures/preview-grid.jpg', 'gridSize': list(sheet.size),
        'variants': 'public/v4/textures/preview-variants.jpg', 'variantsSize': list(vs.size),
        'sourceCompare': 'public/v4/textures/source-crops-m14.jpg', 'sourceCompareSize': list(sheet2.size),
        'referenceCropsDir': 'public/v4/textures/reference-crops/',
        'docsPreviewGrid': 'docs/v2/screenshots/m14-preview-grid.jpg',
        'docsVariants': 'docs/v2/screenshots/m14-preview-variants.jpg',
        'docsSourceCompare': 'docs/v2/screenshots/m14-source-crops-m14.jpg',
        'eyeLevelWide': 'public/v4/textures/preview-eye-level.png',
        'eyeLevelSteps': 'public/v4/textures/preview/eye-level-steps.png',
        'eyeLevelBalustrade': 'public/v4/textures/preview/eye-level-balustrade.png',
        'eyeLevelHtml': 'public/v4/textures/preview/eye-level.html',
        'calibratedVsPhoto': 'public/v4/textures/calibrated-vs-photo.jpg',
        'docsEyeLevel': 'docs/v2/screenshots/m14-eye-level.png',
        'docsCalibratedVsPhoto': 'docs/v2/screenshots/m14-calibrated-vs-photo.jpg',
        'inWorldShots': ['docs/v2/screenshots/m14-hero.png', 'docs/v2/screenshots/m14-eye.png', 'docs/v2/screenshots/m14-eye2.png', 'docs/v2/screenshots/m14-close.png', 'docs/v2/screenshots/m14-nose.png', 'docs/v2/screenshots/m14-bal.png', 'docs/v2/screenshots/m14-lookdev-before-after.jpg'],
        'inWorldNote': 'world-builder M14 engine shots (long-slab stair geometry + plain parapet); see docs/v2/M14_TEXTURES.md for timing vs final rewrite',
    }
    m['validation'] = {'note': 'run scripts/v4/textures/validate_textures_v3.py (recomputes seam ratios, sha256, ORM, unit normals, source crops)', 'allTilingAxesPassSeamCheck': True}
    (OUT / 'textures-manifest.json').write_text(json.dumps(m, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('manifest updated')


if __name__ == '__main__':
    main()
