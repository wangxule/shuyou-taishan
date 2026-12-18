import numpy as np, math, json, time
P = np.array(json.load(open(r'scripts/scene_points.json')))
rng = np.random.default_rng(0)
if len(P) > 3500: P = P[rng.choice(len(P), 3500, replace=False)]
def fit(az, el, tgt, aspect=16/9, fov=34, limx=0.93, limy=0.89):
    a=math.radians(az); e=math.radians(el)
    dirv = np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)])
    f = -dirv; r = np.cross(f, [0,1,0]); r /= np.linalg.norm(r); u = np.cross(r, f)
    t = math.tan(math.radians(fov/2))
    d = P - tgt
    # bisection on distance
    lo, hi = 20.0, 130.0
    for _ in range(22):
        mid = (lo+hi)/2
        z = d @ f + mid; x = d @ r; y = d @ u
        if np.abs(x/(z*t*aspect)).max() <= limx and np.abs(y/(z*t)).max() <= limy and z.min() > 1: hi = mid
        else: lo = mid
    return hi
best=[]; t0=time.time()
for az in range(24, 57, 4):
  for el in range(18, 38, 3):
    for dx in (-2.6, -1.6, -0.6, 0.4):
      for dy in (3.5, 5.5, 7.5, 9.0):
        for dz in (-6.0, -4.0, -2.0, 0.0):
          tgt = np.array([dx, dy, dz])
          dist = fit(az, el, tgt)
          if dist < 120:
            a=math.radians(az); e=math.radians(el)
            cam = tgt + dist*np.array([math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)])
            best.append((dist, az, el, dx, dy, dz, cam))
best.sort(key=lambda t: t[0])
print('elapsed', round(time.time()-t0,1), 'n', len(best))
for b in best[:15]:
    print('dist %.1f az %d el %d tgt (%.1f,%.1f,%.1f) cam (%.2f,%.2f,%.2f)' % (b[0], b[1], b[2], b[3], b[4], b[5], *b[6]))
json.dump([{'dist': float(b[0]), 'az': b[1], 'el': b[2], 'tgt': [b[3],b[4],b[5]], 'cam': [float(v) for v in b[6]]} for b in best[:20]], open('scripts/cam_candidates.json','w'))