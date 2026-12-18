import bpy, math, os
from mathutils import Vector
sc = bpy.context.scene
print("VT", sc.view_settings.view_transform, "LOOK", sc.view_settings.look, "EXP", sc.view_settings.exposure)
print("looks:", [i.name for i in sc.view_settings.bl_rna.properties["look"].enum_items][:40])
w = sc.world; bg = w.node_tree.nodes["Background"]
warm = sc.objects["Sun_Shibapan"]
print("strength", bg.inputs["Strength"].default_value, "sun", warm.data.energy)
# experiments
cams = {c["id"]: c for c in __import__("json").load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cameras.json"), encoding="utf-8"))}
def mkcam(c):
    cd = bpy.data.cameras.new("probe"); cd.sensor_fit="VERTICAL"; cd.angle=math.radians(c["fov"]); cd.clip_start=0.08; cd.clip_end=3000
    ob = bpy.data.objects.new("probe", cd); sc.collection.objects.link(ob)
    p=c["position"]; t=c["target"]; pb=Vector((p[0],-p[2],p[1])); tb=Vector((t[0],-t[2],t[1]))
    ob.location=pb; ob.rotation_euler=(tb-pb).to_track_quat("-Z","Y").to_euler(); sc.camera=ob; return ob
sc.render.resolution_x=720; sc.render.resolution_y=405; sc.render.resolution_percentage=100
out=os.path.join(os.path.dirname(os.path.abspath(__file__)), "renders", "looktest"); os.makedirs(out, exist_ok=True)
def shot(tag, cam, vt="AgX", look="None", exp=0.0, sky=0.25, sun=3.0):
    sc.view_settings.view_transform=vt
    try: sc.view_settings.look=look
    except Exception as e: print("look fail", e)
    sc.view_settings.exposure=exp; bg.inputs["Strength"].default_value=sky; warm.data.energy=sun
    mkcam(cams[cam]); sc.render.filepath=os.path.join(out, tag+".png"); bpy.ops.render.render(write_still=True)
shot("a_agx_none", "kaishan", "AgX", "None", -0.5, 0.25, 3.0)
shot("b_standard", "kaishan", "Standard", "None", -0.3, 0.25, 3.0)
shot("c_agx_punchy", "kaishan", "AgX", "AgX - Punchy", 0.0, 0.25, 3.0)
shot("d_overview_standard", "overview", "Standard", "None", -0.3, 0.25, 3.0)
shot("e_overview_agx", "overview", "AgX", "None", -0.2, 0.25, 3.0)