from PIL import Image
import numpy as np, os, json
from numpy.lib.stride_tricks import sliding_window_view

def ssim(a,b,win=8):
    a=a.astype(np.float64); b=b.astype(np.float64)
    wa=sliding_window_view(a,(win,win))[::4,::4]; wb=sliding_window_view(b,(win,win))[::4,::4]
    mu_a=wa.mean(axis=(-2,-1)); mu_b=wb.mean(axis=(-2,-1)); va=wa.var(axis=(-2,-1)); vb=wb.var(axis=(-2,-1))
    cov=((wa-mu_a[...,None,None])*(wb-mu_b[...,None,None])).mean(axis=(-2,-1))
    c1=(0.01*255)**2; c2=(0.03*255)**2
    return float((((2*mu_a*mu_b+c1)*(2*cov+c2))/((mu_a**2+mu_b**2+c1)*(va+vb+c2))).mean())

def one(a,b):
    da=np.abs(a-b); mse=float((da.astype(np.float64)**2).mean())
    return {'mae':round(float(da.mean()),3),'rmse':round(mse**0.5,3),'psnr':round(10*np.log10(255**2/max(mse,1e-9)),2),'ssim':round(ssim(a.mean(axis=2),b.mean(axis=2)),4),'pct_gt16':round(float((da.max(axis=2)>16).mean()*100),2),'pct_gt32':round(float((da.max(axis=2)>32).mean()*100),2)}

def fg_iou(a,b):
    out={}
    for name,aa,bb in [('before_vs_after',a,b)]:
        sky=aa[3,3].astype(np.int16)
        ma=np.abs(aa-sky).max(axis=2)>24; mb=np.abs(bb-sky).max(axis=2)>24
        inter=(ma&mb).sum(); uni=(ma|mb).sum(); out[name]=round(float(inter/max(uni,1)),4)
    return out

d='evidence/pano-hlod-batch/ab'
names=sorted(os.path.splitext(f)[0] for f in os.listdir(os.path.join(d,'after')) if f.endswith('.png'))
out={'views':{},'noiseFloor':{},'notes':{'ssim':'grayscale SSIM, uniform 8x8 window, subsampled 1/4; 255 full-scale','noiseFloor':'before vs before-repeat (same original 252,554-tri lod0, re-served via request interception after install); before was captured pre-install on the original lod0 (loadedTriangles 270,990 incl. lod1 18,436); after = v2 lod0 196,340 + lod1 18,436 = loadedTriangles 214,776. noise floor is 0 (pixel-identical), so the A/B deltas are real geometry deltas.'}}
for n in names:
    b=np.asarray(Image.open(os.path.join(d,'before',n+'.png')).convert('RGB')).astype(np.int16)
    a=np.asarray(Image.open(os.path.join(d,'after',n+'.png')).convert('RGB')).astype(np.int16)
    br=np.asarray(Image.open(os.path.join(d,'before-repeat',n+'.png')).convert('RGB')).astype(np.int16)
    out['noiseFloor'][n]=one(b,br)
    out['views'][n]=one(b,a); out['views'][n].update(fg_iou(b,a))
out['summary']={
  'minSsim': min(v['ssim'] for v in out['views'].values()),
  'minForegroundIoU': min(v['before_vs_after'] for v in out['views'].values()),
  'maxNoiseFloorSsimDelta': max(1-v['ssim'] for v in out['noiseFloor'].values()),
  'allNoiseFloorPixelIdentical': all(v['mae']==0 for v in out['noiseFloor'].values()),
  'viewsPassSsimGe085': all(v['ssim']>=0.85 for v in out['views'].values()),
  'viewsPassIoUGe099': all(v['before_vs_after']>=0.99 for v in out['views'].values()),
  'pass': all(v['ssim']>=0.85 for v in out['views'].values()) and all(v['before_vs_after']>=0.99 for v in out['views'].values()) and all(v['mae']==0 for v in out['noiseFloor'].values())
}
json.dump(out,open(os.path.join(d,'metrics.json'),'w'),indent=2)
print(json.dumps(out,indent=1))