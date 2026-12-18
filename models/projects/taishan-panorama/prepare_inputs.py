"""Copy immutable inputs into the project and generate the skirt strata texture."""
from __future__ import annotations
import json, shutil
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
PROJ = Path(__file__).resolve().parent
INP = PROJ / 'inputs'
TEX = PROJ / 'textures'
INP.mkdir(parents=True, exist_ok=True)
TEX.mkdir(parents=True, exist_ok=True)

copies = {
    'terrain.json': ROOT / 'data' / 'terrain.json',
    'heightmap.bin': ROOT / 'data' / 'terrain' / 'heightmap.bin',
    'satellite.jpg': ROOT / 'media' / 'terrain' / 'satellite.jpg',
    'route-profile.json': ROOT / 'data' / 'route-profile.json',
    'peaks.json': ROOT / 'data' / 'terrain' / 'peaks.json',
}
stops = ROOT / 'data' / 'stops.json'
if stops.exists():
    copies['stops.json'] = stops
for name, src in copies.items():
    if src.exists():
        shutil.copy2(src, INP / name)
        print('copied', name, src.stat().st_size)
    else:
        print('MISSING', name)

# ---- skirt strata texture: 256 x 512 RGB, v=0 bottom (z=0) -> v=1 top (z=6.0) ----
W, H = 256, 512
rng = np.random.default_rng(20261218)
u = np.linspace(0, 1, W)[None, :]
t = np.linspace(0, 1, H)[:, None]  # row 0 = bottom in image? build with array row0=bottom then flip when saving

# wavy stratigraphic coordinate
wave = 0.010 * np.sin(2 * np.pi * (u * 1.3 + 0.15)) + 0.006 * np.sin(2 * np.pi * (u * 3.1 + 0.63)) + 0.003 * np.sin(2 * np.pi * (u * 7.7 + 0.21))
tt = np.clip(t + wave, 0, 1)

# vertical base gradient: deep umber -> warm slate -> earthy top
stops_rgb = np.array([
    [0.070, 0.058, 0.048],   # t=0   near black umber
    [0.120, 0.095, 0.072],   # 0.22
    [0.160, 0.125, 0.092],   # 0.45
    [0.195, 0.150, 0.105],   # 0.68
    [0.240, 0.180, 0.122],   # 0.86
    [0.290, 0.220, 0.150],   # 1.0
])
base = np.stack([np.interp(tt, np.linspace(0, 1, len(stops_rgb)), stops_rgb[:, c]) for c in range(3)], axis=-1)

# horizontal strata: many thin irregular beds driven by a 1-D layered function
layer_field = np.zeros((H, W), dtype=np.float64)
beds = [(0.03, 0.018, 0.35), (0.085, 0.012, -0.30), (0.12, 0.030, 0.22), (0.175, 0.012, -0.42),
        (0.225, 0.026, 0.20), (0.27, 0.014, -0.34), (0.33, 0.035, 0.18), (0.395, 0.012, -0.40),
        (0.44, 0.022, 0.25), (0.50, 0.014, -0.28), (0.56, 0.030, 0.20), (0.62, 0.012, -0.36),
        (0.675, 0.025, 0.26), (0.73, 0.014, -0.30), (0.79, 0.020, 0.18), (0.85, 0.012, -0.32),
        (0.90, 0.024, 0.24), (0.955, 0.014, -0.22)]
for center, sigma, amp in beds:
    layer_field += amp * np.exp(-0.5 * ((tt - center) / sigma) ** 2)

# fine grain + pebbly speckle
grain = rng.normal(0.0, 0.028, (H, W)).astype(np.float64)
grain = (grain + np.roll(grain, 1, axis=0) * 0.5 + np.roll(grain, 1, axis=1) * 0.5) / 1.8
# subtle horizontal streaks
streak = 0.025 * np.sin(2 * np.pi * (tt * 70 + 0.4 * np.sin(u * 20)))
shade = 1.0 + layer_field + grain + streak
rgb = base * shade[..., None]
rgb = np.clip(rgb, 0.0, 1.0)
# slight warm rim at the very top of the cut
rim = np.exp(-((1.0 - tt) / 0.025) ** 2) * 0.20
rgb = np.clip(rgb + rim[..., None] * np.array([1.0, 0.78, 0.45]), 0, 1)
arr = (rgb * 255).astype(np.uint8)  # stored as authored sRGB display values
arr = arr[::-1]  # image row 0 = top = v=1
Image.fromarray(arr, 'RGB').save(TEX / 'skirt_strata.png', optimize=True)
print('wrote', TEX / 'skirt_strata.png', (TEX / 'skirt_strata.png').stat().st_size)

# a small solid warm-slate tile is unnecessary; materials are flat colours.

# ---- equirectangular dawn sky for the EEVEE world (1024 x 512 sRGB PNG) ----
SW, SH = 1024, 512
el = (np.linspace(1.0, 0.0, SH)[:, None] - 0.5) * np.pi  # top row = +90 deg, bottom = -90 deg
el_deg = np.degrees(el).reshape(SH, 1) * np.ones((1, SW))
az = ((np.arange(SW)[None, :] + 0.5) / SW - 0.5) * 2 * np.pi
sky_stops_deg = np.array([-90, -45, -25, -15, -8, -3, 0, 2, 5, 12, 25, 45, 70, 90], dtype=float)
sky_stops_rgb = np.array([
    [0.018, 0.016, 0.015],
    [0.045, 0.038, 0.032],
    [0.100, 0.080, 0.065],
    [0.200, 0.145, 0.105],
    [0.340, 0.230, 0.155],
    [0.500, 0.320, 0.200],
    [0.640, 0.420, 0.260],
    [0.520, 0.330, 0.210],
    [0.290, 0.235, 0.190],
    [0.135, 0.150, 0.155],
    [0.065, 0.095, 0.125],
    [0.038, 0.062, 0.100],
    [0.026, 0.044, 0.078],
    [0.020, 0.034, 0.062],
])
sky = np.stack([np.interp(el_deg, sky_stops_deg, sky_stops_rgb[:, c]) for c in range(3)], axis=-1)
# broad warm glow on the north horizon (behind the summit from the south-facing hero camera)
horizon_band = np.exp(-0.5 * ((el_deg - 0.5) / 7.0) ** 2)
# north direction in equirect: az = 0 (we place the glow there); widen to +-70 deg for a soft arc
glow = horizon_band * (0.55 * np.exp(-0.5 * (az / 0.75) ** 2) + 0.45 * 0.5)
sky = sky + glow[..., None] * np.array([0.42, 0.25, 0.12])
# subtle upper-sky noise/clouds-free grain so the gradient does not band
sky += rng.normal(0.0, 0.004, (SH, SW, 1))
sky = np.clip(sky, 0, 1)
Image.fromarray((sky * 255).astype(np.uint8), 'RGB').save(TEX / 'sky_taishan_dawn.png', optimize=True)
print('wrote', TEX / 'sky_taishan_dawn.png', (TEX / 'sky_taishan_dawn.png').stat().st_size)

print('done')
