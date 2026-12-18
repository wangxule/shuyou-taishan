import json, os, math
HERE=os.path.dirname(os.path.abspath(__file__)); PROJ=os.path.dirname(HERE); ROOT=os.path.dirname(os.path.dirname(os.path.dirname(PROJ)))
import sys; sys.path.insert(0, os.path.join(PROJ,'scripts')); import route_design as rd
cams=json.load(open(os.path.join(HERE,'cameras.json'), encoding='utf-8'))
cams['overview']={'position':[43.89,26.86,41.23],'target':[-1.3,4.0,-2.4]}
json.dump(cams, open(os.path.join(HERE,'cameras.json'),'w',encoding='utf-8'), ensure_ascii=False, indent=1)
stopsJ=json.load(open(os.path.join(ROOT,'data','stops.json'), encoding='utf-8'))
byid={s['id']: s for s in stopsJ}
SY=lambda alt: rd.Y0+(alt-150.0)*rd.KY
out=[]
for st in rd.STOPS:
    sj=byid[st['id']]; c=cams['stops'][st['id']]
    gy=SY(st['alt']); top=cams['tops'][st['id']]
    out.append({'id': st['id'], 'order': st['order'], 'name': st['name'], 'chapter': sj.get('chapter'),
                'x': round(st['x'],3), 'y': round(gy+top+0.5,3), 'z': round(st['z'],3),
                'groundY': round(gy,3), 'modelTopY': round(gy+top,3), 'altitude_m': st['alt'],
                'camera': {'position': c['position'], 'target': c['target']}})
world={'min':[-14.1,-1.79,-23.0],'max':[10.19,18.6,19.06],'center':[-1.96,8.4,-1.97],'radius':round(0.5*math.sqrt((10.19+14.1)**2+(18.6+1.79)**2+(19.06+23.0)**2),2)}
layout={'stops':out,'overviewCamera':cams['overview'],'world':world,'defaultStopId':'daimiao',
 'notes':'x=(lon-117.115)*400, z=-(lat-36.224)*460 (east=+x, south=+z, north=-z); y=0.80+(altitude_m-150)*0.012. Anchor y is 0.5 above the model top for the HTML marker; camera is a 3/4 view in three.js coords (fov 34 deg, y-up, glTF +Y). Cluster relaxation: local anchors were nudged 0-1.2 units (min spacing ~1.8) for legibility. Stop camera distance 7.0 units; overview dist 66.8. Recommended fog density for overview: <=0.006 (app default 0.012 gives substantial haze at dist 67).',
 'routeLine': [[round(float(x),3), round(float(y),3), round(float(z),3)] for x,y,z in zip(rd.PATH['x'][::10], rd.PATH['y'][::10], rd.PATH['z'][::10])],
 'pathLength': round(float(rd.PATH['s'][-1]),2), 'stopCount': len(out)}
for dest in (os.path.join(PROJ,'route-layout.json'), os.path.join(ROOT,'public','models','route-layout.json')):
    json.dump(layout, open(dest,'w',encoding='utf-8'), ensure_ascii=False, indent=1)
print('layout written', len(out), 'stops; world', world)