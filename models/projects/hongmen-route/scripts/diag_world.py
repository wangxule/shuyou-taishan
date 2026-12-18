import bpy
sc = bpy.context.scene
print('WORLD', sc.world.name if sc.world else None)
w = sc.world
if w:
    print('use_nodes', w.use_nodes)
    for n in w.node_tree.nodes: print('NODE', n.bl_idname, n.name)
    for l in w.node_tree.links: print('LINK', l.from_node.bl_idname, l.from_socket.name, '->', l.to_node.bl_idname, l.to_socket.name)
print('VIEW', sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure)
print('ENGINE', sc.render.engine)
import json
r = json.load(open(r'D:/project/opensource/shuyou-taishan/models/projects/hongmen-route/renders/iter-02/report.json', encoding='utf-8'))
print('WARN', r.get('warnings'))
print('ENG', r.get('engine'), r.get('engineRequested'))