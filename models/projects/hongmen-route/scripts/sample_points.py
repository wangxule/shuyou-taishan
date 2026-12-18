import bpy, json
pts=[]
for o in bpy.context.scene.objects:
    if o.type!='MESH': continue
    m=o.matrix_world; me=o.data
    vs=me.vertices
    step=max(1, len(vs)//1200)
    for i in range(0, len(vs), step):
        v=m @ vs[i].co
        # blender (x,y,z) -> world three (x, z, -y)
        pts.append([round(v.x,3), round(v.z,3), round(-v.y,3)])
json.dump(pts, open(r'D:/project/opensource/shuyou-taishan/models/projects/hongmen-route/scripts/scene_points.json','w'))
print('POINTS', len(pts))