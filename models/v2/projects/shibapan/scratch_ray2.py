import bpy, math
from mathutils import Vector
dg = bpy.context.evaluated_depsgraph_get(); sc = bpy.context.scene
o = Vector((-17.9, 274.7, 214.73))  # blender coords: x, -z, y
fwd = Vector((0.77, 388.55, 274.2)) - o
h = Vector((fwd.x, fwd.y, 0)); h.normalize()
pitch0 = math.atan2(fwd.z, math.sqrt(fwd.x**2+fwd.y**2))
print("pitch0 deg", round(math.degrees(pitch0),2))
for dp in [-4,-2,0,2,4,6,8,10,12,14,16]:
    p = pitch0 + math.radians(dp)
    d = Vector((h.x*math.cos(p), h.y*math.cos(p), math.sin(p)))
    hit, loc, nrm, idx, obj, mx = sc.ray_cast(dg, o, d)
    print("DP", dp, "hit", obj.name if obj else None, "dist", round((loc-o).length,1) if hit else None, "world", (round(loc.x,1), round(-loc.y,1), round(loc.z,1)) if hit else None)