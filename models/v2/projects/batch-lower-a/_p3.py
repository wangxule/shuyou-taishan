import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\build.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace('{"id": "hero", "name": "关帝庙·山门戏楼（南院北望）", "position": [5.6, 5.0, 19.2], "target": [0.0, 4.4, 12.8], "fov": 58},',
              '{"id": "hero", "name": "关帝庙·山门与露台（南望北）", "position": [1.6, 5.0, 19.6], "target": [0.0, 4.6, 12.8], "fov": 66},')
s = s.replace('{"id": "gate", "name": "山门·『關帝廟』匾与戏台", "position": [1.2, 5.4, 17.4], "target": [0.0, 5.0, 12.8], "fov": 55},',
              '{"id": "gate", "name": "山门·『關帝廟』匾与戏台", "position": [-4.6, 5.0, 18.2], "target": [0.0, 4.4, 12.8], "fov": 58},')
s = s.replace('{"id": "courtyard", "name": "正殿与拜棚（院中北望）", "position": [0.8, 3.6, 0.6], "target": [0.0, 3.4, -14.5], "fov": 60},',
              '{"id": "courtyard", "name": "正殿·重檐歇山前廊（院中北望）", "position": [0.8, 5.6, -8.3], "target": [0.0, 5.0, -14.5], "fov": 74},')
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("cam patched")
