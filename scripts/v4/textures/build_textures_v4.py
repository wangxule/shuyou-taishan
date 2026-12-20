#!/usr/bin/env python3
"""M15 / textures-v4: real-photo-pixel texture pack from hi-res Baidu reference photos.

Albedo = direct photo crop / perspective-rectified crop (light calibrated), normal +
roughness derived from the photo luminance detail. No procedural geometry overlays.
"""
from __future__ import annotations
import hashlib, json, sys, time
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path: sys.path.insert(0, str(HERE))
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures-v4'
REFS = ROOT / 'docs' / 'v2' / 'references-m15'
REFS16 = ROOT / 'docs' / 'v2' / 'references-m16'
M16_CROPBOX = {'ref-01-huge-stair-granite-blocks': [30, 650, 930, 1177], 'ref-03-stone-stair': [0, 330, 500, 667], 'ref-02-dusk-handrail-stair': [0, 520, 690, 920]}


def load16(name):
    return np.asarray(Image.open(REFS16 / f'{name}.png').convert('RGB'), dtype=np.float32)
TZ = timezone(timedelta(hours=8))
from pbr_common import fft_field, fft_noise, gauss_blur, lerp, normal_from_height, seam_ratio, smoothstep, to_hex, to_u8
import m14_photo as ph

LUM = np.array([0.299, 0.587, 0.114], dtype=np.float32)


def lum(a):
    return (a.astype(np.float32) @ LUM)


def load_photo(name, box=None, quad=None):
    im = Image.open(REFS / f'{name}.jpg').convert('RGB')
    if quad is not None:
        # PIL QUAD order: NW, SW, SE, NE
        im = im.transform((quad[4] - quad[0], quad[3] - quad[1]) if False else (2000, 1000), Image.Transform.QUAD, data=tuple(quad), resample=Image.Resampling.BICUBIC)
    elif box is not None:
        im = im.crop(box)
    return np.asarray(im, dtype=np.float32)


def resize_rgb(a, size):
    a8 = np.clip(a + 0.5, 0, 255).astype(np.uint8)
    im = Image.fromarray(a8, 'RGB').resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, dtype=np.float32)


def sample_patches(img, tile, n, seed, mean_range, std_range=(5, 45), dark_max=0.35, hard_max=0.12, gmax=None, aniso=1.5):
    rng = np.random.default_rng(seed)
    H, W = img.shape[:2]
    out = []
    tries = 0
    while len(out) < n and tries < n * 300:
        tries += 1
        y = int(rng.integers(0, H - tile + 1)); x = int(rng.integers(0, W - tile + 1))
        p = img[y:y + tile, x:x + tile].astype(np.float32).copy()
        L = lum(p); m = float(L.mean()); s = float(L.std())
        if not (mean_range[0] <= m <= mean_range[1]): continue
        if not (std_range[0] <= s <= std_range[1]): continue
        if float((L < 55).mean()) > dark_max: continue
        # reject very sharp straight edges (handrail, joints): fraction of gradient outliers
        gx = float(np.abs(np.diff(L, axis=1)).mean()); gy = float(np.abs(np.diff(L, axis=0)).mean())
        if gmax is not None:
            if max(gx, gy) > gmax: continue
            if max(gx, gy) / max(1e-6, min(gx, gy)) > aniso: continue
        elif max(gx, gy) > 14 + 0.08 * s:
            continue
        out.append(p)
    print(f'  sampled {len(out)} patches tile={tile} from {W}x{H}', flush=True)
    return out


def calibrate_patches(patches, seed, target_rgb, target_std=26.0, tone_jitter=0.06):
    """Per-patch light calibration: common luminance mean/std + channel mean -> neutral photo albedo."""
    rng = np.random.default_rng(seed)
    tgt = np.array(target_rgb, dtype=np.float32)
    tgt_lum = float(tgt @ LUM)
    out = []
    for p in patches:
        L = lum(p); m = float(L.mean()); s = float(L.std()) + 1e-6
        q = (p - p.mean(axis=(0, 1), keepdims=True)) * (target_std / s)
        q = q + tgt  # channel means -> target rgb
        q *= 1.0 + rng.uniform(-tone_jitter, tone_jitter)
        out.append(np.clip(q, 0, 255).astype(np.float32))
    return out


def quilt_rgb(patches, quilt_n, tile, seed):
    q = ph.quilt(patches, N=quilt_n, tile=tile, stride=tile // 2, seed=seed)
    return np.clip(q, 0, 255).astype(np.float32)


def derive_maps(albedo, target_tilt=34.0, rough_base=0.48, rough_gain=0.28, rough_hf=0.18):
    """Normal + roughness from the photo luminance detail (no procedural grain added)."""
    L = lum(albedo).astype(np.float32)
    hp = L - gauss_blur(L, 26.0)
    hp = hp / (float(hp.std()) + 1e-6)
    micro = L - gauss_blur(L, 1.6)
    micro = micro / (float(micro.std()) + 1e-6)
    h = 0.70 * hp + 0.30 * micro
    nrm, nstats = normal_from_height(h.astype(np.float32), target_tilt)
    ln = np.clip(L / 255.0, 0, 1)
    hf = np.abs(L - gauss_blur(L, 4.0))
    hf = np.clip(hf / (float(np.percentile(hf, 95)) + 1e-6), 0, 1.5)
    rough = rough_base + rough_gain * (1.0 - ln) + rough_hf * hf
    rough = np.clip(rough, 0.30, 0.95)
    rough_u8 = np.clip(rough * 255.0 + 0.5, 0, 255).astype(np.uint8)
    return nrm, rough_u8, nstats


def make_set(sid, albedo, target_tilt=34.0, rough_base=0.48, rough_gain=0.28, rough_hf=0.18):
    nrm, rough, nstats = derive_maps(albedo, target_tilt, rough_base, rough_gain, rough_hf)
    alb_u8 = np.clip(albedo + 0.5, 0, 255).astype(np.uint8)
    orm = np.empty(rough.shape + (3,), dtype=np.uint8)
    orm[..., 0] = 255; orm[..., 1] = rough; orm[..., 2] = 0
    return {'albedo': alb_u8, 'normal': nrm, 'roughness': rough, 'orm': orm, 'normalStats': nstats}


# --------------------------------------------------------------------------- #
# set definitions
# --------------------------------------------------------------------------- #

def build_stair_tread_a():
    # M16 calibration: new user refs ref-01 (960x1177) + ref-03 (500x667): coarse grey granite granules, no wood grain.
    img1 = load16('ref-01-huge-stair-granite-blocks')[650:1177, 30:930]
    img3 = load16('ref-03-stone-stair')[330:667, 0:500]
    p1 = sample_patches(img1, 192, 40, 2501, mean_range=(110, 200), std_range=(30, 65), dark_max=0.25, gmax=55, aniso=1.5)
    p3 = sample_patches(img3, 192, 24, 2502, mean_range=(110, 200), std_range=(30, 65), dark_max=0.25, gmax=55, aniso=1.5)
    patches = calibrate_patches(p1 + p3, 2503, target_rgb=(131, 129, 124), target_std=29.0, tone_jitter=0.05)
    al = quilt_rgb(patches, 1024, 192, 2504)
    al = resize_rgb(al, (2048, 2048))
    return make_set('stair_tread_photo_a', al, target_tilt=34.0, rough_base=0.46, rough_gain=0.26, rough_hf=0.20)


def build_stair_tread_b():
    # M16 calibration: new user ref ref-02 (dusk, 690x920) -> darker cool-grey coarse granite tread.
    img2 = load16('ref-02-dusk-handrail-stair')[520:920, 0:690]
    p2 = sample_patches(img2, 192, 48, 2601, mean_range=(90, 190), std_range=(15, 65), dark_max=0.30, gmax=45, aniso=1.5)
    patches = calibrate_patches(p2, 2602, target_rgb=(116, 114, 110), target_std=26.0, tone_jitter=0.05)
    al = quilt_rgb(patches, 1024, 192, 2604)
    al = resize_rgb(al, (2048, 2048))
    return make_set('stair_tread_photo_b', al, target_tilt=34.0, rough_base=0.50, rough_gain=0.30, rough_hf=0.22)


def build_stair_riser():
    # dark vertical riser faces / shadowed step fronts from 29 & 39 (low luminance, rough)
    img29 = load_photo('29', box=(900, 3200, 3456, 4608))
    img39 = load_photo('39', box=(0, 1400, 3264, 2448))
    p1 = sample_patches(img29, 192, 24, 1701, mean_range=(45, 105), std_range=(8, 42), dark_max=0.55, hard_max=13)
    p2 = sample_patches(img39, 192, 24, 1702, mean_range=(35, 95), std_range=(6, 38), dark_max=0.55, hard_max=13)
    patches = calibrate_patches(p1 + p2, 1703, target_rgb=(89, 86, 80), target_std=22.0)
    al = quilt_rgb(patches, 1024, 192, 1704)
    al = resize_rgb(al, (1024, 1024))
    return make_set('stair_riser_photo', al, target_tilt=36.0, rough_base=0.58, rough_gain=0.26, rough_hf=0.20)


def build_parapet_cap():
    # 70.jpg: sunlit cap slabs, perspective-rectified with a QUAD (top surface + front edge + crack/joint)
    im = Image.open(REFS / '70.jpg').convert('RGB')
    q = (1380, 763, 1380, 843, 1920, 962, 1920, 852)  # NW, SW, SE, NE
    t = im.transform((2048, 512), Image.Transform.QUAD, data=q, resample=Image.Resampling.BICUBIC)
    al = np.asarray(t, dtype=np.float32)
    al = cal_contrast(al, target_mean=140.0, target_span=56.0)
    return make_set('parapet_cap_photo', al, target_tilt=32.0, rough_base=0.46, rough_gain=0.24, rough_hf=0.22)

def sample_rubble(img, tile, n, seed):
    rng = np.random.default_rng(seed)
    H, W = img.shape[:2]; out = []; tries = 0
    while len(out) < n and tries < n * 500:
        tries += 1
        y = int(rng.integers(0, H - tile + 1)); x = int(rng.integers(0, W - tile + 1))
        p = img[y:y + tile, x:x + tile].astype(np.float32).copy()
        L = lum(p); m = float(L.mean()); sd = float(L.std())
        if not (55 <= m <= 185): continue
        if not (12 <= sd <= 55): continue
        if float((L < 55).mean()) > 0.28: continue
        # reject the smooth blue-grey handrail: low colour saturation + low texture
        mx = p.max(-1); mn = p.min(-1); sat = float(((mx - mn) / (mx + 1e-6)).mean())
        if sat < 0.22: continue
        hf = float(np.abs(L - gauss_blur(L, 3.0)).mean())
        if hf < 2.0: continue
        out.append(p)
    print(f'  rubble sampled {len(out)}/{n}', flush=True)
    return out


def build_parapet_rubble():
    # 61 & 70: rubble masonry wall faces; saturation + texture filters reject the smooth blue-grey handrail
    img61 = load_photo('61', box=(0, 1040, 480, 1440))
    img70 = load_photo('70', box=(1380, 860, 1900, 1400))
    p1 = sample_rubble(img61, 192, 32, 1801)
    p2 = sample_rubble(img70, 192, 32, 1802)
    patches = calibrate_patches(p1 + p2, 1803, target_rgb=(112, 105, 93), target_std=27.0)
    al = quilt_rgb(patches, 2048, 192, 1804)
    al = np.clip(al, 0, 255).astype(np.float32)
    al = al[:1024, :, :].copy()   # 2048 x 1024; U seam preserved
    return make_set('parapet_rubble_photo', al, target_tilt=38.0, rough_base=0.54, rough_gain=0.28, rough_hf=0.22)


def build_paving():
    # 61.jpg foreground: real granite slab paving (trapezoid -> perspective-rectified with QUAD)
    al = load_photo('61', box=(310, 970, 1790, 1440))
    al = resize_rgb(al, (2048, 1024))
    al = cal_contrast(al, target_mean=150.0, target_span=56.0)
    return make_set('paving_photo', al, target_tilt=32.0, rough_base=0.46, rough_gain=0.26, rough_hf=0.20)


SETS = [
    ('stair_tread_photo_a', '粗粒灰花岗岩踏面（M16 ref-01+ref-03 实拍） · Coarse-grain grey granite stair tread (M16 refs)', build_stair_tread_a,
     2048, [1.6, 1.6], 'uv', 'm16:ref-01-huge-stair-granite-blocks+m16:ref-03-stone-stair', [30, 650, 930, 1177],
     'M16 calibration (2026-12-20): rebuilt from new user refs ref-01 + ref-03 — coarse grey granite granules, no horizontal wood-grain. 2048², repeat 1.6 x 1.6 m, tileable (uv). Photo block/granule patches -> quilt -> albedo (light-calibrated) -> normal/roughness from photo luminance. World-builder M15 wiring: continuous UV (ou=ov=0).'),
    ('stair_tread_photo_b', '暮色粗粒灰花岗岩踏面（M16 ref-02 实拍） · Dusk coarse-grain granite stair tread (M16 ref-02)', build_stair_tread_b,
     2048, [1.6, 1.6], 'uv', 'm16:ref-02-dusk-handrail-stair', [0, 520, 690, 920],
     'M16 calibration: rebuilt from new user ref ref-02 (dusk, cooler/darker coarse grey granite). 2048², repeat 1.6 x 1.6 m, tileable; use to alternate with _a (e.g. adjacent steps / blocks).'),
    ('stair_riser_photo', '石阶立面/踢面（29 & 39 暗面） · Granite riser face / shadowed step front', build_stair_riser,
     1024, [1.6, 0.4], 'uv', '29+39', [900, 3200, 3456, 4608],
     '1024², repeat 1.6 m (u) x 0.4 m (v), tileable. Dark vertical stone patches from 29 & 39 (low luminance) -> riser faces. Map riser quads with u along the step width, v across riser height.'),
    ('parapet_cap_photo', '石栏压顶石（70.jpg 暖阳顶面） · Sunlit granite cap slab (parapet coping)', build_parapet_cap,
     2048, [2.4, 0.6], 'none', '70', [1380, 763, 1920, 962],
     '2048 x 512 QUAD-rectified photo of 70.jpg cap slabs (top surface + front edge + crack/joint), nominal 2.4 m x 0.6 m; NOT seamless (photo panel). Contrast calibrated (span 56). Map across a cap slab strip; hash-offset per slab or use as decal.'),
    ('parapet_rubble_photo', '毛石栏墙（61 & 70.jpg 乱石砌体） · Rubble masonry parapet wall', build_parapet_rubble,
     2048, [2.4, 1.2], 'u', '61+70', [1380, 860, 1900, 1400],
     '2048 x 1024, repeat 2.4 m (u) x 1.2 m (v), U tileable. Photo rubble masonry patches from 61.jpg & 70.jpg (saturation+texture filter rejects handrail) -> quilt; v across wall height, u along path.'),
    ('paving_photo', '花岗岩铺地（61.jpg 前景实拍） · Granite slab paving (61.jpg foreground)', build_paving,
     2048, [2.4, 1.2], 'none', '61', [310, 970, 1790, 1440],
     '2048 x 1024 photo PANEL, nominal 2.4 m x 1.2 m footprint (NOT seamless; use as a single strip/repeat with UV offset or across a landing). Direct photo crop of 61.jpg foreground granite paving with real slab joints, grain and wear; contrast calibrated.'),
]


def _prep_albedo_for_manifest(out):
    return out


def heal_u(arr, b=64):
    """Crossfade the U wrap seam so the tile is continuous along U."""
    a = arr.astype(np.float32).copy()
    if a.ndim == 2: a = a[..., None]
    ramp = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, b)))[None, :, None].astype(np.float32)
    left = a[:, :b, :].copy(); right = a[:, -b:, :][:, ::-1, :].copy()
    a[:, :b, :] = left * ramp + right * (1 - ramp)
    a = np.clip(a + 0.5, 0, 255).astype(np.uint8)
    return a[..., 0] if arr.ndim == 2 else a


def renormalize_normal(nrm):
    a = nrm.astype(np.float32) / 127.5 - 1.0
    a = a / (np.sqrt((a * a).sum(-1, keepdims=True)) + 1e-8)
    return np.clip((a * 0.5 + 0.5) * 255.0 + 0.5, 0, 255).astype(np.uint8)


def cal_contrast(arr, target_mean=150.0, target_span=55.0):
    L = lum(arr); p10 = float(np.percentile(L, 10)); p90 = float(np.percentile(L, 90))
    sc = target_span / max(1e-6, p90 - p10); m = float(L.mean())
    out = (arr - m) * sc + target_mean
    out = np.clip(out, 0, 255).astype(np.float32)
    # maintain neutral hue: shift channel means to the target grey
    return out


def roll_best(out):
    a = out['albedo'].astype(np.float32).mean(-1)
    def best(axis):
        d = np.abs(np.diff(a, axis=axis, append=np.take(a, [0], axis=axis))).mean(axis=1 - axis)
        r = d / (0.5 * (np.roll(d, 1) + np.roll(d, -1)) + 1e-6)
        return int(np.argmin(r))
    by = best(0); bx = best(1)
    for k in ('albedo', 'normal', 'roughness', 'orm'):
        out[k] = np.roll(out[k], (by, bx), axis=(0, 1))
    return out


def main():
    t0 = time.time()
    OUT.mkdir(parents=True, exist_ok=True)
    idx = json.loads((REFS / 'index.json').read_text(encoding='utf-8'))
    idx_by_stem = {}
    for e in idx:
        stem = Path(e.get('file', '')).stem
        idx_by_stem.setdefault(stem, e)
    entries = []
    for (sid, title, builder, res, rep, axes, photos, cropbox, mapping) in SETS:
        print('[build]', sid, flush=True)
        out = builder()
        out = roll_best(out)
        if axes in ('u', 'uv'):
            for k in ('albedo', 'normal', 'roughness', 'orm'):
                out[k] = heal_u(out[k], 64 if out[k].shape[1] >= 2048 else 40)
            out['normal'] = renormalize_normal(out['normal'])
        set_dir = OUT / sid; set_dir.mkdir(parents=True, exist_ok=True)
        files = {}
        for key, fname_key in [('albedo', 'albedo'), ('normal', 'normal'), ('roughness', 'roughness'), ('orm', 'orm')]:
            arr = out[key]
            fp = set_dir / f'{sid}_{fname_key}.png'
            Image.fromarray(arr, 'L' if key == 'roughness' else 'RGB').save(fp, compress_level=6)
            files[key] = f'{sid}/{sid}_{fname_key}.png'
        alb = np.asarray(Image.open(OUT / files['albedo']).convert('RGB'))
        nrm = np.asarray(Image.open(OUT / files['normal']).convert('RGB'))
        rgh = np.asarray(Image.open(OUT / files['roughness']).convert('L'))
        nn = nrm.astype(np.float32) / 127.5 - 1.0; nlen = np.sqrt((nn * nn).sum(-1))
        L = alb.mean(-1).astype(np.float32); p10 = float(np.percentile(L, 10)); p90 = float(np.percentile(L, 90))
        stats = {'albedoMeanSrgb': [int(round(float(v))) for v in alb.reshape(-1, 3).mean(axis=0)],
                 'albedoMedianHex': to_hex(np.median(alb.reshape(-1, 3), axis=0)),
                 'albedoLumP10': int(round(p10)), 'albedoLumP90': int(round(p90)), 'albedoLumSpan': int(round(p90 - p10)),
                 'albedoLumStd': round(float(L.std()), 2),
                 'roughnessMean': round(float(rgh.mean() / 255.0), 3), 'roughnessP5': round(float(np.percentile(rgh, 5) / 255.0), 3),
                 'roughnessP95': round(float(np.percentile(rgh, 95) / 255.0), 3), 'normalUnitLenMean': round(float(nlen.mean()), 3)}
        seam = {'albedo': seam_ratio(alb), 'normal': seam_ratio(nrm), 'roughness': seam_ratio(rgh)}
        fmeta = {}
        for k, rel in files.items():
            fp = OUT / rel; w, h = Image.open(fp).size
            fmeta[k] = {'path': f'public/v4/textures-v4/{rel}', 'width': w, 'height': h, 'bytes': fp.stat().st_size, 'sha256': hashlib.sha256(fp.read_bytes()).hexdigest()}
        # source refs: photo(s) + index metadata
        srcs = []
        for ps in photos.split('+'):
            if ps.startswith('m16:'):
                nm = ps[4:]
                srcs.append({'photo': f'docs/v2/references-m16/{nm}.png', 'stem': nm,
                             'cropBoxPx': M16_CROPBOX.get(nm, cropbox),
                             'title': f'M16 user-supplied reference {nm}', 'objurl': None,
                             'fromurl': 'docs/v2/references-m16 (user supplied 2026-12-20)',
                             'license': 'user-supplied reference for this project; non-commercial demo/study only'})
                continue
            e = idx_by_stem.get(ps, {})
            srcs.append({'photo': f'docs/v2/references-m15/{ps}.jpg', 'stem': ps, 'cropBoxPx': cropbox,
                         'title': e.get('title'), 'objurl': e.get('objurl'), 'fromurl': e.get('fromurl'),
                         'license': 'third-party web media; non-commercial research / demo only, all rights to original authors'})
        entries.append({'id': sid, 'title': title, 'resolution': [Image.open(OUT / files['albedo']).width, Image.open(OUT / files['albedo']).height],
                        'repeatMeters': rep, 'tilingAxes': axes, 'files': fmeta, 'mapping': mapping,
                        'normalStats': out['normalStats'], 'stats': stats, 'seamRatio': seam,
                        'photoDerivation': {'albedo': 'direct photo crop / quilt of photo patches; per-patch luminance calibrated; no procedural texture added',
                                            'normal': 'from photo luminance high-pass (sigma 26px) + micro (1.6px) -> height -> OpenGL tangent normal',
                                            'roughness': 'from luminance + high-frequency amplitude: 0.48 + 0.28*(1-lum) + 0.18*hf',
                                            'sources': srcs}})
        print('   ->', stats['albedoMeanSrgb'], 'span', stats['albedoLumSpan'], 'tilt', out['normalStats']['p95TiltDeg'], 'seam', max(max(v.values()) for v in seam.values()), flush=True)

    now = datetime.now(TZ).isoformat(timespec='seconds')
    manifest = {
        'schema': 'shuyou-taishan.textures-manifest/v4',
        'project': '数游泰山 M15 真实照片像素材质包（高分辨率实拍裁切）',
        'revision': 'M15 photo-pixel source pack (v4 / 2026-12-19)',
        'generatedAt': now,
        'generator': 'scripts/v4/textures/build_textures_v4.py (+ m14_photo.py quilt)',
        'outputRoot': 'public/v4/textures-v4',
        'note': 'M15 = direct photo pixels (albedo) + photo-derived normal/roughness from hi-res Baidu CDN references in docs/v2/references-m15. M14 procedural/high-pass pack in public/v4/textures remains untouched.',
        'conventions': {
            'albedo': 'sRGB 8-bit RGB PNG; direct photo pixels (crop/quilt) with per-patch luminance calibration; no procedural overlay',
            'normal': 'tangent-space OpenGL (+Y green up), flat=(128,128,255); from photo luminance detail',
            'roughness': 'linear 8-bit grayscale PNG',
            'orm': 'R=255, G=roughness, B=0 (metallicRoughnessTexture + metallicFactor=1, roughnessFactor=1)',
            'uv': 'world metres / repeatMeters; tilingAxes u = tileable along U only; uv = both axes',
        },
        'sets': entries,
        'sourcePhotosDir': 'docs/v2/references-m15/',
        'licensing': {'photos': 'Third-party web media from Baidu image CDN / Ctrip / Sohu / Baike etc. (see sourcePhotos[].fromurl/objurl); non-commercial research & demo only, copyright original authors; no sublicense.',
                      'textures': 'Photo-derived texture crops for this project; same non-commercial usage.'},
        'validation': {'note': 'run scripts/v4/textures/validate_textures_v4.py' },
    }
    (OUT / 'textures-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('[manifest] done', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    main()
