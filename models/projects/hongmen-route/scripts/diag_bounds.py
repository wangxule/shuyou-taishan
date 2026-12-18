import bpy
from mathutils import Vector
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    me = o.data
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    print('OBJ %-18s x[%6.1f,%6.1f] y[%6.1f,%6.1f] z[%6.1f,%6.1f]' % (o.name, min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)))
# find outlier geometry: vertices with |y| > 23 or z > 20  (Blender y = -world z; z = world y)
for o in bpy.context.scene.objects:
    if o.type != 'MESH': continue
    me = o.data
    bad = [v.co for v in me.vertices if abs(v.co.y) > 23.6 or v.co.z > 19.0 or v.co.z < -2.0 or abs(v.co.x) > 15.0]
    if bad: print('OUTLIER', o.name, len(bad), [tuple(round(c,2) for c in v) for v in bad[:6]])