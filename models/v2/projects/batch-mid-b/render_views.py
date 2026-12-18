# -*- coding: utf-8 -*-
"""Render layout cameras from a built scene.blend (EEVEE, QA evidence).

Usage: blender -b <scene.blend> -P render_views.py -- <id> [cam ids ...] [--size 1280x720] [--samples 24]
"""
import bpy, os, sys, json, math, time
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
size = (1280, 720)
samples = 24
only = []
args = []
i = 0
while i < len(argv):
    if argv[i] == "--size" and i + 1 < len(argv):
        w, h = argv[i + 1].lower().split("x"); size = (int(w), int(h)); i += 2
    elif argv[i] == "--samples" and i + 1 < len(argv):
        samples = int(argv[i + 1]); i += 2
    else:
        args.append(argv[i]); i += 1
sid = args[0]
only = set(args[1:])

cams = json.load(open(os.path.join(HERE, sid, "cameras.json"), encoding="utf-8"))
outdir = os.path.join(HERE, "renders", sid)
os.makedirs(outdir, exist_ok=True)
sc = bpy.context.scene
sc.render.resolution_x = size[0]
sc.render.resolution_y = size[1]
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
try:
    sc.eevee.taa_render_samples = samples
except Exception:
    pass

t0 = time.time()
for c in cams:
    if only and c["id"] not in only:
        continue
    cd = bpy.data.cameras.new("QA_" + c["id"])
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(float(c["fov"]))
    cd.clip_start = 0.05
    cd.clip_end = 3000.0
    ob = bpy.data.objects.new("QA_" + c["id"], cd)
    sc.collection.objects.link(ob)
    p = c["position"]; t = c["target"]
    pb = Vector((p[0], -p[2], p[1])); tb = Vector((t[0], -t[2], t[1]))
    ob.location = pb
    ob.rotation_euler = (tb - pb).to_track_quat("-Z", "Y").to_euler()
    sc.camera = ob
    sc.render.filepath = os.path.join(outdir, c["id"] + ".png")
    bpy.ops.render.render(write_still=True)
    print("[render] %s %s %.1fs" % (sid, c["id"], time.time() - t0))
print("[render] DONE %.1fs" % (time.time() - t0))
