import bpy
for ob in bpy.data.objects:
    if ob.type == "MESH":
        me = ob.data
        print("OBJ", ob.name, "attrs", [(a.name, a.domain, a.data_type) for a in me.color_attributes], "mats", [m.name for m in me.materials][:5])
m = bpy.data.materials.get("terrain_vc")
print("NODES", [n.bl_idname for n in m.node_tree.nodes])
for l in m.node_tree.links: print("LINK", l.from_node.bl_idname, l.from_socket.name, "->", l.to_node.bl_idname, l.to_socket.name)
print("layer", [getattr(n, "layer_name", None) for n in m.node_tree.nodes])
me = bpy.data.objects["Terrain_Gorge_Shibapan"].data
print("first colors", list(me.color_attributes[0].data[0].color), list(me.color_attributes[0].data[1000].color))
print("world", bpy.context.scene.world, [n.bl_idname for n in bpy.context.scene.world.node_tree.nodes])
for n in bpy.context.scene.world.node_tree.nodes: print("WN", n.bl_idname, getattr(n,"sky_type",None), getattr(n,"sun_elevation",None))