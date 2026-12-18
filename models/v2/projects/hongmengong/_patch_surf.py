import re, io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\make_surf_textures.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace("def smoothstep(a, b, x):", "def mixc(alb, col, m):\n    return alb * (1 - m[:, :, None]) + np.array(col, dtype=np.float32)[None, None, :] * m[:, :, None]\n\n\ndef smoothstep(a, b, x):")
pat = re.compile(r"alb = alb \* \(1 - (.+?)\) \+ np\.array\(\[(.+?)\]\) \* .+")
s2, n = pat.subn(lambda m: "alb = mixc(alb, [%s], %s)" % (m.group(2), m.group(1)), s)
print("replacements", n)
io.open(f, "w", encoding="utf-8", newline="\n").write(s2)
