# -*- coding: utf-8 -*-
import json, os, struct, shutil, hashlib

ROOT = r"D:\project\opensource\shuyou-taishan"
CDIR = os.path.join(ROOT, "models", "v2", "projects", "batch-lower-a")
OUT = os.path.join(ROOT, "public", "v2", "layout")
LOUT = os.path.join(ROOT, "public", "v2", "models", "landmarks")
os.makedirs(LOUT, exist_ok=True)

IDS = ["daizongfang", "guandimiao", "yitianmen", "wanxianlou"]
NAMES = {"daizongfang": "岱宗坊", "guandimiao": "关帝庙", "yitianmen": "一天门·孔子登临处", "wanxianlou": "万仙楼"}

INFO = {
 "daizongfang": {
  "originNote": "原点=岱宗坊中门中心（石台基顶面）；+X 东、+Y 上、+Z 南；台基顶 0.45 m，y=0 为坊前红门路路面。",
  "orbit": {"target": [0, 3.8, 0], "minDistance": 4, "maxDistance": 70},
  "references": [],
  "notes": [
   "全石四柱三门式。据《泰安历史文化遗迹志·岱宗坊》：通高 7.5 m、宽 9.8 m、进深 4.41 m，中门宽 3.2 m、两次门各 1.77 m，置于 16.55×14.2 m 石台基上；方形柱、滚墩石、前后条石戗柱、额枋/额板/过梁、过梁上六大斗（一斗三升）、正间两次间五脊四柱顶（剑把螭吻、浮雕筒瓦、垂兽）。本模型按此 1:1 复刻。",
   "额板「岱宗坊」三字：志书作篆书；无 A 级照片（media 无此站图片）。字序按传统横额右起（左→右 坊宗岱）推定；因系统无篆书字库，字形以隶书近似，标『无法确认/推定』。",
   "落款据志书原文录为「雍正八年歲次庚戊季春谷旦奉敕敬建」；『庚戊』疑为『庚戌』之误，照录未改（audit-batch §2.1）。",
   "坊前两碑：据《泰安历史文化遗迹志》为《重修岱宗坊記》《重修泰山記》；另有《重修泰山上諭碑》一说（C 级）。模型仅刻碑题名，碑文未录。",
   "无可靠坊柱联录文，未造对联（audit-batch §2.1）。",
   "树叶为 alpha 叶卡（MASK，双面），树为古柏；石面/砖木为嵌入 PBR（baseColor+normal，部分 roughness）。",
   "references 为空：media/images 无岱宗坊实拍。模型依据方志尺寸与形制通例，标 estimated/按志书。"
  ],
  "inscriptions": [
   {"text": "岱宗坊", "place": "坊额板（正面/背面）", "reading": "右起横排（推定）·匾额作『坊宗岱』画面", "evidence": "《泰安历史文化遗迹志·岱宗坊》B 级；无照片，字序推定", "confidence": "text B / order推定 / style 近似"},
   {"text": "雍正八年歲次庚戊季春谷旦奉敕敬建", "place": "额板侧落款", "reading": "竖排", "evidence": "《泰安历史文化遗迹志》B 级（照录，庚戊疑误）", "confidence": "B"},
   {"text": "重修岱宗坊記 / 重修泰山記", "place": "坊前两碑（碑题）", "reading": "竖排", "evidence": "《泰安历史文化遗迹志》B 级；碑文未录", "confidence": "B（碑题）"}
  ],
 },
 "guandimiao": {
  "originNote": "原点=关帝庙前院中轴铺地（拜棚前，y=0 场地地面）；+X 东、+Y 上、+Z 南（山门/影壁在南，正殿/后院在北）。",
  "orbit": {"target": [0, 3.4, 3.0], "minDistance": 4, "maxDistance": 130},
  "references": [
   {"file": "media/images/guandimiao-2.jpg", "caption": "关帝庙山门：阁楼、红墙、石狮与露台石阶（实拍参考）", "credit": "泰山风景名胜区管理委员会", "sourceUrl": "https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320986.html"},
   {"file": "media/images/guandimiao-1.jpg", "caption": "关帝庙殿前石阶、石栏与古柏（实拍参考）", "credit": "泰山风景名胜区管理委员会", "sourceUrl": "https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320986.html"}
  ],
  "notes": [
   "布局：山门（二层阁楼+拱门）南向 → 戏台（四柱方亭式卷棚顶，接山门北）→ 拜棚（3 间 9.56×7.1×6.4，单脊悬山，四角方石柱）→ 东西配殿（各 3 间 10.75×7.7×7.0）→ 正殿（3 间 12.05×11.2×10.0，五脊硬山，前后廊）→ 后院（后殿 10.15×6.0×7.3 + 东西厢房）→ 西院·山西会馆（示意）。尺寸取《泰安市情》2016-2 关帝庙文。",
   "门前影壁 10×4.55 m，青砖、单脊筒瓦硬山顶；题「神威巨鎮」（按通例右起 → 画面左→右 鎮巨威神）。",
   "山门匾「關帝廟」：audit-batch §2.2 判为 C 级『照片未逐字读出 → 无法确认』；本模型仅作建筑名标签使用，不作为已证匾文。",
   "「漢柏第一」为 B 级名号，载体/版式无法确认 → 模型作石碑示意。「龍鳳槐」「靈井」等只作景观名，未刻字。",
   "树木：汉柏第一（古柏，cypress）、龙凤槐 2 株（huai 叶卡）、配殿前后古柏；alpha 叶卡双面 MASK。",
   "西院·山西会馆仅示意（原大部分建筑已改建）；后院/配殿/戏台细节按志书尺寸简化为程序化斗拱彩画；屋面为灰筒瓦（硬山/悬山/卷棚），未作歇山。",
   "未建模：东侧憩厅（在盘道对面）、灵井、凌霄花、碑刻 23 通只立 4 通示意碑（无文）。"
  ],
  "inscriptions": [
   {"text": "神威巨鎮", "place": "庙门前影壁（南/北面）", "reading": "右起横排（按通例）", "evidence": "tsgw 2021《红门游览线》B 级；无特写照片可辨字序", "confidence": "B / order推定"},
   {"text": "關帝廟", "place": "山门阁楼匾", "reading": "右起横排", "evidence": "C 级：照片未逐字读出 → 仅作建筑名标签，无法确认", "confidence": "C / 无法确认"},
   {"text": "漢柏第一", "place": "汉柏旁石碑", "reading": "竖排", "evidence": "tsgw 2021 B 级名号；载体/版式无法确认", "confidence": "B 名号 / 载体推定"},
   {"text": "山西會館", "place": "西院示意匾", "reading": "右起横排", "evidence": "关帝庙别称（B 级）；匾额本身无法确认", "confidence": "C / 推定"}
  ],
 },
 "yitianmen": {
  "originNote": "原点=孔子登临处坊中心、平台顶（y=0）；+X 东、+Y 上、+Z 南。一天门坊在南 +11.8 m（地面 −1.65 m），天阶坊在北 −14.2 m（地面 +1.8 m）；石阶高差 −1.65→0→1.8→2.45 m。",
  "orbit": {"target": [0, 1.5, 0], "minDistance": 2.5, "maxDistance": 70},
  "references": [
   {"file": "media/images/yitianmen-1.jpg", "caption": "一天门·孔子登临处石坊群实拍（第一山/登高必自碑、石坊与石阶）", "credit": "泰山风景名胜区管理委员会", "sourceUrl": "https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html"}
  ],
  "notes": [
   "一天门坊：二柱单门石坊，通高 4.7 m（清康熙五十六年 1717 巡抚李树德重建）。孔子登临处坊：四柱三门，明嘉靖三十九年（1560）建，额「孔子登臨處」。天阶坊：二柱单门，额「天階」，柱联（高应芳，1564）人間靈應無雙境/天下巍巖第一山。尺寸与位置沿用 R2 红门宫石坊群同一套实测/推定。",
   "匾额（繁体右起，左→右反序）：一天門→『門天一』；孔子登臨處→『處臨登子孔』；天階→『階天』。柱联上联在观者右（东）：「素王獨步傳千古」东/右，「聖主遙臨慶萬年」西/左；天阶坊联上联东、下联西。",
   "碑：第一山（西，竖排）、登高必自（东，竖排）、第一山碑阴 入雲有路（北面）、一天门东侧 天下奇觀、西侧 盤路起工處。第一山碑在西/西南，登高必自在东/东南。",
   "古藤：孔子登临处坊上覆藤蔓（tube+huai 叶卡）；周围古柏（cypress）与松。",
   "ground：y=0 为孔子登临处平台顶；南侧地面 −1.65 m（一天门坊位于其上），北侧最高 +2.45 m；台阶段数 11→12→4。",
   "本 GLB 独立导出自 R2 红门宫石坊群（同源 re-authored），不含红门宫坊、飞云阁、红墙建筑。"
  ],
  "inscriptions": [
   {"text": "一天門", "place": "一天门坊额", "reading": "右起", "evidence": "泰山晚报 2025-04-10 B 级 + yitianmen-1 仅见「天」", "confidence": "B / order推定"},
   {"text": "孔子登臨處", "place": "孔子登临处坊额", "reading": "右起（照片左→右 處臨登子孔）", "evidence": "A（yitianmen-1）+ tsgw 2021", "confidence": "A"},
   {"text": "素王獨步傳千古 / 聖主遙臨慶萬年", "place": "孔子登临处坊柱联 上联东右/下联西左", "reading": "竖排", "evidence": "tsgw 2021 题联页；《泰山志》误作秦王并称 1967 被凿毁 → 据文献重书", "confidence": "B"},
   {"text": "天階 / 人間靈應無雙境 / 天下巍巖第一山", "place": "天阶坊额与柱联", "reading": "右起橫額；上联东/右，下联西/左", "evidence": "《泰山志》B + 泰山晚报 2025-04-10（高应芳 1564）", "confidence": "B"},
   {"text": "第一山 / 入雲有路 / 登高必自", "place": "第一山碑（西）及碑阴 / 登高必自碑（东）", "reading": "竖排", "evidence": "yitianmen-1 A + tsgw 2021 / 泰山晚报 2025-04-10", "confidence": "A/B"},
   {"text": "天下奇觀 / 盤路起工處", "place": "一天门东/西侧碑", "reading": "竖排", "evidence": "泰山晚报 2025-04-10（明确东西）B", "confidence": "B"}
  ],
 },
 "wanxianlou": {
  "originNote": "原点=万仙楼拱洞中心（y=0 为拱前盘道地面）；+X 东、+Y 上、+Z 南（南额 萬仙樓，北额 謝恩處）。",
  "orbit": {"target": [0, 4.5, 0], "minDistance": 3, "maxDistance": 90},
  "references": [],
  "notes": [
   "跨盘道门楼式：下层石砌门洞 17.4×13.65×4.4 m，拱高 3.4 m×宽 2.9 m（《泰安市志》/《泰安市情》2016-2）；上层楼阁 3 间面阔 13 m、进深 6.3 m、通高 11 m，重檐歇山（本模型以上部硬山式主屋顶 + 四周重檐披檐 eave_skirt 近似）、黄琉璃瓦、斗拱彩画、四角风铃、砖花栏墙，东北角石阶上顶层。",
   "南门额「萬仙樓」右起（画面 樓仙萬），北门额「謝恩處」右起（畫面 處恩謝）；上层前檐「景會群真」为 C 级（百度百科『楼上有匾额』），位置由楼内移到前檐，标推定。",
   "门洞四周 63 块明代朝山进香题名碑：仅以 63 块素面小碑块示意，碑文未录。门东「隐真洞」：作小龛 + 洞名牌，洞名非确认刻字。",
   "尺寸异说：市情作『长 17.4、进深 3.6』，泰安市志作『进深 13.65』→ 采用 13.65（与 17.4 宽相称），已在 research 注记。",
   "树木：三义柏等古柏（cypress）+ 油松；alpha 叶卡双面 MASK。references 为空：media/images 无万仙楼实拍（按官方文字与形制通例，estimated）。",
   "未做：桃花涧、革命烈士纪念碑、楼内神像（已毁）。"
  ],
  "inscriptions": [
   {"text": "萬仙樓", "place": "南门额（拱券上）", "reading": "右起横排", "evidence": "《泰安市情》2016-2 B + 百度百科 C（额高85cm 宽175cm 字径50cm）；无照片，字序按通例右起", "confidence": "B / order推定"},
   {"text": "謝恩處", "place": "北门额", "reading": "右起横排", "evidence": "《泰安市情》2016-2 B", "confidence": "B / order推定"},
   {"text": "景會群真", "place": "上层前檐匾（原楼内匾）", "reading": "右起横排", "evidence": "百度百科 C 级『楼上有景会群真的匾额』", "confidence": "C / 位置推定"},
   {"text": "隱真洞", "place": "门东小龛", "reading": "横", "evidence": "洞名为方志所载，刻字未证 → 作洞名示意", "confidence": "C / 示意"}
  ],
 },
}

def glb_stats(p):
    d = open(p, "rb").read()
    jl = struct.unpack_from("<I", d, 12)[0]
    js = json.loads(d[20:20 + jl])
    mats = js.get("materials", [])
    v = sum(js["accessors"][pr["attributes"]["POSITION"]]["count"] for m in js["meshes"] for pr in m["primitives"])
    t = sum(js["accessors"][pr["indices"]]["count"] // 3 for m in js["meshes"] for pr in m["primitives"])
    return {"triangles": t, "vertices": v, "meshObjects": len(js["meshes"]), "objects": len(js["nodes"]),
            "materials": len(mats), "bytes": len(d), "textures": len(js.get("textures", [])),
            "images": len(js.get("images", [])),
            "baseColorTextures": sum(1 for m in mats if "baseColorTexture" in m.get("pbrMetallicRoughness", {})),
            "normalTextures": sum(1 for m in mats if "normalTexture" in m),
            "metallicRoughnessTextures": sum(1 for m in mats if "metallicRoughnessTexture" in m.get("pbrMetallicRoughness", {})),
            "alphaMask": sum(1 for m in mats if m.get("alphaMode") == "MASK"),
            "alphaBlend": sum(1 for m in mats if m.get("alphaMode") == "BLEND")}

for sid in IDS:
    src = os.path.join(CDIR, "deliverables", sid + ".glb")
    dst = os.path.join(LOUT, sid + ".glb")
    shutil.copyfile(src, dst)
    val = json.load(open(os.path.join(CDIR, "validation", sid + ".json"), encoding="utf-8"))
    st = glb_stats(dst)
    info = INFO[sid]
    layout = {
        "id": sid,
        "name": NAMES[sid],
        "glb": "v2/models/landmarks/" + sid + ".glb",
        "units": "m",
        "dimensionsM": val["dimensionsM"],
        "bbox": val["bbox"],
        "originNote": info["originNote"],
        "cameras": val["cameras"],
        "defaultCamera": "hero",
        "orbit": info["orbit"],
        "references": info["references"],
        "stats": st,
        "sourceProject": "models/v2/projects/batch-lower-a",
        "notes": info["notes"],
        "inscriptions": info["inscriptions"],
    }
    op = os.path.join(OUT, sid + ".json")
    with open(op, "w", encoding="utf-8", newline="\n") as f:
        json.dump(layout, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(sid, st["triangles"], st["bytes"], "normal", st["normalTextures"], "mrt", st["metallicRoughnessTextures"], "mask", st["alphaMask"])
print("layouts written + GLBs copied")
