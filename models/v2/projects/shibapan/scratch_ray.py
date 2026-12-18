import bpy, math
from mathutils import Vector
dg = bpy.context.evaluated_depsgraph_get()
sc = bpy.context.scene
def ray(o, t):
    ob = Vector((o[0], -o[2], o[1])); tb = Vector((t[0], -t[2], t[1])); d = (tb-ob).normalized()
    hit, loc, nrm, idx, obj, mx = sc.ray_cast(dg, ob, d)
    print("RAY", o, "->", t, "hit", hit, obj.name if obj else None, tuple(round(v,1) for v in (loc.x, loc.z, -loc.y)) if hit else None, round((loc-ob).length,1) if hit else None)
ray([-17.9, 214.73, -274.7], [0.77, 274.2, -388.55])
ray([-17.9, 216.4, -274.7], [0.77, 277.0, -388.55])
ray([-17.9, 218.0, -274.7], [0.77, 280.0, -388.55])
ray([-17.9, 220.0, -274.7], [0.77, 278.0, -388.55])