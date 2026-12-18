import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\make_surf_textures.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace("def mixc(alb, col, m):\n    return alb * (1 - m[:, :, None]) + np.array(col, dtype=np.float32)[None, None, :] * m[:, :, None]",
              "def mixc(alb, col, m):\n    a = alb[:, :, None] if alb.ndim == 2 else alb\n    return a * (1 - m[:, :, None]) + np.array(col, dtype=np.float32)[None, None, :] * m[:, :, None]")
s = s.replace("        alb *= 1.0 - 0.16 * np.clip(st, 0, 1)\n        h = h + 0.25 * moss", "        alb = alb * (1.0 - 0.16 * np.clip(st, 0, 1))[..., None]\n        h = h + 0.25 * moss")
s = s.replace("        alb *= 0.9 + 0.2 * band\n        h = h + 0.4 * (band - 0.5)", "        alb = alb * (0.9 + 0.2 * band)[..., None]\n        h = h + 0.4 * (band - 0.5)")
s = s.replace("    alb = np.clip(base[None, None, :] * alb[:, :, None], 0, 1)", "    alb = np.clip(base[None, None, :] * (alb if alb.ndim == 3 else alb[:, :, None]), 0, 1)")
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("ok")
