import bpy, collections
o = bpy.data.objects.get('Interior_天贶殿')
me = o.data
import numpy as np
sm = sum(1 for p in me.polygons if p.use_smooth)
print('polys', len(me.polygons), 'smooth', sm)
print('attrs', [a.name for a in me.attributes])
print('has custom normals', me.has_custom_normals if hasattr(me,'has_custom_normals') else 'n/a')
# sample: material distribution of smooth flags
mats=[m.name for m in me.materials]
c=collections.Counter()
for p in me.polygons:
    c[(mats[p.material_index], p.use_smooth)] += 1
for k,v in sorted(c.items()): print(k, v)