# -*- coding: utf-8 -*-
"""Build public/v2/layout/<id>.json from <id>/build_meta.json + GLB audit stats."""
import json, os, struct, hashlib
BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(BASE, '..', '..', '..', '..'))
LAYOUT_DIR = os.path.join(ROOT, 'public', 'v2', 'layout')
GLB_DIR = os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks')

def glb_stats(path):
    data = open(path, 'rb').read()
    magic, ver, length = struct.unpack('<III', data[:12])
    jl, jt = struct.unpack('<II', data[12:20])
    j = json.loads(data[20:20 + jl].decode('utf-8'))
    tris = 0; gverts = 0
    for m in j.get('meshes', []):
        for pr in m.get('primitives', []):
            at = pr.get('attributes', {})
            if 'POSITION' in at:
                gverts += j['accessors'][at['POSITION']]['count']
            if 'indices' in pr:
                tris += j['accessors'][pr['indices']]['count'] // 3
            elif 'POSITION' in at:
                tris += j['accessors'][at['POSITION']]['count'] // 3
    mats = j.get('materials', [])
    imgs = j.get('images', [])
    ext = [im for im in imgs if im.get('uri') and not im['uri'].startswith('data:')]
    return {
        'bytes': len(data),
        'triangles': tris,
        'gltfAccessorVertices': gverts,
        'materials': len(mats),
        'textures': len(j.get('textures', [])),
        'images': len(imgs),
        'externalImageUris': len(ext),
        'baseColorTextures': sum(1 for m in mats if m.get('pbrMetallicRoughness', {}).get('baseColorTexture')),
        'normalTextures': sum(1 for m in mats if m.get('normalTexture')),
        'metallicRoughnessTextures': sum(1 for m in mats if m.get('pbrMetallicRoughness', {}).get('metallicRoughnessTexture')),
        'emissiveMaterials': sum(1 for m in mats if m.get('emissiveTexture') or any(x > 0 for x in m.get('emissiveFactor', []))),
        'alphaMASK': sum(1 for m in mats if m.get('alphaMode') == 'MASK'),
        'alphaBLEND': sum(1 for m in mats if m.get('alphaMode') == 'BLEND'),
        'glbVersion': ver,
    }

NOTES = {
    'doumugong': [
        '1:1 米制：1 unit = 1 m，+X 东 / +Y 上 / +Z 南；原点 = 中院院面中心（y = 0）。西山门在 −X 朝西（盘道侧），中溪在 +X 侧。',
        '建筑群南北 91 m × 东西 22 m、约 2000 m²（《泰安历史文化遗迹志》斗母宫条）；三进院落沿盘道东侧展开：南院 y = −1.6 m、中院 y = 0、北院 y = +1.6 m；盘道在 x ≈ −15.4 沿 −0.04 z 向北爬升。',
        '实测形制（《泰山志》3.斗母宫 / 《泰安历史文化遗迹志》）：斗母殿 3 间 10×8 m、通高 8.2 m、台基 0.7 m；观音堂 10.3×8.2 m、8.5 m；听泉山房 9.4×7.15 m、7.5 m；东配殿 9.92×8.8 m、7.2 m；西配殿 11.95×5.7 m、7 m；龙泉亭 8.95×4.57 m、5.55 m；寄云楼 18.3×4.2 m、7.9 m；南穿堂 8.05×5.25 m、5.7 m；南山门 6.59×5 m、3.15 m；钟鼓楼 4×4 m。',
        '屋顶：斗母殿取绿琉璃瓦（《泰安历史文化遗迹志》），《泰山志》作灰瓦五脊硬山，两源异文并存；其余殿座灰瓦。斗母殿为绿琉璃瓦硬山，与山门、钟鼓楼、寄云楼等组合。',
        '题刻：山门额「斗母宮」右起（doumugong-1 照片 + 清乾隆碑记）；「斗母殿」「觀音堂」「聽泉山房」「寄雲樓」为建筑名匾（非已证古匾）；「斗母宮」石牌为现代文保碑形式（照片）。宫南西崖「蔚然深秀 / 洞天福地 / 膚寸升雲 / 虫二」本轮未建模，未声称已做。',
        '院落格局、各单体平面位置与间距为据文献形制 + 航拍照片（doumugong-2）推定（estimated，±2–3 m）；台阶数、铺地分块、树位、山石为示意；未做室内造像与陈设。',
        'PBR：嵌入 baseColor + normal（部分加入 metallicRoughness）；瓦垄 / 瓦当 / 脊兽 / 椽子 / 斗拱 / 格扇为几何；阔叶与柏/松为 alpha 叶卡（R2 卡型）。',
        '相机 fov 为垂直视场角；成图在 models/v2/projects/batch-lower-b/doumugong/renders/（1280×720 EEVEE）。',
    ],
    'jingshiyu': [
        '1:1 米制：+X 东 / +Y 上 / +Z 南；原点 = 石坪中部（y = 0 为南坡脚基准面）。石坪北高南低，坡降 0.095（≈5.4°）。',
        '石坪：南北 44 m、北宽 60 m、南宽 34 m，面积 ≈2068 m²；按《泰安市情》2015 / 工程地质学报（40.8 m 南北 × 北 60 / 南 32 m，2064 m²）量级拟合。',
        '刻经（官方数字）：44 行、每行 10–125 字、原刻 2799 字、字径约 50 cm、隶书；现存 1069 字（含可辨残字与双勾字）。本模型排 44 列、2794 字；2794 与 2799 差 5 字系通行本异文（《泰安市情》另记 2789 字）。5172 字为《金刚经》全经字数，不是本处刻石字数。',
        '刻经文本取鸠摩罗什译《金刚般若波罗蜜经》自「如是我聞，一時佛在舍衛國祇樹給孤獨園…」至「…皆應恭敬，作禮圍繞，以諸華香而散其處」止（第 1–15 分）。来源为公开网络通行本（wansongpu.cn），去标点品题后 2794 汉字；字列排布、起止位置、残泐淡化为示意重构，不是拓片级复原，字形取 Windows 隶书字体，非原刻隶楷风貌及异体字。',
        '题名与题刻：石坪顶部横排「金剛般若波羅蜜經」；「曝經石」三字（明隆庆万恭书刻，字径 2.8 m，《泰安市情》2015）；「試劍石」三字（《泰安市情》「石坪西侧有一巨石从中开裂」）。',
        '高山流水亭（《泰安市情》2016 年 2 期）：四柱方形，边长 6.1–6.6 m，通高 4.4 m，五脊殿顶，北向题额「源頭活水」，柱联「天門傾瀉一簾雨 / 梵石靈呵千載文」；联语取方志用字「傾瀉」，另本作「倒瀉」；原位在曝经石西侧（1967 年移今址），按「经石峪以西」放置。',
        '溪谷、漱玉桥（示意）、石栏、南坡步道、试剑石、石坊均为示意性复原；未考订精准桥位与坊位；未做《高山流水亭记》全文刻与「乐罗福寿」等旁刻。',
        '雕刻贴图 3328×4096 base + 1664×2048 normal；字区 30 m 宽 × 37.5 m 高，共 2794 字。材质内嵌，无外链。',
        '相机 fov 为垂直视场角；成图在 models/v2/projects/batch-lower-b/jingshiyu/renders/（1280×720 EEVEE）。',
    ],
    'hutian': [
        '1:1 米制：+X 东 / +Y 上 / +Z 南；原点 = 拱洞中心门洞内地坪（y = 0）。南侧踏跺下至 y ≈ −2.4 m，北侧后院地面 y ≈ 0。',
        '实测形制（《泰安历史文化遗迹志》壶天阁条）：下层 12 层条石，东西 14.5 m × 高 4.75 m × 进深 7.95 m（北 2.4 m 后拓）；拱形门洞宽 3.5 m × 高 3.1 m；上层殿阁 3 间 10×5.4 m、通高 5.9 m、九脊歇山、黄琉璃瓦；正北元君殿 3 间 11.5×7.2 m、通高 7.46 m、台基 0.8 m。',
        '匾联：石匾「壺天閣」右起（hutian-1 照片左→右 閣 天 壺；《泰安历史文化遗迹志》记为乾隆题）。内联（hutian-1 裁切核对）：观者右「登此山一半已是壺天」、观者左「造極頂千重尚多福地」；平仄与通常上仄下平相反，照实物。外联：右「壺天日月開靈境」、左「盤路風雲入翠微」（据《泰安历史文化遗迹志》，左右按仄起平收推定）。',
        '上层「三清殿」为楼殿名称（百度百科，1993 年重修改建，C 级），非已证古匾；元君殿额「瓊霄珠照」取《泰山道里记》所记乾隆题额（《泰安历史文化遗迹志》引，无照片）。',
        '双柏：照片 hutian-1/2/3 可见两株古柏生自墙顶石缝、根沿条石下垂；本模型以程序化柏树 + 根系表现（estimated，非测绘）。十字孔砖花墙据「阁楼前面有南向廊，前砌十字孔砖墙」制作，排布为示意。',
        '上层 1980 年复原重建（1979 设计）；「九脊歇山」与百度百科「重檐歇山」异文，本模型取单檐歇山。东侧小台阶、石阶数量、山石与树木位置为示意。',
        'PBR：嵌入 baseColor + normal；条石墙 ashlar_blue 贴图 + 材质内嵌；拱券橙红为褪色朱漆（stone_cinnabar）。',
        '相机 fov 为垂直视场角；成图在 models/v2/projects/batch-lower-b/hutian/renders/（1280×720 EEVEE）。',
    ],
}

REFS = {
    'doumugong': [
        {'file': 'media/images/doumugong-1.jpg', 'caption': '斗母宫西山门：门额「斗母宮」、铜香炉、石牌与古树', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320985.html'},
        {'file': 'media/images/doumugong-2.jpg', 'caption': '斗母宫三进院落与盘道航拍（南—中—北院、东侧中溪）', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320985.html'},
    ],
    'jingshiyu': [
        {'file': 'media/images/jingshiyu-1.jpg', 'caption': '经石峪《金刚经》摩崖刻石与石栏、溪流', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html'},
    ],
    'hutian': [
        {'file': 'media/images/hutian-1.jpg', 'caption': '壶天阁山门：壺天閣石匾、内联、拱券与双柏', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html'},
        {'file': 'media/images/hutian-2.jpg', 'caption': '盘路石阶仰视壶天阁：十字孔砖花墙与上层殿阁', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html'},
        {'file': 'media/images/hutian-3.jpg', 'caption': '壶天阁拱洞与石阶（全石拱门）', 'credit': '泰山风景名胜区管理委员会', 'sourceUrl': 'https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html'},
    ],
}

ORIGIN = {
    'doumugong': '本地原点 = 中院院面中心（y=0）；+X 东（中溪侧）、+Y 上、+Z 南。西山门在 −X 朝西（盘道 x≈−15.4，path_y=−0.04z）；南院院面 y=−1.6 m、北院 y=+1.6 m。1 单位=1 m。',
    'jingshiyu': '本地原点 = 石坪中部（y=0 为南坡脚基准面）；+X 东、+Y 上、+Z 南。石坪北高南低（坡降 0.095），北缘 z=−24 m（y≈5.0）、南缘 z=+20 m（y≈0.8）；中溪在石坪北缘与东侧。1 单位=1 m。',
    'hutian': '本地原点 = 壶天阁拱洞中心门洞内盘道地面（y=0）；+X 东、+Y 上、+Z 南。南侧踏跺下至 y≈−2.4 m 前庭，北侧后院地面 y≈0；上层殿阁位于 y=4.75 墙顶之上。1 单位=1 m。',
}

ORBIT = {
    'doumugong': {'target': [0.0, 2.5, 2.0], 'minDistance': 4.0, 'maxDistance': 180.0},
    'jingshiyu': {'target': [-1.0, 2.0, -3.0], 'minDistance': 4.0, 'maxDistance': 160.0},
    'hutian': {'target': [0.0, 4.2, 0.0], 'minDistance': 4.0, 'maxDistance': 120.0},
}

NAMES = {'doumugong': '斗母宫', 'jingshiyu': '经石峪', 'hutian': '壶天阁'}

def main():
    os.makedirs(LAYOUT_DIR, exist_ok=True)
    for idn in ('doumugong', 'jingshiyu', 'hutian'):
        meta = json.load(open(os.path.join(BASE, idn, 'build_meta.json'), encoding='utf-8'))
        gp = os.path.join(GLB_DIR, idn + '.glb')
        gs = glb_stats(gp)
        cams = [{'id': c['id'], 'name': c['name'], 'position': c['position'], 'target': c['target'], 'fov': c['fov']} for c in meta['cameras']]
        layout = {
            'id': idn,
            'name': NAMES[idn],
            'glb': 'v2/models/landmarks/' + idn + '.glb',
            'units': 'm',
            'dimensionsM': meta['dimensionsM'],
            'bbox': meta['bbox'],
            'originNote': ORIGIN[idn],
            'cameras': cams,
            'defaultCamera': 'hero',
            'orbit': ORBIT[idn],
            'references': REFS[idn],
            'stats': {
                'triangles': gs['triangles'], 'vertices': meta['vertices'], 'objects': meta['objects'],
                'materials': gs['materials'], 'bytes': gs['bytes'], 'meshObjects': meta['meshObjects'],
                'gltfAccessorVertices': gs['gltfAccessorVertices'], 'textures': gs['textures'],
                'images': gs['images'], 'glbVersion': gs['glbVersion'],
                'normalTextures': gs['normalTextures'], 'metallicRoughnessTextures': gs['metallicRoughnessTextures'],
                'baseColorTextures': gs['baseColorTextures'], 'emissiveMaterials': gs['emissiveMaterials'],
                'alphaMASK': gs['alphaMASK'], 'alphaBLEND': gs['alphaBLEND'],
                'externalImageUris': gs['externalImageUris'],
            },
            'sourceProject': 'models/v2/projects/batch-lower-b',
            'notes': NOTES[idn],
        }
        out = os.path.join(LAYOUT_DIR, idn + '.json')
        json.dump(layout, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        print('wrote', out, gs['triangles'], 'tris', gs['bytes'], 'bytes', 'ext', gs['externalImageUris'], 'bc', gs['baseColorTextures'], 'n', gs['normalTextures'])

if __name__ == '__main__':
    main()
