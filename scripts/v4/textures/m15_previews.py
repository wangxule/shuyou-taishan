#!/usr/bin/env python3
"""M15 preview sheets (grid + source-crop comparison), reference crops, manifest preview metadata."""
from __future__ import annotations
import json, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures-v4'
REFS = ROOT / 'docs' / 'v2' / 'references-m15'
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
    # per-photo crop boxes (refined for + sources)
    for s in sets:
        if s['id'] == 'stair_riser_photo' and len(s['photoDerivation']['sources']) == 2:
            s['photoDerivation']['sources'][0]['cropBoxPx'] = [900, 3200, 3456, 4608]
            s['photoDerivation']['sources'][1]['cropBoxPx'] = [0, 1400, 3264, 2448]
        if s['id'] == 'parapet_rubble_photo' and len(s['photoDerivation']['sources']) == 2:
            s['photoDerivation']['sources'][0]['cropBoxPx'] = [0, 1040, 480, 1440]
            s['photoDerivation']['sources'][1]['cropBoxPx'] = [1380, 860, 1900, 1400]

    # reference crops (actual photo crops used as sources)
    cdir = OUT / 'reference-crops'
    if cdir.exists():
        for f in cdir.glob('*.jpg'): f.unlink()
    cdir.mkdir(exist_ok=True)
    for s in sets:
        for i, src in enumerate(s['photoDerivation']['sources']):
            im = Image.open(REFS / f"{src['stem']}.jpg").convert('RGB')
            x0, y0, x1, y1 = src['cropBoxPx']
            rel = f"reference-crops/{s['id']}__{src['stem']}__{i}.jpg"
            im.crop((x0, y0, x1, y1)).save(OUT / rel, quality=90)
            src['cropFile'] = f'public/v4/textures-v4/{rel}'

    # ---------- preview grid ----------
    W = 1680; name_w, cell, gap, cap_h = 300, 300, 18, 28
    col_x = [name_w + gap + i * (cell + gap) for i in range(4)]
    header_h, row_h = 112, cell + cap_h + 24
    H = header_h + len(sets) * row_h + 66
    sheet = Image.new('RGB', (W, H), (25, 26, 28)); d = ImageDraw.Draw(sheet)
    d.text((24, 14), '数游泰山 · M15 real-photo-pixel granite pack (textures-v4)', font=font(30, True), fill=(240, 238, 230))
    d.text((24, 54), 'albedo = direct hi-res photo crop / quilt (light-calibrated) | normal + roughness derived from photo luminance | OpenGL +Y | ORM included', font=font(14), fill=(160, 168, 176))
    for i, lab in enumerate(['ALBEDO  (tiled when uv)', 'NORMAL  (OpenGL +Y)', 'ROUGHNESS  (linear)', 'LIT PREVIEW']):
        d.text((col_x[i] + 4, header_h - 26), lab, font=font(17, True), fill=(208, 214, 220))
    for si, s in enumerate(sets):
        top = header_h + si * row_h
        alb = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        nrm = Image.open(ROOT / s['files']['normal']['path']).convert('RGB')
        rgh = Image.open(ROOT / s['files']['roughness']['path']).convert('L').convert('RGB')
        lit = Image.fromarray(lit_preview(np.asarray(alb), np.asarray(nrm), np.asarray(rgh)[..., 0]), 'RGB')
        if s['tilingAxes'] == 'uv':
            tiles = [tile2(alb.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                     tile2(nrm.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS)),
                     rgh.resize((cell, cell), Image.Resampling.LANCZOS),
                     tile2(lit.resize((cell // 2, cell // 2), Image.Resampling.LANCZOS))]
        else:
            tiles = [alb.resize((cell, cell), Image.Resampling.LANCZOS),
                     nrm.resize((cell, cell), Image.Resampling.LANCZOS),
                     rgh.resize((cell, cell), Image.Resampling.LANCZOS),
                     lit.resize((cell, cell), Image.Resampling.LANCZOS)]
        for i, im in enumerate(tiles): sheet.paste(im, (col_x[i], top))
        d.text((24, top + 6), s['id'], font=font(19, True), fill=(245, 240, 224))
        d.text((24, top + 36), s['title'].split(' · ')[0][:26], font=font(14), fill=(196, 200, 198))
        res = s['resolution']
        ax = s['tilingAxes']
        if ax == 'uv':
            smax = max(max(v.values()) for v in s['seamRatio'].values()); seamtxt = f'seam max {smax:.2f} (uv)'
        elif ax == 'u':
            smax = max(v['u'] for v in s['seamRatio'].values()); seamtxt = f'seam u {smax:.2f} (U only)'
        else:
            seamtxt = 'non-tiling photo panel'
        meta = [f"{res[0]} x {res[1]} px",
                f"repeat {s['repeatMeters'][0]} m x {s['repeatMeters'][1]} m  | tiling {s['tilingAxes']}",
                f"normal p95 tilt {s['normalStats']['p95TiltDeg']} deg | albedo lum span {s['stats']['albedoLumSpan']}",
                f"mean rough {s['stats']['roughnessMean']:.2f} | {seamtxt}",
                f"src: {', '.join(x['stem'] for x in s['photoDerivation']['sources'])}"]
        for i, line in enumerate(meta): d.text((24, top + 70 + i * 20), line, font=font(12), fill=(146, 154, 162))
        if si < len(sets) - 1: d.line([(20, top + row_h - 8), (W - 20, top + row_h - 8)], fill=(52, 55, 60), width=1)
    d.text((24, H - 40), 'M15 = REAL PHOTO PIXELS from hi-res Baidu CDN photos (docs/v2/references-m15: 29/39/61/70.jpg). R2/M14 packs remain at public/v4/textures.', font=font(12), fill=(140, 146, 154))
    sheet.save(OUT / 'preview-grid.jpg', quality=88, subsampling=1)
    print('preview-grid', sheet.size)

    # ---------- source crop comparison ----------
    cw, chh = 340, 280; ncol = 4
    sheet2 = Image.new('RGB', (ncol * cw + 16, 96 + len(sets) * (chh + 42) + 26), (24, 26, 29)); d2 = ImageDraw.Draw(sheet2)
    d2.text((16, 12), 'M15 source-crop comparison — REAL photo crops (hi-res)  →  resulting albedo texture', font=font(26, True), fill=(242, 238, 226))
    d2.text((16, 50), 'Crops from docs/v2/references-m15/*.jpg (hi-res Baidu CDN references; third-party, non-commercial research/demo only). Albedo is photo pixels; normal/roughness derived from the photo luminance.', font=font(12), fill=(160, 168, 176))
    for ri, s in enumerate(sets):
        y = 96 + ri * (chh + 42)
        srcs = s['photoDerivation']['sources']
        for ci in range(3):
            if ci < len(srcs):
                src = srcs[ci]
                im = Image.open(REFS / f"{src['stem']}.jpg").convert('RGB')
                x0, y0, x1, y1 = src['cropBoxPx']
                cr = im.crop((x0, y0, x1, y1))
                sheet2.paste(cover(cr, cw - 6, chh), (16 + ci * cw, y))
                d2.text((16 + ci * cw, y + chh + 3), f"{src['stem']}.jpg  {src['cropBoxPx']}", font=font(11), fill=(188, 196, 202))
        alb = Image.open(ROOT / s['files']['albedo']['path']).convert('RGB')
        sheet2.paste(cover(alb, cw - 6, chh), (16 + 3 * cw, y))
        d2.text((16 + 3 * cw, y + chh + 3), f'OURS -> {s["id"]}  (albedo)', font=font(12, True), fill=(255, 220, 150))
    sheet2.save(OUT / 'source-crops-m15.jpg', quality=88, subsampling=1)
    print('source-crops-m15', sheet2.size)

    for n in ['preview-grid.jpg', 'source-crops-m15.jpg']:
        shutil.copyfile(OUT / n, SHOTS / ('m15-' + n))

    m['preview'] = {
        'grid': 'public/v4/textures-v4/preview-grid.jpg', 'gridSize': list(sheet.size),
        'sourceCompare': 'public/v4/textures-v4/source-crops-m15.jpg', 'sourceCompareSize': list(sheet2.size),
        'referenceCropsDir': 'public/v4/textures-v4/reference-crops/',
        'docsPreviewGrid': 'docs/v2/screenshots/m15-preview-grid.jpg',
        'docsSourceCompare': 'docs/v2/screenshots/m15-source-crops-m15.jpg',
        'sourcePhotosDir': 'docs/v2/references-m15/',
    }
    (OUT / 'textures-manifest.json').write_text(json.dumps(m, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('manifest updated')


if __name__ == '__main__':
    main()
