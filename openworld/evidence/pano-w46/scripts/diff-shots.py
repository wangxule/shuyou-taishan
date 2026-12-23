from PIL import Image, ImageChops
import numpy as np
a=Image.open(r'.tmp/pano-w46/shots/ab-baseline-1892.6.png').convert('RGB')
b=Image.open(r'.tmp/pano-w46/shots/ab-merged-1892.6.png').convert('RGB')
A=np.asarray(a).astype(np.int16); B=np.asarray(b).astype(np.int16)
# scene region excluding HUD: x 335..1275, y 115..610
ra=A[115:610,335:1275]; rb=B[115:610,335:1275]
d=np.abs(ra-rb).max(axis=2)
print('scene region px', d.size, 'meanAbs', round(float(np.abs(ra-rb).mean()),2), 'pct>8', round(float((d>8).mean()*100),2), 'pct>24', round(float((d>24).mean()*100),2))
print('whole meanAbs', round(float(np.abs(A-B).mean()),2))
# save amplified diff image (scene region) for eyes
dd=(np.clip(d*6,0,255)).astype(np.uint8); Image.fromarray(dd).save(r'.tmp/pano-w46/shots/ab-diff-scene.png')