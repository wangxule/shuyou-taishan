# -*- coding: utf-8 -*-
"""batch-mid-b build dispatcher (Blender 5.2, bpy).

Usage (from the repo root):
  "D:\tool\Blender 5.2\blender.exe" -b --factory-startup -P models/v2/projects/batch-mid-b/build.py -- yunbuqiao
  ... -- all
"""
import bpy, sys, os, math, json, time, importlib, struct

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import kit
import materials
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
PUBLIC_MODELS = os.path.join(ROOT, "public", "v2", "models", "landmarks")
PUBLIC_LAYOUT = os.path.join(ROOT, "public", "v2", "layout")

BUILDERS = {
    "yunbuqiao": ("build_yunbuqiao", "build"),
    "wudafusong": ("build_wudafusong", "build"),
    "wangrensong": ("build_wangrensong", "build"),
    "chaoyangdong": ("build_chaoyangdong", "build"),
}


def setup_environment():
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0

    w = bpy.data.worlds.new("Sky_MidB")
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes.get("Background")
    bg.inputs[0].default_value = (0.46, 0.60, 0.78, 1.0)
    bg.inputs[1].default_value = 0.85
    sc.world = w

    sd = bpy.data.lights.new("Sun_MidB", "SUN")
    sd.energy = 4.0
    sd.angle = math.radians(1.6)
    sd.color = (1.0, 0.94, 0.83)
    sun = bpy.data.objects.new("Sun_MidB", sd)
    sc.collection.objects.link(sun)
    sun.rotation_euler = Vector((0.42, 0.55, -0.72)).to_track_quat("-Z", "Y").to_euler()

    sc.render.engine = "BLENDER_EEVEE"
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = -0.35
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    try:
        sc.eevee.taa_render_samples = 24
    except Exception:
        pass
    try:
        sc.eevee.use_raytracing = True
    except Exception:
        pass
    return sc


def add_cameras(cams, default_id):
    sc = bpy.context.scene
    first = None
    for c in cams:
        cd = bpy.data.cameras.new("Cam_" + c["id"])
        cd.sensor_fit = "VERTICAL"
        cd.angle = math.radians(float(c["fov"]))
        cd.clip_start = 0.05
        cd.clip_end = 3000.0
        ob = bpy.data.objects.new("Cam_" + c["id"], cd)
        sc.collection.objects.link(ob)
        p = c["position"]; t = c["target"]
        pb = Vector((p[0], -p[2], p[1]))
        tb = Vector((t[0], -t[2], t[1]))
        ob.location = pb
        ob.rotation_euler = (tb - pb).to_track_quat("-Z", "Y").to_euler()
        if c["id"] == default_id:
            first = ob
    if first is not None:
        sc.camera = first
    return first


def scene_stats():
    sc = bpy.context.scene
    tris = 0; verts = 0; nobj = 0; nmesh = 0
    xs = []; ys = []; zs = []
    for ob in sc.objects:
        if ob.type != "MESH":
            continue
        me = ob.data
        nmesh += 1
        nobj += 1
        verts += len(me.vertices)
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        for v in me.vertices:
            xs.append(v.co.x); ys.append(v.co.z); zs.append(-v.co.y)
    if not xs:
        return None
    return {
        "trianglesRaw": tris,
        "verticesRaw": verts,
        "meshObjects": nmesh,
        "bbox": {"min": [round(min(xs), 3), round(min(ys), 3), round(min(zs), 3)],
                 "max": [round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)]},
    }


def glb_stats(path):
    b = open(path, "rb").read()
    magic, ver, total = struct.unpack_from("<III", b, 0)
    if magic != 0x46546C67:
        raise ValueError("not GLB")
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n].decode("utf-8"))
    tris = 0
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            if (p.get("mode", 4) != 4) or ("POSITION" not in p.get("attributes", {})):
                continue
            idx = p.get("indices")
            cnt = j["accessors"][idx]["count"] if idx is not None else j["accessors"][p["attributes"]["POSITION"]]["count"]
            tris += cnt // 3
    ms = j.get("materials", [])
    return {
        "triangles": tris,
        "materials": len(ms),
        "baseColorTextures": sum(1 for m in ms if m.get("pbrMetallicRoughness", {}).get("baseColorTexture")),
        "normalTextures": sum(1 for m in ms if m.get("normalTexture")),
        "metallicRoughnessTextures": sum(1 for m in ms if m.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture")),
        "emissiveMaterials": sum(1 for m in ms if m.get("emissiveTexture") or any(x > 0 for x in (m.get("emissiveFactor") or []))),
        "alphaMask": sum(1 for m in ms if m.get("alphaMode") == "MASK"),
        "alphaBlend": sum(1 for m in ms if m.get("alphaMode") == "BLEND"),
        "images": len(j.get("images", [])),
        "textures": len(j.get("textures", [])),
        "nodes": len(j.get("nodes", [])),
        "externalImageUris": sum(1 for im in j.get("images", []) if im.get("uri")),
        "bytes": len(b),
        "glbVersion": ver,
    }


def run_one(sid):
    t0 = time.time()
    modname, fnname = BUILDERS[sid]
    kit.clean_scene()
    materials.init_materials()
    mod = importlib.import_module(modname)
    info = getattr(mod, fnname)()
    setup_environment()
    cams = info["cameras"]
    add_cameras(cams, info.get("defaultCamera", cams[0]["id"]))

    outdir = os.path.join(HERE, sid)
    os.makedirs(outdir, exist_ok=True)
    os.makedirs(PUBLIC_MODELS, exist_ok=True)
    os.makedirs(PUBLIC_LAYOUT, exist_ok=True)

    sc = bpy.context.scene
    sc["midb_id"] = sid
    blend_path = os.path.join(outdir, "scene.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    glb_tmp = os.path.join(outdir, sid + ".glb")
    bpy.ops.export_scene.gltf(filepath=glb_tmp, export_format="GLB", export_apply=True,
                              export_yup=True, export_cameras=False, export_lights=False)
    gs = glb_stats(glb_tmp)
    st = scene_stats()

    import shutil
    shutil.copyfile(glb_tmp, os.path.join(PUBLIC_MODELS, sid + ".glb"))

    meta = {
        "id": sid,
        "builtAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "buildSeconds": round(time.time() - t0, 1),
        "cameras": cams,
        "defaultCamera": info.get("defaultCamera", cams[0]["id"]),
        "orbit": info.get("orbit"),
        "originNote": info.get("originNote"),
        "bbox": st["bbox"],
        "dimensionsM": {
            "x": round(st["bbox"]["max"][0] - st["bbox"]["min"][0], 2),
            "y": round(st["bbox"]["max"][1] - st["bbox"]["min"][1], 2),
            "z": round(st["bbox"]["max"][2] - st["bbox"]["min"][2], 2),
        },
        "meshStats": st,
        "glb": gs,
    }
    for extra_key in ("notes", "references", "features"):
        if extra_key in info:
            meta[extra_key] = info[extra_key]
    with open(os.path.join(outdir, "build_meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    with open(os.path.join(outdir, "cameras.json"), "w", encoding="utf-8") as f:
        json.dump(cams, f, ensure_ascii=False, indent=2)
    print("[build] %s done in %.1fs: %d tris, %d bytes" % (sid, time.time() - t0, gs["triangles"], gs["bytes"]))
    return meta


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    which = argv[0] if argv else "all"
    ids = list(BUILDERS) if which == "all" else [which]
    for sid in ids:
        run_one(sid)


if __name__ == "__main__":
    main()