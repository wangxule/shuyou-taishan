from PIL import Image
import numpy as np
ROOT = r'D:/project/opensource/shuyou-taishan/openworld'
im = Image.open(ROOT + '/.tmp/avatar-tex/tex1.webp').convert('RGB')
a = np.asarray(im).astype(np.float32)
hsv = np.asarray(im.convert('HSV')).astype(np.float32)
H = hsv[...,0] * (360.0/255.0)  # hue in degrees
S = hsv[...,1] / 255.0
V = hsv[...,2] / 255.0
lum = a.mean(axis=2, keepdims=True)
out = a.copy()
YY, XX = np.mgrid[0:a.shape[0], 0:a.shape[1]]

# green fabric: shirt/sleeves/pants -> deep indigo (道袍内衬/袖)
gm = (H > 70) & (H < 120) & (S > 0.2) & (V < 0.50)
if gm.any():
    mean_l = lum[gm].mean()
    tint = np.array([0.20, 0.34, 0.46], dtype=np.float32)
    newc = np.clip(lum[gm] / max(mean_l,1) * tint[None,:] * 255.0 * 0.78, 0, 255)
    out[gm] = newc
# beige vest / pockets -> 月白 (same as robe base) so any poke-through blends
bm = (H > 17) & (H < 34) & (S > 0.20) & (S < 0.56) & (V > 0.36) & (V < 0.95) & (YY < 1500)
if bm.any():
    mean_l = lum[bm].mean()
    tint = np.array([0.84, 0.89, 0.86], dtype=np.float32)
    newc = np.clip(lum[bm] / max(mean_l,1) * tint[None,:] * 255.0, 0, 255)
    out[bm] = newc
sm = (YY > 1500) & (H > 12) & (H < 40) & (V < 0.46)
if sm.any():
    out[sm] = out[sm] * 0.55
print('green px', int(gm.sum()), 'beige px', int(bm.sum()), 'shoe px', int(sm.sum()))
o = Image.fromarray(out.clip(0,255).astype(np.uint8),'RGB')
o.save(ROOT + '/.tmp/avatar-body-classical.webp','WEBP',quality=93,method=6)
prev=Image.new('RGB',(1024,512)); prev.paste(im.resize((512,512)),(0,0)); prev.paste(o.resize((512,512)),(512,0)); prev.save(ROOT+'/.tmp/avatar-body-classical-preview.jpg',quality=86)
print('ok')
