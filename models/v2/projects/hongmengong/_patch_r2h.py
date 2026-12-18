import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
s = s.replace('textured_quad("01_FeiyunPavilion", "Plaque_Tiyun", -3.62, 2.91, zS + 0.033, 0.40, 1.00, "S", "plaque_tiyun")',
              'textured_quad("01_FeiyunPavilion", "Plaque_Tiyun", -3.62, 2.91, zS + 0.068, 0.40, 1.00, "S", "plaque_tiyun")')
s = s.replace('{"id": "archways", "name": "一天门—孔子登临处石坊群", "position": [0.8, 1.9, 62.0],\n     "target": [0.0, 0.1, 45.5], "fov": 60},',
              '{"id": "archways", "name": "一天门—孔子登临处石坊群", "position": [0.8, 1.5, 60.8],\n     "target": [0.0, -0.7, 45.5], "fov": 60},')
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("fixed")
