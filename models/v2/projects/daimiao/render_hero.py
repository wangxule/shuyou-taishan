# -*- coding: utf-8 -*-
"""Daimiao hero / detail EEVEE lookdev renders with custom cameras and sky.
Usage: blender -b scene.blend -P render_hero.py
Writes to renders/hero/*.png
"""
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'renders', 'hero')
os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene

# ---------- sky: gradient world ----------
w = sc.world or bpy.data.worlds.new('SkyHero')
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
cr.elements[1].color = (0.22, 0.40, 0.70, 1)
e = cr.elements.new(0.38)
e.color = (0.62, 0.74, 0.86, 1)
nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

# ---------- sun & fill ----------
sun = bpy.data.objects.get('Sun_Daimiao')
if sun is None:
    sd = bpy.data.lights.new('Sun_Daimiao', 'SUN')
    sun = bpy.data.objects.new('Sun_Daimiao', sd)
    sc.collection.objects.link(sun)
sun.data.energy = 5.0
sun.data.color = (1.0, 0.93, 0.80)
sun.data.angle = math.radians(2.5)
sun.rotation_euler = (math.radians(50), 0.0, math.radians(30))
# soft fill sun from north-east (cool) so shadowed faces remain readable
fd = bpy.data.lights.new('Fill_Sky', 'SUN')
fd.energy = 1.1
fd.color = (0.72, 0.82, 1.0)
fd.angle = math.radians(15)
fo = bpy.data.objects.new('Fill_Sky', fd)
sc.collection.objects.link(fo)
fo.rotation_euler = (math.radians(62), 0.0, math.radians(210))

# ---------- render settings ----------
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
try:
    sc.eevee.taa_render_samples = 48
except Exception:
    pass
try:
    sc.eevee.use_raytracing = True
except Exception:
    pass
try:
    sc.eevee.use_shadows = True
except Exception:
    pass
try:
    sc.render.use_high_quality_normals = True
except Exception:
    pass

# interior lights (only on for the interior shot)
int_lights = []
def add_int_light(name, loc, energy, color=(1.0, 0.86, 0.66), radius=1.5):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.energy = energy
    ld.color = color
    ld.shadow_soft_size = radius
    o = bpy.data.objects.new(name, ld)
    o.location = to_blender(loc)
    sc.collection.objects.link(o)
    int_lights.append(o)
    return o

def to_blender(p):
    # authored in contract axes (x east, y up, z south) -> Blender (x east, y north, z up)
    return (p[0], -p[2], p[1])

def look_at(cam, pos, target):
    cam.location = Vector(pos)
    d = Vector(target) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

def make_cam(name, pos, target, fov):
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = 'VERTICAL'
    cd.angle = math.radians(fov)
    cd.clip_start = 0.3
    cd.clip_end = 2000
    c = bpy.data.objects.new(name, cd)
    sc.collection.objects.link(c)
    look_at(c, to_blender(pos), to_blender(target))
    return c

SHOTS = [
    ('01_hero_axis_from_south', [0,62,372], [0,6,65], 21.7, (1600, 1000)),
    ('02_hero_iso_southeast', [151,80,322], [0,5,55], 24.3, (1600, 1000)),
    ('03_zhengyangmen_front', [24,11.5,250], [0,9.2,194], 24.4, (1600, 900)),
    ('04_tiankuang_front', [9,12.5,-13], [0,11,-80.8], 25.6, (1600, 900)),
    ('05_tiankuang_threequarter', [36,16,-18], [0,10.5,-81], 23.1, (1600, 900)),
    ('06_tiankuang_close', [12,12.6,-52], [0,11.5,-80.8], 26.8, (1600, 900)),
    ('07_tiankuang_interior', [0,6.65,-72.4], [0,6.2,-84.5], 41.6, (1600, 900)),
    ('08_hanbaiyuan', [64,5.8,122], [71,4.8,96], 27.3, (1400, 800)),
    ('09_daimiaofang', [0,6.8,245], [0,6.2,228], 24.8, (1400, 800)),
    ('10_yaocan_forecourt', [0,8,356], [0,5.5,300], 26, (1400, 800)),
    ('11_corridor_steles', [24.5,3.2,24], [31.4,2,-14], 31.1, (1400, 800)),
    ('12_north_gate_houzai', [0,10.7,-243], [0,9,-194], 22.2, (1400, 800)),
    ('13_east_overview', [161,62,172], [18,5,40], 23.1, (1600, 900)),
    ('14_peitianmen', [0,8.2,130], [0,7,96.3], 23.6, (1400, 800)),
    ('15_bronze_pavilion', [58,5,-144], [48,4.4,-160], 23.6, (1400, 800)),
    ('16_tiankuang_deity_close', [0,7.25,-77.3], [0,6.75,-84.5], 29, (1600, 900)),
    ('17_tiankuang_deity_threequarter', [2.7,7.2,-78.2], [0,6.8,-84.6], 33, (1600, 900)),
]

ONLY_FILTER = None
for _a in sys.argv:
    if _a.startswith('--only='):
        ONLY_FILTER = _a.split('=', 1)[1].split(',')
for (nm, pos, tgt, fov, res) in SHOTS:
    if ONLY_FILTER and not any(o in nm for o in ONLY_FILTER):
        continue
    use_int = ('interior' in nm or 'deity' in nm)
    if use_int:
        for L in int_lights: L.hide_render = False
        if not int_lights:
            add_int_light('Int_Key', (0, 8.8, -79.0), 300, (1.0, 0.86, 0.68), 2.0)
            add_int_light('Int_SideL', (-10, 7.2, -80.0), 200, (1.0, 0.80, 0.6), 2.0)
            add_int_light('Int_SideR', (10, 7.2, -80.0), 200, (1.0, 0.80, 0.6), 2.0)
            add_int_light('Int_Front', (0, 6.0, -74.5), 110, (0.9, 0.9, 1.0), 2.0)
            add_int_light('Int_Shrine', (0, 6.5, -83.2), 170, (1.0, 0.84, 0.6), 1.5)
            add_int_light('Int_Halo', (0, 7.7, -85.9), 45, (1.0, 0.82, 0.5), 0.8)
    else:
        for L in int_lights: L.hide_render = True
    cam = make_cam('cam_' + nm, pos, tgt, fov)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(OUT, nm + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', nm)
print('HERO DONE')
