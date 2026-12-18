# -*- coding: utf-8 -*-
"""batch-lower-a — M2 山麓入门 4 景 (daizongfang, guandimiao, yitianmen, wanxianlou).
Reuses the R2 hongmengong kit (roof/hall/arch/tree/PBR/texture helpers) read-only.
Run:  blender -b --factory-startup -P build.py -- <station_id>
"""
import bpy, os, sys, math, json, random, importlib.util

CDIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(CDIR, "..", "..", "..", ".."))
HM_PATH = os.path.join(ROOT, "models", "v2", "projects", "hongmengong", "build.py")
_spec = importlib.util.spec_from_file_location("hmkit", HM_PATH)
K = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(K)
K.TEX_DIR = os.path.join(CDIR, "textures")
K.TEXMAT.clear()
K.LEAF_ACC.clear()

scene = bpy.context.scene
C_SITE = K.coll("10_Site")
C_STRUCT = K.coll("20_Structure")
C_PLAQUES = K.coll("30_Plaques")
C_TREES = K.coll("40_Trees")
C_DETAIL = K.coll("50_Details")

if "tile_yellow" not in K.MAT:
    K.mat("tile_yellow", (0.62, 0.40, 0.075), 0.30, 0.15)


def leaf_info():
    return [(k, len(a.f), len(a.v)) for k, a in K.LEAF_ACC.items() if a.v]


def realize_leaf_cards(coll=C_TREES):
    for key, a in K.LEAF_ACC.items():
        if not a.v:
            continue
        me = bpy.data.meshes.new("Vegetation_LeafCards_" + key)
        me.from_pydata(a.v, [], a.f)
        me.update()
        uv = me.uv_layers.new(name="UVMap")
        for i, (u, v) in enumerate(a.uv):
            uv.data[i].uv = (u, v)
        me.materials.append(K.leaf_material(key))
        ob = bpy.data.objects.new("Vegetation_LeafCards_" + key, me)
        coll.objects.link(ob)


def trees(mb, specs):
    """specs: [(x,z,gy,h,seed,crown,trunk_r)]"""
    for (x, z, gy, h, sd, cr, tr) in specs:
        K.tree2(mb, x, z, gy, h=h, seed=sd, crown=cr, kind="cypress", trunk_r=tr)


def set_globals(**kw):
    for k, v in kw.items():
        setattr(K, k, v)


def new_cameras(specs):
    for s in specs:
        K.add_camera(s)
    return [bpy.data.objects["Camera_" + s["id"]] for s in specs]


def finalize(sid, cams, exposure=0.25):
    """Convert to Blender Z-up, world UVs, lighting, render, save, export."""
    K.to_blender_axes()
    K.add_world_uvs()
    K.setup_scene()
    # remove the 6 hongmengong cameras created by setup_scene
    for key in ("hero", "detail", "overview", "archways", "aerial", "interior"):
        ob = bpy.data.objects.get("Camera_" + key)
        if ob is not None:
            bpy.data.objects.remove(ob, do_unlink=True)
    cam_objs = new_cameras(cams)
    scene.camera = cam_objs[0]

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
    scene.view_settings.exposure = exposure

    rdir = os.path.join(CDIR, "renders", sid)
    os.makedirs(rdir, exist_ok=True)
    for s, ob in zip(cams, cam_objs):
        scene.camera = ob
        scene.render.filepath = os.path.join(rdir, s["id"] + ".png")
        bpy.ops.render.render(write_still=True)
    scene.camera = cam_objs[0]

    sdir = os.path.join(CDIR, "scenes")
    os.makedirs(sdir, exist_ok=True)
    blend_path = os.path.join(sdir, sid + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_path = os.path.join(CDIR, "deliverables", sid + ".glb")
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    try:
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True,
                                  export_yup=True, export_cameras=False, export_lights=False)
    except TypeError:
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB')

    # stats in contract coords
    xs = []; ys = []; zs = []; tris = 0; verts = 0; nmesh = 0
    for ob in scene.objects:
        if ob.type == 'MESH':
            nmesh += 1
            verts += len(ob.data.vertices)
            for v in ob.data.vertices:
                xs.append(v.co.x); ys.append(v.co.z); zs.append(-v.co.y)
            for p in ob.data.polygons:
                tris += max(0, len(p.vertices) - 2)
    meta = {"id": sid, "triangles": tris, "vertices": verts, "meshObjects": nmesh,
            "objects": len(scene.objects), "materials": len(bpy.data.materials),
            "bytes": os.path.getsize(glb_path),
            "bbox": {"min": [round(min(xs), 3), round(min(ys), 3), round(min(zs), 3)],
                     "max": [round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)]},
            "dimensionsM": {"x": round(max(xs) - min(xs), 2), "y": round(max(ys) - min(ys), 2),
                            "z": round(max(zs) - min(zs), 2)},
            "cameras": cams, "leaf": leaf_info()}
    with open(os.path.join(CDIR, "validation", sid + ".json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    print("STATION_DONE", sid, tris, meta["bytes"], meta["dimensionsM"])


# ============================================================================
# ============================================================================
# 1. 岱宗坊 — 四柱三门全石坊 (通高 7.5 m, 宽 9.8 m, 进深 4.41 m)
# ============================================================================
def build_daizongfang():
    # ---- platform: 16.55 x 14.2 rectangular stone base (0.45 m high) --------
    mb = K.MB("Site_Daizongfang_Platform")
    K.flat_paving(mb, -8.3, 8.3, -7.1, 7.1, 0.45, thick=0.45, strip=False, seed=5)
    mb.box(-8.275, 8.275, 0.0, 0.34, -7.1, 7.1, "stone_grey")
    for sign in (1, -1):
        for k in range(3):
            z0 = sign * (7.1 + k * 0.34); z1 = sign * (7.1 + (k + 1) * 0.34)
            yt = 0.45 - 0.15 * (k + 1)
            mb.box(-4.8, 4.8, 0.0, yt, min(z0, z1), max(z0, z1), "stone_light")
    K.flat_paving(mb, -13.0, 13.0, 8.9, 23.0, 0.0, thick=0.4, strip=True, center_w=3.0, seed=7)
    K.flat_paving(mb, -13.0, 13.0, -23.0, -8.9, 0.0, thick=0.4, strip=True, center_w=3.0, seed=8)
    for (xa, xb) in [(-13.0, -8.3), (8.3, 13.0)]:
        K.flat_paving(mb, xa, xb, -8.9, 8.9, 0.0, thick=0.3, strip=False, seed=9)
    mb.box(-17.0, -13.0, -0.35, -0.02, -23.0, 23.0, "grass")
    mb.box(13.0, 17.0, -0.35, -0.02, -23.0, 23.0, "grass")
    K.realize(mb, C_SITE)

    a = K.MB("Structure_Daizongfang_Arch")
    gy = 0.45
    cols = [-4.18, -1.86, 1.86, 4.18]
    for i, x in enumerate(cols):
        a.box(x - 0.62, x + 0.62, gy, gy + 0.22, -0.62, 0.62, "stone_grey")
        a.box(x - 0.50, x + 0.50, gy + 0.22, gy + 0.34, -0.50, 0.50, "stone_light")
        a.box(x - 0.28, x + 0.28, gy + 0.30, gy + 4.35, -0.28, 0.28, "stone_grey")
        a.box(x - 0.32, x + 0.32, gy + 4.28, gy + 4.42, -0.32, 0.32, "stone_light")
        for sx in (-1, 1):
            K._stone_drum(a, x + sx * 0.52, 0.0, gy, r=0.44, thick=0.26, baseh=0.62, side=sx)
        for sz in (-1, 1):
            y0, y1 = gy, gy + 2.30
            z0, z1 = sz * 1.72, sz * 0.42
            cy_ = (y0 + y1) / 2; cz_ = (z0 + z1) / 2
            ln = math.hypot(y1 - y0, z1 - z0)
            ang = math.degrees(math.atan2(abs(z1 - z0), y1 - y0))
            K.rot_box(a, x, cy_, cz_, 0.36, ln, 0.30, "stone_grey", rx_deg=(-sz) * ang)
            a.box(x - 0.30, x + 0.30, gy, gy + 0.26, sz * 1.86 - 0.28, sz * 1.86 + 0.28, "stone_light")
    a.box(-4.52, 4.52, gy + 4.26, gy + 4.78, -0.34, 0.34, "stone_grey")
    a.box(-4.58, 4.58, gy + 4.26, gy + 4.34, -0.38, 0.38, "stone_light")
    a.box(-4.30, 4.30, gy + 4.76, gy + 5.58, -0.30, 0.30, "stone_light")
    a.box(-4.36, 4.36, gy + 5.54, gy + 5.68, -0.34, 0.34, "stone_grey")
    a.box(-4.52, 4.52, gy + 5.66, gy + 6.06, -0.36, 0.36, "stone_grey")
    for dx in (-3.72, -2.42, -1.05, 1.05, 2.42, 3.72):
        a.box(dx - 0.20, dx + 0.20, gy + 6.04, gy + 6.28, -0.22, 0.22, "stone_grey")
        a.box(dx - 0.27, dx + 0.27, gy + 6.28, gy + 6.42, -0.13, 0.13, "stone_light")
        for ox in (-0.32, 0.0, 0.32):
            a.box(dx + ox - 0.075, dx + ox + 0.075, gy + 6.42, gy + 6.58, -0.11, 0.11, "stone_grey")
    for x in cols:
        for sx in (-1, 1):
            if (x == cols[0] and sx < 0) or (x == cols[-1] and sx > 0):
                continue
            a.box(x + sx * 0.28, x + sx * 0.76, gy + 3.86, gy + 4.26, -0.14, 0.14, "stone_light")
    K.tiled_roof(a, 0.0, 4.4, 2.9, gy + 6.52, gy + 7.50, kind="hard", tile="stone_grey",
                 ridge_mat="stone_dark", row=0.23, corner_up=0.10, nz=7,
                 ornaments=True, edge_ridges=True, rafters=True)
    for sx in (-1, 1):
        a.set_xf(sx * 3.08, 0.0, 0.0)
        K.tiled_roof(a, 0.0, 3.5, 2.5, gy + 6.48, gy + 6.98, kind="hard", tile="stone_grey",
                     ridge_mat="stone_dark", row=0.22, corner_up=0.12, nz=6,
                     ornaments=True, edge_ridges=True, rafters=True)
        a.clear_xf()
    K.realize(a, C_STRUCT)

    # ---- 匾额 / 落款 ----------------------------------------------------------
    K.textured_quad("30_Plaques", "Plaque_Daizongfang", 0.0, gy + 5.18, 0.315, 2.60, 0.80, "S", "plaque_daizongfang")
    K.textured_quad("30_Plaques", "Inscription_Daizongfang_Luokuan", 3.20, gy + 5.12, 0.315, 0.22, 1.10, "S", "inscription_dzf_luokuan")
    # rear plaque (same wording faces north)
    K.textured_quad("30_Plaques", "Plaque_Daizongfang_N", 0.0, gy + 5.18, -0.315, 2.60, 0.80, "N", "plaque_daizongfang")

    # ---- 2 front steles (重修岱宗坊記 / 重修泰山記) ---------------------------
    sm = K.MB("Structure_Daizongfang_Steles")
    for (sx, tk, nm) in [(-4.6, "stele_dzf_chongxiu_fang", "Stele_Dzf_ChongxiuFang"),
                          (4.6, "stele_dzf_chongxiu_taishan", "Stele_Dzf_ChongxiuTaishan")]:
        K.small_stele(sm, sx, 10.4, 0.0, w=0.95, h=2.45)
        K.textured_quad("30_Plaques", nm, sx, 1.42, 10.4 + 0.182, 0.84, 1.82, "S", tk)
    K.realize(sm, C_STRUCT)

    # ---- stone lanterns + old cypresses -------------------------------------
    dm = K.MB("Props_Daizongfang_Lanterns")
    for sx in (-1, 1):
        K.stone_lantern(dm, sx * 5.9, 9.9, 0.0, 1.05)
        K.stone_lantern(dm, sx * 5.9, -9.9, 0.0, 1.05)
    K.realize(dm, C_DETAIL)

    tm = K.MB("Vegetation_Daizongfang_Cypress")
    trees(tm, [
        (-10.9, 6.0, 0.0, 11.5, 1, 3.2, 0.42), (10.9, 6.0, 0.0, 11.0, 2, 3.0, 0.40),
        (-10.9, -5.5, 0.0, 10.5, 3, 2.9, 0.38), (10.9, -5.5, 0.0, 11.0, 4, 2.9, 0.38),
        (-11.5, 15.0, 0.0, 10.0, 5, 2.8, 0.36), (11.5, 15.0, 0.0, 10.5, 6, 2.8, 0.36),
        (-11.8, -15.0, 0.0, 10.0, 7, 2.8, 0.36), (11.8, -15.0, 0.0, 10.0, 8, 2.8, 0.36),
        (-15.2, 2.0, 0.0, 9.5, 12, 2.6, 0.34), (15.2, 2.0, 0.0, 9.5, 13, 2.6, 0.34),
        (-15.4, -8.5, 0.0, 9.5, 18, 2.6, 0.34), (15.4, -8.5, 0.0, 9.5, 19, 2.6, 0.34),
        (-14.0, 10.5, 0.0, 9.5, 20, 2.6, 0.34), (14.0, 10.5, 0.0, 9.5, 24, 2.6, 0.34),
        (-13.0, -16.5, 0.0, 9.0, 25, 2.6, 0.32), (13.0, -16.5, 0.0, 9.0, 31, 2.6, 0.32),
    ])
    K.realize(tm, C_TREES)
    realize_leaf_cards()

    cams = [
        {"id": "hero", "name": "岱宗坊·南面全景", "position": [6.8, 4.2, 17.6], "target": [0.0, 3.4, 0.0], "fov": 46},
        {"id": "detail", "name": "岱宗坊·『岱宗坊』额板与斗拱", "position": [1.2, 5.3, 6.4], "target": [0.0, 5.1, 0.0], "fov": 40},
        {"id": "aerial", "name": "岱宗坊·西南俯瞰", "position": [15.0, 12.0, 15.5], "target": [0.0, 2.8, 0.0], "fov": 46},
        {"id": "north", "name": "岱宗坊·北面", "position": [-6.2, 4.4, -16.5], "target": [0.0, 3.6, 0.0], "fov": 46},
    ]
    return cams


# ============================================================================
# 2. 一天门·孔子登临处 — standalone stone arch group (re-authored from R2)
# ============================================================================
def build_yitianmen():
    set_globals(Y_PLAT=0.0, Y_SOUTH=-1.65, Y_TIANJIE=1.8, Y_NORTH=2.45,
                Z_1TIANMEN=11.8, Z_KONGZI=0.0, Z_TIANJIE=-14.2)
    K.build_yitianmen()
    K.build_kongzi()
    K.build_tianjie()

    # ---- terraces / path / steps --------------------------------------------
    mb = K.MB("Site_Yitianmen_Terrain")
    K.flat_paving(mb, -9.5, 9.5, 5.8, 24.0, -1.65, thick=0.45, strip=True, center_w=2.5, seed=11)
    K.stair_flight(mb, z_top=5.8, z_bottom=0.4, y_top=0.0, y_bottom=-1.65, n=11, width=5.6, edge=0.45)
    K.flat_paving(mb, -5.0, 5.0, -2.7, 0.4, 0.0, thick=0.30, strip=False, seed=21)
    K.stair_flight(mb, z_top=-2.7, z_bottom=-14.2, y_top=0.0, y_bottom=1.8, n=12, width=5.6, edge=0.45)
    K.stair_flight(mb, z_top=-14.2, z_bottom=-24.2, y_top=1.8, y_bottom=2.45, n=4, width=5.6, edge=0.45)
    K.flat_paving(mb, -3.6, 3.6, -32.0, -24.2, 2.45, thick=0.4, strip=True, seed=41)
    # side terrain slabs (grass) stepped to follow the slope
    for (x0, x1) in [(-17.0, -9.5), (9.5, 17.0)]:
        mb.box(x0, x1, -2.1, -1.66, 4.0, 24.0, "grass")
    mb.box(-17.0, -5.0, -0.45, -0.02, -2.7, 4.0, "grass")
    mb.box(5.0, 17.0, -0.45, -0.02, -2.7, 4.0, "grass")
    mb.box(-17.0, -9.5, 0.0, 0.45, -14.2, 4.0, "grass")
    mb.box(9.5, 17.0, 0.0, 0.45, -14.2, 4.0, "grass")
    mb.box(-17.0, -9.5, 1.8, 2.4, -32.0, -14.2, "grass")
    mb.box(9.5, 17.0, 1.8, 2.4, -32.0, -14.2, "grass")
    K.realize(mb, C_SITE)

    # ---- steles: 第一山 / 登高必自 + 一天门东西碑 + 入雲有路(碑阴) ----------
    sm = K.MB("Structure_Yitianmen_Steles")
    for (sx, tk, nm) in [(-6.2, "stele_diyishan", "Stele_Diyishan"),
                          (6.2, "stele_denggaobizi", "Stele_Denggaobizi")]:
        K.small_stele(sm, sx, -1.6, 0.0, w=1.08, h=2.45)
        K.textured_quad("30_Plaques", nm, sx, 1.48, -1.6 + 0.182, 0.96, 1.92, "S", tk)
    for (sx, tk, nm) in [(2.95, "stele_tianxiaqiguan", "Stele_TianxiaQiguan"),
                          (-2.95, "stele_panluqigongchu", "Stele_PanluQigongchu")]:
        K.small_stele(sm, sx, 13.35, -1.65, w=0.86, h=2.12)
        K.textured_quad("30_Plaques", nm, sx, -1.65 + 1.16, 13.35 + 0.18, 0.76, 1.62, "S", tk)
    K.realize(sm, C_STRUCT)
    K.textured_quad("30_Plaques", "Stele_Diyishan_Back", -6.2, 1.48, -1.6 - 0.196, 0.96, 1.92, "N", "stele_ruyunyoulu")

    # ---- wisteria over 孔子登临处 (tube + leaf cards) -------------------------
    vm = K.MB("Vegetation_Yitianmen_Wisteria")
    vp = [(3.0, 0.0, 0.6), (3.2, 1.6, 0.4), (3.0, 3.3, 0.3), (2.6, 5.0, 0.1), (1.6, 5.7, 0.0),
          (0.3, 6.0, 0.0), (-0.9, 6.1, 0.0), (-2.2, 5.6, 0.1)]
    for i in range(len(vp) - 1):
        K.tube(vm, vp[i], vp[i + 1], 0.10 - 0.008 * i, 0.085 - 0.008 * i, "bark", n=6)
    K.realize(vm, C_DETAIL)
    acc = K._leafacc("huai")
    rnd = random.Random(4242)
    for k in range(30):
        xx = -2.8 + 5.6 * k / 29.0 + rnd.uniform(-0.15, 0.15)
        yy = 5.45 + rnd.uniform(0.0, 0.85)
        zz = 0.0 + rnd.uniform(-0.5, 0.3)
        acc.cluster((xx, yy, zz), rnd.uniform(0.42, 0.72), rnd, ncard=2)

    # ---- trees ----------------------------------------------------------------
    tm = K.MB("Vegetation_Yitianmen_Trees")
    trees(tm, [
        (-8.7, 17.0, -1.65, 11.0, 1, 3.0, 0.42), (8.7, 16.4, -1.65, 10.5, 2, 3.0, 0.40),
        (-8.7, 8.2, -1.65, 9.0, 3, 2.7, 0.34), (8.9, 8.0, -1.65, 9.5, 4, 2.7, 0.34),
        (-8.8, -1.4, 0.0, 9.5, 5, 2.8, 0.36), (8.9, -1.6, 0.0, 9.0, 6, 2.7, 0.36),
        (-8.6, -9.5, 0.7, 9.0, 7, 2.7, 0.34), (8.8, -9.7, 0.7, 9.5, 8, 2.8, 0.34),
        (-8.6, -21.0, 1.8, 9.5, 9, 2.7, 0.36), (8.6, -21.0, 1.8, 9.0, 12, 2.7, 0.36),
        (-8.8, -29.0, 2.45, 9.0, 13, 2.6, 0.34), (8.8, -29.0, 2.45, 9.0, 17, 2.6, 0.34),
        (-14.0, 12.0, -1.65, 9.0, 18, 2.5, 0.32), (14.0, 11.5, -1.65, 9.0, 19, 2.5, 0.32),
        (-14.0, -4.0, 0.0, 9.0, 20, 2.5, 0.32), (14.0, -4.5, 0.0, 9.0, 24, 2.5, 0.32),
        (-14.0, -18.0, 1.8, 9.0, 25, 2.5, 0.32), (14.0, -18.0, 1.8, 9.0, 31, 2.5, 0.32),
    ])
    K.realize(tm, C_TREES)
    realize_leaf_cards()

    dm = K.MB("Props_Yitianmen_Lanterns")
    for sx in (-1, 1):
        K.stone_lantern(dm, sx * 3.5, 15.8, -1.65, 1.0)
        K.stone_lantern(dm, sx * 3.5, 8.2, -1.65, 1.0)
    K.realize(dm, C_DETAIL)

    cams = [
        {"id": "hero", "name": "一天门—孔子登临处石坊群（南望北）", "position": [0.8, 1.6, 17.2], "target": [0.0, 0.0, 1.5], "fov": 60},
        {"id": "detail", "name": "孔子登临处坊·『孔子登臨處』额板与柱联", "position": [1.2, 1.6, 5.8], "target": [0.0, 1.6, 0.0], "fov": 52},
        {"id": "tianjie", "name": "天阶坊与北段石阶", "position": [1.0, 3.9, -6.8], "target": [0.0, 3.4, -14.2], "fov": 55},
        {"id": "aerial", "name": "一天门石坊群·西南俯瞰", "position": [22.0, 18.0, 21.0], "target": [0.0, 0.5, -2.0], "fov": 45},
    ]
    return cams


# ============================================================================
# helpers for gates / skirts / lions
# ============================================================================
def arch_wall(mb, zface, hw, top, r, yc, mat, flip=False, base=0.0):
    xs = []
    for i in range(4):
        xs.append(-hw + (hw - r) * i / 4.0)
    for i in range(21):
        th = math.pi * i / 20.0
        xs.append(r * math.cos(th))
    for i in range(4):
        xs.append(r + (hw - r) * i / 4.0)
    xs = sorted(set(round(v, 5) for v in xs))

    def bot(x):
        ax = abs(x)
        if ax < r:
            return yc + math.sqrt(max(0.0, r * r - ax * ax))
        return base
    for i in range(len(xs) - 1):
        xa, xb = xs[i], xs[i + 1]
        ya, yb = bot(xa), bot(xb)
        if flip:
            mb.face([(xb, yb, zface), (xa, ya, zface), (xa, top, zface), (xb, top, zface)], mat)
        else:
            mb.face([(xa, ya, zface), (xb, yb, zface), (xb, top, zface), (xa, top, zface)], mat)


def arch_ring(mb, zface, r, yc, sign, mat="stone_light", w=0.30):
    n = 18
    for i in range(n):
        t0 = math.pi * i / n; t1 = math.pi * (i + 1) / n
        xa0, ya0 = r * math.cos(t0), yc + r * math.sin(t0)
        xa1, ya1 = r * math.cos(t1), yc + r * math.sin(t1)
        xb0, yb0 = (r + w) * math.cos(t0), yc + (r + w) * math.sin(t0)
        xb1, yb1 = (r + w) * math.cos(t1), yc + (r + w) * math.sin(t1)
        zz = zface + sign * 0.035
        mb.face([(xa0, ya0, zz), (xa1, ya1, zz), (xb1, yb1, zz), (xb0, yb0, zz)], mat)
    for sx in (-1, 1):
        mb.box(sx * (r + 0.01), sx * (r + w + 0.02), 0, yc + 0.04, zface - 0.05, zface + 0.05, mat)


def arch_vault(mb, zS, zN, r, yc, mat="stone_grey", nv=16):
    for i in range(nv):
        t0 = math.pi * i / nv; t1 = math.pi * (i + 1) / nv
        x0, y0 = r * math.cos(t0), yc + r * math.sin(t0)
        x1, y1 = r * math.cos(t1), yc + r * math.sin(t1)
        for za, zb in ((zS, zS - 3.5), (zS - 3.5, zN + 3.5), (zN + 3.5, zN)):
            mb.face([(x0, y0, za), (x1, y1, za), (x1, y1, zb), (x0, y0, zb)], mat)


def eave_skirt(mb, cx, cz, W, D, eave, top, tile="tile_yellow", ridge_mat="tile_dark",
               row=0.30, up=0.24, nz=5):
    """重檐 lower skirt roof: 4 sloping strips from the perimeter eaves to the centre top."""
    sides = [("S", (0.0, 1.0), (1.0, 0.0), W, D / 2.0),
             ("N", (0.0, -1.0), (-1.0, 0.0), W, D / 2.0),
             ("E", (1.0, 0.0), (0.0, -1.0), D, W / 2.0),
             ("W", (-1.0, 0.0), (0.0, 1.0), D, W / 2.0)]
    for (nm, outv, rightv, length, run) in sides:
        ox, oz = outv; rx, rz = rightv
        L = length / 2.0

        def P(u, t):
            x = cx + rx * u + ox * run * (1.0 - t)
            z = cz + rz * u + oz * run * (1.0 - t)
            y = eave + (top - eave) * (t ** 1.35) + up * (abs(u) / L) ** 4 * (1 - t) ** 2
            return (x, y, z)
        nxg, nzg = 4, nz
        for i in range(nxg):
            for j in range(nzg):
                u0 = -L + 2 * L * i / nxg; u1 = -L + 2 * L * (i + 1) / nxg
                t0 = j / nzg; t1 = (j + 1) / nzg
                mb.face([P(u0, t0), P(u1, t0), P(u1, t1), P(u0, t1)], "tile_dark")
        u = -L + 0.17
        while u <= L - 0.10:
            for j in range(nzg):
                t0 = j / nzg; t1 = (j + 1) / nzg
                A = (P(u - 0.077, t0)[0], P(u - 0.077, t0)[1] + 0.03, P(u - 0.077, t0)[2])
                Am = (P(u, t0)[0], P(u, t0)[1] + 0.09, P(u, t0)[2])
                Ar = (P(u + 0.077, t0)[0], P(u + 0.077, t0)[1] + 0.03, P(u + 0.077, t0)[2])
                B = (P(u - 0.077, t1)[0], P(u - 0.077, t1)[1] + 0.03, P(u - 0.077, t1)[2])
                Bm = (P(u, t1)[0], P(u, t1)[1] + 0.09, P(u, t1)[2])
                Br = (P(u + 0.077, t1)[0], P(u + 0.077, t1)[1] + 0.03, P(u + 0.077, t1)[2])
                mb.face([A, Am, Bm, B], tile)
                mb.face([Am, Ar, Br, Bm], tile)
            # eave cap
            e0 = P(u, 0.0)
            mb.face([(e0[0] - 0.077, e0[1] - 0.04, e0[2]), (e0[0] + 0.077, e0[1] - 0.04, e0[2]),
                     (e0[0] + 0.077, e0[1] + 0.085, e0[2]), (e0[0] - 0.077, e0[1] + 0.085, e0[2])], ridge_mat)
            u += row
        # eave fascia + corner rafter tips
        for i in range(4):
            u0 = -L + length * i / 4.0; u1 = -L + length * (i + 1) / 4.0
            a0 = P(u0, 0.0); a1 = P(u1, 0.0)
            mb.face([(a0[0], a0[1] - 0.18, a0[2]), (a1[0], a1[1] - 0.18, a1[2]),
                     (a1[0], a1[1], a1[2]), (a0[0], a0[1], a0[2])], "wood_dark")


def lion(mb, x, z, gy, s=1.0, m="stone_light"):
    mb.box(x - 0.42 * s, x + 0.42 * s, gy, gy + 0.5 * s, z - 0.42 * s, z + 0.42 * s, "stone_grey")
    mb.box(x - 0.3 * s, x + 0.3 * s, gy + 0.5 * s, gy + 0.68 * s, z - 0.3 * s, z + 0.3 * s, m)
    K.blob(mb, x, gy + 0.95 * s, z, 0.26 * s, 0.3 * s, 0.24 * s, m, n=10, rings=5)
    K.blob(mb, x, gy + 1.22 * s, z + 0.06 * s, 0.2 * s, 0.22 * s, 0.2 * s, m, n=10, rings=5)
    mb.box(x - 0.14 * s, x + 0.14 * s, gy + 1.28 * s, gy + 1.52 * s, z - 0.14 * s, z + 0.22 * s, "stone_grey")


# ============================================================================
# 3. 关帝庙 — 山门戏楼 / 拜棚 / 配殿 / 正殿 / 后院 / 影壁
# ============================================================================
def build_guandimiao():
    # ---- ground: forecourt paving + lawns -----------------------------------
    mb = K.MB("Site_Guandimiao_Ground")
    K.flat_paving(mb, -8.6, 8.6, 12.8, 23.0, 0.0, thick=0.4, strip=True, center_w=2.6, seed=61)
    K.flat_paving(mb, -13.6, 13.6, -22.0, 12.8, 0.0, thick=0.3, strip=False, seed=62)
    K.flat_paving(mb, -13.6, 13.6, -29.6, -22.0, 0.0, thick=0.3, strip=False, seed=63)
    for (x0, x1) in [(-18.0, -13.6), (13.6, 18.0)]:
        mb.box(x0, x1, -0.3, -0.02, -30.0, 23.0, "grass")
    mb.box(-18.0, 18.0, -0.3, -0.02, 23.0, 27.0, "grass")
    K.realize(mb, C_SITE)

    # ---- 影壁 (10 x 4.55, 青砖, 单脊筒瓦硬山顶) at z=20.2 -------------------
    wb = K.MB("Structure_Guandimiao_Yingbi")
    wb.box(-5.0, 5.0, 0.0, 0.9, 19.9, 20.5, "stone_grey")
    wb.box(-5.0, 5.0, 0.9, 4.35, 19.95, 20.45, "brick_grey")
    wb.box(-5.15, 5.15, 4.3, 4.55, 19.86, 20.54, "tile_dark")
    K.tiled_roof(wb, 20.2, 10.8, 1.5, 4.5, 5.05, kind="hard", tile="tile_grey",
                 ridge_mat="tile_dark", row=0.30, corner_up=0.10, nz=4,
                 ornaments=True, edge_ridges=True, rafters=False)
    K.realize(wb, C_STRUCT)
    K.textured_quad("30_Plaques", "Plaque_ShenweiJuzhen_S", 0.0, 2.75, 20.515, 5.0, 2.0, "S", "plaque_shenweijuzhen")
    K.textured_quad("30_Plaques", "Plaque_ShenweiJuzhen_N", 0.0, 2.75, 19.885, 5.0, 2.0, "N", "plaque_shenweijuzhen")

    # ---- 山门（下层拱门 + 上层阁楼）z 5.0..12.8, 通高 9.5 --------------------
    g = K.MB("Structure_Guandimiao_Shanmen")
    hw = 5.25; zS = 12.8; zN = 5.0; gate_top = 5.55
    arch_wall(g, zS, hw, gate_top, 1.5, 1.7, "red_plaster", False)
    arch_wall(g, zN, hw, gate_top, 1.5, 1.7, "red_plaster", True)
    g.box(-hw, -hw + 0.4, 0, gate_top, zN, zS, "red_plaster")
    g.box(hw - 0.4, hw, 0, gate_top, zN, zS, "red_plaster")
    g.box(-hw - 0.08, hw + 0.08, gate_top - 0.14, gate_top, zN - 0.08, zS + 0.08, "stone_grey")
    arch_ring(g, zS, 1.5, 1.7, 1, "stone_light", 0.30)
    arch_ring(g, zN, 1.5, 1.7, -1, "stone_light", 0.30)
    arch_vault(g, zS, zN, 1.5, 1.7, "stone_grey", 14)
    # square side windows on south face
    for sx in (-1, 1):
        g.box(sx * 3.45 - 0.5, sx * 3.45 + 0.5, 1.8, 2.8, zS - 0.04, zS + 0.04, "wood_dark")
        g.box(sx * 3.45 - 0.58, sx * 3.45 + 0.58, 1.72, 2.88, zS - 0.02, zS + 0.06, "stone_light")
    K.realize(g, C_STRUCT)
    # upper storey: 3 bays, 卷棚重檐硬山顶 — via hall (floor=gate_top)
    hub = K.MB("Structure_Guandimiao_Shanmen_Upper")
    hub.set_xf(0.0, 8.9, 0.0)
    K.hall(hub, "20_Structure", W=9.4, D=5.6, floor=gate_top, plat=0.30, eave=8.0, ridge=9.50,
           bays=[2.9, 3.6, 2.9], porch=1.4, porch_eave=7.5, porch_ridge=8.4,
           roof_kind="rolled", wall_mat="red_plaster", gable_mat="brick_grey",
           door_bay=1, window_bays=(0, 2), door_h=2.2,
           plaque_tex="plaque_guandimiao", plaque_w=1.8, plaque_h=0.62,
           plaque_y=7.22, plaque_on_beam=True, plaque_name="Plaque_Guandimiao",
           step_w=2.8, column_r=0.17)
    hub.clear_xf()
    K.realize(hub, C_STRUCT)

    # ---- 戏台 (四柱方亭式卷棚歇山, 接山门北侧, 面向北院) ---------------------
    t = K.MB("Structure_Guandimiao_Xitai")
    t.box(-3.1, 3.1, 0.0, 1.05, 1.2, 5.0, "stone_grey")
    t.box(-3.1, 3.1, 1.05, 1.12, 1.2, 5.0, "wood_red")
    for sx in (-1, 1):
        for zz in (1.65, 4.55):
            t.box(sx * 2.7 - 0.16, sx * 2.7 + 0.16, 1.12, 3.95, zz - 0.16, zz + 0.16, "wood_red")
            t.box(sx * 2.7 - 0.24, sx * 2.7 + 0.24, 1.12, 1.28, zz - 0.24, zz + 0.24, "stone_light")
    t.box(-2.95, 2.95, 3.85, 4.10, 1.55, 1.8, "wood_red")
    t.box(-2.95, 2.95, 3.85, 4.10, 4.4, 4.65, "wood_red")
    for sx in (-1, 1):
        t.box(sx * 2.7 - 0.1, sx * 2.7 + 0.1, 3.8, 4.05, 1.65, 4.55, "wood_red")
    K.tiled_roof(t, 3.1, 6.8, 4.5, 4.05, 5.35, kind="rolled", corner_up=0.30,
                 row=0.30, nz=5)
    # steps on north side (facing courtyard)
    for k in range(3):
        t.box(-1.6, 1.6, 0.0, 1.05 - k * 0.2, 1.2 - (k + 1) * 0.3, 1.2 - k * 0.3, "stone_light")
    K.realize(t, C_STRUCT)

    # ---- 拜棚 (9.56 x 7.1 x 6.4, 单脊悬山, 四角方形石柱) --------------------
    b = K.MB("Structure_Guandimiao_Baipeng")
    b.set_xf(0.0, -3.6, 0.0)
    K.hall(b, "20_Structure", W=9.56, D=7.1, floor=0.0, plat=0.50, eave=4.5, ridge=6.40,
           bays=[2.95, 3.66, 2.95], porch=1.35, porch_eave=4.05, porch_ridge=5.05,
           wall_mat="red_plaster", gable_mat="brick_grey",
           door_bay=1, window_bays=(0, 2), open_center=True,
           door_h=2.45, window_bottom=0.95, window_top=2.42,
           plaque_tex=None, step_w=3.6, column_r=0.19)
    b.clear_xf()
    K.realize(b, C_STRUCT)

    # ---- 东/西配殿 (各 10.75 x 7.7 x 7.0, facing courtyard) ------------------
    for (cx_, rot) in [(8.7, 270.0), (-8.7, 90.0)]:
        p = K.MB("Structure_Guandimiao_Peidian_" + ("E" if cx_ > 0 else "W"))
        p.set_xf(cx_, -4.0, rot)
        K.hall(p, "20_Structure", W=10.75, D=7.7, floor=0.0, plat=0.55, eave=4.9, ridge=7.0,
               bays=[3.3, 4.15, 3.3], porch=1.25, porch_eave=4.40, porch_ridge=5.45,
               wall_mat="red_plaster", gable_mat="brick_grey",
               door_bay=1, window_bays=(0, 2), door_h=2.45,
               window_bottom=0.95, window_top=2.42,
               plaque_tex=None, step_w=3.4, column_r=0.19)
        p.clear_xf()
        K.realize(p, C_STRUCT)

    # ---- 正殿 (12.05 x 11.2 x 10.0, 五脊硬山, 前后廊) ------------------------
    m = K.MB("Structure_Guandimiao_Zhengdian")
    m.set_xf(0.0, -15.6, 0.0)
    K.hall(m, "20_Structure", W=12.05, D=11.2, floor=0.0, plat=0.80, eave=6.55, ridge=10.0,
           bays=[3.65, 4.75, 3.65], porch=1.65, porch_eave=5.95, porch_ridge=7.35,
           wall_mat="red_plaster", gable_mat="brick_grey",
           door_bay=1, window_bays=(0, 2), open_center=False,
           door_h=2.85, window_bottom=1.0, window_top=2.65,
           plaque_tex=None, step_w=4.4, column_r=0.22)
    m.clear_xf()
    K.realize(m, C_STRUCT)

    # ---- 后院: 后殿 + 厢房 + walls -------------------------------------------
    q = K.MB("Structure_Guandimiao_Houdian")
    q.set_xf(0.0, -26.5, 0.0)
    K.hall(q, "20_Structure", W=10.15, D=6.0, floor=0.0, plat=0.45, eave=4.75, ridge=7.30,
           bays=[3.0, 4.15, 3.0], porch=1.1, porch_eave=4.30, porch_ridge=5.35,
           wall_mat="red_plaster", gable_mat="brick_grey",
           door_bay=1, window_bays=(0, 2), door_h=2.3,
           plaque_tex=None, step_w=3.2, column_r=0.18)
    q.clear_xf()
    for (cx_, rot) in [(7.0, 270.0), (-7.0, 90.0)]:
        q.set_xf(cx_, -25.0, rot)
        K.hall(q, "20_Structure", W=5.6, D=3.4, floor=0.0, plat=0.22, eave=3.4, ridge=4.8,
               bays=[1.7, 2.2, 1.7], wall_mat="red_plaster", gable_mat="brick_grey",
               door_bay=1, window_bays=(0, 2), door_h=2.1, plaque_tex=None,
               step_w=1.8, column_r=0.14, dougong=False)
    q.clear_xf()
    K.realize(q, C_STRUCT)

    # ---- courtyard walls ------------------------------------------------------
    wm = K.MB("Structure_Guandimiao_Walls")
    for xc in (-14.3, 14.3):
        K.wall_z(wm, -30.5, 12.8, xc, 0.0, 3.2)
    K.wall_x(wm, -14.3, -5.25, 12.8, 0.0, 3.2)
    K.wall_x(wm, 5.25, 14.3, 12.8, 0.0, 3.2)
    K.wall_x(wm, -14.3, 14.3, -30.5, 0.0, 3.2)
    K.wall_x(wm, -14.3, -4.0, -22.5, 0.0, 3.0)
    K.wall_x(wm, 4.0, 14.3, -22.5, 0.0, 3.0)
    K.realize(wm, C_STRUCT)

    # ---- 西院·山西会馆 (示意; 大部分已改建) -----------------------------------
    xw = K.MB("Structure_Guandimiao_ShanxiHuiguan")
    K.wall_z(xw, -12.0, 7.0, -28.5, 0.0, 3.0)
    K.wall_x(xw, -28.5, -14.3, -12.0, 0.0, 3.0)
    K.wall_x(xw, -28.5, -14.3, 7.0, 0.0, 3.0)
    xw.set_xf(-21.4, -2.5, 0.0)
    K.hall(xw, "20_Structure", W=9.2, D=5.8, floor=0.0, plat=0.35, eave=4.4, ridge=6.4,
           bays=[2.8, 3.6, 2.8], porch=1.1, porch_eave=3.9, porch_ridge=4.9,
           wall_mat="red_plaster", gable_mat="brick_grey", door_bay=1,
           window_bays=(0, 2), door_h=2.3, plaque_tex="plaque_shanxihuiguan",
           plaque_w=1.7, plaque_h=0.55, plaque_y=3.65, plaque_name="Plaque_Shanxi",
           step_w=3.0, column_r=0.18)
    xw.clear_xf()
    K.realize(xw, C_STRUCT)

    # ---- lion, censers, lanterns, steles --------------------------------------
    dm = K.MB("Props_Guandimiao")
    for sx in (-1, 1):
        lion(dm, sx * 3.5, 15.4, 0.0, s=1.0)
    K.censer(dm, 0.0, -6.35, 0.0, 1.15)
    K.censer(dm, 0.0, 14.2, 0.0, 0.7)
    for sx in (-1, 1):
        K.stone_lantern(dm, sx * 4.6, 15.2, 0.0, 1.0)
        K.stone_lantern(dm, sx * 4.0, 0.8, 0.0, 1.0)
    # 汉柏第一 stele near the big cypress
    K.small_stele(dm, -6.9, 11.6, 0.0, w=0.72, h=1.75)
    K.textured_quad("30_Plaques", "Stele_HanbaiDiyi", -6.9, 0.0 + 1.03, 11.6 + 0.18, 0.58, 1.2, "S", "stele_hanbai_diyi")
    for (sx, zz) in [(-7.6, 3.0), (7.6, 3.0), (-7.6, -5.0), (7.6, -5.0)]:
        K.small_stele(dm, sx, zz, 0.0, w=0.72, h=1.6)
    K.realize(dm, C_DETAIL)

    # ---- ancient trees: 汉柏第一 (cypress), 龙凤槐 x2 (huai), more cypress -----
    tm = K.MB("Vegetation_Guandimiao_Trees")
    trees(tm, [
        (-6.9, 10.3, 0.0, 12.5, 3, 3.5, 0.55),   # 汉柏第一 (big old cypress)
        (6.8, 15.0, 0.0, 10.0, 10, 3.2, 0.42),   # 龙凤槐 (huai, seed 10)
        (-7.0, 15.0, 0.0, 9.6, 11, 3.1, 0.40),   # 龙凤槐 (huai, seed 11)
        (-10.5, 7.5, 0.0, 9.0, 6, 2.7, 0.36),
        (10.5, 7.0, 0.0, 9.5, 7, 2.8, 0.36),
        (-10.8, 0.0, 0.0, 9.5, 12, 2.8, 0.36),
        (10.8, -1.0, 0.0, 9.0, 13, 2.7, 0.36),
        (11.8, -14.0, 0.0, 10.0, 8, 2.8, 0.36),
        (-11.8, -17.0, 0.0, 9.5, 9, 2.7, 0.34),
        (11.0, -26.0, 0.0, 9.5, 17, 2.7, 0.34),
        (-11.0, -26.0, 0.0, 9.0, 18, 2.6, 0.34),
        (-22.0, 7.6, 0.0, 9.0, 19, 2.7, 0.34),
        (-25.5, -8.5, 0.0, 9.0, 20, 2.6, 0.34),
    ])
    K.realize(tm, C_TREES)
    realize_leaf_cards()

    cams = [
        {"id": "hero", "name": "关帝庙·山门与露台（南望北）", "position": [1.6, 5.0, 19.6], "target": [0.0, 4.6, 12.8], "fov": 66},
        {"id": "gate", "name": "山门·『關帝廟』匾与戏台", "position": [-4.6, 5.0, 18.2], "target": [0.0, 4.4, 12.8], "fov": 58},
        {"id": "detail", "name": "影壁·『神威巨鎮』", "position": [0.8, 3.2, 26.6], "target": [0.0, 2.8, 20.2], "fov": 42},
        {"id": "courtyard", "name": "正殿·五脊硬山（越拜棚俯瞰）", "position": [3.0, 8.6, -4.5], "target": [0.0, 4.8, -15.6], "fov": 52},
        {"id": "aerial", "name": "关帝庙·西南俯瞰", "position": [22.0, 18.0, 25.0], "target": [0.0, 3.0, -5.0], "fov": 50},
    ]
    return cams


# ============================================================================
# 4. 万仙楼 — 跨道门楼: 石砌门洞 (17.4 x 13.65 x 4.4) + 上层三间重檐歇山黄琉璃瓦
# ============================================================================
def build_wanxianlou():
    mb = K.MB("Site_Wanxianlou_Ground")
    K.flat_paving(mb, -7.0, 7.0, -22.0, 23.0, 0.0, thick=0.4, strip=True, center_w=2.6, seed=71)
    for (x0, x1) in [(-18.0, -7.0), (7.0, 18.0)]:
        mb.box(x0, x1, -0.3, -0.02, -24.0, 24.0, "grass")
    K.realize(mb, C_SITE)

    W, D, top = 17.4, 13.65, 4.4
    hw, hd = W / 2.0, D / 2.0
    r, yc = 1.45, 1.95
    a = K.MB("Structure_Wanxianlou_GateTower")
    arch_wall(a, hd, hw, top, r, yc, "stone_grey", False)
    arch_wall(a, -hd, hw, top, r, yc, "stone_grey", True)
    a.box(-hw, -hw + 0.45, 0, top, -hd, hd, "stone_grey")
    a.box(hw - 0.45, hw, 0, top, -hd, hd, "stone_grey")
    a.box(-hw - 0.12, hw + 0.12, top - 0.18, top + 0.10, -hd - 0.12, hd + 0.12, "stone_light")
    arch_ring(a, hd, r, yc, 1, "stone_light", 0.34)
    arch_ring(a, -hd, r, yc, -1, "stone_light", 0.34)
    arch_vault(a, hd, -hd, r, yc, "stone_grey", 16)
    # tunnel floor slabs
    a.box(-r, r, -0.02, 0.02, -hd, hd, "paving_c")
    # 63 明代题名碑 small tablets on the outer gate walls (示意, 文未录)
    k = 0
    for sx in (-1, 1):
        for row in range(3):
            for col in range(7):
                zz = -6.0 + col * 2.0
                yy = 0.55 + row * 0.9
                x0 = sx * (hw + 0.015) - (0.02 if sx > 0 else -0.02)
                x1 = sx * (hw + 0.075) - (0.02 if sx > 0 else -0.02)
                a.box(min(x0, x1), max(x0, x1), yy, yy + 0.72, zz - 0.32, zz + 0.32, "stone_light")
                k += 1
    for sx in (-1, 1):
        for row in range(3):
            for col in range(4 if sx < 0 else 3):
                xx = sx * (2.2 + col * 0.72)
                yy = 0.55 + row * 0.9
                a.face([(xx - 0.3, yy, hd + 0.045), (xx + 0.3, yy, hd + 0.045),
                        (xx + 0.3, yy + 0.72, hd + 0.045), (xx - 0.3, yy + 0.72, hd + 0.045)], "stone_light")
                k += 1
    print("title tablets", k)
    # 隐真洞 on the east side of the gate (small arched niche)
    a.box(hw + 0.02, hw + 0.10, 0.25, 2.1, 1.4, 3.4, "void")
    a.box(hw + 0.0, hw + 0.14, 2.1, 2.45, 1.1, 3.7, "stone_light")
    K.realize(a, C_STRUCT)

    # ---- brick balustrade around the top platform ----------------------------
    bal = K.MB("Structure_Wanxianlou_Balustrade")
    for side in ("S", "N"):
        zc = (hd - 0.22) * (1 if side == "S" else -1)
        bal.box(-hw + 0.1, hw - 0.1, top, top + 0.16, zc - 0.12, zc + 0.12, "brick_blue")
        bal.box(-hw + 0.1, hw - 0.1, top + 0.86, top + 1.0, zc - 0.14, zc + 0.14, "brick_blue")
        n = 10
        for i in range(n + 1):
            px = -hw + 0.1 + (W - 0.2) * i / n
            bal.box(px - 0.14, px + 0.14, top, top + 1.10, zc - 0.16, zc + 0.16, "brick_blue")
            bal.box(px - 0.19, px + 0.19, top + 1.10, top + 1.20, zc - 0.20, zc + 0.20, "stone_light")
        for i in range(n):
            xa = -hw + 0.1 + (W - 0.2) * i / n + 0.22
            xb = -hw + 0.1 + (W - 0.2) * (i + 1) / n - 0.22
            for kk in range(3):
                cx2 = xa + (xb - xa) * (kk + 0.5) / 3.0
                K.rot_box(bal, cx2 - 0.11, top + 0.51, zc, 0.40, 0.09, 0.09, "brick_blue", ry_deg=45)
                K.rot_box(bal, cx2 + 0.11, top + 0.51, zc, 0.40, 0.09, 0.09, "brick_blue", ry_deg=-45)
    for sx in (-1, 1):
        xc = sx * (hw - 0.25)
        bal.box(xc - 0.12, xc + 0.12, top, top + 1.0, -hd + 0.5, hd - 0.5, "brick_blue")
    K.realize(bal, C_STRUCT)

    # ---- upper pavilion: 3 bays 13 x 6.3, 重檐歇山, 黄琉璃瓦 -------------------
    up = K.MB("Structure_Wanxianlou_UpperPavilion")
    up.set_xf(0.0, 0.0, 0.0)
    _ot = K.tiled_roof; _oh = K.MAT.get("tile_hi")
    K.tiled_roof = lambda *aa, **kk: _ot(*aa, **{**kk, "tile": "tile_yellow", "ridge_mat": "tile_yellow"})
    if _oh is not None:
        K.MAT["tile_hi"] = K.MAT["tile_yellow"]
    K.hall(up, "20_Structure", W=13.0, D=6.3, floor=top, plat=0.30, eave=8.05, ridge=11.0,
           bays=[4.1, 4.8, 4.1], porch=0.0,
           wall_mat="red_plaster", gable_mat="red_plaster",
           door_bay=1, window_bays=(0, 2), door_h=2.5,
           window_bottom=1.0, window_top=2.45,
           plaque_tex="plaque_jinghuiqunzhen", plaque_w=2.05, plaque_h=0.66,
           plaque_y=7.3, plaque_on_beam=True, plaque_name="Plaque_JinghuiQunzhen",
           step_w=3.6, column_r=0.21)
    K.tiled_roof = _ot
    if _oh is not None:
        K.MAT["tile_hi"] = _oh
    up.clear_xf()
    K.realize(up, C_STRUCT)

    # lower eave skirt (重檐) + front double-step veranda columns
    sk = K.MB("Structure_Wanxianlou_LowerEave")
    eave_skirt(sk, 0.0, 0.0, 15.8, 9.4, 6.75, 8.25, tile="tile_yellow", ridge_mat="tile_dark",
               row=0.30, up=0.28, nz=5)
    # front veranda floor + 4 columns + beam
    sk.box(-6.6, 6.6, top + 0.30, top + 0.42, 3.15, 5.0, "stone_light")
    for sx in (-1, 1):
        for xx in (2.0, 5.9):
            sk.box(sx * xx - 0.16, sx * xx + 0.16, top + 0.42, 6.75, 4.62, 4.94, "wood_red")
            sk.box(sx * xx - 0.25, sx * xx + 0.25, top + 0.42, top + 0.58, 4.55, 5.0, "stone_light")
    sk.box(-6.2, 6.2, 6.42, 6.78, 4.66, 5.02, "paint_blue")
    sk.box(-6.2, 6.2, 6.78, 6.9, 4.64, 5.04, "wood_red")
    # corner wind bells (4)
    for sx in (-1, 1):
        for sz in (-1, 1):
            K.tube(sk, (sx * 7.5, 6.6, sz * 4.3), (sx * 7.5, 6.2, sz * 4.3), 0.02, 0.02, "gold", 5)
            K.blob(sk, sx * 7.5, 6.08, sz * 4.3, 0.07, 0.10, 0.07, "gold", n=8, rings=4)
    K.realize(sk, C_STRUCT)

    # ---- stairs to the top at NE corner -------------------------------------
    st = K.MB("Structure_Wanxianlou_NEStairs")
    for i in range(20):
        yy = (i + 1) * top / 20.0
        zz0 = -9.4 + i * 0.23
        st.box(hw + 0.05, hw + 1.35, 0.0, yy, zz0, zz0 + 0.23, "stone_light")
    st.box(hw + 1.35, hw + 1.55, 0.0, top + 0.9, -9.4, -4.6, "stone_grey")
    K.realize(st, C_STRUCT)

    # ---- plaques: 南 萬仙樓, 北 謝恩處, 東 隱真洞 ---------------------------
    K.plaque("30_Plaques", "Plaque_Wanxianlou_S", 0.0, 3.83, hd + 0.06, 1.80, 0.82, "S", "plaque_wanxianlou")
    K.plaque("30_Plaques", "Plaque_Xieenchu_N", 0.0, 3.83, -hd - 0.06, 1.80, 0.82, "N", "plaque_xieenchu")
    K.textured_quad("30_Plaques", "Plaque_Yinzhendong", hw + 0.12, 2.65, 2.4, 0.82, 0.40, "E", "plaque_yinzhen")

    # ---- trees: 三义柏 etc. -------------------------------------------------
    tm = K.MB("Vegetation_Wanxianlou_Trees")
    trees(tm, [
        (-10.6, 8.0, 0.0, 11.0, 3, 3.1, 0.42),
        (-11.6, -8.4, 0.0, 10.5, 5, 3.0, 0.40), (11.6, -7.6, 0.0, 10.5, 6, 3.0, 0.40),
        (-12.4, -16.0, 0.0, 10.0, 7, 2.8, 0.38), (12.2, -16.5, 0.0, 10.0, 8, 2.8, 0.38),
        (-13.6, 14.5, 0.0, 10.0, 9, 2.8, 0.36), (-8.4, 17.8, 0.0, 9.0, 13, 2.6, 0.34),
        (15.0, 12.4, 0.0, 9.5, 17, 2.6, 0.34), (-15.0, 1.0, 0.0, 9.5, 18, 2.7, 0.36),
        (15.0, -1.0, 0.0, 9.5, 19, 2.7, 0.36),
    ])
    K.realize(tm, C_TREES)
    realize_leaf_cards()

    dm = K.MB("Props_Wanxianlou")
    for sx in (-1, 1):
        K.stone_lantern(dm, sx * 4.6, 16.5, 0.0, 1.0)
        K.stone_lantern(dm, sx * 4.6, -16.5, 0.0, 1.0)
    K.censer(dm, 0.0, 12.4, 0.0, 0.8)
    K.realize(dm, C_DETAIL)

    cams = [
        {"id": "hero", "name": "万仙楼·西南仰望", "position": [9.2, 5.4, 23.0], "target": [0.0, 5.2, 0.0], "fov": 46},
        {"id": "detail", "name": "万仙楼·拱门『萬仙樓』石额", "position": [1.0, 2.2, 12.4], "target": [0.0, 2.0, 0.0], "fov": 52},
        {"id": "north", "name": "万仙楼·北面『謝恩處』", "position": [-0.8, 2.1, -21.0], "target": [0.0, 2.0, 0.0], "fov": 52},
        {"id": "aerial", "name": "万仙楼·西北俯瞰", "position": [23.0, 19.0, 25.0], "target": [0.0, 3.2, 0.0], "fov": 46},
    ]
    return cams


# ============================================================================
def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    sid = argv[0] if argv else "daizongfang"
    fn = {"daizongfang": build_daizongfang, "guandimiao": build_guandimiao,
          "yitianmen": build_yitianmen, "wanxianlou": build_wanxianlou}[sid]
    cams = fn()
    finalize(sid, cams)


if __name__ == "__main__":
    main()

