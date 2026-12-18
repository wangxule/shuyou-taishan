# -*- coding: utf-8 -*-
"""Generate tiling surface-variation textures for the Hongmengong materials.
Each PNG is sampled by world-projected UVs added in build.py, so the variation
survives the glTF export (embedded PNG) rather than existing only as a Blender shader.
Run: python make_surf_textures.py
"""
from PIL import Image, ImageFilter
import numpy as np, os, random

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
os.makedirs(OUT, exist_ok=True)
random.seed(7); np.random.seed(7)

SPECS = {
    "red_plaster": (158, 45, 33), "red_plaster_warm": (170, 50, 33), "red_dark": (92, 26, 18),
    "wood_red": (120, 30, 20), "wood_dark": (44, 28, 18), "wood_light": (150, 100, 55),
    "tile_grey": (88, 98, 104), "tile_dark": (50, 58, 62), "tile_hi": (122, 132, 138),
    "brick_grey": (104, 112, 110), "brick_blue": (68, 88, 102),
    "stone_grey": (142, 136, 118), "stone_light": (182, 174, 150),
    "stone_dark": (82, 80, 68), "stone_red": (138, 78, 52),
    "paving_a": (148, 145, 128), "paving_b": (118, 118, 104), "paving_c": (176, 170, 150),
    "cobble": (98, 101, 92), "grass": (56, 74, 32), "earth": (68, 58, 32),
    "leaf_dark": (30, 50, 20), "leaf_mid": (48, 78, 28), "leaf_light": (80, 106, 44),
    "bark": (52, 40, 28), "rock_red": (112, 62, 38), "rock_grey": (98, 92, 74),
    "bronze": (118, 96, 54), "paint_blue": (36, 66, 112), "paint_green": (28, 86, 58),
    "paint_white": (170, 166, 150), "red_cloth": (132, 30, 20), "white_cloth": (176, 168, 142),
}
SIZE = 256

def lowfreq(scale, blur):
    a = np.random.rand(scale, scale).astype(np.float32)
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC).filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(im).astype(np.float32) / 255.0

for name, rgb in SPECS.items():
    lf = lowfreq(10, 9) - 0.5            # broad blotches
    mf = lowfreq(28, 2.0) - 0.5          # medium mottling
    hf = np.random.rand(SIZE, SIZE).astype(np.float32) - 0.5   # fine grain
    # vertical streaking common on plaster / masonry
    streak = lowfreq(32, 0.8).mean(axis=1, keepdims=True) - 0.5
    streak = np.repeat(streak, SIZE, axis=1)
    var = 1.0 + 0.11 * lf + 0.06 * mf + 0.035 * hf + 0.05 * streak
    # occasional dark water stains
    stain = np.clip((lowfreq(7, 3) - 0.62) * 2.2, 0, 1)
    var *= (1.0 - 0.11 * stain)
    base = np.array(rgb, dtype=np.float32)
    img = np.clip(base[None, None, :] * var[:, :, None], 0, 255).astype(np.uint8)
    # slight warm/cool shift following low frequency
    shift = (lowfreq(8, 12) - 0.5) * 9
    imgf = img.astype(np.float32)
    imgf[:, :, 0] += shift; imgf[:, :, 2] -= shift
    Image.fromarray(np.clip(imgf, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "surf_" + name + ".png"))

print("wrote", len(SPECS), "surface textures")