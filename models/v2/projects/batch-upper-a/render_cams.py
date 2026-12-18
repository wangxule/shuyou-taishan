# -*- coding: utf-8 -*-
"""Render camera definitions for a batch-upper-a site: blender -b scene_<id>.blend -P render_cams.py -- <id>"""
import bpy, json, os, math, sys, time
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sid = sys.argv[sys.argv.index("--") + 1]
cams = json.load(open(os.path.join(HERE, "cam_" + sid + ".json"), encoding="utf-8"))
only = sys.argv[sys.argv.index("--") + 2:] if len(sys.argv) > sys.argv.index("--") + 2 else []
sc = bpy.context.scene
outdir = os.path.join(HERE, "renders")
os.makedirs(outdir, exist_ok=True)
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.render.resolution_percentage = 100
sc.render.resolution_x = 1440
sc.render.resolution_y = 810
try:
    sc.eevee.taa_render_samples = 40
except Exception:
    pass
t0 = time.time()
for c in cams:
    if only and c["id"] not in only:
        continue
    cd = bpy.data.cameras.new("Cam_" + c["id"])
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(c["fov"])
    cd.clip_start = 0.08
    cd.clip_end = 3000.0
    ob = bpy.data.objects.new("Cam_" + c["id"], cd)
    sc.collection.objects.link(ob)
    p = c["position"]; t = c["target"]
    pb = Vector((p[0], -p[2], p[1])); tb = Vector((t[0], -t[2], t[1]))
    ob.location = pb
    ob.rotation_euler = (tb - pb).to_track_quat("-Z", "Y").to_euler()
    sc.camera = ob
    sc.render.filepath = os.path.join(outdir, sid + "_" + c["id"] + ".png")
    bpy.ops.render.render(write_still=True)
    print("[cam]", sid, c["id"], round(time.time() - t0, 1))
print("[cam] DONE", sid)
