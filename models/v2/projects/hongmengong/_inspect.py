import bpy
for o in bpy.data.objects:
    if 'Yitianmen' in o.name or 'SideStele' in o.name or 'Tiyun' in o.name:
        print('OBJ', o.name, o.type, tuple(round(x,2) for x in o.location), (tuple(round(x,2) for x in o.dimensions)) if o.type=='MESH' else '')
        if o.type=='MESH':
            xs=[v.co.x for v in o.data.vertices]; ys=[v.co.y for v in o.data.vertices]; zs=[v.co.z for v in o.data.vertices]
            print('  bbox B(x,y,z):', round(min(xs),2),round(max(xs),2), round(min(ys),2),round(max(ys),2), round(min(zs),2),round(max(zs),2))
