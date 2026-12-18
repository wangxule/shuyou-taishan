# -*- coding: utf-8 -*-
"""唐摩崖《纪泰山铭》1:1 procedural build (batch-summit-a).
大观峰南向崖壁：摩崖 13.2 m 高 x 5.3 m 宽，24 竖行 x 42 字（录文 996 字 + 题额 4 字 = 1000 字，《泰安历史文化遗迹志》附录），
题额「紀泰山銘」2 列 x 2 字（右列 紀泰 / 左列 山銘），御製御書；旁刻 壁立萬仞 / 天地同攸 / 置身霄漢（t246 / tangmoya-1）。
Local: +X east, +Y up, +Z south. Origin = 摩崖中轴 x 0，崖面 z 0，地坪 y 0."""
import os, sys, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault('BA_PROJECT_DIR', HERE)
import batch_common as BC
DL = BC.begin()
import kit
from kit import *


def build():
    a = DL.acc('Structure_唐摩崖', 'Structure_MainAxis')
    g = DL.acc('Ground_唐摩崖', 'Ground')
    v = DL.acc('Vegetation_唐摩崖', 'Vegetation')
    rnd = random.Random(2026)

    # ---------------- cliff wall grid (x -22..22, y 0..17) ----------------
    nx, ny = 120, 64
    x0, x1 = -22.0, 22.0
    def zf(x, y):
        return (0.18 * math.sin(x * 0.45 + 0.7) + 0.16 * math.sin(y * 0.32) + 0.10 * math.sin(x * 1.1) * math.sin(y * 0.9)
                + 0.055 * math.sin(x * 2.3 + 1.1) * math.sin(y * 1.7) + 0.035 * math.sin(x * 3.1 + y * 0.9))
    verts = []
    for j in range(ny + 1):
        y = 17.0 * j / ny
        row = []
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            row.append((x, y, zf(x, y)))
        verts.append(row)
    for j in range(ny):
        for i in range(nx):
            p00 = verts[j][i]; p10 = verts[j][i + 1]; p11 = verts[j + 1][i + 1]; p01 = verts[j + 1][i]
            add_quad(a, p00, p10, p11, p01, 'rock_cliff',
                     [(p00[0] / 3.2, p00[1] / 3.2), (p10[0] / 3.2, p10[1] / 3.2),
                      (p11[0] / 3.2, p11[1] / 3.2), (p01[0] / 3.2, p01[1] / 3.2)], smooth=True)
    # ---------------- 纪泰山铭 panel (13.2 x 5.3) ----------------
    px, py0, py1 = 2.65, 1.15, 14.35
    zq = 0.62
    add_quad(a, (-px, py0, zq), (px, py0, zq), (px, py1, zq), (-px, py1, zq), 'tangmoya_inscription',
             [(0, 0), (1, 0), (1, 1), (0, 1)])
    # thin stone lip / frame around inscription
    box(a, -px - 0.30, -px, py0 - 0.2, py1 + 0.2, 0.30, zq + 0.06, 'rock_cliff')
    box(a, px, px + 0.30, py0 - 0.2, py1 + 0.2, 0.30, zq + 0.06, 'rock_cliff')
    box(a, -px - 0.30, px + 0.30, py0 - 0.42, py0 - 0.2, 0.30, zq + 0.06, 'rock_cliff')

    # ---------------- 旁刻 (t246 / tangmoya-1) ----------------
    def carve(tex, xc, yc, w, h):
        add_quad(a, (xc - w / 2, yc - h / 2, zq + 0.02), (xc + w / 2, yc - h / 2, zq + 0.02),
                 (xc + w / 2, yc + h / 2, zq + 0.02), (xc - w / 2, yc + h / 2, zq + 0.02), tex,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    carve('carve_biliwanren', -7.0, 8.0, 1.45, 5.4)      # 壁立萬仞 (audit)
    carve('carve_tianditongyou', -7.0, 3.0, 1.2, 4.0)     # 天地同攸 (audit)
    carve('carve_zhishenxiaohan', -4.6, 4.4, 1.1, 4.2)     # 置身霄漢 (t246/tangmoya-1 photo)
    carve('carve_migao', -9.6, 5.0, 0.85, 2.2)             # 彌高 (tangmoya-1 photo)
    carve('carve_yanyan', -11.0, 3.2, 0.85, 2.2)           # 巖巖 (tangmoya-1 photo)

    # ---------------- top / side boulders & terrain ----------------
    for i, (bx, by, bz, brx, bry, brz) in enumerate([(-13, 15.5, -0.4, 5.5, 3.2, 3.0), (14, 15.0, -0.6, 6.0, 3.6, 3.2),
                                                     (-20, 10, 0.0, 4.0, 7.0, 3.5), (20.5, 9, 0.2, 4.2, 8.0, 3.8),
                                                     (-4, 17.0, -1.0, 5.0, 2.8, 3.0), (5.5, 17.2, -1.2, 4.6, 2.6, 3.0)]):
        ico(a, bx, by, bz, brx, bry, brz, 'rock_cliff', 2, True, jitter=0.12, rnd=rnd)
    # ground / viewing platform
    add_quad(g, (-24, 0.0, 1.2), (24, 0.0, 1.2), (24, 0.0, 16.0), (-24, 0.0, 16.0), 'stone_paving',
             [(0, 0), (12, 0), (12, 3.7), (0, 3.7)])
    # 抬高观景平台 (0.55 m) + 前阶 —— 台面
    box(g, -14.2, 14.2, 0.0, 0.55, 1.2, 12.6, 'stone_plain')
    add_quad(g, (-14.2, 0.552, 1.2), (14.2, 0.552, 1.2), (14.2, 0.552, 12.6), (-14.2, 0.552, 12.6), 'stone_paving',
             [(0, 0), (8, 0), (8, 3.3), (0, 3.3)])
    stairs(g, 0, 12.62, 11.5, 0.55)
    for sx in (-1, 1):
        box(g, sx * 6.2 - 0.35, sx * 6.2 + 0.35, 0.0, 0.82, 12.5, 12.95, 'stone_plain')
        ico(g, sx * 6.2, 1.0, 12.72, 0.30, 0.30, 0.30, 'stone_plain', 2, True)
    # side soil / grass aprons
    add_quad(g, (-45, -0.2, -10), (45, -0.2, -10), (45, -0.2, 30), (-45, -0.2, 30), 'grass',
             [(0, 0), (22, 0), (22, 10), (0, 10)])
    add_quad(g, (-24, 0.02, 16.0), (24, 0.02, 16.0), (24, 0.02, 30.0), (-24, 0.02, 30.0), 'stone_paving',
             [(0, 0), (10, 0), (10, 3), (0, 3)])
    # 崖前石栏 (before the inscription), from photo: 1982 brick railing -> stone balustrade
    balustrade(a, [(-13.4, 11.9), (13.4, 11.9)], 0.55, h=1.05, mat='stone_plain', post_every=2.2)
    for sx in (-1, 1):
        balustrade(a, [(sx * 13.4, 1.6), (sx * 13.4, 11.9)], 0.55, h=0.95, mat='stone_plain', post_every=2.2)
    # 侧向石栏（台侧）
    for sx in (-1, 1):
        balustrade(a, [(sx * 14.2, 1.6), (sx * 14.2, 12.6)], 0.0, h=0.9, mat='stone_plain', post_every=2.4)
    # stone bed / inscription marker
    box(a, -1.4, 1.4, 0.0, 0.5, 12.4, 13.4, 'stone_plain')
    # 国保碑 + 两通风化碑（碑文未录）
    stele(a, 8.4, 9.2, w=0.9, h=1.9, tex='stele_guobao', y0=0.55)
    stele(a, -8.8, 9.4, w=0.8, h=2.0, tex='stele_weathered', y0=0.55)
    stele(a, -11.4, 8.8, w=0.72, h=1.7, tex='stele_weathered', y0=0.55)
    # 摩崖金刚边饰 (gold trim strips) + 小字牌
    for yy in (py0 - 0.02, py1 + 0.02):
        box(a, -px - 0.08, px + 0.08, yy - 0.045, yy + 0.045, zq + 0.03, zq + 0.12, 'gold')
    for xx in (-px - 0.02, px + 0.02):
        box(a, xx - 0.045, xx + 0.045, py0, py1, zq + 0.03, zq + 0.12, 'gold')
    # 崖脚石墩/供石 3 枚
    for k in range(3):
        ico(a, -2.5 + k * 2.5, 0.85, 2.3, 0.45, 0.42, 0.4, 'stone_plain', 2, True)
    # ---------------- pines & shrubs ----------------
    pts = [(8.5, 3.2, 170, 1.0, 0.0), (14.0, 5.0, 171, 1.1, 0.0), (17.5, 2.0, 172, 0.9, 0.0), (11.0, 8.0, 173, 0.85, 0.0),
           (-15.0, 3.0, 174, 1.05, 0.0), (-18.0, 7.0, 175, 0.95, 0.0), (-13.0, 12.6, 176, 0.8, 12.5),
           (9.0, 15.8, 177, 0.9, 15.0), (-3.0, 17.5, 178, 0.75, 16.5), (19.0, 13.0, 179, 0.9, 10.0)]
    extra_pts = [(-20.5, 15.0, 181, 1.0, 11.5), (19.5, 16.5, 182, 1.0, 12.5), (-9.0, 17.4, 183, 0.85, 15.5), (13.0, 17.6, 184, 0.8, 15.0),
                 (-18.0, -1.0, 185, 1.0, 0.0), (18.5, -1.5, 186, 1.0, 0.0), (-22.0, 6.0, 187, 0.9, 0.0), (22.0, 8.0, 188, 0.9, 0.0),
                 (-6.0, 14.2, 189, 0.8, 0.55), (6.5, 14.4, 190, 0.8, 0.55), (-15.5, 16.0, 191, 0.8, 9.0),
                 (-24.0, 10.0, 192, 1.0, 0.0), (24.5, 12.0, 193, 1.0, 0.0), (-4.5, 17.8, 194, 0.7, 14.0), (4.0, 18.0, 195, 0.7, 14.0)]
    for (tx, tz, sd, ss, yy) in pts + extra_pts:
        yy2 = yy if yy > 0.6 else (0.55 if (abs(tx) <= 14.2 and tz <= 12.6) else 0.0)
        tree(v, tx, tz, kind='pine', s=ss, seed=sd, y0=yy2)
    for i, (rx, rz, rs) in enumerate([(-14, 13, 1.6), (15, 12, 1.8), (-20, 2, 2.4), (21, 2, 2.6), (5, 13.5, 1.5),
                                       (-16, 14.5, 1.5), (16.5, 14.0, 1.7), (-17, 8.0, 1.4), (18, 9.0, 1.5), (-22, 13, 2.2), (22, 14, 2.2)]):
        rock(v, rx, rz, s=rs, seed=300 + i, mat='rock_cliff')
    # 远景山肩 (背景)
    for i, (mx, mz, mrx, mry) in enumerate([(-34, -6, 18, 16), (34, -4, 18, 14), (-30, 18, 14, 9), (31, 20, 15, 8), (0, -30, 30, 14)]):
        ico(v, mx, mry * 0.35, mz, mrx, mry, mrx * 0.7, 'grass' if i != 4 else 'rock_cliff', 2, True, jitter=0.1, rnd=rnd)
    # shrubs along cliff base
    for i in range(10):
        bx = -18 + i * 4.2
        ico(v, bx, 0.6, 1.6, 0.8, 0.6, 0.6, 'foliage_b', 1, True, jitter=0.2, rnd=rnd)
    return None


if __name__ == '__main__':
    build()
    BC.finish('tangmoya')
    CAMS = [
        {"id": "hero", "name": "唐摩崖 · 大观峰南向崖壁《纪泰山铭》全景（13.2 × 5.3 m）", "position": [0, 8.2, 32], "target": [0, 6.4, 0], "fov": 32},
        {"id": "side", "name": "唐摩崖 · 东南 3/4 视角（崖体、旁刻、松）", "position": [15, 10, 26], "target": [0, 6.5, 0], "fov": 33},
        {"id": "detail", "name": "《纪泰山铭》铭文近景 · 24 竖行 · 隶书录文", "position": [0, 7.8, 15], "target": [0, 7.2, 0], "fov": 42},
        {"id": "title", "name": "题额「紀泰山銘」2 列 × 2 字 + 御製御書（右列 紀泰 / 左列 山銘）", "position": [0, 12.8, 10], "target": [0, 11.8, 0], "fov": 34},
        {"id": "context", "name": "大观峰崖顶 · 崖壁与题刻的山水位置", "position": [24, 24, 30], "target": [0, 5, 0], "fov": 36},
    ]
    BC.dump_cams(CAMS, 'tangmoya')
    print('da tangmoya done')
