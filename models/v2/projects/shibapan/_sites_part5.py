
    # ================= 关帝庙 behind the gate =================
    g_w = 11.7; g_d = 9.6
    gw0 = 3.13 + 4.5
    gwc = gw0 + g_d / 2
    bx(-g_w / 2 - 0.9, g_w / 2 + 0.9, 0.0, 0.55, gw0 - 1.0, gw0 + g_d + 1.0, "stone_base")
    bx(-g_w / 2 - 0.3, g_w / 2 + 0.3, 0.55, 0.70, gw0 - 0.4, gw0 + g_d + 0.4, "pave_b")
    bx(-g_w / 2, g_w / 2, 0.70, 5.30, gw0, gw0 + g_d, "red_wall")
    for u in (-5.0, -1.7, 1.7, 5.0):
        add_frustum(mb, F.p(u, 0.70, gw0 - 0.35), U, UP, FW, 0.19, 0.17, 4.4, "red_column")
    add_arch_panel(mb, F.p, 0.0, 0.75, 1.75, 2.6, gw0 - 0.06, "dark_open")
    for sgn in (-1, 1):
        add_arch_panel(mb, F.p, sgn * 3.3, 1.9, 0.95, 1.5, gw0 - 0.06, "window_dark")
    eave_v = 5.22; ridge_v = 7.25
    half_d = g_d / 2 + 1.35
    for sd, sw in (("front", -1), ("back", 1)):
        nu = 26
        for i in range(nu):
            u0 = -g_w / 2 - 1.1 + (g_w + 2.2) * i / nu
            u1 = -g_w / 2 - 1.1 + (g_w + 2.2) * (i + 1) / nu
            for j in range(4):
                t0 = j / 4; t1 = (j + 1) / 4
                p00 = F.p(u0, eave_v + (ridge_v - eave_v) * (t0 ** 1.15), gwc + sw * half_d * (1 - t0))
                p10 = F.p(u1, eave_v + (ridge_v - eave_v) * (t0 ** 1.15), gwc + sw * half_d * (1 - t0))
                p11 = F.p(u1, eave_v + (ridge_v - eave_v) * (t1 ** 1.15), gwc + sw * half_d * (1 - t1))
                p01 = F.p(u0, eave_v + (ridge_v - eave_v) * (t1 ** 1.15), gwc + sw * half_d * (1 - t1))
                mb.quad(p00, p10, p11, p01, "roof_grey" if i % 2 == 0 else "roof_grey_d", smooth=True)
    for sgn in (-1, 1):
        ue = sgn * (g_w / 2)
        mb.tri(F.p(ue, eave_v, gwc - half_d), F.p(ue, eave_v, gwc + half_d), F.p(ue, ridge_v, gwc), "red_wall_dark")
    bar(mb, F.p(-g_w / 2 - 0.5, ridge_v + 0.08, gwc), F.p(g_w / 2 + 0.5, ridge_v + 0.08, gwc), 0.09, "roof_grey_d", sides=4)

    ob = mb.finalize(coll, MATS)

    # ---------- summit terrace paving + edge balustrade ----------
    tp = MB("Nantianmen_Terrace")
    rng = random.Random(6001)
    nu = 20; nw = 22
    for i in range(nu):
        u0 = -17.0 + 34.0 * i / nu; u1 = -17.0 + 34.0 * (i + 1) / nu
        for j in range(nw):
            w0 = -0.2 + 36.2 * j / nw; w1 = -0.2 + 36.2 * (j + 1) / nw
            c00 = F.p(u0, 0.02, w0); c10 = F.p(u1, 0.02, w0); c11 = F.p(u1, 0.02, w1); c01 = F.p(u0, 0.02, w1)
            tp.quad(c00, c10, c11, c01, rng.choice(("pave_a", "pave_b", "pave_c", "pave_warm", "pave_dark")), smooth=False)

    def edge_bal(u0, u1):
        n = 8
        for k in range(n):
            ua = u0 + (u1 - u0) * k / n; ub = u0 + (u1 - u0) * (k + 1) / n
            tp.quad(F.p(ua, 0.0, 0.22), F.p(ub, 0.0, 0.22), F.p(ub, 0.55, 0.22), F.p(ua, 0.55, 0.22), "parapet")
            tp.quad(F.p(ua, 0.55, 0.22), F.p(ub, 0.55, 0.22), F.p(ub, 0.55, 0.52), F.p(ua, 0.55, 0.52), "coping")
            tp.quad(F.p(ua, 0.55, 0.52), F.p(ub, 0.55, 0.52), F.p(ub, 0.0, 0.52), F.p(ua, 0.0, 0.52), "parapet_dark")
            if k > 0:
                c = F.p(ua, 0.75, 0.37)
                obox(tp, c, U, UP, FW, 0.15, 0.22, 0.16, "coping")
                add_pyramid(tp, F.p(ua, 0.98, 0.37), U, UP, FW, 0.17, 0.2, "coping")
    edge_bal(-17.0, -6.3)
    edge_bal(6.3, 17.0)
    for sgn in (-1, 1):
        u0 = sgn * 17.0
        tp.quad(F.p(u0 - 0.2, 0.0, 0.2), F.p(u0 - 0.2, 0.0, 36.0), F.p(u0 - 0.2, 0.55, 36.0), F.p(u0 - 0.2, 0.55, 0.2), "parapet")
        tp.quad(F.p(u0 - 0.2, 0.55, 0.2), F.p(u0 - 0.2, 0.55, 36.0), F.p(u0 + 0.15, 0.55, 36.0), F.p(u0 + 0.15, 0.55, 0.2), "coping")
        tp.quad(F.p(u0 + 0.15, 0.55, 0.2), F.p(u0 + 0.15, 0.55, 36.0), F.p(u0 + 0.15, 0.0, 36.0), F.p(u0 + 0.15, 0.0, 0.2), "parapet_dark")
        for k in range(12):
            c = F.p(u0, 0.72, 1.5 + k * 2.9)
            obox(tp, c, U, UP, FW, 0.16, 0.22, 0.15, "coping")
            add_pyramid(tp, F.p(u0, 0.95, 1.5 + k * 2.9), U, UP, FW, 0.18, 0.2, "coping")
    tp.finalize(coll, MATS)
    return ob

