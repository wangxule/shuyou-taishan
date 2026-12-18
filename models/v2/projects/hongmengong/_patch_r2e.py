import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
pairs = [
 ('mat("skin", (0.58, 0.36, 0.22), 0.52)', 'mat("skin", (0.46, 0.275, 0.17), 0.52)'),
 ('blob(mb, cx + sx * 0.115 * sc, cy + 0.045 * sc, cz - 0.005, 0.072 * sc, 0.016 * sc, 0.018 * sc, m_hair, n=10, rings=4)',
  'blob(mb, cx + sx * 0.115 * sc, cy + 0.045 * sc, cz - 0.005, 0.086 * sc, 0.020 * sc, 0.020 * sc, m_hair, n=10, rings=4)'),
 ('rot_box(mb, cx + sx * 0.115 * sc, cy + 0.115 * sc, cz + 0.005, 0.155 * sc, 0.022 * sc, 0.022 * sc,',
  'rot_box(mb, cx + sx * 0.115 * sc, cy + 0.115 * sc, cz + 0.005, 0.175 * sc, 0.024 * sc, 0.024 * sc,'),
 ('_ptlight("Interior_KeyWarm", (cx, 4.6, -6.2), (1.0, 0.64, 0.34), 150.0, 0.6)',
  '_ptlight("Interior_KeyWarm", (cx, 4.8, -5.9), (1.0, 0.66, 0.36), 58.0, 0.6)'),
 ('_ptlight("Interior_AltarGlow", (cx, 3.2, -7.4), (1.0, 0.58, 0.28), 45.0, 0.4)',
  '_ptlight("Interior_AltarGlow", (cx, 3.4, -7.4), (1.0, 0.60, 0.30), 20.0, 0.4)'),
 ('_ptlight("Interior_DoorFill", (cx, 3.2, -1.9), (0.95, 0.84, 0.70), 40.0, 0.5)',
  '_ptlight("Interior_DoorFill", (cx, 3.2, -1.9), (0.95, 0.84, 0.70), 22.0, 0.5)'),
 ('_ptlight("Interior_CandleL", (cx - 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 8.0, 0.12)',
  '_ptlight("Interior_CandleL", (cx - 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 4.0, 0.12)'),
 ('_ptlight("Interior_CandleR", (cx + 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 8.0, 0.12)',
  '_ptlight("Interior_CandleR", (cx + 0.72, 3.2, -6.7), (1.0, 0.55, 0.25), 4.0, 0.12)'),
 ('''    # two light shafts from the doorway
    for sx in (-1, 1):
        _fxquad("Interior_Shaft_%d" % sx, cx + sx * 1.25, 4.15, -2.9, 1.25, 3.6, "S", "fx_shaft", emis=0.55)
''', '''    # (doorway light shafts removed in R2b: the FX quads read as rectangles)
'''),
 ('''    # brow beads (珠帘)
    for k in range(-2, 3):
        for j in range(2):
            blob(mb, cx + k * 0.105, hy + 0.32 - j * 0.085, hz + 0.31 - j * 0.008, 0.026, 0.030, 0.025,
                 "pearl" if (k + j) % 2 else "gold", n=8, rings=4)
''', '''    # brow beads (珠帘) — single row above the brow line
    for k in range(-2, 3):
        blob(mb, cx + k * 0.105, hy + 0.355, hz + 0.31, 0.024, 0.026, 0.023,
             "pearl" if k % 2 else "gold", n=8, rings=4)
    # gold face-frame ring (凤冠垂环/面光)
    _torus(mb, cx, hy + 0.03, hz + 0.10, 0.345, 0.020, "gold", 28, 6)
'''),
]
for a, b in pairs:
    if a not in s:
        print("MISSING:", a[:70])
    s = s.replace(a, b)
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("tuned")
