import bpy
sc=bpy.context.scene
print("ENGINE", sc.render.engine)
print("ENGINE_OPTIONS", [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items])
print("EEVEE", [p.identifier for p in sc.eevee.bl_rna.properties][:80])
print("VIEW", sc.view_settings.view_transform, [i.identifier for i in type(sc.view_settings).bl_rna.properties["view_transform"].enum_items][:10])
try:
    print("LOOKS", [i.name for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["look"].enum_items][:20])
except Exception as e: print(e)
import bpy
print("SKY type enum", [i.identifier for i in bpy.types.ShaderNodeTexSky.bl_rna.properties["sky_type"].enum_items])
print("gltf options", sorted(set(p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties))[:80])