
import bpy, os
os.makedirs(r"D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest", exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_plane_add(size=4)
ob = bpy.context.object
mat = bpy.data.materials.new('TestPBR'); mat.use_nodes=True
nt = mat.node_tree; bs = nt.nodes['Principled BSDF']
img = bpy.data.images.new('bc', 8, 8)
img.filepath = r"D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest\bc.png"; img.file_format='PNG'; img.save()
# base tex
tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img
nt.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
# normal
nm = nt.nodes.new('ShaderNodeNormalMap')
ntn = nt.nodes.new('ShaderNodeTexImage'); ntn.image = img; ntn.image.colorspace_settings.name='Non-Color'
nt.links.new(ntn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
# roughness via separate
sep = nt.nodes.new('ShaderNodeSeparateColor')
rtn = nt.nodes.new('ShaderNodeTexImage'); rtn.image = img; rtn.image.colorspace_settings.name='Non-Color'
nt.links.new(rtn.outputs['Color'], sep.inputs['Color'])
nt.links.new(sep.outputs['Green'], bs.inputs['Roughness'])
nt.links.new(sep.outputs['Blue'], bs.inputs['Metallic'])
ob.data.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=r"D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest\test.glb", export_format='GLB', export_yup=True)
print('EXPORTED')
