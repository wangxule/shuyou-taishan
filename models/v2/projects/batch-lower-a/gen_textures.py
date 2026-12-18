# -*- coding: utf-8 -*-
"""batch-lower-a R2 textures: plaques / steles / 落款 for 岱宗坊, 关帝庙, 万仙楼 + yellow tile PBR."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, os, math

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
FONT_KAI = r"C:\Windows\Fonts\STKAITI.TTF"
FONT_LI = r"C:\Windows\Fonts\STLITI.TTF"
FONT_SONG = r"C:\Windows\Fonts\STSONG.TTF"
GOLD = (224, 180, 72); GOLD_HI = (247, 214, 120); RED_TXT = (150, 30, 22)
STONE = (196, 188, 168); WHITE_PANEL = (214, 206, 184)

def fit_font(text, w, h, path, max_size=400):
    s = max_size
    while s > 10:
        f = ImageFont.truetype(path, s); b = f.getbbox(text)
        if b[2]-b[0] <= w and b[3]-b[1] <= h: return f, b
        s -= 2
    return ImageFont.truetype(path, 12), (0,0,0,0)

def normal_from_ink(rgb_path, out_path, strength=3.2, blur=1.6):
    a = np.asarray(Image.open(rgb_path).convert("RGB")).astype(np.float32)/255.0
    med = np.median(a.reshape(-1,3), axis=0)
    ink = np.clip(np.sqrt(((a-med)**2).sum(axis=2))*2.4, 0, 1)
    hh = np.asarray(Image.fromarray((ink*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)/255.0
    gx = np.zeros_like(hh); gy = np.zeros_like(hh)
    gx[:,1:-1] = (hh[:,2:]-hh[:,:-2])*0.5; gy[1:-1,:] = (hh[2:,:]-hh[:-2,:])*0.5
    nx = -gx*strength*6.0; ny = gy*strength*6.0; nz = np.ones_like(hh)
    ln = np.sqrt(nx*nx+ny*ny+nz*nz)
    n = np.stack([nx/ln, ny/ln, nz/ln], axis=2)*0.5+0.5
    Image.fromarray((np.clip(n,0,1)*255).astype(np.uint8)).save(out_path)

def plaque(name, text, W, H, bg, fg, border, margin=0.10, spacing=0, font=FONT_KAI, rtl=True):
    screen = "".join(reversed(text)) if rtl else text
    sc = 2
    im = Image.new("RGB", (W*sc, H*sc), bg); d = ImageDraw.Draw(im)
    for t, col, wd in [(0, border, 5), (8, (min(255,bg[0]+18), min(255,bg[1]+18), min(255,bg[2]+18)), 2),
                       (15, (max(0,bg[0]-18), max(0,bg[1]-18), max(0,bg[2]-18)), 4), (21, border, 2)]:
        d.rectangle([t*sc, t*sc, W*sc-t*sc-1, H*sc-t*sc-1], outline=col, width=wd*sc)
    target_w = W*sc*(1-2*margin); target_h = H*sc*(1-2*margin)
    f, box = fit_font(screen, target_w, target_h, font)
    chars = list(screen); widths = [f.getbbox(c)[2]-f.getbbox(c)[0] for c in chars]
    total = sum(widths) + spacing*sc*(len(chars)-1)
    x = (W*sc-total)/2
    for c, cw in zip(chars, widths):
        bb = f.getbbox(c)
        d.text((x-bb[0], (H*sc-(bb[3]-bb[1]))/2-bb[1]), c, font=f, fill=fg)
        x += cw + spacing*sc
    im = im.resize((W,H), Image.LANCZOS); im.save(os.path.join(OUT, name+".png"))
    normal_from_ink(os.path.join(OUT, name+".png"), os.path.join(OUT, name+"_n.png"))
    print("wrote", name, screen)

def vertical(name, text, W, H, bg, fg, border=None, font=FONT_KAI, scale=0.82):
    sc = 2
    im = Image.new("RGB", (W*sc, H*sc), bg); d = ImageDraw.Draw(im)
    if border: d.rectangle([4*sc,4*sc,W*sc-5*sc,H*sc-5*sc], outline=border, width=3*sc)
    n = len(text); cell = (H*sc)/(n+0.7)
    f = ImageFont.truetype(font, int(cell*scale))
    for i, c in enumerate(text):
        bb = f.getbbox(c); cw = bb[2]-bb[0]; ch = bb[3]-bb[1]
        d.text(((W*sc-cw)/2-bb[0], (i+0.35)*cell+(cell-ch)/2-bb[1]), c, font=f, fill=fg)
    im.resize((W,H), Image.LANCZOS).save(os.path.join(OUT, name+".png"))
    normal_from_ink(os.path.join(OUT, name+".png"), os.path.join(OUT, name+"_n.png"))
    print("wrote", name)

# ---- 岱宗坊 ---------------------------------------------------------------
plaque("plaque_daizongfang", "岱宗坊", 760, 300, STONE, (86, 40, 20), (110, 96, 74), margin=0.10, spacing=40, font=FONT_LI)
vertical("inscription_dzf_luokuan", "雍正八年歲次庚戊季春谷旦奉敕敬建", 120, 1500, (170, 162, 142), (70, 40, 24), border=None, font=FONT_KAI, scale=0.78)
vertical("stele_dzf_chongxiu_fang", "重修岱宗坊記", 420, 900, STONE, RED_TXT, border=(150,142,122))
vertical("stele_dzf_chongxiu_taishan", "重修泰山記", 420, 900, STONE, RED_TXT, border=(150,142,122))

# ---- 关帝庙 ---------------------------------------------------------------
plaque("plaque_guandimiao", "關帝廟", 620, 280, (22, 44, 36), GOLD_HI, GOLD, margin=0.12, spacing=26)
plaque("plaque_shenweijuzhen", "神威巨鎮", 1000, 420, (44, 52, 50), (226, 216, 192), (120, 128, 120), margin=0.09, spacing=24)
vertical("stele_hanbai_diyi", "漢柏第一", 420, 900, STONE, RED_TXT, border=(150,142,122))
plaque("plaque_shanxihuiguan", "山西會館", 620, 280, (22, 44, 36), GOLD_HI, GOLD, margin=0.12, spacing=22)

# ---- 万仙楼 ---------------------------------------------------------------
plaque("plaque_wanxianlou", "萬仙樓", 760, 300, (22, 42, 74), GOLD_HI, GOLD, margin=0.11, spacing=30)
plaque("plaque_xieenchu", "謝恩處", 760, 300, (22, 42, 74), GOLD_HI, GOLD, margin=0.11, spacing=30)
plaque("plaque_jinghuiqunzhen", "景會群真", 760, 300, (22, 42, 74), GOLD_HI, GOLD, margin=0.11, spacing=20)
plaque("plaque_yinzhen", "隱真洞", 520, 260, STONE, RED_TXT, (120,108,88), margin=0.14, spacing=12)

# ---- yellow glazed tile PBR ------------------------------------------------
def fftnoise(n, beta=2.0, seed=0, aniso=1.0):
    rng = np.random.default_rng(seed); f = np.fft.fftfreq(n)
    fx, fy = np.meshgrid(f, f); ff = np.sqrt((fx*aniso)**2 + fy**2); ff[0,0] = 1.0
    amp = 1.0/(ff**beta); amp[0,0] = 0.0
    out = np.fft.ifft2(amp*np.exp(1j*rng.uniform(0, 2*np.pi, (n,n)))).real
    return np.clip(0.5 + 0.5*out/(3*(out.std()+1e-9)), 0, 1)

def yellow_tile():
    N = 256
    lo = fftnoise(N, 2.4, 7); mi = fftnoise(N, 1.7, 17); hi = fftnoise(N, 0.9, 27)
    base = np.array([196, 150, 54], np.float32)/255.0
    v = 1.0 + 0.16*(lo-0.5) + 0.10*(mi-0.5) + 0.05*(hi-0.5)
    alb = np.clip(base[None,None,:]*v[:,:,None], 0, 1)
    Image.fromarray((alb*255).astype(np.uint8)).save(os.path.join(OUT, "surf_tile_yellow.png"))
    h = 0.5*lo + 0.35*mi + 0.15*hi
    gx = (np.roll(h,-1,1)-np.roll(h,1,1))*0.5; gy = (np.roll(h,-1,0)-np.roll(h,1,0))*0.5
    nx = -gx*10; ny = gy*10; nz = np.ones_like(h); ln = np.sqrt(nx*nx+ny*ny+nz*nz)
    n = np.stack([nx/ln, ny/ln, nz/ln], axis=2)*0.5+0.5
    Image.fromarray((n*255).astype(np.uint8)).save(os.path.join(OUT, "surf_tile_yellow_n.png"))
    r = np.clip(0.30 + (lo-0.5)*0.14 + (mi-0.5)*0.08, 0.05, 0.9)
    Image.fromarray((r*255).astype(np.uint8)).save(os.path.join(OUT, "surf_tile_yellow_r.png"))
    print("wrote surf_tile_yellow x3")

yellow_tile()
print("batch-lower-a textures done")

