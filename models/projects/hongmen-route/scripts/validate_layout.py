import json, math, os
ROOT = r'D:/project/opensource/shuyou-taishan'
lay = json.load(open(os.path.join(ROOT, 'public', 'models', 'route-layout.json'), encoding='utf-8'))
stops = json.load(open(os.path.join(ROOT, 'data', 'stops.json'), encoding='utf-8'))
ids = [s['id'] for s in sorted(stops, key=lambda s: s['order'])]
lids = [s['id'] for s in lay['stops']]
print('layout stops', len(lids), 'ids match stops.json:', lids == ids)
print('defaultStopId', lay['defaultStopId'], 'overview', lay['overviewCamera'])
ds = [math.dist(s['camera']['position'], s['camera']['target']) for s in lay['stops']]
print('camera distances min/max', round(min(ds),2), round(max(ds),2))
print('anchor above model top:', all(s['y'] > s['modelTopY'] for s in lay['stops']))
print('target xz == anchor xz:', all(abs(s['camera']['target'][0]-s['x'])<0.01 and abs(s['camera']['target'][2]-s['z'])<0.01 for s in lay['stops']))
print('overview dist', round(math.dist(lay['overviewCamera']['position'], lay['overviewCamera']['target']),1))
print('order fields ok:', all(s['order']==i+1 for i,s in enumerate(lay['stops'])))
for f in ['public/models/hongmen-route.glb','public/models/route-layout.json','public/models/route-review.jpg','data/model-route.json','research/route-model.md']:
    p=os.path.join(ROOT,f); print('%-42s %10d' % (f, os.path.getsize(p)))
print('cam-check png count', len([x for x in os.listdir(os.path.join(ROOT,'models/projects/hongmen-route/renders/cam-check')) if x.endswith('.png')]))