# -*- coding: utf-8 -*-
"""十八盘 1:1 中心线 / 台阶 / 高程设计 (纯 Python, 无 bpy).

输出 route.json: 1633 级台阶的实测级尺寸(设计值)、三段分界、转弯平台、宽度与相机参考点。
坐标: +X 东, +Y 上, +Z 南 (米). 原点 = 场地平面中心; y=0 在开山起脚。
"""
import json, math, os, random

HERE = os.path.dirname(os.path.abspath(__file__))

# ---- 控制高程 (米, 海拔) 与局部 y 偏置 ----
BASE_ELEV = 1146.0   # 开山起脚 (GPS/游记 1128-1146; 取 1146 使升仙坊/南天门正好对齐志书)
Y_OFFSET = -BASE_ELEV

# ---- section specs: (steps, rise total, path length, rise/step, tread, width_start, width_end) ----
SECTIONS = [
    dict(id="man18", name="慢十八", subtitle="开山→龙门坊", steps=393, rise=70.0, length=349.85, tread=0.45,
         w0=5.8, w1=4.7, start="kaishan", end="longmen"),
    dict(id="mid18", name="不紧不慢又十八", subtitle="龙门坊→升仙坊", steps=767, rise=125.0, length=300.0, tread=0.30,
         w0=4.7, w1=3.8, start="longmen", end="shengxianfang"),
    dict(id="tight18", name="紧十八", subtitle="升仙坊→南天门", steps=473, rise=75.0, length=150.0, tread=0.23,
         w0=3.8, w1=3.0, start="shengxianfang", end="nantianmen"),
]

# ---- layout of flights & landings per section ----
# each item: ("f", n_steps) or ("l", length, turn_deg, name)
LAYOUT = {
 "man18": [("f",65),("l",15,-40,"慢十八·第一折"),("f",45),("l",20,35,"慢十八·第二折"),
           ("f",60),("l",18,-35,"慢十八·第三折"),("f",40),("l",22,45,"慢十八·第四折"),
           ("f",50),("l",25,-45,"慢十八·第五折"),("f",55),("l",20,30,"慢十八·第六折"),
           ("f",38),("l",18,-25,"慢十八·第七折"),("f",40),("l",35,0,"龙门坊平台")],
 "mid18": [("f",70),("l",5,22,"不紧不慢·一折"),("f",55),("l",4,-28,"不紧不慢·二折"),
           ("f",60),("l",6,25,"不紧不慢·三折"),("f",72),("l",5,-30,"不紧不慢·四折"),
           ("f",48),("l",6,22,"不紧不慢·五折"),("f",65),("l",4,-20,"不紧不慢·六折"),
           ("f",58),("l",8,28,"不紧不慢·七折"),("f",70),("l",5,-25,"不紧不慢·八折"),
           ("f",62),("l",7,20,"不紧不慢·九折"),("f",66),("l",6,-18,"不紧不慢·十折"),
           ("f",63),("l",7,22,"不紧不慢·十一折"),("f",78),("l",6.9,0,"升仙坊平台")],
 "tight18": [("f",95),("l",8,8,"紧十八·一折"),("f",100),("l",8,-8,"紧十八·二折"),
             ("f",90),("l",9,10,"紧十八·三折"),("f",95),("l",10,-12,"紧十八·四折"),
             ("f",93),("l",6.2,0,"南天门平台")],
}

INIT_HEADING_DEG = 0.0

def rotate_align(points):
    """rotate so start->end chord points due north (-z)."""
    dx = points[-1][0] - points[0][0]
    dz = points[-1][1] - points[0][1]
    ang = math.atan2(dx, -dz)  # heading of chord
    a = -ang
    ca, sa = math.cos(a), math.sin(a)
    out = []
    for x, z in points:
        out.append((x * ca - z * sa, x * sa + z * ca))
    return out, math.degrees(a)

def main():
    rng = random.Random(20261218)
    x = z = 0.0; hd = INIT_HEADING_DEG; y = 0.0; s = 0.0; step_global = 0
    raw_points = [(0.0, 0.0)]
    sections = []
    flights = []
    landings = []
    fid = 0; lid = 0
    for si, sec in enumerate(SECTIONS):
        sy0 = y; ss0 = s; st0 = step_global
        sec_rst = sec["rise"] / sec["steps"]
        sec_flights = []
        rem_steps = sec["steps"]; rem_len = sec["length"]
        # remaining len after flights = sum landing lengths from layout
        lay = LAYOUT[sec["id"]]
        landing_total = sum(e[1] for e in lay if e[0] == "l")
        flight_total_len = sec["length"] - landing_total
        tread_avg = flight_total_len / sec["steps"]
        for e in lay:
            if e[0] == "f":
                n = e[1]
                fid += 1
                fl = dict(id=f"flight_{fid:02d}", section=sec["id"], n=n, heading=round(hd,4),
                          s0=s, y0=y, steps=[])
                for i in range(n):
                    w = width_at(s, sec)
                    st = dict(i=step_global, section=sec["id"], flight=fl["id"],
                              s0=round(s,4), s1=round(s+tread_avg,4),
                              x0=x, z0=z,
                              x1=x+math.sin(math.radians(hd))*tread_avg,
                              z1=z-math.cos(math.radians(hd))*tread_avg,
                              y0=y, y1=y+sec_rst, tread=tread_avg, rise=sec_rst,
                              heading=hd, width=w)
                    fl["steps"].append(st)
                    x = st["x1"]; z = st["z1"]; s += tread_avg; y += sec_rst; step_global += 1
                fl["s1"]=s; fl["y1"]=y
                flights.append(fl); sec_flights.append(fl["id"]); rem_steps -= n
                    
            else:
                L, turn, nm = e[1], e[2], e[3]
                lid += 1
                ld = dict(id=f"landing_{lid:02d}", name=nm, section=sec["id"], kind="landing",
                          s0=s, y0=y, y1=y, length=L, turn=turn, heading0=hd, width=width_at(s, sec), path=[])
                rad = math.radians(turn)
                R = (L / abs(rad)) if abs(rad) > 1e-9 else 0.0
                sign = 1 if turn > 0 else -1
                ns = max(2, int(math.ceil(L / 1.5)))
                for k in range(ns+1):
                    # current pos/heading at start of sub-seg
                    if k > 0:
                        pass
                    ld["path"].append(dict(s=round(s,4), x=x, z=z, y=y, heading=hd, w=width_at(s, sec)))
                    if k == ns: break
                    dl = L / ns; dth = rad / ns
                    if R > 0:
                        cx = x + math.cos(math.radians(hd)) * R * sign
                        cz = z + math.sin(math.radians(hd)) * R * sign
                        hd += math.degrees(dth)
                        x = cx - math.cos(math.radians(hd)) * R * sign
                        z = cz - math.sin(math.radians(hd)) * R * sign
                    else:
                        x += math.sin(math.radians(hd)) * dl
                        z -= math.cos(math.radians(hd)) * dl
                    s += dl
                raw_points.extend([(p["x"], p["z"]) for p in ld["path"]])
                ld["s1"]=s; ld["heading1"]=hd
                landings.append(ld)
        sections.append(dict(id=sec["id"], name=sec["name"], subtitle=sec["subtitle"],
                             steps=sec["steps"], lengthM=round(s-ss0,2), riseM=round(y-sy0,2),
                             s0=round(ss0,2), s1=round(s,2), y0=round(sy0,2), y1=round(y,2),
                             firstStep=st0, lastStep=step_global-1, flights=sec_flights,
                             treadM=round(tread_avg,4), risePerStepM=round(sec_rst,4),
                             widthStartM=sec["w0"], widthEndM=sec["w1"]))
    # -- align & centre --
    xs = [p[0] for p in raw_points]; zs = [p[1] for p in raw_points]
    rot_raw, rot_deg = rotate_align(raw_points)
    rx = [p[0] for p in rot_raw]; rz = [p[1] for p in rot_raw]
    cx = (min(rx)+max(rx))/2; cz = (min(rz)+max(rz))/2
    def tf(x, z):
        # rotate then translate. use same formula as rotate_align on each point
        a = math.radians(rot_deg); ca, sa = math.cos(a), math.sin(a)
        xr = x*ca - z*sa; zr = x*sa + z*ca
        return xr - cx, zr - cz
    for st in [st for f in flights for st in f["steps"]]:
        st["x0"], st["z0"] = tf(st["x0"], st["z0"])
        st["x1"], st["z1"] = tf(st["x1"], st["z1"])
        st["heading"] = (st["heading"] + rot_deg) % 360
    for ld in landings:
        for p in ld["path"]:
            p["x"], p["z"] = tf(p["x"], p["z"]); p["heading"] = round((p["heading"] + rot_deg) % 360, 3)
        ld["heading0"] = round((ld["heading0"] + rot_deg) % 360, 3)
        ld["heading1"] = round((ld["heading1"] + rot_deg) % 360, 3)
    for f in flights:
        f["heading"] = round((f["heading"] + rot_deg) % 360, 3)
    for sec in sections:
        pass
    # landmark positions at section boundaries
    def boundary_pt(s_target):
        for f in flights:
            for st in f["steps"]:
                if abs(st["s0"] - s_target) < 0.02: return (st["x0"], st["z0"], st["y0"])
        return None
    landmarks = {}
    for sec in sections:
        landmarks[sec["id"]] = dict(s=sec["s0"], x=round(boundary_pt(sec["s0"])[0],2) if boundary_pt(sec["s0"]) else None,
                                    z=round(boundary_pt(sec["s0"])[1],2) if boundary_pt(sec["s0"]) else None,
                                    y=sec["y0"], elevM=round(BASE_ELEV+sec["y0"],1))
    # final endpoint = last step x1,z1,y1
    last = flights[-1]["steps"][-1]
    land_end = landings[-1]["path"][-1]
    landmarks["nantianmen"] = dict(s=round(s,2), x=round(land_end["x"],2), z=round(land_end["z"],2), y=round(land_end["y"],2), elevM=round(BASE_ELEV+land_end["y"],1))
    landmarks["nantianmen_stair_top"] = dict(s=round(last["s1"],2), x=round(last["x1"],2), z=round(last["z1"],2), y=round(last["y1"],2), elevM=round(BASE_ELEV+last["y1"],1))
    # find 升仙坊 point: start of tight18 = section boundary
    sx = boundary_pt(sections[2]["s0"])
    landmarks["shengxianfang"] = dict(s=round(sections[2]["s0"],2), x=round(sx[0],2), z=round(sx[1],2), y=sections[2]["y0"], elevM=round(BASE_ELEV+sections[2]["y0"],1))
    lx = boundary_pt(sections[1]["s0"])
    landmarks["longmen"] = dict(s=round(sections[1]["s0"],2), x=round(lx[0],2), z=round(lx[1],2), y=sections[1]["y0"], elevM=round(BASE_ELEV+sections[1]["y0"],1))
    landmarks["kaishan"] = dict(s=0.0, x=round(flights[0]["steps"][0]["x0"],2), z=round(flights[0]["steps"][0]["z0"],2), y=0.0, elevM=BASE_ELEV)
    allx=[st["x0"] for f in flights for st in f["steps"]] + [st["x1"] for f in flights for st in f["steps"]]
    allz=[st["z0"] for f in flights for st in f["steps"]] + [st["z1"] for f in flights for st in f["steps"]]
    out = dict(
        schemaVersion=1, units="m", axes="+X east, +Y up, +Z south",
        pivot="path plan-view centre; y=0 at 开山 first riser foot; +Z south",
        rotationAppliedDeg=round(rot_deg,3),
        baseElevationM=BASE_ELEV,
        totalSteps=step_global, totalLengthM=round(s,2), totalRiseM=round(y,2),
        elevationTopM=round(BASE_ELEV+y,1),
        bounds=dict(minX=round(min(allx),2), maxX=round(max(allx),2), minZ=round(min(allz),2), maxZ=round(max(allz),2)),
        sections=sections, landmarks=landmarks, flights=flights, landings=landings,
        sources=dict(steps="《泰山区志》393/767/473=1633 级，约0.8公里", 
                     elevations="开山 1146 / 龙门 1216 / 升仙坊 1341 / 南天门 1416 m；y = elev - 1146"),
    )
    with open(os.path.join(HERE, "route.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print("steps", step_global, "len", round(s,2), "rise", round(y,2))
    for sec in sections: print(sec["id"], sec["steps"], sec["lengthM"], sec["riseM"], sec["y1"], sec["treadM"], sec["risePerStepM"])
    for k,v in landmarks.items(): print(k, v)
    print("bounds", out["bounds"], "rot", rot_deg)

def width_at(s, sec):
    """width profile: linear along whole section, with a small bulge at landings."""
    # find section start by cumulative layout is tricky; use fraction via s in section bounds: recompute from SECTIONS order
    acc = 0.0
    for sc in SECTIONS:
        if s <= acc + sc["length"] + 1e-6:
            t = min(1.0, max(0.0, (s - acc) / sc["length"]))
            return round(sc["w0"] + (sc["w1"] - sc["w0"]) * t, 3)
        acc += sc["length"]
    return SECTIONS[-1]["w1"]

if __name__ == "__main__":
    main()
