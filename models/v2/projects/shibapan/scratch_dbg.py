import bpy, math, os
from mathutils import Vector
sc = bpy.context.scene
ob = bpy.data.objects["Nantianmen_GateTower"]
print("GATE bbox", [tuple(round(v,1) for v in (ob.bound_box[i][0], ob.bound_box[i][1], ob.bound_box[i][2])) for i in (0,6)])
ob = bpy.data.objects["Terrain_Gorge_Shibapan"]
print("TERR bbox", [tuple(round(v,1) for v in (ob.bound_box[i][0], ob.bound_box[i][1], ob.bound_box[i][2])) for i in (0,6)])
me = ob.data
# sample terrain y near gate: find verts with x~0, z ~ -380..-400
for i,v in enumerate(me.vertices):
    if abs(v.co.x) < 2.5 and -400 < -v.co.y < -360:
        print("TV", round(v.co.x,1), round(v.co.z,1), round(v.co.y,1))
        if i > 100000: break
cd = bpy.data.cameras.new("dbg"); cd.sensor_fit="VERTICAL"; cd.angle=math.radians(50); cd.clip_start=0.1; cd.clip_end=3000
cam = bpy.data.objects.new("dbg", cd); sc.collection.objects.link(cam)
p=(0, 420, -210); t=(-0.1, 270, -388.7)
pb=Vector((p[0],-p[2],p[1])); tb=Vector((t[0],-t[2],t[1]))
cam.location=pb; cam.rotation_euler=(tb-pb).to_track_quat("-Z","Y").to_euler(); sc.camera=cam
sc.render.resolution_x=900; sc.render.resolution_y=600; sc.render.resolution_percentage=100
sc.render.filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)),"renders","looktest","dbg_gate_from_above.png")
bpy.ops.render.render(write_still=True)