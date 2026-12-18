
def build_nantianmen(coll):
    mb = MB("Nantianmen_GateTower")
    F = gate_frame()
    U = F.ux(); UP = F.uy(); FW = F.uz()

    def bx(u0, u1, v0, v1, w0, w1, mat):
        c = F.p((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2)
        obox(mb, c, U, UP, FW, (u1 - u0) / 2, (v1 - v0) / 2, (w1 - w0) / 2, mat)

    HW = 4.825; HD = 3.13; HT = 4.70
    A = 1.85; SPR = 1.25; B = 2.0

    def ay(u):
        return SPR + B * math.sqrt(max(0.0, 1.0 - (u / A) ** 2))

    narch = 18
    arch_us = [A * math.cos(math.pi * i / narch) for i in range(narch + 1)]

    for wface in (-HD, HD):
        mb.quad(F.p(-HW, 0, wface), F.p(-A, 0, wface), F.p(-A, HT, wface), F.p(-HW, HT, wface), "red_wall")
        mb.quad(F.p(A, 0, wface), F.p(HW, 0, wface), F.p(HW, HT, wface), F.p(A, HT, wface), "red_wall")
        for i in range(narch):
            u0 = arch_us[i]; u1 = arch_us[i + 1]
            y0 = ay(u0); y1 = ay(u1)
            mb.quad(F.p(u0, y0, wface), F.p(u1, y1, wface), F.p(u1, HT, wface), F.p(u0, HT, wface), "red_wall")

    boundary = [(-A, 0.0), (-A, SPR)] + [(arch_us[i], ay(arch_us[i])) for i in range(narch - 1, -1, -1)] + [(A, SPR), (A, 0.0)]
    for i in range(len(boundary) - 1):
        u0, y0 = boundary[i]; u1, y1 = boundary[i + 1]
        mb.quad(F.p(u0, y0, -HD), F.p(u0, y0, HD), F.p(u1, y1, HD), F.p(u1, y1, -HD), "stone_trim_d")
    mb.quad(F.p(-A, 0.02, -HD), F.p(A, 0.02, -HD), F.p(A, 0.02, HD), F.p(-A, 0.02, HD), "pave_a")
    mb.quad(F.p(-HW, 0, -HD), F.p(-HW, 0, HD), F.p(-HW, HT, HD), F.p(-HW, HT, -HD), "red_wall_dark")
    mb.quad(F.p(HW, 0, HD), F.p(HW, 0, -HD), F.p(HW, HT, -HD), F.p(HW, HT, HD), "red_wall_dark")
    mb.quad(F.p(-HW, HT, -HD), F.p(HW, HT, -HD), F.p(HW, HT, HD), F.p(-HW, HT, HD), "pave_c")

    bx(-HW - 0.05, -A - 0.05, 0.0, 0.62, -HD - 0.09, -HD + 0.01, "stone_base")
    bx(A + 0.05, HW + 0.05, 0.0, 0.62, -HD - 0.09, -HD + 0.01, "stone_base")
    bx(-HW - 0.05, -HW + 0.02, 0.0, 0.62, -HD, HD, "stone_base")
    bx(HW - 0.02, HW + 0.05, 0.0, 0.62, -HD, HD, "stone_base")

    wf = -HD - 0.075
    for i in range(narch):
        th0 = math.pi * i / narch; th1 = math.pi * (i + 1) / narch
        a0i = A * math.cos(th0); b0i = SPR + B * math.sin(th0)
        a1i = A * math.cos(th1); b1i = SPR + B * math.sin(th1)
        a0o = (A + 0.42) * math.cos(th0); b0o = SPR + (B + 0.42) * math.sin(th0)
        a1o = (A + 0.42) * math.cos(th1); b1o = SPR + (B + 0.42) * math.sin(th1)
        mm = "stone_trim" if i % 2 == 0 else "stone_trim_d"
        mb.quad(F.p(a0i, b0i, wf), F.p(a1i, b1i, wf), F.p(a1o, b1o, wf), F.p(a0o, b0o, wf), mm)
    for sgn in (-1, 1):
        ua = sgn * A; ub = sgn * (A + 0.42)
        bx(min(ua, ub), max(ua, ub), 0.0, SPR, -HD - 0.09, -HD + 0.01, "stone_trim")
    bx(-0.30, 0.30, SPR + B - 0.02, SPR + B + 0.46, -HD - 0.11, -HD + 0.01, "stone_trim")

    bx(-HW - 0.36, HW + 0.36, 4.46, 4.72, -HD - 0.36, HD + 0.36, "stone_trim_d")
    bx(-HW - 0.44, HW + 0.44, 4.68, 4.80, -HD - 0.44, HD + 0.44, "stone_trim")
    TOP = 4.80

    # 南天门 plaque
    obox(mb, F.p(0, 3.99, -HD - 0.15), U, UP, FW, 0.98, 0.39, 0.05, "gold_trim")
    obox(mb, F.p(0, 3.99, -HD - 0.20), U, UP, FW, 0.90, 0.31, 0.045, "plaque_teal")
    ax = U; ayv = UP; az = (-FW[0], 0.0, -FW[2])
    for i, ch in enumerate("南天门"):
        add_text_mb(mb, ch, 0.47, F.p(-0.58 + i * 0.58, 3.99, -HD - 0.26), ax, ayv, az, "gold_text", extrude=0.018)

    # couplets
    couplet_r = "门辟九霄仰步三天胜迹"
    couplet_l = "阶崇万级俯临千嶂奇观"
    for sgn, txt in ((1, couplet_r), (-1, couplet_l)):
        u = sgn * 2.62
        obox(mb, F.p(u, 2.30, -HD - 0.13), U, UP, FW, 0.20, 1.32, 0.04, "gold_trim")
        obox(mb, F.p(u, 2.30, -HD - 0.17), U, UP, FW, 0.165, 1.28, 0.04, "plaque_teal")
        for i, ch in enumerate(txt):
            oy = 3.40 - i * 0.245
            add_text_mb(mb, ch, 0.205, F.p(u, oy, -HD - 0.215), ax, ayv, az, "gold_text", extrude=0.012)

    # ---- 摩空阁 ----
    BOT = TOP; WTOP = 7.50
    bx(-4.215, 4.215, BOT, WTOP, -2.60, 2.60, "red_wall")
    bx(-4.26, 4.26, BOT, BOT + 0.26, -2.64, 2.64, "stone_base")
    for u in (-4.05, -1.45, 1.45, 4.05):
        for ww in (-2.56, 2.56):
            bx(u - 0.16, u + 0.16, BOT + 0.26, WTOP + 0.02, ww - 0.16, ww + 0.16, "red_column")
    fw_face = -2.605
    add_arch_panel(mb, F.p, 0.0, BOT + 0.26, 1.32, 1.95, fw_face, "dark_open")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 2.72, BOT + 0.96, 0.78, 1.35, fw_face, "window_dark")
    bx(-4.10, 4.10, WTOP - 0.34, WTOP - 0.18, -2.63, -2.59, "ochre_band")
    obox(mb, F.p(0, BOT + 3.35, -2.66), U, UP, FW, 0.52, 0.19, 0.035, "gold_trim")
    obox(mb, F.p(0, BOT + 3.35, -2.69), U, UP, FW, 0.46, 0.145, 0.035, "plaque_teal")
    for i, ch in enumerate("摩空阁"):
        add_text_mb(mb, ch, 0.215, F.p(-0.30 + i * 0.30, BOT + 3.35, -2.73), ax, ayv, az, "gold_text", extrude=0.012)

    eave_low_y = 7.28; eave_hi_y = 7.86

    def skirt_pt(side, t, tt):
        a = 5.45 + (4.30 - 5.45) * tt
        b = 3.85 + (2.70 - 3.85) * tt
        y = eave_low_y + (eave_hi_y - eave_low_y) * (tt ** 1.2)
        if side == "front":
            u = t * a; w = -b
        elif side == "back":
            u = t * a; w = b
        elif side == "left":
            w = t * b; u = -a
        else:
            w = t * b; u = a
        return F.p(u, y + 0.34 * (abs(t) ** 4) * (1 - tt) ** 2, w)

    for side in ("front", "back"):
        ns = 24
        for i in range(ns):
            t0 = -1 + 2 * i / ns; t1 = -1 + 2 * (i + 1) / ns
            for j in range(3):
                tt0 = j / 3; tt1 = (j + 1) / 3
                mb.quad(skirt_pt(side, t0, tt0), skirt_pt(side, t1, tt0), skirt_pt(side, t1, tt1), skirt_pt(side, t0, tt1),
                        "roof_gold" if i % 2 == 0 else "roof_gold_d", smooth=True)
    for side in ("left", "right"):
        ns = 14
        for i in range(ns):
            t0 = -1 + 2 * i / ns; t1 = -1 + 2 * (i + 1) / ns
            for j in range(3):
                tt0 = j / 3; tt1 = (j + 1) / 3
                mb.quad(skirt_pt(side, t0, tt0), skirt_pt(side, t1, tt0), skirt_pt(side, t1, tt1), skirt_pt(side, t0, tt1),
                        "roof_gold_d", smooth=True)

    bx(-3.95, 3.95, 7.86, 8.62, -2.25, 2.25, "red_wall")
    bx(-3.98, 3.98, 8.36, 8.52, -2.28, 2.28, "ochre_band")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 2.0, 8.02, 0.62, 0.72, -2.27, "window_dark")
    add_arch_panel(mb, F.p, 0.0, 8.02, 0.62, 0.72, -2.27, "window_dark")

    m_eave = 8.60; m_ridge = 10.02
    _roof_tile_surface(mb, F, 4.75, 2.95, m_eave, m_ridge, 2.05, "roof_gold", "roof_gold_d", nu=32, nt=7, upturn=0.55, corrug=0.055)
    bar(mb, F.p(-2.05, m_ridge + 0.06, 0), F.p(2.05, m_ridge + 0.06, 0), 0.085, "roof_ridge", sides=5)
    for sgn in (-1, 1):
        blob(mb, F.p(sgn * 2.05, m_ridge + 0.13, 0), 0.17, 0.19, 0.17, "roof_ridge", seg=6, rings=2, smooth=True)
        bar(mb, F.p(sgn * 2.05, m_ridge + 0.15, 0), F.p(sgn * 2.24, m_ridge + 0.43, 0), 0.055, "roof_ridge", sides=4)
        for sw in (-1, 1):
            bar(mb, F.p(sgn * 4.75, m_eave + 0.03, sw * 2.95), F.p(sgn * 2.05, m_ridge + 0.05, 0), 0.055, "roof_ridge", sides=4)
    for su in (-1, 1):
        for sw in (-1, 1):
            bar(mb, F.p(su * 5.45, eave_low_y + 0.05, sw * 3.85), F.p(su * 4.30, eave_hi_y + 0.03, sw * 2.70), 0.05, "roof_ridge", sides=4)

    for u in np.arange(-4.8, 4.81, 1.2):
        bx(float(u) - 0.6, float(u) + 0.6, TOP, TOP + 0.28, -HD - 0.42, -HD - 0.26, "stone_trim_d")
    for sgn in (-1, 1):
        bx(sgn * 2.05 - 0.08, sgn * 2.05 + 0.08, 9.25, m_ridge + 0.02, -0.9, 0.9, "red_wall_dark")

    # flanking wing walls
    for sgn in (-1, 1):
        u0 = sgn * 4.98; u1 = sgn * 15.8
        uw0, uw1 = min(u0, u1), max(u0, u1)
        bx(uw0, uw1, 0.0, 3.15, -HD, -HD + 1.15, "red_wall")
        bx(uw0, uw1, 3.15, 3.30, -HD - 0.08, -HD + 1.23, "stone_trim_d")
        for k in range(8):
            uu = uw0 + 0.6 + k * 1.25
            bx(uu, uu + 0.62, 3.30, 3.72, -HD + 0.05, -HD + 0.62, "red_wall")
            bx(uu - 0.03, uu + 0.65, 3.72, 3.80, -HD + 0.02, -HD + 0.65, "stone_trim_d")
        bx(uw0, uw1, 0.0, 0.55, -HD - 0.07, -HD + 0.02, "stone_base")
        bx(uw1 - 0.5 if sgn > 0 else uw0, uw1 if sgn > 0 else uw0 + 0.5, 0.0, 3.5, -HD - 0.1, -HD + 1.25, "red_wall_dark")

