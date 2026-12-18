import json, math, struct
import numpy as np
ROOT = r'D:/project/opensource/shuyou-taishan'
prof = json.load(open(ROOT + '/data/route-profile.json', encoding='utf-8'))
pts = prof['points']
# fill missing altitudes
for p in pts:
    if p.get('altitude_m') in (None, ''): p['altitude_m'] = p.get('demElevation')
print('n', len(pts))
bb = prof['bbox']; W=512; H=512
hm = np.fromfile(ROOT + '/data/terrain/heightmap.bin', dtype='<u2').reshape(H, W).astype(np.float32)
def dem(lat, lon):
    u=(lon-bb['lonMin'])/(bb['lonMax']-bb['lonMin']); v=(bb['latMax']-lat)/(bb['latMax']-bb['latMin'])
    x=min(W-1, max(0, u*W-0.5)); y=min(H-1, max(0, v*H-0.5))
    x0=int(math.floor(x)); y0=int(math.floor(y)); x1=min(x0+1,W-1); y1=min(y0+1,H-1); fx=x-x0; fy=y-y0
    return float((1-fx)*(1-fy)*hm[y0,x0]+fx*(1-fy)*hm[y0,x1]+(1-fx)*fy*hm[y1,x0]+fx*fy*hm[y1,x1])
# raw mapping
LON0=117.115; LAT0=36.224; XS=400.0; ZS=460.0
for p in pts:
    p['xr']=(p['lon']-LON0)*XS; p['zr']=-(p['lat']-LAT0)*ZS
    p['dem2']=dem(p['lat'], p['lon'])
print('raw bbox x', min(p['xr'] for p in pts), max(p['xr'] for p in pts), 'z', min(p['zr'] for p in pts), max(p['zr'] for p in pts))
for p in pts:
    print('%2d %-14s x %6.2f z %6.2f alt %5.0f dem %5.0f' % (p['order'], p['id'], p['xr'], p['zr'], p['altitude_m'], p['dem2']))
# DEM range in route region
lats=[p['lat'] for p in pts]; lons=[p['lon'] for p in pts]
print('route bbox lat', min(lats), max(lats), 'lon', min(lons), max(lons))
mask = (hm > 0)
# sample grid around
for dlat in (0.0, 0.02, 0.04, 0.06, 0.08):
    row=[]
    for dlon in (-0.05,-0.03,-0.01,0.01,0.03,0.05):
        row.append(int(dem(36.20+dlat,117.115+dlon)))
    print('grid dlat %.2f:' % dlat, row)
# distance sums
def hav(a,b):
    R=6371.0088; p1,p2=math.radians(a['lat']),math.radians(b['lat']); dl=math.radians(b['lon']-a['lon']); dp=p2-p1
    h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*R*math.asin(math.sqrt(h))
s=0; segs=[]
for a,b in zip(pts,pts[1:]):
    d=math.hypot(b['xr']-a['xr'], b['zr']-a['zr']); s+=d; segs.append(d)
print('raw world path length', round(s,2))
print('segs', [round(x,2) for x in segs])
json.dump([{'id':p['id'],'order':p['order'],'name':p['name'],'xr':p['xr'],'zr':p['zr'],'alt':p['altitude_m'],'dem':p['dem2'],'lat':p['lat'],'lon':p['lon']} for p in pts], open(ROOT+'/models/projects/hongmen-route/scripts/analysis_raw.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)