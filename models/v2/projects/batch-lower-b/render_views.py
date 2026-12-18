# -*- coding: utf-8 -*-
"""Render layout cameras from <id>/scene.blend. Usage: blender -b <id>/scene.blend --python render_views.py -- <id> [cam ...]"""
import bpy, os, sys, json
BASE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
idname = argv[0]
want = argv[1:]
meta = json.load(open(os.path.join(BASE, idname, 'build_meta.json'), encoding='utf-8'))
cams = [c['id'] for c in meta['cameras']]
if want:
    cams = [c for c in cams if c in want]
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 92
try:
    scene.eevee.taa_render_samples = 32
except Exception:
    pass
out = os.path.join(BASE, idname, 'renders')
os.makedirs(out, exist_ok=True)
for n in cams:
    cam = bpy.data.objects.get('Camera_' + n)
    if cam is None:
        print('MISSING CAMERA', n); continue
    scene.camera = cam
    scene.render.filepath = os.path.join(out, n + '.jpg')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', idname, n)
