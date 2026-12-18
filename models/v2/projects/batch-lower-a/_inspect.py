import bpy
for o in bpy.data.objects:
    if o.type=='MESH':
        d=o.dimensions
        if max(d)>3.5:
            print('BIG', o.name, [round(x,2) for x in d])
