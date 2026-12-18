import bpy
for ob in bpy.context.scene.objects:
    if ob.type == 'MESH':
        xs=[v.co.x for v in ob.data.vertices]; ys=[v.co.z for v in ob.data.vertices]; zs=[-v.co.y for v in ob.data.vertices]
        print('OBJ', ob.name, len(ob.data.polygons), round(min(xs),1), round(max(xs),1), round(min(ys),1), round(max(ys),1), round(min(zs),1), round(max(zs),1))