import bpy
m = bpy.data.materials.get("needles_dark")
print("MAT", m is not None)
if m:
    print("nodes", [n.bl_idname for n in m.node_tree.nodes])
    for l in m.node_tree.links: print("LINK", l.from_node.bl_idname, l.from_socket.name, "->", l.to_node.bl_idname, l.to_socket.name)
    print("srm", getattr(m, "surface_render_method", None), "alpha_threshold", getattr(m,"alpha_threshold",None))
ob = bpy.data.objects.get("Vegetation_Needles")
print("NOBJ", ob is not None, len(ob.data.polygons) if ob else 0, [m.name for m in ob.data.materials] if ob else None)
if ob: print("uv", [u.name for u in ob.data.uv_layers], "uvsample", list(ob.data.uv_layers[0].data[0].uv), list(ob.data.uv_layers[0].data[2].uv))