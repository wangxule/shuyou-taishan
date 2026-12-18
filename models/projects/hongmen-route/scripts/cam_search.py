import numpy as np, math, json
# world bbox
xmin,xmax=-14.1,10.19; zmin,zmax=-23.0,19.06; ymin,ymax=-1.79,18.6
pts = np.array([[x,y,z] for x in (xmin,xmax) for y in (ymin,ymax) for z in (zmin,zmax)])
# add route anchors + top
import sys; sys.path.insert(0,'scripts'); import route_design as rd
anchors = np.array([[s['x'], rd.Y0+(s['alt']-150)*rd.KY+0.8, s['z']] for s in rd.STOPS])
pts = np.vstack([pts, anchors])
def view(P, T, fov=34, aspect=16/9):
    f = T - P; f = f/np.linalg.norm(f)
    r = np.cross(f, [0,1,0]); r = r/np.linalg.norm(r)
    u = np.cross(r, f)
    d = pts - P
    zc = d @ f; xc = d @ r; yc = d @ u
    t = math.tan(math.radians(fov/2))
    nx = xc/(zc*t*aspect); ny = yc/(zc*t)
    return nx, ny, zc
def evalcam(az, el, dist, tgt, aspect=16/9):
    azr=math.radians(az); elr=math.radians(el)
    P = tgt + dist*np.array([math.sin(azr)*math.cos(elr), math.sin(elr), math.cos(azr)*math.cos(elr)])
    nx,ny,zc = view(P, tgt, aspect=aspect)
    return np.abs(nx).max(), np.abs(ny).max(), nx.min(), nx.max(), ny.min(), ny.max()
best=None
for az in range(10, 71, 5):
  for el in range(18, 46, 3):
    for tgtx in (-2.5,-1.5,-0.5):
      for tgty in (5.0, 6.5, 8.0):
       for tgtz in (-4.5,-2.5,-0.5):
        tgt = np.array([tgtx, tgty, tgtz])
        for dist in np.arange(34, 62, 2.0):
            ax, ay, *_ = evalcam(az, el, dist, tgt)
            if ax <= 0.92 and ay <= 0.88:
                score = dist  # choose smallest dist (largest view)
                if best is None or score < best[0]: best = (score, az, el, tgtx, tgty, tgtz, dist, ax, ay)
print('BEST', best)
if best:
    _, az, el, tx, ty, tz, dist, ax, ay = best
    tgt=np.array([tx,ty,tz]); azr=math.radians(az); elr=math.radians(el)
    P = tgt + dist*np.array([math.sin(azr)*math.cos(elr), math.sin(elr), math.cos(azr)*math.cos(elr)])
    print('pos', [round(float(v),2) for v in P], 'target', [tx,ty,tz])
    for asp in (1.2, 16/9, 2.0, 0.8):
        ax,ay, *_ = evalcam(az, el, dist, tgt, asp); print('aspect', round(asp,2), round(ax,2), round(ay,2))