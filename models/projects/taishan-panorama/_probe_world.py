import bpy, os
sc = bpy.context.scene
w = sc.world
print('WORLD', w.name if w else None, 'use_nodes', getattr(w,'use_nodes',None))
for n in w.node_tree.nodes:
    print('NODE', n.name, n.type, [ (i.name, getattr(i,'default_value',None) if i.type in ('VALUE',) else '') for i in n.inputs ])
    if n.type == 'TEX_ENVIRONMENT': print('IMG', n.image.name if n.image else None, n.image.filepath if n.image else None, os.path.exists(bpy.path.abspath(n.image.filepath)) if n.image else None, n.image.size[:] if n.image else None)
for l in w.node_tree.links: print('LINK', l.from_node.name, l.from_socket.name, '->', l.to_node.name, l.to_socket.name)
print('VIEW', sc.view_settings.view_transform, sc.view_settings.look)
sc.render.engine='BLENDER_EEVEE'
sc.render.resolution_x=640; sc.render.resolution_y=360; sc.render.resolution_percentage=100
sc.render.filepath = r'D:/project/opensource/shuyou-taishan/models/projects/taishan-panorama/renders/_world_probe.png'
sc.camera = bpy.data.objects['Cam_overview']
bpy.ops.render.render(write_still=True)
print('RENDERED')
