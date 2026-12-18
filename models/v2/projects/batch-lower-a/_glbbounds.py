import json, struct
p = r"D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-a\deliverables\daizongfang.glb"
d=open(p,"rb").read(); jl=struct.unpack_from("<I",d,12)[0]; js=json.loads(d[20:20+jl])
for n in js["nodes"]:
    if "mesh" in n:
        m=js["meshes"][n["mesh"]]
        mn=[1e9]*3; mx=[-1e9]*3
        for pr in m["primitives"]:
            a=js["accessors"][pr["attributes"]["POSITION"]]
            for i in range(3):
                mn[i]=min(mn[i], a["min"][i]); mx[i]=max(mx[i], a["max"][i])
        ext=[round(mx[i]-mn[i],2) for i in range(3)]
        if max(ext)>3.0:
            print(n.get("name"), ext, "min", [round(v,2) for v in mn], "max", [round(v,2) for v in mx])
