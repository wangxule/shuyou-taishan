# -*- coding: utf-8 -*-
"""Render named layout cameras from scene.blend with EEVEE (for review evidence)."""
import bpy, json, os, math, sys, time
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
SCAN = bpy.context.scene
cams = json.load(open(os.path.join(HERE, "cameras.json"), encoding="utf-8"))
which = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
outdir = os.path.join(HERE, "renders", "cameras")
os.makedirs(outdir, exist_ok=True)


def make_cam(c):
    name = "Cam_" + c["id"]
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(c["fov"])
    cd.clip_start = 0.08
    cd.clip_end = 3000.0
    ob = bpy.data.objects.new(name, cd)
    SCAN.collection.objects.link(ob)
    p = c["position"]; t = c["target"]
    pb = Vector((p[0], -p[2], p[1])); tb = Vector((t[0], -t[2], t[1]))
    ob.location = pb
    ob.rotation_euler = (tb - pb).to_track_quat("-Z", "Y").to_euler()
    SCAN.camera = ob
    return ob


SCAN.render.image_settings.file_format = "PNG"
SCAN.render.image_settings.color_mode = "RGB"
SCAN.render.film_transparent = False
SCAN.render.resolution_percentage = 100
SCAN.render.image_settings.color_depth = "8"
try:
    SCAN.eevee.taa_render_samples = 48
except Exception:
    pass

t0 = time.time()
for c in cams:
    if which and c["id"] not in which:
        continue
    ob = make_cam(c)
    SCAN.render.resolution_x = 1440
    SCAN.render.resolution_y = 810
    for o in list(SCAN.objects):
        if o.type == "CAMERA" and o is not ob:
            pass
    SCAN.render.filepath = os.path.join(outdir, c["id"] + ".png")
    bpy.ops.render.render(write_still=True)
    print("[cam] rendered", c["id"], round(time.time() - t0, 1))
print("[cam] DONE", round(time.time() - t0, 1))