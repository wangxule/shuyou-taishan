import numpy as np, math, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(PROJ, 'scripts')); import route_design as rd
cams = json.load(open(os.path.join(HERE, 'cameras.json'), encoding='utf-8'))
P = np.array(json.load(open(os.path.join(HERE, 'scene_points.json'))))
rng = np.random.default_rng(1); P = P[rng.choice(len(P), min(6000, len(P)), replace=False)]
SY = {st['order']: rd.Y0 + (st['alt'] - 150.0) * rd.KY for st in rd.STOPS}
TOPS = cams['tops']; TGTH = cams['tgth']
# coarse terrain
NX, NZ = 120, 190
xs = np.linspace(rd.XMIN, rd.XMAX, NX); zs = np.linspace(rd.ZMIN, rd.ZMAX, NZ)
X, Z = np.meshgrid(xs, zs, indexing='xy'); H, D, YP = rd.build_height(X, Z)
def h_at(x, z):
    i = int(np.clip(round((x - rd.XMIN) / (xs[1]-xs[0])), 0, NX-1)); j = int(np.clip(round((z - rd.ZMIN) / (zs[1]-zs[0])), 0, NZ-1))
    return float(H[j, i])
def sight_ok(cam, tgt):
    for k in range(3, 26):
        t = k / 26.0; x = cam[0]+(tgt[0]-cam[0])*t; y = cam[1]+(tgt[1]-cam[1])*t; z = cam[2]+(tgt[2]-cam[2])*t
        if h_at(x, z) > y - 0.12: return False
    return cam[1] > h_at(cam[0], cam[2]) + 0.4
def score(st, az, el, dist=7.0):
    x=st['x']; z=st['z']; y=SY[st['order']]; tgt=np.array([x, y+TGTH[st['id']], z])
    a=math.radians(az); e=math.radians(el)
    cam = tgt + dist*np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)])
    if not sight_ok(cam, tgt): return None
    f = tgt - cam; f /= np.linalg.norm(f); r = np.cross(f,[0,1,0]); r/=np.linalg.norm(r); u=np.cross(r,f)
    d = P - cam; zc = d@f; nx = (d@r)/(zc*math.tan(math.radians(17))*16/9); ny=(d@u)/(zc*math.tan(math.radians(17)))
    zt = np.linalg.norm(tgt-cam)
    near = (np.abs(P[:,0]-x)<2.4) & (np.abs(P[:,2]-z)<2.4)
    occ = (~near) & (zc < zt-1.2) & (np.abs(nx)<0.33) & (np.abs(ny)<0.33) & (zc>0.5)
    nocc = int(occ.sum())
    # central coverage by target points
    return nocc, cam.tolist(), zt
out = {}
for st in rd.STOPS:
    rows=[]
    for az in (-20, 0, 18, 36, 54, 72, 90, 110, 135, 160, 180, -40, -60):
        for el in (20, 26, 32, 38):
            r = score(st, az, el)
            if r is None: continue
            nocc, cam, zt = r
            cost = nocc*3 + abs(az-36)*0.08 + abs(el-22)*0.25
            rows.append((cost, nocc, az, el, cam))
    rows.sort(key=lambda t: t[0])
    best = rows[0] if rows else None
    old = cams['stops'][st['id']]
    oc = score(st, old.get('az',36), old.get('el',22))
    print('%-14s OLD az%4s el%2s occ %s | NEW az%4s el%2s occ %s | %s' % (st['id'], old.get('az'), old.get('el'), oc[0] if oc else '-', best[2], best[3], best[1], [ (r[2],r[3],r[1]) for r in rows[:3]]))
    out[st['id']] = {'az': best[2], 'el': best[3], 'pos': best[4], 'nocc': best[1]}
json.dump(out, open(os.path.join(HERE, 'cameras_v2.json'), 'w'), indent=1)