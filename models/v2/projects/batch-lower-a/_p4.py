import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\build.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace('m.set_xf(0.0, -14.5, 0.0)', 'm.set_xf(0.0, -15.6, 0.0)')
s = s.replace('{"id": "courtyard", "name": "正殿·重檐歇山前廊（院中北望）", "position": [0.8, 5.6, -8.3], "target": [0.0, 5.0, -14.5], "fov": 74},',
              '{"id": "courtyard", "name": "正殿·五脊硬山前廊（院中北望）", "position": [0.8, 5.2, -7.3], "target": [0.0, 5.0, -15.6], "fov": 68},')
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("ok")
