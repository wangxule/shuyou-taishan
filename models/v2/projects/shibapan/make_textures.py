# -*- coding: utf-8 -*-
"""Round-2 PBR texture set for 十八盘 (procedural, tileable; numpy + Pillow).
Outputs JPEG base-colour / normal maps under textures/ (embedded into the GLB later by Blender).
"""
import os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "textures")
os.makedirs(OUT, exist_ok=True)
RNG = np.random.default_rng(20261218)


def fnoise(n, beta=1.5, seed=0, m=None):
    """Periodic fractal noise (toroidal FFT filter), standard-normal-ish."""
    mm = m or n
    rng = np.random.default_rng(seed)
    w = rng.standard_normal((mm, n))
    fy = np.fft.fftfreq(mm)[:, None]; fx = np.fft.fftfreq(n)[None, :]
    k2 = fx * fx + fy * fy
    k2[0, 0] = 1.0
    amp = np.power(k2, -beta / 2.0)
    F = np.fft.fft2(w) * amp
    F[0, 0] = 0
    out = np.real(np.fft.ifft2(F))
    out -= out.mean(); sd = out.std()
    return (out / (sd + 1e-9)).astype(np.float32)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a * (1 - t) + b * t


def col3(r, g, b):
    return np.array([r, g, b], dtype=np.float32) / 255.0


def height_to_normal(h, strength=2.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx = -dx * strength; ny = dy * strength; nz = np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], -1)
    return np.clip((n * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)


def save(name, rgb, ext="jpg", q=88, sub=0):
    """rgb: float [0,1] HxWx3 or uint8 array; alpha optional 4th channel for PNG."""
    a = np.asarray(rgb)
    if a.dtype != np.uint8:
        a = np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8)
    path = os.path.join(OUT, name + "." + ext)
    if ext == "jpg":
        Image.fromarray(a[..., :3], "RGB").save(path, quality=q, subsampling=sub)
    else:
        Image.fromarray(a, "RGBA" if a.shape[-1] == 4 else "RGB").save(path)
    return path


def write_normal(name, h, strength):
    n = height_to_normal(h, strength)
    save(name + "_normal", n, "jpg", 84, 2)
    return n


def make_granite():
    n = 1024
    g1 = fnoise(n, 2.2, 101); g2 = fnoise(n, 1.1, 102); g3 = fnoise(n, 0.15, 103); g4 = fnoise(n, 0.55, 104)
    g5 = fnoise(n, 1.7, 105)
    base = col3(138, 130, 114)
    lum = 1.0 + 0.13 * g1 + 0.09 * g2 + 0.04 * g4
    col = base[None, None, :] * lum[..., None]
    # salt & pepper crystals (granite)
    col = np.where((g3 > 1.45)[..., None], col * 1.26, col)
    col = np.where((g3 < -1.45)[..., None], col * 0.70, col)
    # warm feldspar patches
    rust = np.clip(g5 * 0.6 + 0.2, 0, 1)[..., None] * 0.18
    col = col * (1 - rust) + col3(150, 122, 88)[None, None, :] * rust
    # fine dark hairline veins
    vein = np.abs(fnoise(n, 1.5, 106))
    vein = np.clip(1.0 - vein / 0.06, 0, 1) ** 2
    col *= (1.0 - 0.20 * vein[..., None])
    # subtle worn dirt in the pits
    dirt = np.clip(1.0 - np.abs(g3) / 1.2, 0, 1) * 0.20
    col = col * (1 - dirt[..., None]) + col3(82, 75, 62)[None, None, :] * dirt[..., None]
    save("granite_base", np.clip(col, 0, 1), "jpg", 90)
    h = 0.55 * g3 + 0.30 * g4 + 0.20 * g2 - 0.4 * vein
    write_normal("granite", h, 1.7)
    # a darker + a warmer variant (for risers / warm stone), same height map
    for nm, tint in (("granite_dark", (0.78, 0.77, 0.75)), ("granite_warm", (1.05, 0.99, 0.90))):
        c2 = np.clip(col * np.array(tint, dtype=np.float32)[None, None, :], 0, 1)
        save(nm + "_base", c2, "jpg", 90)


def make_cliff():
    n = 1024
    v = np.linspace(0.0, 1.0, n, endpoint=False)[:, None]
    u = np.linspace(0.0, 1.0, n, endpoint=False)[None, :]
    warp = fnoise(n, 2.6, 201)
    warp2 = fnoise(n, 1.6, 202)
    # horizontal bedding: 5 main strata + sub-beds
    ph = 2 * math.pi * (4.0 * v + 0.20 * warp + 0.06 * warp2)
    band = 0.5 + 0.5 * np.sin(ph)
    band = band ** 1.6
    sub = 0.5 + 0.5 * np.sin(2 * math.pi * (13.0 * v + 0.10 * warp + 0.22))
    # blocky fracturing / cracks
    c1 = np.abs(fnoise(n, 1.5, 205)); crack = np.clip(1 - c1 / 0.055, 0, 1) ** 2
    c2 = np.abs(fnoise(n, 1.3, 206)); crack2 = np.clip(1 - c2 / 0.045, 0, 1) ** 2
    # vertical joints
    jj = np.abs(fnoise(n, 1.7, 207, m=n) + 0.25 * np.sin(2 * math.pi * (7 * u + 0.3 * warp)))
    joint = np.clip(1 - jj / 0.07, 0, 1) ** 2
    med = fnoise(n, 1.3, 203); fine = fnoise(n, 0.55, 204); large = fnoise(n, 2.5, 208)
    # rock colour
    dark = col3(64, 57, 46); mid = col3(118, 106, 87); light = col3(166, 150, 122)
    t = np.clip(0.48 + 0.30 * large + 0.24 * med + 0.12 * (band - 0.5), 0, 1)
    rock = dark[None, None, :] * (1 - t[..., None]) + light[None, None, :] * t[..., None]
    rock = rock * 0.55 + mid[None, None, :] * 0.45
    rock = rock * (0.84 + 0.26 * band[..., None]) * (0.93 + 0.12 * sub[..., None])
    crack_dark = np.clip(crack + 0.7 * crack2 + 0.6 * joint, 0, 1)
    rock = rock * (1.0 - 0.62 * crack_dark[..., None])
    # moss / lichen patches (large soft) + fine algae in cracks
    m1 = fnoise(n, 2.0, 211); m2 = fnoise(n, 1.1, 212)
    moss = sm(0.15, 0.95, m1 + 0.35 * m2) * (0.55 + 0.45 * sm(-0.2, 0.8, fnoise(n, 1.5, 213)))
    moss = np.clip(moss * 0.82, 0, 1)
    moss_col = lerp(col3(52, 68, 42), col3(96, 110, 68), np.clip(0.5 + 0.4 * fine + 0.2 * m2, 0, 1))
    col = rock * (1 - moss[..., None] * 0.90) + moss_col * (moss[..., None] * 0.90)
    # pale weathering streaks
    streak = np.clip(fnoise(n, 1.5, 214), 0, 1) * 0.10
    col = col * (1 - streak[..., None]) + col3(186, 174, 150)[None, None, :] * streak[..., None]
    save("cliff_base", np.clip(col, 0, 1), "jpg", 88)
    h = 1.0 * band + 0.45 * sub + 0.55 * med + 0.32 * fine - 1.5 * crack_dark + 0.35 * moss
    write_normal("cliff", h, 3.0)


def make_inscr():
    n = 512
    g1 = fnoise(n, 2.0, 401); g2 = fnoise(n, 1.0, 402); g3 = fnoise(n, 0.2, 403); g4 = fnoise(n, 0.55, 404)
    base = col3(118, 110, 93)
    col = base[None, None, :] * (1 + 0.14 * g1 + 0.11 * g2 + 0.05 * g4)[..., None]
    # chisel pits: small dark pocks
    pit = np.clip(1 - np.abs(g3) / 0.55, 0, 1) ** 2
    col = col * (1 - 0.30 * pit[..., None]) + col3(70, 64, 52)[None, None, :] * (0.30 * pit[..., None])
    # weathering streaks
    st = np.clip(fnoise(n, 1.9, 405) * 0.7 + 0.1, 0, 1)[..., None] * 0.16
    col = col * (1 - st) + col3(84, 77, 62)[None, None, :] * st
    save("inscr_base", np.clip(col, 0, 1), "jpg", 90)
    h = 0.5 * g3 + 0.3 * g4 - 0.5 * pit
    write_normal("inscr", h, 1.4)


def make_redwall():
    n = 512
    g1 = fnoise(n, 2.1, 501); g2 = fnoise(n, 1.0, 502); g3 = fnoise(n, 0.35, 503)
    base = col3(150, 52, 38)
    col = base[None, None, :] * (1 + 0.09 * g1 + 0.07 * g2 + 0.03 * g3)[..., None]
    # rain streaks (vertical) & powder patches
    col = col * (0.90 + 0.16 * np.clip(fnoise(n, 1.8, 504, m=n), 0, 1)[..., None])
    patch = np.clip(fnoise(n, 2.2, 505) * 0.8 - 0.25, 0, 1)[..., None] * 0.22
    col = col * (1 - patch) + col3(170, 88, 62)[None, None, :] * patch
    save("redwall_base", np.clip(col, 0, 1), "jpg", 90)
    write_normal("redwall", 0.5 * g3 + 0.5 * g2, 1.3)


def make_roof():
    n = 512
    for nm, base, hi, lo in (("roofgold", col3(174, 131, 50), col3(215, 173, 86), col3(108, 79, 28)),
                             ("roofgrey", col3(88, 92, 85), col3(120, 124, 115), col3(52, 55, 50))):
        g1 = fnoise(n, 2.0, 601); g2 = fnoise(n, 1.0, 602); g3 = fnoise(n, 0.3, 603)
        t = np.clip(0.5 + 0.5 * g1 + 0.3 * g2, 0, 1)
        col = lo[None, None, :] * (1 - t[..., None]) + hi[None, None, :] * t[..., None]
        col = col * 0.55 + base[None, None, :] * 0.45
        col = col * (1 + 0.10 * g3[..., None])
        # glaze sheen streaks
        st = np.clip(fnoise(n, 1.4, 604), 0, 1)[..., None] * 0.22
        col = col * (1 - st) + hi[None, None, :] * st
        save(nm + "_base", np.clip(col, 0, 1), "jpg", 90)
        write_normal(nm, 0.45 * g3 + 0.35 * g2, 1.0)


def make_metal():
    n = 256
    g1 = fnoise(n, 1.8, 701); g2 = fnoise(n, 0.8, 702); g3 = fnoise(n, 0.3, 703)
    base = col3(44, 66, 52)
    col = base[None, None, :] * (1 + 0.16 * g1 + 0.10 * g2)[..., None]
    chip = np.clip((fnoise(n, 1.5, 704) - 0.75) * 4.0, 0, 1)[..., None]
    col = col * (1 - chip) + col3(120, 88, 56)[None, None, :] * chip
    scratch = np.clip(1 - np.abs(fnoise(n, 1.0, 705)) / 0.04, 0, 1)[..., None] * 0.3
    col = col * (1 - scratch) + col3(92, 106, 94)[None, None, :] * scratch
    save("metal_base", np.clip(col, 0, 1), "jpg", 90)
    write_normal("metal", 0.5 * g3 + 0.35 * g2, 1.0)


def make_bark():
    n = 512
    u = np.linspace(0, 1, n, endpoint=False)[None, :]
    v = np.linspace(0, 1, n, endpoint=False)[:, None]
    w1 = fnoise(n, 2.0, 801); w2 = fnoise(n, 1.2, 802)
    ridge = 0.5 + 0.5 * np.sin(2 * math.pi * (7.0 * u + 0.30 * w1 + 0.07 * np.sin(2 * math.pi * v)))
    ridge2 = 0.5 + 0.5 * np.sin(2 * math.pi * (17.0 * u + 0.22 * w2))
    fine = fnoise(n, 0.7, 803); med = fnoise(n, 1.4, 804)
    h = 0.9 * ridge + 0.35 * ridge2 + 0.3 * fine + 0.25 * med
    # stretch vertically to 512x1024 (bark furrows run along the trunk)
    himg = Image.fromarray(np.uint8(np.clip(h / 2.6, 0, 1) * 255))
    himg = himg.resize((512, 1024), Image.BICUBIC)
    h = np.asarray(himg, dtype=np.float32) / 255.0
    himg2 = Image.fromarray(np.uint8(np.clip((fine + 1) / 4 + 0.5, 0, 1) * 255)).resize((512, 1024), Image.BICUBIC)
    f2 = np.asarray(himg2, dtype=np.float32) / 255.0
    dark = col3(44, 33, 24); mid = col3(78, 58, 39); light = col3(128, 97, 63)
    t = np.clip(0.2 + 0.8 * h, 0, 1)
    col = dark[None, None, :] * (1 - t[..., None]) + light[None, None, :] * t[..., None]
    col = col * 0.55 + mid[None, None, :] * 0.45
    col = col * (0.82 + 0.32 * f2[..., None])
    # grey lichen
    li = np.clip((fnoise(512, 1.9, 805, m=1024) - 0.55) * 3.0, 0, 1)[..., None]
    col = col * (1 - 0.45 * li) + col3(118, 122, 104)[None, None, :] * (0.45 * li)
    save("bark_base", np.clip(col, 0, 1), "jpg", 88)
    nrm = height_to_normal(h, 2.2)
    save("bark_normal", nrm, "jpg", 90)


def make_needles():
    """Dense pine bough spray with alpha (alpha-tested cards). 512x512 RGBA."""
    S = 1024
    im = Image.new("RGBA", (S, S), (30, 56, 34, 0))
    dr = ImageDraw.Draw(im)
    rng = np.random.default_rng(901)

    def twig(pts, w0, w1, col):
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]; x1, y1 = pts[i + 1]
            ww = w0 + (w1 - w0) * i / max(1, len(pts) - 2)
            dr.line([(x0, y0), (x1, y1)], fill=col + (255,), width=max(2, int(ww)))

    spine = [(S // 2 + int(18 * math.sin(i * 0.7)), int(S - 24 - i * (S - 100) / 8)) for i in range(9)]
    twig(spine, 16, 5, (72, 52, 32))

    greens = [(20, 48, 28), (30, 62, 36), (42, 82, 44), (58, 100, 52), (80, 122, 62), (104, 145, 78), (124, 160, 92)]
    # needles along the main spine
    for k in range(34):
        t = 0.03 + 0.95 * k / 33.0
        i = min(7, int(t * 8)); f = t * 8 - i
        x = spine[i][0] + (spine[i + 1][0] - spine[i][0]) * f
        y = spine[i][1] + (spine[i + 1][1] - spine[i][1]) * f
        for side in (-1, 1):
            for q in range(3):
                ang = math.radians(-90 + side * rng.uniform(34, 82) + rng.uniform(-7, 7))
                ln = rng.uniform(60, 145) * (1.0 - 0.32 * t)
                ex = x + math.cos(ang) * ln; ey = y + math.sin(ang) * ln
                c = greens[int(rng.integers(0, len(greens)))]
                dr.line([(x, y), (ex, ey)], fill=c + (255,), width=int(rng.integers(3, 6)))
    # side branchlets
    for b in range(9):
        t = 0.14 + 0.8 * b / 8.0
        i = min(7, int(t * 8)); f = t * 8 - i
        bx = spine[i][0] + (spine[i + 1][0] - spine[i][0]) * f
        by = spine[i][1] + (spine[i + 1][1] - spine[i][1]) * f
        side = -1 if b % 2 == 0 else 1
        ln = rng.uniform(150, 250) * (1.0 - 0.42 * t)
        ang = math.radians(-90 + side * rng.uniform(42, 68))
        pts = []; px, py = bx, by
        for j in range(5):
            px += math.cos(ang) * ln / 4 + rng.uniform(-4, 4)
            py += math.sin(ang) * ln / 4.2
            pts.append((px, py))
        twig([(bx, by)] + pts, 7, 3, (70, 52, 32))
        for j in range(1, 5):
            ax, ay = pts[j]
            for s2 in (-1, 1):
                for q in range(3):
                    a2 = ang + s2 * rng.uniform(0.5, 1.15)
                    ll = rng.uniform(55, 120)
                    ex = ax + math.cos(a2) * ll; ey = ay + math.sin(a2) * ll
                    c = greens[int(rng.integers(0, len(greens)))]
                    dr.line([(ax, ay), (ex, ey)], fill=c + (255,), width=int(rng.integers(3, 6)))

    im2 = im.resize((512, 512), Image.LANCZOS)
    arr = np.asarray(im2).astype(np.float32) / 255.0
    arr[..., 3] = np.clip(arr[..., 3] ** 0.65 * 1.25, 0, 1)
    # for fully transparent pixels, set RGB to a dark needle green so mip filtering does not darken edges
    arr[..., 0] = np.where(arr[..., 3] < 0.02, 0.10, arr[..., 0])
    arr[..., 1] = np.where(arr[..., 3] < 0.02, 0.22, arr[..., 1])
    arr[..., 2] = np.where(arr[..., 3] < 0.02, 0.12, arr[..., 2])
    save("needle_spray", arr, "png")
    arr2 = arr.copy()
    arr2[..., 0] = np.clip(arr2[..., 0] * 1.18 + 0.02, 0, 1)
    arr2[..., 1] = np.clip(arr2[..., 1] * 1.16 + 0.02, 0, 1)
    arr2[..., 2] = np.clip(arr2[..., 2] * 1.06, 0, 1)
    save("needle_spray_l", arr2, "png")


def make_mist():
    w, h = 1024, 256
    n = fnoise(w, 2.3, 1001, m=h)
    n2 = fnoise(w, 1.3, 1002, m=h)
    xx = np.linspace(-1, 1, w)[None, :]; yy = np.linspace(0, 1, h)[:, None]
    env = np.exp(-(yy - 0.55) ** 2 / 0.10) * np.clip(1 - (xx ** 2) * 0.85, 0, 1) ** 1.5
    a = np.clip((0.55 + 0.28 * n + 0.12 * n2) * env * 1.6, 0, 1)
    col = np.ones((h, w, 3), dtype=np.float32) * np.array([0.88, 0.92, 0.95], dtype=np.float32)
    # brighter topside
    col = col * (0.9 + 0.12 * (1 - yy))[..., None]
    arr = np.concatenate([col, a[..., None]], axis=-1)
    save("mist", arr, "png")


def contact():
    names = ["granite_base", "granite_dark_base", "granite_warm_base", "cliff_base", "inscr_base",
             "redwall_base", "roofgold_base", "roofgrey_base", "metal_base", "bark_base"]
    W = 320
    sheet = Image.new("RGB", (W * 5, W * 2 + 4), (24, 24, 28))
    for i, nm in enumerate(names):
        im = Image.open(os.path.join(OUT, nm + ".jpg")).convert("RGB").resize((W, W))
        sheet.paste(im, ((i % 5) * W, (i // 5) * W))
    sheet.save(os.path.join(OUT, "contact.jpg"), quality=88)
    nd = Image.new("RGB", (W * 4, W), (24, 24, 28))
    for i, nm in enumerate(["granite_normal", "cliff_normal", "inscr_normal", "bark_normal"]):
        im = Image.open(os.path.join(OUT, nm + ".jpg")).convert("RGB").resize((W, W))
        nd.paste(im, (i * W, 0))
    nd.save(os.path.join(OUT, "contact_normal.jpg"), quality=88)
    # needles over dark bg for viewing
    bg = Image.new("RGB", (512, 512), (184, 199, 210))
    n = Image.open(os.path.join(OUT, "needle_spray.png")).convert("RGBA")
    bg.paste(n, (0, 0), n)
    bg.save(os.path.join(OUT, "contact_needles.jpg"), quality=90)



def make_autumn_spray():
    src = Image.open(os.path.join(OUT, "needle_spray.png")).convert("RGBA")
    a = np.asarray(src).astype(np.float32) / 255.0
    r = np.clip(a[..., 0] * 2.6 + 0.16, 0, 1)
    g = np.clip(a[..., 1] * 1.55 + 0.04, 0, 1)
    b = np.clip(a[..., 2] * 0.6, 0, 1)
    out = np.stack([r, g, b, a[..., 3]], axis=-1)
    save("autumn_spray", out, "png")

if __name__ == "__main__":
    make_granite(); print("granite")
    make_cliff(); print("cliff")
    make_inscr(); print("inscr")
    make_redwall(); print("redwall")
    make_roof(); print("roof")
    make_metal(); print("metal")
    make_bark(); print("bark")
    make_needles(); print("needles")
    make_autumn_spray(); print("autumn")
    make_mist(); print("mist")
    contact()
    print("textures done", len(os.listdir(OUT)))
