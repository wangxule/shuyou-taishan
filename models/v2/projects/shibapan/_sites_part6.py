
# =====================================================================
# 12. INSCRIPTIONS + STELES
# =====================================================================
def _inscription_axes(side, hd):
    a = math.radians(hd)
    fx, fz = math.sin(a), -math.cos(a)
    rx, rz = math.cos(a), math.sin(a)
    if side > 0:   # east cliff: viewer faces east; text reads left->right = -forward
        ax = (-fx, 0.0, -fz); az = (-rx, 0.0, -rz)
    else:
        ax = (fx, 0.0, fz); az = (rx, 0.0, rz)
    return ax, (0.0, 1.0, 0.0), az


def add_inscription(mb, s, side, text, char_size, y0, H, W, step=None, orientation="v",
                    small=None, front_de=0.55, slab_depth=0.5, mat="inscr_rock"):
    """Dressed stone slab facing the path with carved red characters."""
    x, z, y, hd, w = station(s)
    ax, ay, az = _inscription_axes(side, hd)
    a = math.radians(hd); rx, rz = math.cos(a), math.sin(a)
    cx = x + side * (w / 2 + front_de) * rx
    cz = z + side * (w / 2 + front_de) * rz
    bx0, by0, bz0 = cx, y + y0, cz

    def P(du, dv, dd=0.0):
        return (bx0 + ax[0] * du - az[0] * dd, by0 + dv, bz0 + ax[2] * du - az[2] * dd)

    mb.quad(P(-W / 2, 0), P(W / 2, 0), P(W / 2, H), P(-W / 2, H), mat)
    for sd in (-1, 1):
        mb.quad(P(sd * W / 2, 0), P(sd * W / 2, 0, slab_depth), P(sd * W / 2, H, slab_depth), P(sd * W / 2, H), "inscr_rock_d")
    mb.quad(P(-W / 2, H), P(W / 2, H), P(W / 2, H, slab_depth), P(-W / 2, H, slab_depth), "inscr_rock_d")
    mb.quad(P(-W / 2 - 0.06, H - 0.08), P(W / 2 + 0.06, H - 0.08), P(W / 2 + 0.06, H + 0.04), P(-W / 2 - 0.06, H + 0.04), "inscr_rock_d")

    n = len(text)
    if orientation == "v":
        if step is None:
            step = char_size * 1.07
        total = step * (n - 1)
        midv = H * 0.5 + (0.0 if small is None else -0.12 * H)
        for i, ch in enumerate(text):
            dv = midv + total / 2 - i * step
            o = P(0.0, dv, -0.02)
            add_text_mb(mb, ch, char_size, o, ax, ay, az, "text_red", extrude=0.02)
    else:
        if step is None:
            step = char_size * 1.08
        total = step * (n - 1)
        for i, ch in enumerate(text):
            du = -total / 2 + i * step
            o = P(du, H * 0.5, -0.02)
            add_text_mb(mb, ch, char_size, o, ax, ay, az, "text_red", extrude=0.02)
    if small:
        add_text_mb(mb, small, 0.145, P(0, 0.30, -0.02), ax, ay, az, "text_red", extrude=0.01)


def build_inscriptions(coll):
    mb = MB("Inscriptions_Cliff")
    add_inscription(mb, 660.0, 1, "天门云梯", 0.74, 0.95, 4.1, 1.35)
    add_inscription(mb, 455.0, -1, "如登天际", 0.70, 0.95, 3.95, 1.30)
    add_inscription(mb, 397.0, 1, "天门长啸", 0.70, 0.95, 3.95, 1.30)
    add_inscription(mb, 520.0, -1, "层崖空谷", 0.70, 0.95, 3.95, 1.30)
    add_inscription(mb, 337.0, -1, "龙门", 1.95, 0.75, 5.0, 2.6, small="清道光年间 魏祥摹刻")
    add_inscription(mb, 712.0, 1, "神贶崇朝", 0.60, 0.95, 3.4, 1.15)
    add_inscription(mb, 566.0, 1, "天地交泰", 0.60, 0.95, 3.4, 1.15)

    # stone steles (marker slabs) — standing on a low base
    def stele(s, side, text, cs, W=1.0, H=1.9, small=None):
        add_inscription(mb, s, side, text, cs, 0.30, H, W, small=small, front_de=0.92, slab_depth=0.26)
    stele(5.5, -1, "十八盘", 0.50, 1.15, 2.2, "泰山")
    stele(343.0, 1, "龙门坊", 0.44, 0.95, 1.8, "遗址")
    stele(650.0, -1, "升仙坊", 0.42, 0.95, 1.8, "明建")
    stele(316.0, -1, "乾隆末年改建盘道", 0.21, 1.2, 1.8)
    mb.finalize(coll, MATS)

