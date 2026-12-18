#!/usr/bin/env python3
"""M6: fetch + stitch a z14 Esri World Imagery mosaic for the exact same bbox as the z13 satellite.

12x12 z14 tiles (x 13516..13527, y 6414..6425) cover exactly C.BBOX (the z13 tile boundary).
Output: media/terrain/satellite-hd.jpg (3072x3072, ~7.7 m/px), same Web-Mercator convention as satellite.jpg.
Re-runnable; cached tiles under scripts/terrain/cache/sat/14 are reused.
"""
from __future__ import annotations
import sys, time, json
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen
from PIL import Image
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

Z = 14
X0, X1 = 13516, 13527
Y0, Y1 = 6414, 6425
URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 shuyou-taishan-terrain/1.0'

def tile_path(x: int, y: int) -> Path:
    p = C.CACHE_DIR / 'sat' / str(Z) / f'{x}_{y}.jpg'
    return p

def valid(p: Path) -> bool:
    if not p.is_file() or p.stat().st_size < 100:
        return False
    try:
        with Image.open(p) as im:
            im.load()
            return im.size == (256, 256)
    except Exception:
        return False

def fetch(x: int, y: int) -> tuple[int, int, str, int]:
    p = tile_path(x, y)
    if valid(p):
        return x, y, 'cached', p.stat().st_size
    last = None
    for attempt in range(1, 5):
        try:
            req = Request(URL.format(z=Z, x=x, y=y), headers={'User-Agent': UA, 'Accept': '*/*'})
            with urlopen(req, timeout=30) as resp:
                data = resp.read()
            with Image.open(BytesIO(data)) as im:
                if im.size != (256, 256):
                    raise ValueError(f'bad size {im.size}')
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            return x, y, 'fetched', len(data)
        except Exception as exc:
            last = exc
            time.sleep(0.6 * attempt)
    raise RuntimeError(f'tile {Z}/{x}/{y} failed: {last}')

def main() -> None:
    tiles = [(x, y) for x in range(X0, X1 + 1) for y in range(Y0, Y1 + 1)]
    t0 = time.time()
    results = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(fetch, x, y) for x, y in tiles]
        for f in as_completed(futures):
            results.append(f.result())
    fetched = sum(1 for r in results if r[2] == 'fetched')
    cached = sum(1 for r in results if r[2] == 'cached')
    print(f'tiles: {len(tiles)} (fetched {fetched}, cached {cached}) in {time.time()-t0:.1f}s')
    w = (X1 - X0 + 1) * 256
    h = (Y1 - Y0 + 1) * 256
    mos = np.zeros((h, w, 3), dtype=np.uint8)
    for y in range(Y0, Y1 + 1):
        for x in range(X0, X1 + 1):
            with Image.open(tile_path(x, y)) as im:
                rgb = np.asarray(im.convert('RGB'), dtype=np.uint8)
            yi, xi = y - Y0, x - X0
            mos[yi * 256:(yi + 1) * 256, xi * 256:(xi + 1) * 256, :] = rgb
    out = C.MEDIA_DIR / 'satellite-hd.jpg'
    Image.fromarray(mos).save(out, quality=88, optimize=True, subsampling=0)
    print('wrote', out, w, 'x', h, f'{out.stat().st_size/1e6:.2f} MB')

if __name__ == '__main__':
    main()