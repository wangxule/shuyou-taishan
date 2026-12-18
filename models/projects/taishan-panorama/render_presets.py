"""Render the six camera presets with EEVEE (16:9 hero framing) from scene.blend."""
import bpy, sys, os
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
outdir = args[0] if args else os.path.join(os.path.dirname(bpy.data.filepath), "renders", "presets")
exposure = float(args[1]) if len(args) > 1 else 0.0
prefix = args[2] if len(args) > 2 else ""
os.makedirs(outdir, exist_ok=True)
sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 1280
sc.render.resolution_y = 720
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.film_transparent = False
sc.eevee.taa_render_samples = 32
try:
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
except Exception as e:
    print("view warn", e)
sc.view_settings.exposure = exposure
ids = ["overview", "summit", "nantianmen", "zhongtianmen", "hongmen", "daimiao"]
for cid in ids:
    cam = bpy.data.objects.get("Cam_" + cid)
    if cam is None:
        print("missing camera", cid); continue
    sc.camera = cam
    sc.render.filepath = os.path.join(outdir, prefix + cid + ".png")
    bpy.ops.render.render(write_still=True)
    print("PRESET_RENDERED", cid)
print("PRESETS_DONE")
