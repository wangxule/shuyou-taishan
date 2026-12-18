# -*- coding: utf-8 -*-
"""Shared local-site helpers for batch-upper-a (world/sun, terrain mesh, stairs, balustrades)."""
import bpy, math, os, random
import numpy as np
from mathutils import Vector
import r2lib as L
from build_kit import MB, hex_lin, add_text_mb, bar, blob, rock, obox

HERE = os.path.dirname(os.path.abspath(__file__))


def setup_world_sun(tag="UpperA", sun_rot_deg=215.0):
    sc = bpy.context.scene
    world = bpy.data.worlds.new("World_" + tag)
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_elevation = math.radians(26.0)
    sky.sun_rotation = math.radians(sun_rot_deg)
    sky.sun_disc = False
    sky.altitude = 1200.0
    sky.air_density = 1.0
    sky.aerosol_density = 1.6
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.30

    sd = bpy.data.lights.new("Sun_" + tag, type="SUN")
    sd.energy = 3.4
    sd.angle = math.radians(1.5)
    sd.color = (1.0, 0.915, 0.79)
    so = bpy.data.objects.new("Sun_" + tag, sd)
    sc.collection.objects.link(so)
    so.rotation_euler = Vector((0.42, 0.55, -0.72)).to_track_quat("-Z", "Y").to_euler()

    sc.render.engine = "BLENDER_EEVEE"
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = -0.65
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.resolution_x = 1440
    sc.render.resolution_y = 810
    sc.eevee.taa_render_samples = 40
    try:
        sc.eevee.use_raytracing = True
    except Exception:
        pass
    return sc


def make_grid_mesh(name, XX, ZZ, Y, COL, UV, coll):
    """Terrain-style grid mesh: vertex colours + UV + terrain_vc material (cliff texture * tint)."""
    nz, nx = Y.shape
    verts = [(float(XX[j, i]), -float(ZZ[j, i]), float(Y[j, i])) for j in range(nz) for i in range(nx)]
    faces = []
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i; b = j * nx + i + 1; c = (j + 1) * nx + i + 1; d = (j + 1) * nx + i
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(L.MATS["terrain_vc"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update()
    uvl = me.uv_layers.new(name="UVMap")
    _vi = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", _vi)
    _uv = np.asarray(UV, dtype=np.float32).reshape(-1, 2)[_vi]
    uvl.data.foreach_set("uv", _uv.ravel())
    att = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    cc = np.zeros((nz * nx, 4), dtype=np.float32)
    cc[:, 0:3] = COL.reshape(-1, 3)
    cc[:, 3] = 1.0
    att.data.foreach_set("color", cc.ravel())
    try:
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
    except Exception:
        pass
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def add_steps(mb, SC, s_lo, s_hi, ypath, wfn, rng, tread=0.30):
    """Stair run ascending toward north (s increasing -> z decreasing). Individual slab-split treads + risers."""
    tops = ["step_top_a", "step_top_b", "step_top_c", "step_top_warm"]
    risers = ["step_riser_a", "step_riser_b"]
    n = max(1, int(round((s_hi - s_lo) / tread)))
    ts = (s_hi - s_lo) / n
    for i in range(n):
        s0 = s_lo + i * ts; s1 = s0 + ts
        y0 = float(ypath(s0)); y1 = float(ypath(s1))
        if y1 - y0 < 1e-4:
            continue
        w = float(wfn((s0 + s1) * 0.5)); hw = w / 2
        z0 = SC - s0; z1 = SC - s1
        nsl = max(3, int(round(w / 1.05)))
        wts = [rng.uniform(0.72, 1.28) for _ in range(nsl)]
        sw = sum(wts); edges = [-hw]; acc = 0.0
        for ww in wts[:-1]:
            acc += ww / sw * w; edges.append(-hw + acc)
        edges.append(hw)
        for k in range(nsl):
            a = edges[k]; b = edges[k + 1]
            tm = rng.choice(tops); rm = rng.choice(risers)
            mb.quad((a, y1, z0), (b, y1, z0), (b, y1, z1), (a, y1, z1), tm, smooth=False)
            mb.quad((a, y0, z0), (b, y0, z0), (b, y1, z0), (a, y1, z0), rm, smooth=False)


def add_landing(mb, SC, s_lo, s_hi, yval, wfn, rng, step=0.9, nc=5):
    """Paved landing strip at constant y."""
    matpool = ["pave_a", "pave_b", "pave_c", "pave_warm", "pave_dark"]
    s = s_lo
    while s < s_hi - 1e-6:
        s1 = min(s_hi, s + step)
        z0 = SC - s; z1 = SC - s1
        w0 = float(wfn(s)); w1 = float(wfn(s1))
        for k in range(nc):
            u0 = -0.5 + k / nc; u1 = -0.5 + (k + 1) / nc
            a0 = u0 * w0; b0 = u1 * w0; a1 = u0 * w1; b1 = u1 * w1
            mb.quad((a0, yval, z0), (b0, yval, z0), (b1, yval, z1), (a1, yval, z1),
                    rng.choice(matpool), smooth=False)
        s = s1


def build_balustrade(coll, station, s_lo, s_hi, rng, name="Balustrade", step=1.3):
    """Stone parapet + posts + green iron handrail following a local station function."""
    mb = MB(name + "_Stone")
    mr = MB(name + "_Handrail")
    S = np.arange(s_lo, s_hi + 1e-6, step)
    vals = np.array([station(float(s)) for s in S])
    X, Z, Y, HD, W = vals[:, 0], vals[:, 1], vals[:, 2], vals[:, 3], vals[:, 4]
    n = len(S)

    def lp(i, side, o):
        a = math.radians(float(HD[i]))
        return X[i] + side * o * math.cos(a), Z[i] + side * o * math.sin(a)

    for side in (-1, 1):
        for i in range(n - 1):
            w0 = max(float(W[i]), 2.2); w1 = max(float(W[i + 1]), 2.2)
            oi0, oi1 = w0 / 2 + 0.02, w1 / 2 + 0.02
            oo0, oo1 = w0 / 2 + 0.34, w1 / 2 + 0.34
            xi0, zi0 = lp(i, side, oi0); xi1, zi1 = lp(i + 1, side, oi1)
            xo0, zo0 = lp(i, side, oo0); xo1, zo1 = lp(i + 1, side, oo1)
            y0 = float(Y[i]); y1 = float(Y[i + 1])
            p_ib0 = (xi0, y0 - 0.35, zi0); p_ib1 = (xi1, y1 - 0.35, zi1)
            p_it0 = (xi0, y0 + 0.50, zi0); p_it1 = (xi1, y1 + 0.50, zi1)
            p_ot0 = (xo0, y0 + 0.50, zo0); p_ot1 = (xo1, y1 + 0.50, zo1)
            p_ob0 = (xo0, y0 - 0.35, zo0); p_ob1 = (xo1, y1 - 0.35, zo1)
            mb.quad(p_ib0, p_ib1, p_it1, p_it0, "parapet" if (i // 3) % 3 else "parapet_dark")
            mb.quad(p_it0, p_it1, p_ot1, p_ot0, "coping")
            mb.quad(p_ot0, p_ot1, p_ob1, p_ob0, "parapet_dark")
            ci0 = w0 / 2 - 0.05; ci1 = w1 / 2 - 0.05
            co0 = w0 / 2 + 0.42; co1 = w1 / 2 + 0.42
            cxi0, czi0 = lp(i, side, ci0); cxi1, czi1 = lp(i + 1, side, ci1)
            cxo0, czo0 = lp(i, side, co0); cxo1, czo1 = lp(i + 1, side, co1)
            q_ib0 = (cxi0, y0 + 0.50, czi0); q_ib1 = (cxi1, y1 + 0.50, czi1)
            q_it0 = (cxi0, y0 + 0.62, czi0); q_it1 = (cxi1, y1 + 0.62, czi1)
            q_ot0 = (cxo0, y0 + 0.62, czo0); q_ot1 = (cxo1, y1 + 0.62, czo1)
            q_ob0 = (cxo0, y0 + 0.50, czo0); q_ob1 = (cxo1, y1 + 0.50, czo1)
            mb.quad(q_ib0, q_ib1, q_it1, q_it0, "coping_dark")
            mb.quad(q_it0, q_it1, q_ot1, q_ot0, "coping")
            mb.quad(q_ot0, q_ot1, q_ob1, q_ob0, "coping_dark")

        post_s = np.arange(s_lo + 1.0, s_hi - 0.5, 2.8)
        rail_pts = []
        for s in post_s:
            x, z, y, hd, w = station(float(s))
            a = math.radians(hd)
            rx, rz = math.cos(a), math.sin(a)
            fx, fz = math.sin(a), -math.cos(a)
            o = w / 2 + 0.18
            px = x + side * o * rx; pz = z + side * o * rz
            ux = (rx, 0.0, rz); uz = (fx, 0.0, fz)
            obox(mb, (px, y + 0.70, pz), ux, (0, 1, 0), uz, 0.135, 0.22, 0.135, "coping")
            obox(mb, (px, y + 0.94, pz), ux, (0, 1, 0), uz, 0.17, 0.045, 0.17, "stone_trim")
            L.add_pyramid(mb, (px, y + 0.985, pz), ux, (0, 1, 0), uz, 0.175, 0.24, "coping")
            bar(mr, (px, y + 0.60, pz), (px, y + 1.02, pz), 0.024, "metal_green", sides=4)
            rail_pts.append((px, y + 1.02, pz))
        for i in range(len(rail_pts) - 1):
            bar(mr, rail_pts[i], rail_pts[i + 1], 0.034, "metal_green", sides=5)
    mb.finalize(coll, L.MATS)
    mr.finalize(coll, L.MATS)
    return mb, mr


def setup_camera(pos, tgt, fov):
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("HeroCam")
    cd.sensor_fit = "VERTICAL"
    cd.angle = math.radians(fov)
    cd.clip_start = 0.08
    cd.clip_end = 3000.0
    ob = bpy.data.objects.new("HeroCam", cd)
    sc.collection.objects.link(ob)
    pb = Vector((pos[0], -pos[2], pos[1])); tb = Vector((tgt[0], -tgt[2], tgt[1]))
    ob.location = pb
    ob.rotation_euler = (tb - pb).to_track_quat("-Z", "Y").to_euler()
    sc.camera = ob
    return ob
