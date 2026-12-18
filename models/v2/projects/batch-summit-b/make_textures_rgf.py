# -*- coding: utf-8 -*-
from make_textures import *

def main():
    # 絕妙 — small horizontal rock inscription (《泰山志》 lists on Gongbei rock)
    W, H = 512, 384
    img = stone_canvas(W, H, seed=131, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('絕妙'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.36), int(H * 0.62), (int(W * 0.30 + i * W * 0.40), int(H * 0.5)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(124, 26, 20), depth=1.0, seed=133)
    save_pair(base, nrm, 'stele_jue')
    # 船石岩 — vertical 3-char inscription
    W, H = 384, 768
    img = stone_canvas(W, H, seed=135, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('船石岩'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.52), int(H * 0.24), (int(W * 0.5), int(H * 0.16 + i * H * 0.29)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(124, 26, 20), depth=1.0, seed=137)
    save_pair(base, nrm, 'stele_chuanshi')
    # 醉石 — 2 chars
    W, H = 384, 512
    img = stone_canvas(W, H, seed=139, warm=True, bright=1.04)
    mask = Image.new('L', (W, H), 0)
    for i, ch in enumerate('醉石'):
        g = draw_glyph_mask(W, H, ch, FONT_KAI, int(W * 0.5), int(H * 0.42), (int(W * 0.5), int(H * 0.25 + i * H * 0.48)))
        mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(g)))
    base, nrm = paint_incision(img, mask, color=(124, 26, 20), depth=1.0, seed=141)
    save_pair(base, nrm, 'stele_zui')
    print('rgf extras done')

if __name__ == '__main__':
    main()