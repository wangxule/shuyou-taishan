import json,struct
p=r"D:\project\opensource\shuyou-taishan\public\v2\models\pilots\hongmengong.glb"
d=open(p,"rb").read(); jl=struct.unpack_from("<I",d,12)[0]; js=json.loads(d[20:20+jl])
for n in js["nodes"]:
    nm=n.get("name","")
    if nm.startswith(("Portal_","POI_","Marker_","Interior_")):
        print(nm, "T=", n.get("translation"), "extras=", str(n.get("extras"))[:120])
