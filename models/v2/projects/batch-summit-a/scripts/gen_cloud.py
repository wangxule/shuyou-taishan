import numpy as np, os
from PIL import Image, ImageFilter
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
W = H = 512
def fbm(w,h,seed,cells=(2,4,8,16,32),weights=(.4,.3,.18,.08,.04)):
    o=np.zeros((h,w),np.float32)
    for i,(c,wt) in enumerate(zip(cells,weights)):
        g=np.random.default_rng(seed+i*13).random((c,c)).astype(np.float32)
        im=Image.fromarray((g*255).astype(np.uint8)).resize((w,h),Image.BICUBIC)
        o+=(np.asarray(im).astype(np.float32)/255.)*wt
    return o/sum(weights)
a=fbm(W,H,991, (2,4,8,16,32)) * .65 + fbm(W,H,997,(3,6,12,24))*.35
a=(np.clip((a-.38)*3.2,0,1)**1.2)*.8
im=Image.fromarray((a*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
rgb=np.ones((H,W,3),np.float32)*np.array([.96,.965,.97],np.float32)
out=np.dstack([rgb,np.asarray(im).astype(np.float32)/255.])
Image.fromarray((out*255).astype(np.uint8),'RGBA').save(os.path.join(OUT,'cloud_sea.png'))
print('cloud_sea ok')
