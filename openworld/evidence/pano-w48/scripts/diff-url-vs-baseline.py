from PIL import Image
import numpy as np
for s in ['1892.6','3153.4','3656.7','9168.2']:
    try:
        a=Image.open(f'evidence/pano-w46/shots/pilot4-baseline-{s}.png').convert('RGB'); b=Image.open(f'.tmp/pano-w48/shots/w48url-{s}.png').convert('RGB')
        A=np.asarray(a).astype(np.int16); B=np.asarray(b).astype(np.int16)
        ra=A[115:610,335:1275]; rb=B[115:610,335:1275]; d=np.abs(ra-rb).max(axis=2)
        print(s, 'baseline vs ?merged=1: meanAbs', round(float(np.abs(ra-rb).mean()),2), 'pct>8', round(float((d>8).mean()*100),2), 'pct>24', round(float((d>24).mean()*100),2))
    except Exception as e: print('ERR',s,e)