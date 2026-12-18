import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\build.py"
s = io.open(f, encoding="utf-8").read()
# ---------- guandimiao layout shifts ----------
repl = [
 ('b.set_xf(0.0, -2.8, 0.0)', 'b.set_xf(0.0, -3.6, 0.0)'),
 ('p.set_xf(cx_, -3.0, rot)', 'p.set_xf(cx_, -4.0, rot)'),
 ('m.set_xf(0.0, -13.5, 0.0)', 'm.set_xf(0.0, -14.5, 0.0)'),
 ('q.set_xf(0.0, -25.3, 0.0)', 'q.set_xf(0.0, -26.5, 0.0)'),
 ('q.set_xf(cx_, -23.8, rot)', 'q.set_xf(cx_, -25.0, rot)'),
 ('K.wall_x(wm, -14.3, -4.0, -21.5, 0.0, 3.0)', 'K.wall_x(wm, -14.3, -4.0, -22.5, 0.0, 3.0)'),
 ('K.wall_x(wm, 4.0, 14.3, -21.5, 0.0, 3.0)', 'K.wall_x(wm, 4.0, 14.3, -22.5, 0.0, 3.0)'),
 ('K.wall_z(wm, -29.8, 12.8, xc, 0.0, 3.2)', 'K.wall_z(wm, -30.5, 12.8, xc, 0.0, 3.2)'),
 ('K.wall_x(wm, -14.3, 14.3, -29.8, 0.0, 3.2)', 'K.wall_x(wm, -14.3, 14.3, -30.5, 0.0, 3.2)'),
 ('K.wall_z(xw, -12.0, 7.0, -28.5, 0.0, 3.0)', 'K.wall_z(xw, -12.0, 7.0, -28.5, 0.0, 3.0)'),
 ('{"id": "hero", "name": "关帝庙·山门与露台（南望北）", "position": [1.6, 3.9, 23.4], "target": [0.0, 3.8, 8.6], "fov": 55},',
  '{"id": "hero", "name": "关帝庙·山门戏楼（南院北望）", "position": [5.6, 5.0, 19.2], "target": [0.0, 4.4, 12.8], "fov": 58},'),
 ('{"id": "gate", "name": "山门戏楼·『關帝廟』匾", "position": [1.0, 4.8, 18.0], "target": [0.0, 4.6, 12.8], "fov": 52},',
  '{"id": "gate", "name": "山门·『關帝廟』匾与戏台", "position": [1.2, 5.4, 17.4], "target": [0.0, 5.0, 12.8], "fov": 55},'),
 ('{"id": "courtyard", "name": "正殿与拜棚（院中北望）", "position": [0.8, 3.6, 2.0], "target": [0.0, 3.4, -13.5], "fov": 58},',
  '{"id": "courtyard", "name": "正殿与拜棚（院中北望）", "position": [0.8, 3.6, 0.6], "target": [0.0, 3.4, -14.5], "fov": 60},'),
 ('{"id": "aerial", "name": "关帝庙·西南俯瞰", "position": [21.0, 17.0, 24.0], "target": [0.0, 3.0, -4.0], "fov": 50},',
  '{"id": "aerial", "name": "关帝庙·西南俯瞰", "position": [22.0, 18.0, 25.0], "target": [0.0, 3.0, -5.0], "fov": 50},'),
]
for a,b in repl:
    if a not in s: print("MISS", a[:60])
    s = s.replace(a,b)

# ---------- wanxianlou: yellow upper roof via temporary patch ----------
old = '''    up = K.MB("Structure_Wanxianlou_UpperPavilion")
    up.set_xf(0.0, 0.0, 0.0)
    K.hall(up, "20_Structure", W=13.0, D=6.3, floor=top, plat=0.30, eave=8.05, ridge=11.0,
           bays=[4.1, 4.8, 4.1], porch=0.0,
           wall_mat="red_plaster", gable_mat="red_plaster",
           door_bay=1, window_bays=(0, 2), door_h=2.5,
           window_bottom=1.0, window_top=2.45,
           plaque_tex="plaque_jinghuiqunzhen", plaque_w=2.05, plaque_h=0.66,
           plaque_y=7.3, plaque_on_beam=True, plaque_name="Plaque_JinghuiQunzhen",
           step_w=3.6, column_r=0.21)'''
new = '''    up = K.MB("Structure_Wanxianlou_UpperPavilion")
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
        K.MAT["tile_hi"] = _oh'''
assert old in s
s = s.replace(old, new)
s = s.replace('a.box(min(x0, x1), max(x0, x1), yy, yy + 0.72, zz - 0.32, zz + 0.32, "stone_dark")',
              'a.box(min(x0, x1), max(x0, x1), yy, yy + 0.72, zz - 0.32, zz + 0.32, "stone_light")')
s = s.replace('''                a.face([(xx - 0.3, yy, hd + 0.045), (xx + 0.3, yy, hd + 0.045),
                        (xx + 0.3, yy + 0.72, hd + 0.045), (xx - 0.3, yy + 0.72, hd + 0.045)], "stone_dark")''',
              '''                a.face([(xx - 0.3, yy, hd + 0.045), (xx + 0.3, yy, hd + 0.045),
                        (xx + 0.3, yy + 0.72, hd + 0.045), (xx - 0.3, yy + 0.72, hd + 0.045)], "stone_light")''')
old_trees = '''    trees(tm, [
        (-9.8, 8.8, 0.0, 11.0, 3, 3.1, 0.42), (9.8, 8.6, 0.0, 11.5, 4, 3.2, 0.44),
        (-9.8, -8.6, 0.0, 10.5, 5, 3.0, 0.40), (9.8, -8.8, 0.0, 10.5, 6, 3.0, 0.40),
        (-12.2, -16.0, 0.0, 10.0, 7, 2.8, 0.38), (12.2, -16.0, 0.0, 10.0, 8, 2.8, 0.38),
        (-13.4, 15.0, 0.0, 10.0, 9, 2.8, 0.36), (13.4, 15.0, 0.0, 10.0, 12, 2.8, 0.36),
        (-8.0, 17.0, 0.0, 9.0, 13, 2.6, 0.34), (8.4, 17.5, 0.0, 9.0, 17, 2.6, 0.34),
    ])'''
new_trees = '''    trees(tm, [
        (-10.6, 8.0, 0.0, 11.0, 3, 3.1, 0.42),
        (-11.6, -8.4, 0.0, 10.5, 5, 3.0, 0.40), (11.6, -7.6, 0.0, 10.5, 6, 3.0, 0.40),
        (-12.4, -16.0, 0.0, 10.0, 7, 2.8, 0.38), (12.2, -16.5, 0.0, 10.0, 8, 2.8, 0.38),
        (-13.6, 14.5, 0.0, 10.0, 9, 2.8, 0.36), (-8.4, 17.8, 0.0, 9.0, 13, 2.6, 0.34),
        (15.0, 12.4, 0.0, 9.5, 17, 2.6, 0.34), (-15.0, 1.0, 0.0, 9.5, 18, 2.7, 0.36),
        (15.0, -1.0, 0.0, 9.5, 19, 2.7, 0.36),
    ])'''
assert old_trees in s
s = s.replace(old_trees, new_trees)
s = s.replace('K.plaque("30_Plaques", "Plaque_Wanxianlou_S", 0.0, 3.83, hd + 0.06, 2.05, 0.70, "S", "plaque_wanxianlou")',
              'K.plaque("30_Plaques", "Plaque_Wanxianlou_S", 0.0, 3.83, hd + 0.06, 1.80, 0.82, "S", "plaque_wanxianlou")')
s = s.replace('K.plaque("30_Plaques", "Plaque_Xieenchu_N", 0.0, 3.83, -hd - 0.06, 2.05, 0.70, "N", "plaque_xieenchu")',
              'K.plaque("30_Plaques", "Plaque_Xieenchu_N", 0.0, 3.83, -hd - 0.06, 1.80, 0.82, "N", "plaque_xieenchu")')

# ---------- yitianmen: add 4 trees + lanterns for tri budget ----------
old_yt = '''        (-8.8, -29.0, 2.45, 9.0, 13, 2.6, 0.34), (8.8, -29.0, 2.45, 9.0, 17, 2.6, 0.34),
    ])
    K.realize(tm, C_TREES)
    realize_leaf_cards()

    cams = [
        {"id": "hero", "name": "一天门—孔子登临处石坊群（南望北）"'''
new_yt = '''        (-8.8, -29.0, 2.45, 9.0, 13, 2.6, 0.34), (8.8, -29.0, 2.45, 9.0, 17, 2.6, 0.34),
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
        {"id": "hero", "name": "一天门—孔子登临处石坊群（南望北）"'''
assert old_yt in s
s = s.replace(old_yt, new_yt)
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("patched all")
