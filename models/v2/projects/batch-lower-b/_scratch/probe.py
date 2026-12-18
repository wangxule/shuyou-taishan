import bpy
print('VERSION', bpy.app.version_string)
print('ENGINES', [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items])
op = bpy.ops.export_scene.gltf.get_rna_type()
names = sorted(set(p.identifier for p in op.properties))
print('GLTF', [n for n in names if any(k in n for k in ['export','glb','image','texture','camera','light'])])
print('CUR', bpy.context.scene.render.engine)