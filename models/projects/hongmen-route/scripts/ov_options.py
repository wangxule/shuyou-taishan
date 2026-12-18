import numpy as np, math, json
P = np.array(json.load(open('scripts/scene_points.json'))); rng=np.random.default_rng(0); P=P[rng.choice(len(P), 3500, replace=False)]
FOV=34; A=16/9
def fit(az, el, tgt, limx=0.94, limy=0.90):
    a=math.radians(az); e=math.radians(el); dv=np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)])
    f=-dv; r=np.cross(f,[0,1,0]); r/=np.linalg.norm(r); u=np.cross(r,f); t=math.tan(math.radians(FOV/2)); d=P-np.array(tgt)
    lo,hi=20.,130.
    for _ in range(30):
        m=(lo+hi)/2; z=d@f+m; x=d@r; y=d@u
        if np.abs(x/(z*t*A)).max()<=limx and np.abs(y/(z*t)).max()<=limy and z.min()>1: hi=m
        else: lo=m
    cam = np.array(tgt)+hi*dv
    return hi, cam
for (az,el,tgt) in [(44,20,[-1.2,4.0,-2.2]),(44,22,[-1.2,4.5,-2.2]),(40,20,[-1.0,4.2,-2.0]),(46,20,[-1.3,4.0,-2.4]),(42,18,[-1.0,4.4,-2.2]),(48,22,[-1.2,4.4,-2.2]),(40,24,[-1.2,4.6,-2.2]),(50,24,[-1.2,4.2,-2.4]),(44,26,[-1.2,4.4,-2.4])]:
    d,c = fit(az,el,tgt); print(az,el,tgt,'dist',round(d,1),'cam',[round(float(v),2) for v in c])