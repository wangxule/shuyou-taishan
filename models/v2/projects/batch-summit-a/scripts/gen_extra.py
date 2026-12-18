# -*- coding: utf-8 -*-
"""Batch summit-a extra textures: cliff rock, bronze tiles, inscriptions for tianjie / bixiaci / tangmoya."""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'textures')
KAI = r'C:\Windows\Fonts\STKAITI.TTF'
LI = r'C:\Windows\Fonts\SIMLI.TTF'
SONG = r'C:\Windows\Fonts\STSONG.TTF'

def fbm(w, h, seed, cells=(3, 6, 12, 24, 48), weights=(0.45, 0.25, 0.16, 0.09, 0.05)):
    out = np.zeros((h, w), np.float32)
    for i, (c, wt) in enumerate(zip(cells, weights)):
        g = np.random.default_rng(seed + i * 17).random((c, c)).astype(np.float32)
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += (np.asarray(im).astype(np.float32) / 255.0) * wt
    return out / sum(weights)

def normal_map(h, strength=6.0):
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx = -gx; ny = gy; nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return (np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5)

def save_rgb(name, arr):
    Image.fromarray(np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '.png'))
    print('tex', name)

def save_nrm(name, h, strength=6.0):
    n = normal_map(h, strength)
    Image.fromarray(np.clip(n * 255 + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '_n.jpg'), quality=92)

def save_orm(name, rough, metal=0.0):
    r = np.asarray(rough, np.float32)
    if r.ndim == 0: r = np.full((8, 8), float(r), np.float32)
    m = np.asarray(metal, np.float32)
    if m.ndim == 0: m = np.full(r.shape, float(m), np.float32)
    orm = np.stack([np.ones_like(r), r, m], axis=-1)
    Image.fromarray(np.clip(orm * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name + '_r.jpg'), quality=92)

# ---------------------------------------------------------------- cliff rock
def rock_cliff():
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    f = fbm(W, H, 7001, (3, 6, 12, 24, 48, 96))
    f2 = fbm(W, H, 7011, (4, 9, 18, 36))
    # horizontal strata with gentle warp
    strata = 0.5 + 0.5 * np.sin((yy / H * 7.0 + f * 2.2) * 2 * math.pi)
    crack = np.abs(fbm(W, H, 7021, (8, 16, 32, 64)) - 0.5)
    crack = np.clip(1 - crack * 14, 0, 1)
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.55 + 0.14 * f + 0.06 * strata
    base[..., 1] = 0.49 + 0.12 * f + 0.05 * strata
    base[..., 2] = 0.40 + 0.10 * f + 0.04 * strata
    base *= (0.72 + 0.42 * f2[..., None])
    base *= (1 - 0.5 * crack[..., None])
    moss = np.clip((fbm(W, H, 7031, (5, 11, 22)) - 0.55) * 4, 0, 1)
    base = base * (1 - 0.45 * moss[..., None]) + np.array([0.30, 0.36, 0.22]) * 0.45 * moss[..., None]
    hgt = 0.45 * f + 0.30 * strata + 0.25 * f2 - 0.45 * crack
    hgt = (hgt - hgt.min()) / (hgt.max() - hgt.min() + 1e-6)
    save_rgb('rock_cliff', np.clip(base, 0, 1)); save_nrm('rock_cliff', hgt, 7.0)
    save_orm('rock_cliff', np.clip(0.78 + 0.18 * f, 0.55, 0.97), 0.0)

# ---------------------------------------------------------------- bronze tile roof
def roof_bronze():
    # recolour grey tile set to weathered copper-bronze green-grey
    for suf in ['', '_n', '_r']:
        src = os.path.join(OUT, 'roof_grey' + suf + ('.png' if suf == '' else '.jpg'))
        ext = 'png' if suf == '' else 'jpg'
        im = Image.open(src).convert('RGB')
        a = np.asarray(im).astype(np.float32) / 255.0
        if suf == '':
            out = np.zeros_like(a)
            out[..., 0] = a[..., 0] * 0.80 + 0.02
            out[..., 1] = a[..., 1] * 1.02
            out[..., 2] = a[..., 2] * 0.86
            Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'roof_bronze.png'))
        elif suf == '_n':
            im.save(os.path.join(OUT, 'roof_bronze_n.jpg'), quality=92)
        else:
            # ORM: raise metallic, lower roughness
            out = a.copy(); out[..., 1] = np.clip(out[..., 1] * 0.55, 0.15, 0.8); out[..., 2] = 0.55
            Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'roof_bronze_r.jpg'), quality=92)
    print('roof_bronze')

# ---------------------------------------------------------------- simple plaques / carvings
def text_tex(name, text, vertical=True, size=(512, 256), bg=(24, 38, 62), fg=(228, 194, 108), font=KAI, rtl=True):
    W, H = size
    im = Image.new('RGB', (W, H), bg); dr = ImageDraw.Draw(im)
    dr.rectangle([6, 6, W - 7, H - 7], outline=(170, 128, 54), width=10)
    dr.rectangle([16, 16, W - 17, H - 17], outline=(236, 200, 112), width=3)
    seq = list(text)
    if vertical:
        fs = min(int((H - 70) / len(seq) * 0.92), int(W * 0.72))
        f = ImageFont.truetype(font, fs)
        for i, ch in enumerate(seq):
            bb = dr.textbbox((0, 0), ch, font=f)
            dr.text(((W - (bb[2] - bb[0])) / 2 - bb[0], 30 + i * (H - 60) / len(seq) + ((H - 60) / len(seq) - (bb[3] - bb[1])) / 2 - bb[1]), ch, font=f, fill=fg)
    else:
        if rtl: seq = seq[::-1]
        fs = min(int(W * 0.82 / len(seq)), int(H * 0.68))
        f = ImageFont.truetype(font, fs)
        for i, ch in enumerate(seq):
            bb = dr.textbbox((0, 0), ch, font=f)
            dr.text((W * (i + 0.5) / len(seq) - (bb[2] - bb[0]) / 2 - bb[0], (H - (bb[3] - bb[1])) / 2 - bb[1]), ch, font=f, fill=fg)
    im.filter(ImageFilter.GaussianBlur(0.4)).save(os.path.join(OUT, name + '.png'))
    print('plaque', name, text)

def carve(name, text, fg=(148, 40, 28), size=None, vertical=True, seed=1):
    """Rock-face inscription decal: rock-coloured rectangle + red/gold engraved characters."""
    n = len(text)
    if size is None:
        size = (160, 160 + n * 110) if vertical else (140 + n * 110, 160)
    W, H = size
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    f = fbm(W, H, seed + 5, (3, 6, 12, 24, 48)) if W > 0 else None
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.62 + 0.08 * f; base[..., 1] = 0.55 + 0.08 * f; base[..., 2] = 0.45 + 0.07 * f
    im = Image.fromarray(np.clip(base * 255, 0, 255).astype(np.uint8)); dr = ImageDraw.Draw(im)
    fsize = int(min(W * 0.78, H * 0.82 / n)) if vertical else int(min(H * 0.78, W * 0.82 / n))
    fnt = ImageFont.truetype(LI, fsize)
    for i, ch in enumerate(text):
        bb = dr.textbbox((0, 0), ch, font=fnt)
        if vertical:
            dr.text(((W - (bb[2] - bb[0])) / 2 - bb[0], (H - n * fsize) / 2 + i * fsize - bb[1] + fsize * 0.08), ch, font=fnt, fill=fg)
        else:
            dr.text((W * (i + 0.5) / n - (bb[2] - bb[0]) / 2 - bb[0], (H - (bb[3] - bb[1])) / 2 - bb[1]), ch, font=fnt, fill=fg)
    im = im.filter(ImageFilter.GaussianBlur(0.4))
    im.save(os.path.join(OUT, name + '.png'))
    print('carve', name, text)

# ---------------------------------------------------------------- 纪泰山铭 (main panel)
def tangmoya_panel():
    txt = open(os.path.join(HERE, 'tangmoya_text_clean.txt'), encoding='utf-8').read().strip()
    W, H = 1024, 2552
    rng = np.random.default_rng(777)
    # background: warm weathered cliff stone
    f = np.asarray(Image.fromarray((fbm(W // 2, H // 2, 9101, (3, 6, 12, 24, 48)) * 255).astype(np.uint8)).resize((W, H))).astype(np.float32) / 255.0
    base = np.zeros((H, W, 3), np.float32)
    base[..., 0] = 0.59 + 0.10 * f; base[..., 1] = 0.53 + 0.10 * f; base[..., 2] = 0.43 + 0.09 * f
    im = Image.fromarray(np.clip(base * 255, 0, 255).astype(np.uint8)); dr = ImageDraw.Draw(im)
    gold = (228, 188, 96); dark = (88, 68, 36)
    # --- 圭形额 (top 3.95 / 13.2 of height ~ 29.9%) ---
    top_h = int(H * 0.285)
    cx = W // 2
    # 圭形 outline: rounded top, sloped shoulders
    outline = [(cx - 380, top_h - 30), (cx - 380, 150), (cx - 230, 70), (cx - 110, 110), (cx, 40), (cx + 110, 110), (cx + 230, 70), (cx + 380, 150), (cx + 380, top_h - 30)]
    dr.line(outline, fill=dark, width=6)
    # cloud scrolls in the 圭额
    for k in range(10):
        ccx = 180 + k * 76; ccy = 230 + (k % 2) * 55
        for j in range(2):
            r = 24 + j * 16
            dr.arc([ccx - r, ccy - r, ccx + r, ccy + r], 15 + j * 60, 300, fill=(150, 122, 70), width=4)
    # title 纪泰山铭: 2 columns x 2 chars (traditional, right column first: 紀泰 / 山銘)
    f_title = ImageFont.truetype(LI, 168)
    # 2 列 x 2 字：右列上→下 紀泰，左列上→下 山銘 (audit: 不是一行四字)
    for ch, ci, ri in [('紀', 0, 0), ('泰', 0, 1), ('山', 1, 0), ('銘', 1, 1)]:
        x = cx + 62 - ci * 200
        bb = dr.textbbox((0, 0), ch, font=f_title)
        dr.text((x - (bb[2] - bb[0]) / 2 - bb[0], 318 + ri * 195 - bb[1]), ch, font=f_title, fill=gold,
                stroke_width=2, stroke_fill=dark)
    # 御製御書 (2x2) to right of text block top
    f_small = ImageFont.truetype(KAI, 56)
    for i, ch in enumerate('御製御書'):
        x = W - 92; y = top_h + 26 + i * 60
        dr.text((x, y), ch, font=f_small, fill=gold)
    # --- body: 24 vertical columns, right -> left ---
    chars = list(txt)
    ncol = 24
    per = math.ceil(len(chars) / ncol)
    top = top_h + 12
    bottom = H - 44
    rowh = (bottom - top) / per
    colw = (W - 90) / ncol
    fs = int(rowh * 0.92)
    fb = ImageFont.truetype(LI, fs)
    fb2 = ImageFont.truetype(KAI, fs)
    def pick_font(ch):
        try:
            if fb.getmask(ch).getbbox():
                return fb
        except Exception:
            pass
        return fb2
    for c in range(ncol):
        seg = chars[c * per:(c + 1) * per]
        x = W - 36 - (c + 0.5) * colw
        for r, ch in enumerate(seg):
            # erosion: a few chars more faded
            if rng.random() < 0.06:
                col = (168, 140, 78)
            else:
                col = gold
            ff = pick_font(ch)
            bb = dr.textbbox((0, 0), ch, font=ff)
            dr.text((x - (bb[2] - bb[0]) / 2 - bb[0], top + r * rowh + (rowh - (bb[3] - bb[1])) / 2 - bb[1]),
                    ch, font=ff, fill=col, stroke_width=1, stroke_fill=(80, 60, 28))
    # frame line around text block
    dr.rectangle([30, top_h - 6, W - 30, H - 22], outline=dark, width=4)
    # weathering: dark streaks and chips after text
    im = np.asarray(im).astype(np.float32) / 255.0
    streak = fbm(W, H, 9201, (2, 5, 11)) ** 2
    im *= (1 - 0.22 * streak[..., None])
    im = np.clip(im, 0, 1)
    out = Image.fromarray((im * 255).astype(np.uint8))
    out.save(os.path.join(OUT, 'tangmoya_inscription.png'))
    # normal: engraved = lower where gold text (use luminance: gold is bright; rock mid) -> build mask from brightness
    lum = (im[..., 0] * 0.3 + im[..., 1] * 0.55 + im[..., 2] * 0.15)
    hm = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).resize((512, 1276))).astype(np.float32) / 255.0
    hm = hm - 0.5
    nm = normal_map(hm, 8.0)
    Image.fromarray(np.clip(nm * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'tangmoya_inscription_n.jpg'), quality=92)
    print('tangmoya_inscription  chars=%d per=%d' % (len(chars), per))

if __name__ == '__main__':
    rock_cliff()
    roof_bronze()
    # tianjie
    text_tex('plaque_tianjie', '天街', False, size=(512, 256))
    carve('carve_tianjie', '天街', fg=(150, 40, 28), seed=11)
    carve('carve_yunhai', '雲海', fg=(150, 40, 28), seed=12)
    # bixiaci
    text_tex('plaque_bixiaci', '碧霞祠', False, size=(512, 256))
    text_tex('plaque_fusuihaiyu', '福綏海宇', False, size=(512, 256))
    text_tex('plaque_wandai', '萬代瞻仰', False, size=(512, 256))
    text_tex('plaque_bixiaci_vertical', '碧霞祠', True, size=(256, 512))
    # tangmoya
    tangmoya_panel()
    carve('carve_biliwanren', '壁立萬仞', seed=21)
    carve('carve_tianditongyou', '天地同攸', seed=22)
    carve('carve_zhishenxiaohan', '置身霄漢', seed=23)
    carve('carve_migao', '彌高', seed=24)
    carve('carve_yanyan', '巖巖', seed=25)
    print('extra done')
