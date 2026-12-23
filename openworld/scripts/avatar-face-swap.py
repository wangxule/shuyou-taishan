from PIL import Image, ImageFilter
import numpy as np

ROOT = r'D:/project/opensource/shuyou-taishan/openworld'
head = Image.open(ROOT + '/.tmp/avatar-tex/tex3.webp').convert('RGB')
photo = Image.open(ROOT + '/.tmp/avatar-face-ref.jpg').convert('RGB')

# Eye-aligned transform: photo eyes (mid 650,751; sep 200) -> texture eyes (mid 1016,571; sep 320)
# Vertical scale stretches the child face to the adult jaw/beard footprint (chin lands ~texture y 1060).
sx, sy = 1.55, 1.75
inv = (1.0/sx, 0.0, 650.0 - 1016.0/sx, 0.0, 1.0/sy, 751.0 - 571.0/sy)
mapped = photo.transform(head.size, Image.AFFINE, inv, resample=Image.BICUBIC)

W,H = head.size
yy, xx = np.mgrid[0:H, 0:W]
cx, cy, rx, ry = 1016.0, 622.0, 366.0, 432.0
d = ((xx-cx)/rx)**2 + ((yy-cy)/ry)**2
mask = np.clip((1.0 - d) * 5.0, 0.0, 1.0).astype(np.float32)
mask = Image.fromarray((mask*255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(22))
m = np.asarray(mask).astype(np.float32)/255.0

old = np.asarray(head).astype(np.float32)
newp = np.asarray(mapped).astype(np.float32)
oldm = np.median(old[420:620, 800:1230].reshape(-1,3), axis=0)
newm = np.median(newp[420:620, 800:1230].reshape(-1,3), axis=0)
gain = np.clip(oldm / np.maximum(newm, 1.0), 0.82, 1.12)
print('tone old', oldm.round(1), 'new', newm.round(1), 'gain', gain.round(2))
newp = np.clip(newp * gain[None,None,:], 0, 255)

out = old * (1.0 - m[...,None]) + newp * m[...,None]
# Remove the leftover old grey beard outside the child-face ellipse: detect pale/desaturated
# pixels in the jaw band and fill them with the child's cheek skin tone (feathered).
o0 = np.asarray(out).astype(np.float32)
S0 = np.asarray(Image.fromarray(o0.clip(0,255).astype(np.uint8)).convert('HSV')).astype(np.float32)[...,1] / 255.0
V0 = np.asarray(Image.fromarray(o0.clip(0,255).astype(np.uint8)).convert('HSV')).astype(np.float32)[...,2] / 255.0
beard = ((S0 < 0.46) & (V0 > 0.28) & (xx > 520) & (xx < 1510) & (yy > 500) & (yy < 1230) & (d > 1.0)).astype(np.float32)
if beard.any():
    bm = Image.fromarray((beard*255).astype(np.uint8),'L').filter(ImageFilter.GaussianBlur(10))
    bm = np.asarray(bm).astype(np.float32) / 255.0
    cheek = np.median(o0[640:760, 880:960].reshape(-1,3), axis=0)
    print('beard px', int(beard.sum()), 'cheek', cheek.round(0))
    # slight vertical shading so the filled jaw blends
    shade = 0.92 + 0.10 * np.clip((yy - 700) / 400.0, 0, 1)
    fill = cheek[None,None,:] * shade[...,None]
    o0 = o0 * (1 - bm[...,None]) + fill * bm[...,None]
    out = Image.fromarray(o0.clip(0,255).astype(np.uint8),'RGB')

# Recolour the old green eyeball iris to dark brown (child photo eyes are dark brown).
o = np.asarray(out).astype(np.float32)
iO, jO = np.mgrid[0:H, 0:W]
iris_d = np.sqrt((jO-552.0)**2 + (iO-1917.0)**2)
iris_m = np.clip((60.0 - iris_d)/18.0, 0.0, 1.0).astype(np.float32)
lum = o.mean(axis=2, keepdims=True)
brown = lum * np.array([1.35, 0.96, 0.66], dtype=np.float32)
brown = np.clip(brown * 0.82, 0, 255)
o = o * (1-iris_m[...,None]) + brown * iris_m[...,None]
out = Image.fromarray(o.clip(0,255).astype(np.uint8), 'RGB')

out.save(ROOT + '/.tmp/avatar-face-head-color.webp', 'WEBP', quality=94, method=6)
prev = Image.new('RGB', (1024, 512), 'black')
prev.paste(head.resize((512,512)), (0,0))
prev.paste(out.resize((512,512)), (512,0))
prev.save(ROOT + '/.tmp/avatar-face-head-preview.jpg', quality=88)
print('ok')
