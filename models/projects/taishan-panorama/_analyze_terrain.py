import json, numpy as np, pathlib
root = pathlib.Path(r'D:/project/opensource/shuyou-taishan')
hm = np.fromfile(root/'data/terrain/heightmap.bin', dtype='<u2').reshape(512,512).astype(np.float64)
t = json.loads((root/'data/terrain.json').read_text(encoding='utf-8'))
print('min max mean', hm.min(), hm.max(), hm.mean())
print('boundary N mean/min/max', hm[0].mean(), hm[0].min(), hm[0].max())
print('boundary S', hm[-1].mean(), hm[-1].min(), hm[-1].max())
print('boundary W', hm[:,0].mean(), hm[:,0].min(), hm[:,0].max())
print('boundary E', hm[:,-1].mean(), hm[:,-1].min(), hm[:,-1].max())
print('corner elevs', hm[0,0], hm[0,-1], hm[-1,0], hm[-1,-1])
print('percentiles', np.percentile(hm,[1,5,25,50,75,95,99]))
# summit location highest
i = np.unravel_index(hm.argmax(), hm.shape); print('argmax', i, hm[i])
# highest in bands
for r in range(0,512,64): print(r, round(hm[r:r+64].mean(),1), round(hm[r:r+64].max(),1))
print('t keys', list(t.keys()))
print('highestDemPoint', t.get('highestDemPoint'))
print('summitCheck', t.get('summitCheck'))
# route points extents
rp = json.loads((root/'data/route-profile.json').read_text(encoding='utf-8'))
b = t['bbox']
for p in rp['points']:
    x = (p['lon']-(b['lonMin']+b['lonMax'])/2)/(b['lonMax']-b['lonMin'])*28.0
    y = (p['lat']-(b['latMin']+b['latMax'])/2)/(b['latMax']-b['latMin'])*27.878
    print(p['order'], p['id'], round(x,3), round(-y,3), p['demElevation'])
