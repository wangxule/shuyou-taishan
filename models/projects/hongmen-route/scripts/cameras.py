import numpy as np, math, json, sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'scripts'))
import route_design as rd
NX, NZ = 150, 236
xs = np.linspace(rd.XMIN, rd.XMAX, NX); zs = np.linspace(rd.ZMIN, rd.ZMAX, NZ)
X, Z = np.meshgrid(xs, zs, indexing='xy')
H, D, YP = rd.build_height(X, Z)
s13 = rd.PATH['stop_s'][13]
i13 = int(np.argmin(np.abs(rd.PATH['s'] - s13)))
tx13 = rd.PATH['x'][min(i13+2, len(rd.PATH['x'])-1)] - rd.PATH['x'][max(i13-2, 0)]
tz13 = rd.PATH['z'][min(i13+2, len(rd.PATH['z'])-1)] - rd.PATH['z'][max(i13-2, 0)]
L13 = math.hypot(tx13, tz13); tx13 /= L13; tz13 /= L13
cx13 = float(rd.PATH['x'][i13]); cz13 = float(rd.PATH['z'][i13])
along13 = (X - cx13) * tx13 + (Z - cz13) * tz13
across13 = -(X - cx13) * tz13 + (Z - cz13) * tx13
rav = np.where(np.abs(along13) < 0.80, np.cos(np.pi * along13 / 1.60) ** 2, 0.0) * np.clip(1.0 - np.abs(across13) / 2.6, 0.0, 1.0) ** 1.1
H = H - 1.22 * rav
def h_at(x, z):
    i = int(np.clip(round((x - rd.XMIN) / (xs[1]-xs[0])), 0, NX-1)); j = int(np.clip(round((z - rd.ZMIN) / (zs[1]-zs[0])), 0, NZ-1))
    return float(H[j, i])
SY = {st['order']: rd.Y0 + (st['alt'] - 150.0) * rd.KY for st in rd.STOPS}
TOPS = {'daimiao':1.1,'daizongfang':1.5,'guandimiao':0.9,'yitianmen':1.3,'hongmengong':1.25,'wanxianlou':1.6,'doumugong':1.0,'jingshiyu':0.9,'hutian':1.65,'huimaling':1.2,'zhongtianmen':1.6,'kuaihuosanli':0.85,'yunbuqiao':0.8,'wudafusong':1.3,'wangrensong':1.5,'chaoyangdong':1.4,'duisongshan':1.5,'shibapan':1.3,'shengxianfang':1.45,'nantianmen':2.15,'tianjie':0.85,'bixiaci':1.15,'tangmoya':1.3,'wuyueduzun':1.15,'yuhuangding':1.35,'riguanfeng':1.25}
TGTH = {'daimiao':0.62,'daizongfang':0.72,'guandimiao':0.48,'yitianmen':0.68,'hongmengong':0.62,'wanxianlou':0.82,'doumugong':0.52,'jingshiyu':0.42,'hutian':0.82,'huimaling':0.66,'zhongtianmen':0.80,'kuaihuosanli':0.46,'yunbuqiao':0.55,'wudafusong':0.68,'wangrensong':0.80,'chaoyangdong':0.74,'duisongshan':0.78,'shibapan':0.66,'shengxianfang':0.80,'nantianmen':1.02,'tianjie':0.52,'bixiaci':0.64,'tangmoya':0.74,'wuyueduzun':0.62,'yuhuangding':0.74,'riguanfeng':0.72}
FOV = 34.0; ASPECT = 16/9
def visible(cam, tgt):
    # terrain profile along sight line
    for k in range(2, 30):
        t = k / 30.0
        x = cam[0] + (tgt[0]-cam[0])*t; y = cam[1] + (tgt[1]-cam[1])*t; z = cam[2] + (tgt[2]-cam[2])*t
        if h_at(x, z) > y - 0.10: return False
    # camera must be above terrain
    if cam[1] < h_at(cam[0], cam[2]) + 0.4: return False
    # other stops blocking the line of sight
    a = np.array(cam); b = np.array(tgt); ab = b - a; L = np.linalg.norm(ab); ab /= L
    for o in rd.STOPS:
        if o['id'] == CUR: continue
        c = np.array([o['x'], SY[o['order']] + 0.5, o['z']])
        t = np.dot(c - a, ab)
        if 0.5 < t < L - 0.8:
            dd = np.linalg.norm(c - (a + t*ab))
            if dd < 1.15: return False
    return True
def project_ok(cam, tgt, st):
    f = np.array(tgt) - np.array(cam); f /= np.linalg.norm(f)
    r = np.cross(f, [0,1,0]); r /= np.linalg.norm(r); u = np.cross(r, f)
    t = math.tan(math.radians(FOV/2)); pts = []
    w = 1.1; yy = SY[st['order']]; hh = TOPS[st['id']]
    for dx in (-w, w):
        for dz in (-0.85, 0.85):
            for dy in (0.0, hh):
                pts.append([st['x']+dx, yy+dy, st['z']+dz])
    pts = np.array(pts); d = pts - np.array(cam); zc = d @ f; nx = (d @ r)/(zc*t*ASPECT); ny = (d @ u)/(zc*t)
    return float(np.abs(nx).max()) < 0.92 and float(np.abs(ny).max()) < 0.90
CAMS = {}
def pick(st):
    global CUR
    CUR = st['id']; x = st['x']; z = st['z']; y = SY[st['order']]
    tgt = [x, y + TGTH[st['id']], z]
    for az in (36, 28, 46, 58, 20, 68, 80, 8, 100):
        for el in (22, 27, 32, 17, 38):
            for dist in (7.0, 6.6, 7.5, 8.2):
                a = math.radians(az); e = math.radians(el)
                cam = [tgt[0] + dist*math.sin(a)*math.cos(e), tgt[1] + dist*math.sin(e), tgt[2] + dist*math.cos(a)*math.cos(e)]
                if not visible(cam, tgt): continue
                if not project_ok(cam, tgt, st): continue
                return {'position': [round(v,2) for v in cam], 'target': [round(v,2) for v in tgt], 'az': az, 'el': el, 'dist': dist}
    # fallback: default
    a = math.radians(36); e = math.radians(22); dist = 7.0
    cam = [tgt[0] + dist*math.sin(a)*math.cos(e), tgt[1] + dist*math.sin(e), tgt[2] + dist*math.cos(a)*math.cos(e)]
    return {'position': [round(v,2) for v in cam], 'target': [round(v,2) for v in tgt], 'az': 36, 'el': 22, 'dist': dist, 'fallback': True}
for st in rd.STOPS:
    c = pick(st); CAMS[st['id']] = c
    print('%-14s az %3s el %2s d %.1f  pos %s' % (st['id'], c['az'], c['el'], c['dist'], c['position']), 'FALLBACK' if c.get('fallback') else '')
# overview camera: tuned by hand from fast fit: az 44, el 22, dist ~ (binary fit on scene pts)
import os
sp = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scene_points.json')))
P = np.array(sp); rng = np.random.default_rng(0); P = P[rng.choice(len(P), 3500, replace=False)]
def fit_ov(az, el, tgt, limx=0.93, limy=0.89):
    a=math.radians(az); e=math.radians(el); dirv=np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)])
    f=-dirv; r=np.cross(f,[0,1,0]); r/=np.linalg.norm(r); u=np.cross(r,f); t=math.tan(math.radians(FOV/2)); d=P-np.array(tgt)
    lo, hi = 20.0, 130.0
    for _ in range(30):
        mid=(lo+hi)/2; z=d@f+mid; x=d@r; y=d@u
        if np.abs(x/(z*t*ASPECT)).max()<=limx and np.abs(y/(z*t)).max()<=limy and z.min()>1: hi=mid
        else: lo=mid
    a2=math.radians(az); e2=math.radians(el)
    return [round(tgt[0]+hi*math.sin(a2)*math.cos(e2),2), round(tgt[1]+hi*math.sin(e2),2), round(tgt[2]+hi*math.cos(a2)*math.cos(e2),2)], hi
ov_pos, ov_d = fit_ov(44, 22, [-1.0, 5.0, -2.5])
print('OVERVIEW', ov_pos, 'dist', round(ov_d,1), 'target', [-1.0, 5.0, -2.5])
out = {'overview': {'position': ov_pos, 'target': [-1.0, 5.0, -2.5]}, 'stops': CAMS, 'tops': TOPS, 'tgth': TGTH}
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cameras.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)