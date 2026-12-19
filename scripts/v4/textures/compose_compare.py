#!/usr/bin/env python3
"""Compose the M12 r2 calibrated comparison sheet: our eye-level daylight render vs official photo crops."""
from __future__ import annotations
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
TEX = ROOT / 'public' / 'v4' / 'textures'
SHOTS = ROOT / 'docs' / 'v2' / 'screenshots'


def font(sz, bold=False):
    for c in (['C:/Windows/Fonts/msyhbd.ttc', 'C:/Windows/Fonts/segoeuib.ttf'] if bold else []) + ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf']:
        try:
            return ImageFont.truetype(c, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im2 = im.resize((max(1, int(round(im.width * s))), max(1, int(round(im.height * s)))), Image.Resampling.LANCZOS)
    x = (im2.width - w) // 2
    y = (im2.height - h) // 2
    return im2.crop((x, y, x + w, y + h))


def main():
    wide = Image.open(TEX / 'preview-eye-level.png').convert('RGB')
    steps = Image.open(TEX / 'preview' / 'eye-level-steps.png').convert('RGB')
    bal = Image.open(TEX / 'preview' / 'eye-level-balustrade.png').convert('RGB')
    refs = TEX / 'reference-crops'

    rows = [
        {
            'title': 'STAIRS  -  stair_tread 4.0 x 2.0 m (4 rows), photo-derived grain + worn/chipped nosing',
            'ours': steps.crop((120, 120, 1320, 820)), 'ours_label': 'OURS - eye-level 1.62 m, sun 2.35 + sky 1.55, ACES 1.0, photo-grain maps',
            'refs': [('stair_tread__yitianmen-1__0.jpg', 'ref: yitianmen-1 (stairs, rectified)'), ('stair_tread__shengxianfang-1__1.jpg', 'ref: shengxianfang-1 (stairs, rectified)'), ('stair_tread__yunbuqiao-3__2.jpg', 'ref: yunbuqiao-3 (granite grain)')],
        },
        {
            'title': 'BALUSTRADE  -  stone_balustrade 1.42 x 0.90 m, plain chiselled granite (no relief)',
            'ours': bal.crop((0, 180, 1000, 890)), 'ours_label': 'OURS - eye-level, plain chiselled granite, photo grain (p95 36 deg)',
            'refs': [('stone_balustrade__yitianmen-1__0.jpg', 'ref: yitianmen-1 (gate column)'), ('stone_balustrade__hongmengong-1__2.jpg', 'ref: hongmengong-1 (carved stone)'), ('stone_balustrade__daimiao-8__1.jpg', 'ref: daimiao-8 (balustrade)')],
        },
        {
            'title': 'PAVING  -  granite_paving 4.0 x 4.0 m, irregular flagstone (Voronoi), photo-derived grain',
            'ours': wide.crop((120, 520, 1320, 900)), 'ours_label': 'OURS - eye-level, irregular flagstones, thin dark joints, photo grain',
            'refs': [('granite_paving__daimiao-8__0.jpg', 'ref: daimiao-8 (plaza paving)'), ('granite_paving__yunbuqiao-3__2.jpg', 'ref: yunbuqiao-3 (granite grain)'), ('granite_paving__hongmengong-1__3.jpg', 'ref: hongmengong-1 (base block)')],
        },
        {
            'title': 'CLIFF  -  cliff_rock 4.0 x 4.0 m (photo-derived granite, p95 42 deg)',
            'ours': wide.crop((0, 68, 1440, 400)), 'ours_label': 'OURS - eye-level backdrop at ~28 m (fog haze), native 4 m repeat',
            'refs': [('cliff_rock__shibapan-1__0.jpg', 'ref: shibapan-1 (cliff)'), ('cliff_rock__yunbuqiao-3__1.jpg', 'ref: yunbuqiao-3 (cliff grain)'), ('cliff_rock__yunbuqiao-1__2.jpg', 'ref: yunbuqiao-1 (wet cliff)')],
        },
    ]

    W = 1560
    m = 16
    ow, oh = 640, 300
    pw, ph = 278, 300
    colx = [m, m + ow + 14, m + ow + 14 + pw + 12, m + ow + 14 + 2 * (pw + 12)]
    header = 104
    row_h = 24 + oh + 22 + 16
    H = header + 20 + len(rows) * row_h + 60
    sheet = Image.new('RGB', (W, H), (24, 26, 29))
    d = ImageDraw.Draw(sheet)
    d.text((m, 14), 'M14 photo-derived granite - calibrated eye-level comparison', font=font(32, True), fill=(242, 238, 226))
    d.text((m, 58), 'OURS: three.js WebGL, 1.62 m eye, 50 deg lens, sun 2.35 + sky 1.55 + fill 0.65, ACESFilmic 1.0, sRGB, textures at native 4 m / 1.42 m repeats.', font=font(14), fill=(170, 178, 186))
    d.text((m, 78), 'REFS: official Taishan scenic-area photos (cropped evidence; all rights reserved, non-commercial research/demo only). Photos include direct sun, haze and autumn foliage - compared for hue/contrast, not pixel-matched.', font=font(13), fill=(140, 148, 156))

    y = header + 12
    for r in rows:
        d.text((m, y), r['title'], font=font(19, True), fill=(255, 220, 150))
        yy = y + 26
        ours = cover(r['ours'], ow, oh)
        sheet.paste(ours, (colx[0], yy))
        d.text((colx[0], yy + oh + 4), r['ours_label'], font=font(13, True), fill=(220, 228, 232))
        for i, ref in enumerate(r['refs']):
            x = colx[i + 1]
            if ref is None:
                d.rectangle([x, yy, x + pw, yy + ph], outline=(60, 66, 72))
                d.text((x + 14, yy + 12), 'no direct paving photo', font=font(13), fill=(130, 138, 146))
                d.text((x + 14, yy + 32), 'pattern inferred from', font=font(13), fill=(130, 138, 146))
                d.text((x + 14, yy + 50), 'shengxianfang path slabs', font=font(13), fill=(130, 138, 146))
                continue
            im = Image.open(refs / ref[0]).convert('RGB')
            sheet.paste(cover(im, pw, ph), (x, yy))
            d.text((x, yy + ph + 4), ref[1][:44], font=font(12), fill=(188, 196, 202))
        y += row_h
        if r is not rows[-1]:
            d.line([(m, y - 8), (W - m, y - 8)], fill=(48, 52, 58), width=1)

    d.text((m, H - 40), 'Source crops + photo palette measurements: public/v4/textures/textures-manifest.json (sets[].sourcePhotos). Ours are procedural maps; no direct photo pixels are used.', font=font(12), fill=(130, 138, 146))
    out = TEX / 'calibrated-vs-photo.jpg'
    sheet.save(out, quality=88, subsampling=1)
    if SHOTS.exists():
        sheet.save(SHOTS / 'm14-calibrated-vs-photo.jpg', quality=88, subsampling=1)
    print('wrote', out, sheet.size)


if __name__ == '__main__':
    main()
