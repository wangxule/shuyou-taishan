import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\make_surf_textures.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace("        alb[:, :, 0] *= 1.0 + 0.25 * (hi - 0.5)\n", "")
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("ok")
