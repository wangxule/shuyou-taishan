"""Render the 16:9 hero preview from Cam_overview (EEVEE, 1600x900, +0.35 EV)."""
import bpy, sys, os
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out = args[0] if args else os.path.join(os.path.dirname(bpy.data.filepath), "renders", "hero", "panorama-hero.png")
os.makedirs(os.path.dirname(out), exist_ok=True)
sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 1600
sc.render.resolution_y = 900
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = "PNG"
sc.render.film_transparent = False
sc.eevee.taa_render_samples = 64
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
sc.view_settings.exposure = 0.35
sc.camera = bpy.data.objects["Cam_overview"]
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print("HERO_DONE", out)
