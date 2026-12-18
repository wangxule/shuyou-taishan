import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
# 1. 落款 on 红门宫坊: small board right of 瞻巖初步
old = '''    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_ShangLian_North", -1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_upper")
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_XiaLian_South", 1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_lower")
'''
new = '''    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_ShangLian_North", -1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_upper")
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_XiaLian_South", 1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_lower")
    # 落款: 康熙癸己秋月吉立 / 山西汾州府汾阳县 (tsgw 2023)
    mb.box(0.60, 1.02, gy + 2.74, gy + 3.20, 0.20, 0.27, "wood_dark")
    _tex_quad_local(mb, "04_ArchGroup", "Inscription_Fang_Luokuan", 0.81, gy + 2.97, 0.278, 0.36, 0.42, "fang_luokuan")
'''
assert old in s
s = s.replace(old, new)
# 2. 第一山碑陰 入雲有路
old2 = '''        textured_quad("04_ArchGroup", nm, cx, gy + 1.48, cz + 0.196, 0.96, 1.92, "S", tex)
    realize(mb2, C_ARCH)
'''
new2 = '''        textured_quad("04_ArchGroup", nm, cx, gy + 1.48, cz + 0.196, 0.96, 1.92, "S", tex)
    # 第一山碑陰: 入雲有路 (明隆庆四年)
    textured_quad("04_ArchGroup", "Stele_Diyishan_Back", -6.2, Y_PLAT + 1.48, 42.6 - 0.196, 0.96, 1.92, "N", "stele_ruyunyoulu")
    realize(mb2, C_ARCH)
'''
assert old2 in s
s = s.replace(old2, new2)
# 3. interior: softer lights, less specular skin, deeper features
s = s.replace('mat("skin", (0.46, 0.275, 0.17), 0.52)', 'mat("skin", (0.41, 0.235, 0.145), 0.64, 0.0, None, 0.14)')
s = s.replace('mat("lip", (0.42, 0.06, 0.05), 0.48)', 'mat("lip", (0.30, 0.030, 0.025), 0.46)')
s = s.replace('_ptlight("Interior_KeyWarm", (cx, 4.8, -5.9), (1.0, 0.66, 0.36), 58.0, 0.6)', '_ptlight("Interior_KeyWarm", (cx, 5.5, -5.1), (1.0, 0.66, 0.36), 48.0, 0.7)')
s = s.replace('_ptlight("Interior_AltarGlow", (cx, 3.4, -7.4), (1.0, 0.60, 0.30), 20.0, 0.4)', '_ptlight("Interior_AltarGlow", (cx, 3.4, -7.4), (1.0, 0.60, 0.30), 13.0, 0.4)')
s = s.replace('_fxquad("Interior_HaloGlow", cx, hy_halo, sz - 0.72, 4.4, 4.4, "S", "fx_halo", emis=1.4)', '_fxquad("Interior_HaloGlow", cx, hy_halo, sz - 0.72, 4.4, 4.4, "S", "fx_halo", emis=0.7)')
s = s.replace('_fxquad("Interior_HaloGlow2", cx, hy_halo, sz - 0.70, 2.8, 2.8, "S", "fx_halo", emis=2.2)', '_fxquad("Interior_HaloGlow2", cx, hy_halo, sz - 0.70, 2.4, 2.4, "S", "fx_halo", emis=1.1)')
s = s.replace('blob(mb, cx + sx * 0.115 * sc, cy + 0.045 * sc, cz - 0.005, 0.086 * sc, 0.020 * sc, 0.020 * sc, m_hair, n=10, rings=4)',
              'blob(mb, cx + sx * 0.115 * sc, cy + 0.045 * sc, cz - 0.005, 0.098 * sc, 0.024 * sc, 0.024 * sc, m_hair, n=10, rings=4)')
s = s.replace('rot_box(mb, cx + sx * 0.115 * sc, cy + 0.115 * sc, cz + 0.005, 0.175 * sc, 0.024 * sc, 0.024 * sc,',
              'rot_box(mb, cx + sx * 0.115 * sc, cy + 0.115 * sc, cz + 0.005, 0.185 * sc, 0.030 * sc, 0.028 * sc,')
# 4. archways camera: step back to include 一天门 + its side steles + 孔子登临处
oldc = "{\"id\": \"archways\", \"name\": \"孔子登临处·一天门石坊群\", \"position\": [0.6, 1.75, 55.2],\n     \"target\": [0.0, 1.0, 44.0], \"fov\": 62}"
newc = "{\"id\": \"archways\", \"name\": \"一天门—孔子登临处石坊群\", \"position\": [0.8, 1.9, 62.0],\n     \"target\": [0.0, 0.1, 45.5], \"fov\": 60}"
if oldc in s:
    s = s.replace(oldc, newc)
else:
    print("camera replace target not found")
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("r2g patched")

