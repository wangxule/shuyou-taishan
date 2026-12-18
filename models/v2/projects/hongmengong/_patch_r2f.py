import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
old = '''    plaque("01_FeiyunPavilion", "Plaque_Hongmen", 0.0, 3.86, zS + 0.055, 1.42, 0.62, "S", "plaque_hongmen")
    # small stone plaque at left of arch
    mb.box(-3.0, -2.2, 1.75, 2.25, zS - 0.02, zS + 0.04, "stone_dark")
'''
new = '''    plaque("01_FeiyunPavilion", "Plaque_Hongmen", 0.0, 3.86, zS + 0.055, 1.42, 0.62, "S", "plaque_hongmen")
    # 飞云阁另外三处有据题刻：蓬元洞天（石刻）、梯雲（匾）、普門圓應（乾隆十三年赐额，北面）
    plaque("01_FeiyunPavilion", "Plaque_PengyuanDongtian", -2.62, 2.02, zS + 0.035, 1.08, 0.46, "S", "plaque_pengyuan")
    mb.box(-3.94, -3.30, 2.36, 3.46, zS - 0.01, zS + 0.06, "wood_dark")
    textured_quad("01_FeiyunPavilion", "Plaque_Tiyun", -3.62, 2.91, zS + 0.033, 0.40, 1.00, "S", "plaque_tiyun")
    plaque("01_FeiyunPavilion", "Plaque_PumenYuanying", 0.0, 3.86, zN - 0.005, 1.42, 0.56, "N", "plaque_pumen")
'''
assert old in s
s = s.replace(old, new)

old2 = '''    textured_quad("04_ArchGroup", "Plaque_Tianjie", 0, gy + 4.74, zc + 0.255, 1.42, 0.72, "S", "plaque_tianjie")
'''
new2 = '''    textured_quad("04_ArchGroup", "Plaque_Tianjie", 0, gy + 4.74, zc + 0.255, 1.42, 0.72, "S", "plaque_tianjie")
    # 天阶坊柱联（高应芳，明嘉靖四十三年）：上聯在東（右），下聯在西（左）
    textured_quad("04_ArchGroup", "Couplet_Tianjie_ShangLian_East", 1.42, gy + 2.15, zc + 0.235, 0.27, 1.86, "S", "couplet_tj_upper")
    textured_quad("04_ArchGroup", "Couplet_Tianjie_XiaLian_West", -1.42, gy + 2.15, zc + 0.235, 0.27, 1.86, "S", "couplet_tj_lower")
'''
assert old2 in s
s = s.replace(old2, new2)

old3 = '''    plaque_local(mb, "04_ArchGroup", "Plaque_ZhanyanChubu", 0, gy + 2.96, 0.225, 1.62, 0.40, "plaque_zhanyan", border=0.03)
    mb.clear_xf()
'''
new3 = '''    plaque_local(mb, "04_ArchGroup", "Plaque_ZhanyanChubu", 0, gy + 2.96, 0.225, 1.62, 0.40, "plaque_zhanyan", border=0.03)
    # 红门宫坊御制联（康熙五十二年）：上聯在北（面西时右）、下聯在南（左）
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_ShangLian_North", -1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_upper")
    _tex_quad_local(mb, "04_ArchGroup", "Couplet_Fang_XiaLian_South", 1.26, gy + 1.62, 0.185, 0.25, 1.62, "couplet_fang_lower")
    mb.clear_xf()
'''
assert old3 in s
s = s.replace(old3, new3)

old4 = '''        textured_quad("04_ArchGroup", nm, cx, gy + 1.48, cz + 0.196, 0.96, 1.92, "S", tex)
    realize(mb2, C_ARCH)
'''
new4 = '''        textured_quad("04_ArchGroup", nm, cx, gy + 1.48, cz + 0.196, 0.96, 1.92, "S", tex)
    realize(mb2, C_ARCH)

    # ---- 一天门坊侧碑：東『天下奇觀』(明隆庆六年)，西『盤路起工處』(明嘉靖三十四年) ----
    mb3 = MB("Structure_Yitianmen_SideSteles")
    for (sx, tk, nm) in [(1, "stele_tianxiaqiguan", "Stele_TianxiaQiguan"),
                          (-1, "stele_panluqigongchu", "Stele_PanluQigongchu")]:
        cx = sx * 2.95; cz = 57.55; gy = Y_SOUTH
        small_stele(mb3, cx, cz, gy, w=0.86, h=2.12)
        textured_quad("04_ArchGroup", nm, cx, gy + 1.16, cz + 0.180, 0.76, 1.62, "S", tk)
    realize(mb3, C_ARCH)
'''
assert old4 in s
s = s.replace(old4, new4)
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("inscriptions patched")
