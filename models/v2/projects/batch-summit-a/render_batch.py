# -*- coding: utf-8 -*-
"""Generic EEVEE renderer: reads public/v2/layout/<id>.json cameras. Usage: blender -b scene_<id>.blend -P render_batch.py -- --id=bixiaci [--only=hero]"""
import bpy, math, os, sys, json
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
LAYOUT_DIR = os.path.join(ROOT, 'public', 'v2', 'layout')
OUT = os.path.join(HERE, 'renders', 'hero')
os.makedirs(OUT, exist_ok=True)

ID = None
ONLY = None
RES = (1600, 900)
for a in sys.argv:
    if a.startswith('--id='): ID = a.split('=', 1)[1]
    if a.startswith('--only='): ONLY = a.split('=', 1)[1].split(',')
    if a.startswith('--res='): RES = tuple(int(x) for x in a.split('=', 1)[1].split('x'))
assert ID, 'need --id='

lay = json.load(open(os.path.join(LAYOUT_DIR, ID + '.json'), encoding='utf-8'))
sc = bpy.context.scene

# sky
w = sc.world or bpy.data.worlds.new('SkyBatch')
sc.world = w
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputWorld')
bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Strength'].default_value = 1.05
tc = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
mr = nt.nodes.new('ShaderNodeMapRange')
mr.inputs['From Min'].default_value = -0.08
mr.inputs['From Max'].default_value = 0.75
mr.inputs['To Min'].default_value = 0.0
mr.inputs['To Max'].default_value = 1.0
ramp = nt.nodes.new('ShaderNodeValToRGB')
cr = ramp.color_ramp
cr.elements[0].position = 0.0
cr.elements[0].color = (0.86, 0.80, 0.68, 1)
cr.elements[1].position = 1.0
cr.elements[1].color = (0.20, 0.42, 0.76, 1)
e = cr.elements.new(0.38)
e.color = (0.62, 0.76, 0.90, 1)
nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

sun = bpy.data.objects.get('Sun_Summit')
if sun is None:
    sd = bpy.data.lights.new('Sun_Summit', 'SUN')
    sun = bpy.data.objects.new('Sun_Summit', sd)
    sc.collection.objects.link(sun)
sun.data.energy = 5.0
sun.data.color = (1.0, 0.93, 0.80)
sun.data.angle = math.radians(2.5)
sun.rotation_euler = (math.radians(50), 0.0, math.radians(30))
fd = bpy.data.lights.new('Fill_Sky', 'SUN')
fd.energy = 1.1
fd.color = (0.72, 0.82, 1.0)
fd.angle = math.radians(15)
fo = bpy.data.objects.new('Fill_Sky', fd)
sc.collection.objects.link(fo)
fo.rotation_euler = (math.radians(62), 0.0, math.radians(210))

sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
sc.render.film_transparent = False
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception as ex:
    print('look', ex)
sc.view_settings.exposure = 0.35
try: sc.eevee.taa_render_samples = 40
except Exception: pass
try: sc.eevee.use_raytracing = True
except Exception: pass
try: sc.eevee.use_shadows = True
except Exception: pass

def to_blender(p):
    return (p[0], -p[2], p[1])

def look_at(cam, pos, target):
    cam.location = Vector(pos)
    d = Vector(target) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

for c in lay['cameras']:
    cid = c['id']
    if ONLY and not any(o in cid for o in ONLY):
        continue
    cd = bpy.data.cameras.new('Cam_' + cid)
    cd.sensor_fit = 'VERTICAL'
    cd.angle = math.radians(c['fov'])
    cd.clip_start = 0.2
    cd.clip_end = 2000
    co = bpy.data.objects.new('Cam_' + cid, cd)
    sc.collection.objects.link(co)
    look_at(co, to_blender(c['position']), to_blender(c['target']))
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.render.filepath = os.path.join(OUT, ID + '_' + cid + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', ID, cid)
print('BATCH RENDER DONE', ID)
