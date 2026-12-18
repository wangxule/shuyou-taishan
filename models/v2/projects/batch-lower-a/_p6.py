import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\build.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace('{"id": "courtyard", "name": "正殿·五脊硬山前廊（院中北望）", "position": [4.0, 4.8, -6.6], "target": [0.0, 4.8, -15.6], "fov": 68},',
              '{"id": "courtyard", "name": "正殿·五脊硬山（越拜棚俯瞰）", "position": [3.0, 8.6, -4.5], "target": [0.0, 4.8, -15.6], "fov": 52},')
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("ok")
