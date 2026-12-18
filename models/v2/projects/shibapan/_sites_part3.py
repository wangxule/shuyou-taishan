
# =====================================================================
# 10. 升仙坊 — two-post single-bay stone archway (2.82 m wide, 4.6 m tall)
# =====================================================================
def build_shengxianfang(coll):
    mb = MB("Shengxianfang_Archway")
    F, s = arch_frame()
    U = F.ux(); UP = F.uy(); FW = F.uz()

    def bx(u0, u1, v0, v1, w0, w1, mat):
        c = F.p((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2)
        obox(mb, c, U, UP, FW, (u1 - u0) / 2, (v1 - v0) / 2, (w1 - w0) / 2, mat)

    # 双层方石基: 基石长1.82 宽0.65 高0.5, two pillars
    for sgn in (-1, 1):
        uc = sgn * 1.085
        bx(uc - 0.42, uc + 0.42, 0.0, 0.22, -1.02, 1.02, "stone_base")
        bx(uc - 0.325, uc + 0.325, 0.22, 0.50, -0.91, 0.91, "stone_trim_d")
        for sw in (-1, 1):
            blob(mb, F.p(uc, 0.66, sw * 0.93), 0.27, 0.30, 0.24, "stone_trim_d", seg=8, rings=3, jitter=0.05, rng=RNG, smooth=True)
            blob(mb, F.p(uc, 0.70, sw * 1.08), 0.16, 0.18, 0.20, "stone_trim", seg=7, rings=2, jitter=0.08, rng=RNG, smooth=True)

    for sgn in (-1, 1):
        uc = sgn * 1.20
        add_frustum(mb, F.p(uc, 0.50, 0.0), U, UP, FW, 0.22, 0.19, 2.45, "inscr_rock")
        bx(uc - 0.24, uc + 0.24, 2.86, 2.98, -0.24, 0.24, "stone_trim_d")

    # 额板 (inscription board) 2.45..3.28
    bx(-1.41, 1.41, 2.45, 3.28, -0.17, 0.17, "inscr_rock")
    bx(-1.41, 1.41, 3.22, 3.28, -0.19, 0.19, "inscr_rock_d")
    bx(-1.41, 1.41, 2.45, 2.51, -0.19, 0.19, "inscr_rock_d")
    # 门楣 / 额枋 / 枋
    bx(-1.45, 1.45, 3.28, 3.56, -0.29, 0.29, "stone_trim_d")
    bx(-1.55, 1.55, 3.56, 3.82, -0.36, 0.36, "stone_trim")
    # 五斗 (five bracket blocks)
    for i, u in enumerate((-1.06, -0.53, 0.0, 0.53, 1.06)):
        bx(u - 0.17, u + 0.17, 3.82, 3.98, -0.20, 0.20, "stone_trim_d")
        bx(u - 0.22, u + 0.22, 3.98, 4.10, -0.26, 0.26, "stone_trim")

    # 石雕庑殿顶 (stone hipped roof), eave 4.10 -> ridge 4.56, top 4.60
    e = 4.10; a_e = 1.80; b_e = 0.78; ridge_half = 0.86; ry = 4.56
    bx(-1.78, 1.78, 4.04, 4.14, -0.76, 0.76, "stone_trim_d")

    def roof_pt(u, w, t, sd):
        if sd == "front":
            uu = u * (1.0 - 0.5 * t); ww = -b_e * (1 - t)
        elif sd == "back":
            uu = u * (1.0 - 0.5 * t); ww = b_e * (1 - t)
        elif sd == "left":
            ww = w * (1.0 - 0.5 * t); uu = -a_e * (1 - t)
        else:
            ww = w * (1.0 - 0.5 * t); uu = a_e * (1 - t)
        yy = e + (ry - e) * t
        return F.p(uu, yy, ww)

    for sd in ("front", "back"):
        nu = 14
        for i in range(nu):
            u0 = -1.0 + 2.0 * i / nu; u1 = -1.0 + 2.0 * (i + 1) / nu
            for j in range(3):
                t0 = j / 3; t1 = (j + 1) / 3
                mb.quad(roof_pt(u0, 0, t0, sd), roof_pt(u1, 0, t0, sd), roof_pt(u1, 0, t1, sd), roof_pt(u0, 0, t1, sd),
                        "roof_gold" if (i % 2 == 0) else "roof_gold_d")
    for sd in ("left", "right"):
        nw = 6
        for i in range(nw):
            w0 = -1.0 + 2.0 * i / nw; w1 = -1.0 + 2.0 * (i + 1) / nw
            for j in range(3):
                t0 = j / 3; t1 = (j + 1) / 3
                mb.quad(roof_pt(0, w0, t0, sd), roof_pt(0, w1, t0, sd), roof_pt(0, w1, t1, sd), roof_pt(0, w0, t1, sd), "roof_gold_d")
    for sd in ("front", "back"):
        for i in range(11):
            u = -0.86 + 1.72 * i / 10
            a0 = roof_pt(u, 0, 0.0, sd); a1 = roof_pt(u * 0.6, 0, 1.0, sd)
            a0 = (a0[0], a0[1] + 0.035, a0[2]); a1 = (a1[0], a1[1] + 0.035, a1[2])
            bar(mb, a0, a1, 0.038, "roof_ridge", sides=4)
    bar(mb, F.p(-ridge_half, ry + 0.06, 0), F.p(ridge_half, ry + 0.06, 0), 0.075, "roof_ridge", sides=5)
    for sgn in (-1, 1):
        blob(mb, F.p(sgn * ridge_half, ry + 0.12, 0), 0.16, 0.17, 0.16, "roof_ridge", seg=6, rings=2, smooth=True)
        bar(mb, F.p(sgn * ridge_half, ry + 0.16, 0), F.p(sgn * (ridge_half + 0.16), ry + 0.34, 0), 0.055, "roof_ridge", sides=4)
        for sw in (-1, 1):
            bar(mb, F.p(sgn * a_e, e + 0.03, sw * b_e), F.p(sgn * ridge_half, ry + 0.05, 0), 0.05, "roof_ridge", sides=4)

    # inscription 升仙坊 (traditional right-to-left: 坊 仙 升)
    ax = U; ay = UP; az = (-FW[0], 0.0, -FW[2])
    front_w = -0.185
    for i, ch in enumerate(("坊", "仙", "升")):
        u = -0.66 + i * 0.66
        add_text_mb(mb, ch, 0.42, F.p(u, 2.86, front_w), ax, ay, az, "text_red", extrude=0.02, align="CENTER")
    for sgn in (-1, 1):
        bx(sgn * 1.20 - 0.05, sgn * 1.20 + 0.05, 2.70, 3.04, -0.20, -0.17, "text_red")

    for su in (-1, 1):
        bx(su * 1.85 - 0.11, su * 1.85 + 0.11, 0.0, 0.42, -0.22, 0.22, "stone_base")
        bx(su * 1.85 - 0.15, su * 1.85 + 0.15, 0.42, 0.54, -0.26, 0.26, "stone_trim")

    return mb.finalize(coll, MATS)


# =====================================================================
# 11. 南天门 — gate tower, 摩空阁, wings, 关帝庙
# =====================================================================
def _roof_tile_surface(mb, F, a_e, b_e, eave_v, ridge_v, ridge_half, mat_a, mat_b,
                       nu=28, nt=7, upturn=0.5, corrug=0.05):
    """Hip roof with upturned corners and corrugated tile ridges; ridge runs along u."""
    def P_surf(side, u_or_w, t):
        if side == "front":
            half = a_e + (ridge_half - a_e) * t
            u = u_or_w * half
            w = -b_e * (1 - t)
        elif side == "back":
            half = a_e + (ridge_half - a_e) * t
            u = u_or_w * half
            w = b_e * (1 - t)
        elif side == "left":
            half = b_e * (1 - t)
            w = u_or_w * half
            u = -(a_e + (ridge_half - a_e) * t)
        else:
            half = b_e * (1 - t)
            w = u_or_w * half
            u = (a_e + (ridge_half - a_e) * t)
        yy = eave_v + (ridge_v - eave_v) * (t ** 1.28)
        yy += upturn * (abs(u_or_w) ** 4) * (1 - t) ** 2
        if side in ("front", "back"):
            yy += corrug * (0.5 + 0.5 * math.cos(2 * math.pi * u / 0.34)) * (1 - 0.3 * t)
        return F.p(u, yy, w)

    for side in ("front", "back"):
        for i in range(nu):
            u0 = -1.0 + 2.0 * i / nu; u1 = -1.0 + 2.0 * (i + 1) / nu
            for j in range(nt):
                t0 = j / nt; t1 = (j + 1) / nt
                mb.quad(P_surf(side, u0, t0), P_surf(side, u1, t0), P_surf(side, u1, t1), P_surf(side, u0, t1),
                        mat_a if (i % 2 == 0) else mat_b, smooth=True)
    for side in ("left", "right"):
        for i in range(nu // 2):
            u0 = -1.0 + 2.0 * i / (nu // 2); u1 = -1.0 + 2.0 * (i + 1) / (nu // 2)
            for j in range(nt):
                t0 = j / nt; t1 = (j + 1) / nt
                mb.quad(P_surf(side, u0, t0), P_surf(side, u1, t0), P_surf(side, u1, t1), P_surf(side, u0, t1),
                        mat_b, smooth=True)

