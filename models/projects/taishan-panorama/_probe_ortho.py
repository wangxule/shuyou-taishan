import bpy, math
from mathutils import Vector
sc = bpy.context.scene
cd = bpy.data.cameras.new('P_CAM'); cd.type='ORTHO'; cd.ortho_scale=34.8; cd.clip_start=0.001; cd.clip_end=300
co = bpy.data.objects.new('P_CAM', cd); sc.collection.objects.link(co)
co.location = Vector((0,-95.765945,4.306036)); co.rotation_euler=(1.570796,0,0)
sc.camera = co
sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=400; sc.render.resolution_y=400; sc.render.resolution_percentage=100
sc.render.filepath = r'D:/project/opensource/shuyou-taishan/models/projects/taishan-panorama/renders/_ortho_probe.png'
bpy.ops.render.render(write_still=True)
print('DONE')
