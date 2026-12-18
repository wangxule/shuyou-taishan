# -*- coding: utf-8 -*-
import io, os
here = os.path.dirname(os.path.abspath(__file__))
sp = os.path.join(here, "make_surf_textures.py")
s = io.open(sp, encoding="utf-8").read()
s = s.replace('"red_plaster": (176, 52, 38), "red_plaster_warm": (190, 58, 38), "red_dark": (100, 28, 20),',
              '"red_plaster": (158, 45, 33), "red_plaster_warm": (170, 50, 33), "red_dark": (92, 26, 18),')
s = s.replace('    var = 1.0 + 0.19 * lf + 0.10 * mf + 0.055 * hf + 0.08 * streak', '    var = 1.0 + 0.11 * lf + 0.06 * mf + 0.035 * hf + 0.05 * streak')
s = s.replace('    stain = np.clip((lowfreq(7, 3) - 0.58) * 3.0, 0, 1)\n    var *= (1.0 - 0.22 * stain)', '    stain = np.clip((lowfreq(7, 3) - 0.62) * 2.2, 0, 1)\n    var *= (1.0 - 0.11 * stain)')
s = s.replace('    shift = (lowfreq(8, 12) - 0.5) * 14', '    shift = (lowfreq(8, 12) - 0.5) * 9')
io.open(sp, "w", encoding="utf-8", newline="\n").write(s)

bp = os.path.join(here, "build.py")
b = io.open(bp, encoding="utf-8").read()
b = b.replace("co.x * 0.36", "co.x * 0.72").replace("co.y * 0.36", "co.y * 0.72")
old = "    mb.add_indexed(verts, faces, m, True)\n\n\ndef rot_box"
new = "    mb.add_indexed(verts, [tuple(reversed(f)) for f in faces], m, True)\n\n\ndef rot_box"
assert old in b
b = b.replace(old, new)
old2 = "        yy = 0.35 - (k + 1) * 0.175\n        st.box(xx0, xx1, 0.0, yy, 3.2, 6.0, \"stone_light\")"
new2 = "        yy = 0.35 - k * 0.175\n        st.box(xx0, xx1, 0.0, yy, 3.2, 6.0, \"stone_light\")"
assert old2 in b
b = b.replace(old2, new2)
io.open(bp, "w", encoding="utf-8", newline="\n").write(b)
print("patched")
