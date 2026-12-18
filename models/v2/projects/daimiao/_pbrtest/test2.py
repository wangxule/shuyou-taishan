
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_plane_add(size=4)
ob = bpy.context.object
mat = bpy.data.materials.new('LeafTest'); mat.use_nodes=True
nt=mat.node_tree; bs=nt.nodes['Principled BSDF']
img=bpy.data.images.load(r"D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest\leaf.png")
tn=nt.nodes.new('ShaderNodeTexImage'); tn.image=img
nt.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
nt.links.new(tn.outputs['Alpha'], bs.inputs['Alpha'])
ob.data.materials.append(mat)
print('has blend_method', hasattr(mat,'blend_method'), 'surface_render_method', hasattr(mat,'surface_render_method'))
try: mat.blend_method='CLIP'
except Exception as e: print('blend err', e)
try: mat.alpha_threshold=0.4
except Exception as e: print('thr err', e)
try: mat.surface_render_method='DITHERED'
except Exception as e: print('srm err', e)
mat.use_backface_culling=False
# emissive
m2=bpy.data.materials.new('GlowTest'); m2.use_nodes=True
b2=m2.node_tree.nodes['Principled BSDF']
b2.inputs['Emission Color'].default_value=(1.0,0.8,0.4,1.0)
b2.inputs['Emission Strength'].default_value=3.5
bpy.ops.mesh.primitive_cube_add(size=1, location=(3,0,0))
bpy.context.object.data.materials.append(m2)
bpy.ops.export_scene.gltf(filepath=r"D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest\test2.glb", export_format='GLB', export_yup=True)
print('EXPORTED')
