import numpy as np
from PIL import Image, ImageFilter
import os, json
OUT='public/v4/corridor/textures'
os.makedirs(OUT, exist_ok=True)
rng=np.random.default_rng(20261219)
def noise(shape, sigma):
    n=rng.normal(0,1,shape).astype('float32')
    im=Image.fromarray(((n-n.min())/(n.max()-n.min())*255).astype('uint8'))
    im=im.filter(ImageFilter.GaussianBlur(sigma))
    return np.asarray(im).astype('float32')/255.0
def norm_from_height(h, strength=2.0):
    gy,gx=np.gradient(h)
    nx=-gx*strength; ny=gy*strength; nz=np.ones_like(h)
    l=np.sqrt(nx*nx+ny*ny+nz*nz)
    r=((nx/l)*0.5+0.5)*255; g=((ny/l)*0.5+0.5)*255; b=((nz/l)*0.5+0.5)*255
    return np.stack([r,g,b],-1).astype('uint8')
def save(arr,name):
    Image.fromarray(arr).save(os.path.join(OUT,name))
# ---------- stair / paving stone (worn grey granite, subtle mottling) ----------
N=512
base=noise((N,N),6)*0.5+noise((N,N),24)*0.3+noise((N,N),1.2)*0.2
base=(base-base.min())/(base.max()-base.min())
grain=(noise((N,N),0.8)-0.5)*0.10
col=np.zeros((N,N,3),dtype='float32')
tone=np.array([0.60,0.57,0.52],dtype='float32')
v=(0.80+0.30*base+grain)[...,None]*tone
col=np.clip(v,0,1)
# speckles & darker pits
pit=noise((N,N),0.6)>0.93
col[pit]*=0.72
albedo=(col*255).astype('uint8'); save(albedo,'stair_albedo.png')
h=base*0.85+grain*0.5
save(norm_from_height(h,2.4),'stair_normal.png')
rough=np.clip(0.78+0.22*base-0.15*(pit.astype('float32')),0,1)
save((rough*255).astype('uint8'),'stair_rough.png')
# ---------- balustrade stone (lighter warm grey) ----------
b2=noise((N,N),8)*0.55+noise((N,N),30)*0.30+noise((N,N),1.0)*0.15
b2=(b2-b2.min())/(b2.max()-b2.min())
tone2=np.array([0.70,0.67,0.60],dtype='float32')
v2=np.clip((0.82+0.24*b2)[...,None]*tone2,0,1)
save((v2*255).astype('uint8'),'rail_albedo.png')
save(norm_from_height(b2*0.8,1.8),'rail_normal.png')
save((np.clip(0.74+0.22*b2,0,1)*255).astype('uint8'),'rail_rough.png')
# ---------- paving slab atlas 2m x 2m (slabs 1.0 x 0.5, running bond) ----------
P=1024; yy,xx=np.mgrid[0:P,0:P]
u=xx/P*2.0; v=yy/P*2.0   # metres
row=np.floor(v/0.5).astype(int)
off=(row%2)*0.5
colu=np.floor((u+off)/1.0).astype(int)
jx=np.minimum(np.abs((u+off)%1.0), 1.0-np.abs((u+off)%1.0))
jy=np.minimum(np.abs(v%0.5), 0.5-np.abs(v%0.5))
joint=(jx<0.012)|(jy<0.012)
pn=noise((P,P),10)*0.5+noise((P,P),2.0)*0.25+noise((P,P),0.8)*0.25
pn=(pn-pn.min())/(pn.max()-pn.min())
sp=(np.sin(xx*1.0)+np.cos(yy*1.3))*0.02
pv=np.clip((0.78+0.24*pn+sp)[...,None]*np.array([0.60,0.58,0.53],dtype='float32'),0,1)
pv[joint]*=0.62
save((pv*255).astype('uint8'),'paving_albedo.png')
save(norm_from_height(pn*0.9-np.where(joint,0.3,0),2.0),'paving_normal.png')
save((np.clip(0.80+0.16*pn+np.where(joint,0.1,0),0,1)*255).astype('uint8'),'paving_rough.png')
print('textures written', os.listdir(OUT))