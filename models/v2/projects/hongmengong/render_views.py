# -*- coding: utf-8 -*-
"""Render the layout cameras (hero/detail/archways/aerial/interior) from scene.blend."""
import bpy, os, sys

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1400
scene.render.resolution_y = 800
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
try:
    scene.eevee.taa_render_samples = 48
except Exception:
    pass
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
scene.view_settings.exposure = 0.25

out = os.path.join(os.path.dirname(bpy.data.filepath), 'renders', 'cameras')
os.makedirs(out, exist_ok=True)
names = ['hero', 'detail', 'overview', 'archways', 'aerial', 'interior']
if '--' in sys.argv:
    names = sys.argv[sys.argv.index('--') + 1:] or names
for n in names:
    cam = bpy.data.objects.get('Camera_' + n)
    if cam is None:
        print('missing camera', n); continue
    scene.camera = cam
    scene.render.filepath = os.path.join(out, n + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', n)