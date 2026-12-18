# -*- coding: utf-8 -*-
"""Material palette for the batch-mid-b landmarks (all textures embedded on export)."""
from kit import (make_material, apply_tex, make_alpha_mat, make_terrain_mat, UV_TILE, MATS)


def init_materials():
    # ---- textured stone / paving ----
    make_material("granite", "#98917f", 0.0, 0.86)
    make_material("granite_dark", "#736d60", 0.0, 0.88)
    make_material("granite_warm", "#a99b81", 0.0, 0.85)
    make_material("pave", "#8b8674", 0.0, 0.86)
    make_material("pave_dark", "#6e6a5c", 0.0, 0.88)
    make_material("stone_base", "#625d51", 0.0, 0.9)
    make_material("stone_trim", "#b0a48c", 0.0, 0.8)
    make_material("roof", "#5b6058", 0.05, 0.62)
    make_material("redwall", "#9c3a2c", 0.0, 0.78)
    make_material("redcol", "#8b2f24", 0.0, 0.62)
    make_material("bark", "#5a4937", 0.0, 0.92)
    make_material("cliff_plain", "#8a8473", 0.0, 0.93)
    make_material("inscr", "#8c8572", 0.0, 0.88)
    make_material("bronze", "#6b5a3c", 0.65, 0.42)
    make_material("iron", "#3a3a36", 0.55, 0.5)
    make_material("water", "#284d4d", 0.0, 0.18)

    apply_tex("granite", "granite_base.jpg", "granite_normal.jpg", 1.05)
    apply_tex("granite_dark", "granite_dark_base.jpg", "granite_normal.jpg", 1.05)
    apply_tex("granite_warm", "granite_warm_base.jpg", "granite_normal.jpg", 1.0)
    apply_tex("pave", "granite_base.jpg", "granite_normal.jpg", 1.05)
    apply_tex("pave_dark", "granite_dark_base.jpg", "granite_normal.jpg", 1.05)
    apply_tex("stone_base", "granite_dark_base.jpg", "granite_normal.jpg", 1.05)
    apply_tex("stone_trim", "granite_warm_base.jpg", "granite_normal.jpg", 1.0)
    apply_tex("roof", "roofgrey_base.jpg", "roofgrey_normal.jpg", 0.85)
    apply_tex("redwall", "redwall_base.jpg", "redwall_normal.jpg", 0.8)
    apply_tex("redcol", "redwall_base.jpg", None)
    apply_tex("bark", "bark_base.jpg", "bark_normal.jpg", 1.3)
    apply_tex("cliff_plain", "cliff_base.jpg", "cliff_normal.jpg", 1.0)
    apply_tex("inscr", "inscr_base.jpg", "inscr_normal.jpg", 0.9)
    apply_tex("bronze", "metal_base.jpg", "metal_normal.jpg", 0.75, metallic=0.6, rough=0.42)
    apply_tex("iron", "metal_base.jpg", "metal_normal.jpg", 0.7, metallic=0.5, rough=0.5)
    apply_tex("water", "water_base.jpg", None, rough=0.16)

    # ---- flat-colour materials ----
    make_material("text_red", "#a3221a", 0.0, 0.62)
    make_material("text_dark", "#3b2f22", 0.0, 0.72)
    make_material("text_gold", "#d9b45c", 0.45, 0.38)
    make_material("plaque_dark", "#17332d", 0.0, 0.6)
    make_material("dark_open", "#151713", 0.0, 0.96)
    make_material("moss", "#3b5228", 0.0, 0.95)
    make_material("cave_dark", "#3f3b33", 0.0, 0.95)
    make_material("glow", "#ffb64a", 0.0, 0.4, emission=3.2)
    make_material("glow_soft", "#ffe2a8", 0.0, 0.4, emission=1.4)
    make_material("red_cloth", "#a8271e", 0.0, 0.85)

    # ---- alpha-tested foliage ----
    make_alpha_mat("needles_dark", "needle_spray.png", mode="MASK", cutoff=0.42)
    make_alpha_mat("needles_light", "needle_spray_l.png", mode="MASK", cutoff=0.42)
    make_alpha_mat("leaf_green", "leaf_green.png", mode="MASK", cutoff=0.40)
    make_alpha_mat("leaf_dark", "leaf_dark.png", mode="MASK", cutoff=0.40)
    make_alpha_mat("autumn_spray", "autumn_spray.png", mode="MASK", cutoff=0.42)

    # ---- alpha-blended water / foam / mist ----
    make_alpha_mat("waterfall", "waterfall.png", mode="BLEND", rough=0.42)
    make_alpha_mat("foam", "foam.png", mode="BLEND", rough=0.65)
    make_alpha_mat("mist", "mist.png", mode="BLEND", rough=1.0)

    # ---- vertex-colour terrain (cliff texture * Col) ----
    make_terrain_mat("terrain", "cliff_base.jpg", "cliff_normal.jpg", 1.0)

    UV_TILE.update({
        "granite": 1.9, "granite_dark": 1.9, "granite_warm": 1.9,
        "pave": 2.1, "pave_dark": 2.1, "stone_base": 1.4, "stone_trim": 1.3,
        "roof": 2.2, "redwall": 2.6, "redcol": 1.0, "bark": 1.35,
        "cliff_plain": 6.0, "inscr": 1.15, "bronze": 0.8, "iron": 0.8, "water": 3.6,
    })
    return MATS
