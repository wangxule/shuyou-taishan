# -*- coding: utf-8 -*-
"""Render selected layout cameras from an existing scene_<id>.blend."""
import bpy, sys, os, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import build_common as BC

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
site = argv[0]
only = argv[1:] or None
meta = json.load(open(os.path.join(HERE, 'metrics_%s.json' % site), encoding='utf-8'))
cams = meta['cameras']
outdir = os.path.join(HERE, 'renders', site)
os.makedirs(outdir, exist_ok=True)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x = 1152
sc.render.resolution_y = 648
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
try:
    sc.eevee.taa_render_samples = 20
except Exception:
    pass
for cd in cams:
    if only is not None and cd['id'] not in only:
        continue
    co = BC.set_camera(cd)
    sc.camera = co
    sc.render.filepath = os.path.join(outdir, cd['id'] + '.png')
    bpy.ops.render.render(write_still=True)
    print('[render]', cd['id'])
