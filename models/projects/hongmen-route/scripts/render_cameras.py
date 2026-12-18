import bpy, json, os, math, sys, time
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = os.path.dirname(HERE); ROOT = os.path.dirname(os.path.dirname(os.path.dirname(PROJ)))
cams = json.load(open(os.path.join(HERE, 'cameras.json'), encoding='utf-8'))
layout = json.load(open(os.path.join(ROOT, 'public', 'models', 'route-layout.json'), encoding='utf-8'))
sc = bpy.context.scene
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGB'
sc.render.image_settings.color_depth = '8'
sc.render.film_transparent = False
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.35
try: sc.eevee.taa_render_samples = 48
except Exception: pass

# ground shadow catcher for renders
gm = bpy.data.materials.get('ink')
me = bpy.data.meshes.new('ground'); me.from_pydata([(-70,-70,-1.86),(70,-70,-1.86),(70,70,-1.86),(-70,70,-1.86)], [], [(0,1,2,3)])
me.materials.append(gm); go = bpy.data.objects.new('ground', me); sc.collection.objects.link(go)

def add_cam(pos, tgt, fov=34.0):
    cd = bpy.data.cameras.new('cam'); cd.sensor_fit = 'VERTICAL'; cd.angle = math.radians(fov); cd.clip_start = 0.05; cd.clip_end = 400.0
    ob = bpy.data.objects.new('cam', cd); sc.collection.objects.link(ob)
    pb = Vector((pos[0], -pos[2], pos[1])); tb = Vector((tgt[0], -tgt[2], tgt[1]))
    ob.location = pb
    ob.rotation_euler = (tb - pb).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = ob
    return ob

which = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['all']
mode = which[0] if which else 'all'
outdir = os.path.join(PROJ, 'renders', 'cam-check')
os.makedirs(outdir, exist_ok=True)
t0 = time.time()
if mode in ('all', 'stops'):
    sc.render.resolution_x = 720; sc.render.resolution_y = 405; sc.render.resolution_percentage = 100
    for st in layout['stops']:
        add_cam(st['camera']['position'], st['camera']['target'])
        sc.render.filepath = os.path.join(outdir, st['id'] + '.png')
        bpy.ops.render.render(write_still=True)
    print('STOPS DONE', round(time.time()-t0, 1))
if mode in ('all', 'hero'):
    add_cam(layout['overviewCamera']['position'], layout['overviewCamera']['target'])
    sc.render.resolution_x = 1600; sc.render.resolution_y = 900; sc.render.resolution_percentage = 100
    try: sc.eevee.taa_render_samples = 64
    except Exception: pass
    sc.render.filepath = os.path.join(PROJ, 'renders', 'hero-overview.png')
    bpy.ops.render.render(write_still=True)
    print('HERO DONE', round(time.time()-t0, 1))