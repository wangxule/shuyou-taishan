# -*- coding: utf-8 -*-
"""Shared helpers for batch-summit-a builds (bixiaci, tianjie, tangmoya)."""
import bpy, os, sys, math, json
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault('BA_PROJECT_DIR', HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import kit

EXTRA_MATS = {
    'rock_cliff': ('#8C7B64', 'rock_cliff.png', 0.0, 0.9),
    'roof_bronze': ('#6E7462', 'roof_bronze.png', 0.3, 0.42),
    'tangmoya_inscription': ('#A79680', 'tangmoya_inscription.png', 0.0, 0.85),
    'carve_tianjie': ('#9B8B73', 'carve_tianjie.png', 0.0, 0.9),
    'carve_yunhai': ('#9B8B73', 'carve_yunhai.png', 0.0, 0.9),
    'carve_biliwanren': ('#9B8B73', 'carve_biliwanren.png', 0.0, 0.9),
    'carve_tianditongyou': ('#9B8B73', 'carve_tianditongyou.png', 0.0, 0.9),
    'carve_zhishenxiaohan': ('#9B8B73', 'carve_zhishenxiaohan.png', 0.0, 0.9),
    'carve_migao': ('#9B8B73', 'carve_migao.png', 0.0, 0.9),
    'carve_yanyan': ('#9B8B73', 'carve_yanyan.png', 0.0, 0.9),
}

def begin():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    import daimiao_lib as DL
    DL.ACCS.clear(); DL.COLL.clear()
    DL.setup_collections()
    kit.init_materials()
    for nm, spec in EXTRA_MATS.items():
        if nm not in kit.MATERIALS:
            kit.MATERIALS[nm] = kit._make_material(nm, spec)
    return DL

def finish(name, rotlist=None, extra=None):
    """Build all accs, rotate contract(Y-up) -> Blender(Z-up), optional rotated pieces, save + export GLB."""
    import daimiao_lib as DL
    for a in DL.ACCS.values():
        a.build_object()
    R = Matrix.Rotation(math.radians(90), 4, 'X')
    for ob in list(bpy.data.objects):
        if ob.type == 'MESH':
            ob.data.transform(R)
    for item in (rotlist or []):
        obname, x0, z0, deg = item
        ob = bpy.data.objects[obname]
        M = Matrix.Translation((x0, -z0, 0)) @ Matrix.Rotation(math.radians(deg), 4, 'Z')
        ob.data.transform(M)
    for ob in bpy.data.objects:
        if ob.type == 'MESH':
            ob.data.update()
    # world + sun for .blend (not exported)
    sc = bpy.context.scene
    w = bpy.data.worlds.new('BatchSky')
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    if bg:
        bg.inputs[0].default_value = (0.42, 0.56, 0.78, 1.0)
        bg.inputs[1].default_value = 0.85
    sc.world = w
    sd = bpy.data.lights.new('Sun_Summit', 'SUN')
    sd.energy = 5.0
    sd.angle = math.radians(2.0)
    sd.color = (1.0, 0.93, 0.82)
    sun = bpy.data.objects.new('Sun_Summit', sd)
    sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0.0, math.radians(30))
    sc.render.engine = 'BLENDER_EEVEE'
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0
    try:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, name + '.blend'))
    except Exception as ex:
        print('save blend err', ex)
    glm = os.path.join(HERE, 'deliverables')
    os.makedirs(glm, exist_ok=True)
    gp = os.path.join(glm, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=gp, export_format='GLB', export_apply=True,
                              export_yup=True, export_cameras=False, export_lights=False,
                              export_extras=False)
    print('EXPORTED', gp, os.path.getsize(gp))
    return gp

def dump_cams(cams, name):
    with open(os.path.join(HERE, 'cameras_' + name + '.json'), 'w', encoding='utf-8') as f:
        json.dump(cams, f, ensure_ascii=False, indent=1)
