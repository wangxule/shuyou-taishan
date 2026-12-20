#!/usr/bin/env python3
"""M21: joint dirt/moss 512 tile + exact dark-gap sRGB targets sampled from docs/v2/references-m16."""
from __future__ import annotations
import json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
REF = ROOT / 'docs' / 'v2' / 'references-m16'
OUT = ROOT / 'public' / 'v4' / 'textures' / 'granite_face'
SHOTS = ROOT / 'docs' / 'v2' / 'screenshots'
import m14_photo as ph

REFS = ['ref-01-huge-stair-granite-blocks.png', 'ref-02-dusk-handrail-stair.png', 'ref-03-stone-stair.png']


def lum(a): return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
def srgb2lin(c): c = np.asarray(c, dtype=np.float64) / 255.0; return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def hexof(c): return '#%02x%02x%02x' % tuple(int(round(float(x))) for x in c)
def rgb(c): return [int(round(float(x))) for x in c]


def main():
    arrs = {}
    for f in REFS:
        arrs[f] = np.asarray(Image.open(REF / f).convert('RGB'), dtype=np.float32)
    stats = {}
    for f, a in arrs.items():
        L = lum(a); m = L < 50
        c = a[m].mean(0); md = np.median(a[m], 0)
        d30 = a[(L >= 30) & (L < 50)].mean(0)
        w = a[(L >= 50) & (L < 70)].mean(0)
        sat = (a.max(-1) - a.min(-1)) / (a.max(-1) + 1e-6)
        dirt = a[(L >= 45) & (L < 95) & (sat > 0.25)].mean(0)
        green = a[(a[..., 1] > a[..., 0] + 4) & (a[..., 1] > a[..., 2] + 8) & (L < 120)].mean(0)
        stats[f[:6]] = {'darkLT50_mean': rgb(c), 'darkLT50_mean_hex': hexof(c), 'darkLT50_median': rgb(md),
                        'dark30_50_mean': rgb(d30), 'lum50_70_mean': rgb(w), 'dirt_mean': rgb(dirt), 'moss_mean': rgb(green),
                        'darkLT50_frac': round(float(m.mean()), 4), 'n_dark': int(m.sum())}
        print(f[:6], stats[f[:6]])
    # pooled dark<50 across 3 refs (weighted by pixel count)
    allpix = np.concatenate([a[lum(a) < 50] for a in arrs.values()])
    pooled = allpix.mean(0); print('pooled dark<50', rgb(pooled), hexof(pooled))
    day = np.concatenate([arrs[REFS[0]][lum(arrs[REFS[0]]) < 50], arrs[REFS[2]][lum(arrs[REFS[2]]) < 50]])
    daylight = day.mean(0); print('daylight (ref01+03) dark<50', rgb(daylight), hexof(daylight))
    lead = np.array([[34, 32, 26], [40, 38, 36], [38, 38, 35]], dtype=np.float64)
    lead_mean = lead.mean(0); print('lead numbers mean', rgb(lead_mean), hexof(lead_mean))

    # ---------------- 512 joint dirt/moss tile ----------------
    rng = np.random.default_rng(3001)
    T = 64; STEP = 16
    picks = []
    quotas = {REFS[0]: 20, REFS[2]: 8, REFS[1]: 4}  # ref01 warm dark dirt + ref03 mossy + ref02 cool dusk accent
    for f in REFS:
        a = arrs[f]; L = lum(a); H, W = L.shape
        sat_all = (a.max(-1) - a.min(-1)) / (a.max(-1) + 1e-6)
        cand = []
        for y in range(0, H - T + 1, STEP):
            for x in range(0, W - T + 1, STEP):
                p = L[y:y + T, x:x + T]
                # pure dark-gap/dirt: mostly dark, no bright objects/people, limited chroma, no pink/purple
                sub = a[y:y + T, x:x + T]
                if (p < 60).mean() > 0.62 and p.mean() < 68 and (p > 100).mean() < 0.01 and float(sat_all[y:y + T, x:x + T].mean()) < 0.5:
                    if float((sub[..., 0] - sub[..., 1]).max()) < 35:
                        cand.append((y, x))
        idx = rng.choice(len(cand), size=min(quotas[f], len(cand)), replace=False)
        for i in idx:
            y, x = cand[int(i)]; picks.append(a[y:y + T, x:x + T].copy())
    print('dirt patches', len(picks))
    q = ph.quilt(picks, N=512, tile=T, stride=32, seed=3002)
    q = np.clip(q + 0.5, 0, 255).astype(np.uint8)
    qf = q.astype(np.float32); print('dirt tile mean', rgb(qf.reshape(-1, 3).mean(0)), 'std', np.round(qf.std((0, 1)), 1))
    Image.fromarray(q, 'RGB').save(OUT / 'joint_dirt_512.png', compress_level=6)

    # ---------------- recommended targets ----------------
    # target = mean of lead's stated dark<50 numbers and the pixel-level daylight sample
    tgt = 0.5 * (lead_mean + daylight)
    targets = {
        'gap_bottom': {'srgb': rgb(tgt), 'hex': hexof(tgt), 'linear': [round(float(x), 4) for x in srgb2lin(tgt)]},
        'gap_bottom_deep': {'srgb': [max(8, int(round(v - 6))) for v in tgt], 'hex': hexof(np.clip(tgt - 6, 8, 255))},
        'gap_wall_top': {'srgb': [62, 58, 51], 'hex': hexof([62, 58, 51])},
        'dirt_accent': {'srgb': [74, 62, 50], 'hex': hexof([74, 62, 50])},
        'moss_accent': {'srgb': [55, 75, 46], 'hex': hexof([55, 75, 46])},
        'shadow_cool': {'srgb': [25, 29, 31], 'hex': hexof([25, 29, 31])},
    }
    for k, v in targets.items(): print(k, v['srgb'], v['hex'])

    # linear ratio to granite_face mean (133,132,123) -> vertex-colour multiplier guidance
    face = np.array([133, 132, 123], dtype=np.float64); face_lin = srgb2lin(face)
    tlin = srgb2lin(tgt)
    ratio = tlin / face_lin
    print('face linear', face_lin.round(4), 'target lin', tlin.round(4), 'ratio', ratio.round(3))
    print('if face vertex factor = 2.8 * tint ~ 2.5: dm_bottom =', (ratio / 2.5).round(3), '; dm_walltop(62,58,51) =', (srgb2lin([62,58,51]) / face_lin / 2.5).round(3))

    out = {
        'note': 'M21 joint colour: sampled from docs/v2/references-m16 real dark-gap/dirt pixels',
        'sampling': 'luma=0.2126R+0.7152G+0.0722B; dark<50 mask; per-ref pixel means; other bands for gradient/dirt/moss',
        'per_ref_dark_lt50': {k: stats[k] for k in ['ref-01', 'ref-02', 'ref-03']},
        'pooled_dark_lt50_mean': {'srgb': rgb(pooled), 'hex': hexof(pooled)},
        'daylight_dark_lt50_mean_ref01_ref03': {'srgb': rgb(daylight), 'hex': hexof(daylight)},
        'lead_reported_dark_lt50_means': lead.astype(int).tolist(),
        'lead_mean': {'srgb': rgb(lead_mean), 'hex': hexof(lead_mean)},
        'recommended_targets_srgb': targets,
        'face_linear_mean': [round(float(x), 4) for x in face_lin],
        'gap_bottom_linear_ratio_to_face': [round(float(x), 4) for x in ratio],
        'vertex_colour_notes': 'glTF COLOR_0 and baseColorFactor are LINEAR. If splitting by vertex colour on granite_face (mean linear 0.234/0.230/0.198): effective_mul = face_tint(~0.9-1.1) * 2.8 * dm. For gap_bottom≈(37,35,30) sRGB -> linear 0.0185/0.0165/0.0129 -> effective_mul≈0.079/0.072/0.065 -> dm≈0.031 (with tint 0.9, boost 2.8). For wall_top≈(62,58,51) -> dm≈0.076. Current M21 dm=0.14(bottom)/0.42(top) is ~2-5x too light.',
        'texture': {'file': 'public/v4/textures/granite_face/joint_dirt_512.png', 'size': 512, 'tileable': True, 'mean_srgb': rgb(qf.reshape(-1, 3).mean(0)), 'mean_hex': hexof(qf.reshape(-1, 3).mean(0)), 'std': [round(float(x), 1) for x in qf.std((0, 1))], 'source': '64px dark-gap patches from ref-01 (20) + ref-03 mossy (8) + ref-02 cool (4), toroidal quilt 512; real pixels only'},
        'build': 'scripts/v4/textures/build_joint_dirt.py',
    }
    (OUT / 'joint_dirt_512.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    # ---------------- preview swatches ----------------
    W = 1300; H = 760; sheet = Image.new('RGB', (W, H), (24, 25, 27)); d = ImageDraw.Draw(sheet)
    try: f1 = ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc', 22); f2 = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 13); f3 = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 13)
    except Exception: f1 = f2 = f3 = ImageFont.load_default()
    d.text((16, 10), 'M21 joint colour — sampled from references-m16 (real dark-gap / dirt pixels)', font=f1, fill=(240, 238, 226))
    y = 50
    d.text((16, y), 'per-ref dark<50 pixel mean (sRGB)   |   lead-reported dark<50 mean', font=f2, fill=(170, 178, 186)); y += 24
    for i, f in enumerate(REFS):
        c = stats[f[:6]]['darkLT50_mean']; d.rectangle([16 + i * 210, y, 16 + i * 210 + 90, y + 54], fill=tuple(c)); d.text((16 + i * 210 + 98, y + 4), f[:6], font=f3, fill=(220, 225, 230)); d.text((16 + i * 210 + 98, y + 22), f'{tuple(c)} {hexof(c)}', font=f3, fill=(200, 205, 210))
        lc = tuple(int(x) for x in lead[i]); d.rectangle([660 + i * 205, y, 660 + i * 205 + 70, y + 54], fill=lc); d.text((660 + i * 205 + 76, y + 4), f'lead {i+1}', font=f3, fill=(220, 225, 230)); d.text((660 + i * 205 + 76, y + 22), f'{tuple(int(x) for x in lead[i])}', font=f3, fill=(200, 205, 210))
    y += 70
    d.text((16, y), 'recommended targets (sRGB, 8-bit) — neutral daylight', font=f2, fill=(170, 178, 186)); y += 22
    for k, v in targets.items():
        d.rectangle([16 + list(targets).index(k) * 205, y, 16 + list(targets).index(k) * 205 + 90, y + 54], fill=tuple(v['srgb'])); d.text((16 + list(targets).index(k) * 205 + 96, y + 2), k, font=f3, fill=(225, 230, 235)); d.text((16 + list(targets).index(k) * 205 + 96, y + 20), f'{v["srgb"]}', font=f3, fill=(200, 205, 210)); d.text((16 + list(targets).index(k) * 205 + 96, y + 36), v['hex'], font=f3, fill=(170, 176, 182))
    y += 76
    d.text((16, y), 'joint dirt / moss tile: joint_dirt_512.png (512x512, toroidal, real dark-gap patches from ref-01/03/02)', font=f2, fill=(170, 178, 186)); y += 22
    tile = Image.fromarray(q, 'RGB'); sheet.paste(tile, (16, y)); sheet.paste(tile.resize((256, 256), Image.Resampling.LANCZOS), (556, y))
    d.text((830, y + 8), 'mean: %s %s' % (rgb(qf.reshape(-1, 3).mean(0)), hexof(qf.reshape(-1, 3).mean(0))), font=f3, fill=(220, 225, 230))
    d.text((830, y + 28), 'std: %s' % [round(float(x), 1) for x in qf.std((0, 1))], font=f3, fill=(220, 225, 230))
    d.text((830, y + 52), 'Use as joint dirt/moss albedo (linear-modulated by', font=f3, fill=(200, 205, 210))
    d.text((830, y + 70), 'AO/vertex colour) or just use the sRGB targets above.', font=f3, fill=(200, 205, 210))
    sheet.save(OUT / 'joint-colour-targets.jpg', quality=90)
    SHOTS.joinpath('m21-joint-colour-targets.jpg').write_bytes((OUT / 'joint-colour-targets.jpg').read_bytes())
    print('saved preview')


if __name__ == '__main__':
    main()
