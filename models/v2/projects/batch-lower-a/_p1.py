import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\build.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace("            mb.box(-4.8, 4.8, min(z0, z1), yt, min(z0, z1), max(z0, z1), \"stone_light\")",
              "            mb.box(-4.8, 4.8, 0.0, yt, min(z0, z1), max(z0, z1), \"stone_light\")")
s = s.replace("K.tiled_roof(a, 0.0, 4.4, 2.9, gy + 6.52, gy + 7.50, kind=\"hard\", tile=\"stone_grey\",\n                 ridge_mat=\"stone_dark\", row=0.28, corner_up=0.10, nz=6,",
              "K.tiled_roof(a, 0.0, 4.4, 2.9, gy + 6.52, gy + 7.50, kind=\"hard\", tile=\"stone_grey\",\n                 ridge_mat=\"stone_dark\", row=0.23, corner_up=0.10, nz=7,")
s = s.replace("K.tiled_roof(a, 0.0, 3.5, 2.5, gy + 6.48, gy + 6.98, kind=\"hard\", tile=\"stone_grey\",\n                     ridge_mat=\"stone_dark\", row=0.28, corner_up=0.12, nz=5,",
              "K.tiled_roof(a, 0.0, 3.5, 2.5, gy + 6.48, gy + 6.98, kind=\"hard\", tile=\"stone_grey\",\n                     ridge_mat=\"stone_dark\", row=0.22, corner_up=0.12, nz=6,")
old = "        (-15.2, 2.0, 0.0, 9.5, 12, 2.6, 0.34), (15.2, 2.0, 0.0, 9.5, 13, 2.6, 0.34),\n    ])"
new = "        (-15.2, 2.0, 0.0, 9.5, 12, 2.6, 0.34), (15.2, 2.0, 0.0, 9.5, 13, 2.6, 0.34),\n        (-15.4, -8.5, 0.0, 9.5, 18, 2.6, 0.34), (15.4, -8.5, 0.0, 9.5, 19, 2.6, 0.34),\n        (-14.0, 10.5, 0.0, 9.5, 20, 2.6, 0.34), (14.0, 10.5, 0.0, 9.5, 24, 2.6, 0.34),\n        (-13.0, -16.5, 0.0, 9.0, 25, 2.6, 0.32), (13.0, -16.5, 0.0, 9.0, 31, 2.6, 0.32),\n    ])"
assert old in s
s = s.replace(old, new)
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("patched dzf")
