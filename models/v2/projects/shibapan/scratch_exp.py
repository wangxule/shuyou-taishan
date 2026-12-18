import bpy, math, os, json
from mathutils import Vector
sc = bpy.context.scene
cams = {c["id"]: c for c in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cameras.json"), encoding="utf-8"))}
def mkcam(c):
    cd = bpy.data.cameras.new("probe"); cd.sensor_fit="VERTICAL"; cd.angle=math.radians(c["fov"]); cd.clip_start=0.08; cd.clip_end=3000
    ob = bpy.data.objects.new("probe", cd); sc.collection.objects.link(ob)
    p=c["position"]; t=c["target"]; pb=Vector((p[0],-p[2],p[1])); tb=Vector((t[0],-t[2],t[1]))
    ob.location=pb; ob.rotation_euler=(tb-pb).to_track_quat("-Z","Y").to_euler(); sc.camera=ob; return ob
sc.render.resolution_x=900; sc.render.resolution_y=506; sc.render.resolution_percentage=100
out=os.path.join(os.path.dirname(os.path.abspath(__file__)), "renders", "looktest"); os.makedirs(out, exist_ok=True)
mkcam(cams["slow18"])
for tag, vt, look, exp in [("e1_-1.0","AgX","AgX - Medium High Contrast",-1.0),("e2_-1.5","AgX","AgX - Medium High Contrast",-1.5),("e3_-1.2_std","Standard","None",-0.9),("e4_-1.0_none","AgX","None",-1.0)]:
    sc.view_settings.view_transform=vt
    try: sc.view_settings.look=look
    except Exception as e: print("lookfail", e)
    sc.view_settings.exposure=exp
    sc.render.filepath=os.path.join(out, tag+".png"); bpy.ops.render.render(write_still=True)
    print("saved", tag)