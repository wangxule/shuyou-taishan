# -*- coding: utf-8 -*-
"""Write public/v2/layout/{wuyueduzun,yuhuangding,riguanfeng}.json from metrics + metadata."""
import os, json, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'v2', 'layout')
sys.path.insert(0, HERE)
from glb_stats import stats as glb_stats

WUYUE_CAMS = [
    {'id': 'hero', 'name': '五岳独尊 · 正面人视', 'position': [2.6, 2.05, 6.8], 'target': [0.15, 1.95, -2.6], 'fov': 50},
    {'id': 'detail', 'name': '五嶽獨尊 · 题刻近景', 'position': [0.35, 1.92, 1.15], 'target': [0.0, 1.86, -2.8], 'fov': 32},
    {'id': 'group', 'name': '景观石群 · 东南侧', 'position': [8.6, 3.4, 5.6], 'target': [0.4, 1.8, -2.6], 'fov': 46},
    {'id': 'clouds', 'name': '岱顶云海 · 东南远眺', 'position': [8.4, 2.4, 5.0], 'target': [42.0, 0.7, 26.0], 'fov': 56},
    {'id': 'aerial', 'name': '岱顶岩群 · 俯瞰', 'position': [14.0, 13.5, 17.5], 'target': [0.0, 1.2, -2.0], 'fov': 42},
]


def load_metrics(site):
    mp = os.path.join(HERE, 'metrics_%s.json' % site)
    if os.path.exists(mp):
        return json.load(open(mp, encoding='utf-8'))
    return None


def main():
    os.makedirs(OUT, exist_ok=True)
    # ---------------- wuyueduzun
    mw = load_metrics('wuyueduzun')
    st = mw['stats'] if mw else glb_stats(os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks', 'wuyueduzun.glb'))
    WUYUE_CAMS = mw['cameras'] if mw else WUYUE_CAMS
    y = json.load(open(os.path.join(ROOT, 'data', 'v2', 'landmarks.seed.json'), encoding='utf-8'))
    seed = {x['id']: x for x in y}
    bbox = st['bbox']
    w = {
        'id': 'wuyueduzun',
        'name': '五岳独尊',
        'glb': 'v2/models/landmarks/wuyueduzun.glb',
        'units': 'm',
        'dimensionsM': {'x': round(bbox['max'][0] - bbox['min'][0], 2), 'y': round(bbox['max'][1] - bbox['min'][1], 2), 'z': round(bbox['max'][2] - bbox['min'][2], 2)},
        'bbox': bbox,
        'coreBBox': {'min': [-11.8, -0.6, -8.5], 'max': [13.0, 6.6, 17.0]},
        'elevationM': seed['wuyueduzun']['elevationM'],
        'originNote': '局部米制坐标：+X 东、+Y 上、+Z 南。原点在五岳独尊石刻前石铺平台中心（主刻岩正面以南约 8.5 m），y=0 为平台地面，海拔约 1511 m（landmarks.seed.json）。GLB 根节点无缩放，1 单位=1 米。bbox 含四周 300–700 m 的远山与云海；coreBBox 为核心岩群与平台。',
        'cameras': WUYUE_CAMS,
        'defaultCamera': 'hero',
        'orbit': {'target': [0.2, 1.8, -1.6], 'minDistance': 1.3, 'maxDistance': 90},
        'references': [],
        'inscriptions': [
            {'text': '五嶽獨尊', 'layout': '楷书，竖排单列，字径约 55×42 cm，摩崖高 210 cm、宽 65 cm', 'evidence': '泰山景区官网《清光绪宗室玉构题“五岳独尊”刻石》；video frame t208；百度百科“五岳独尊石”', 'note': '清光绪丁未（1907）泰安府宗室玉构题；上款“光緒丁未孟夏”，下款“泰安府宗室玉構題”（款识位置为推定，照片不可辨）。' },
            {'text': '昂頭天外', 'layout': '楷书，竖排单列，位于主刻右侧相邻岩面', 'evidence': 'video frame t208（画面右侧）；百度百科“昂头天外”：光绪戊申（1908）五月顺德辛跃文（一作耀文）书，95×30 cm', 'note': '左右以 t208 为准（画面右侧）；有“在左侧”异说。' },
            {'text': '登高壯觀天地寬', 'layout': '竖排单列，位于右侧大岩面（t208 可见）', 'evidence': 'video frame t208；齐鲁晚报 2026 周边刻石名录', 'note': '逐字依 t208 与审计 §8.1 录文。' },
            {'text': '絕頂', 'layout': '竖排，位于右侧岩面', 'evidence': 'video frame t208', 'note': ''},
            {'text': '仰觀俯察', 'layout': '竖排，位于主刻左侧岩面', 'evidence': '齐鲁晚报 2026 周边刻石名录（审计 §8.1）', 'note': '模型布置位置为推定。' },
        ],
        'stats': {k: st[k] for k in ('triangles', 'vertices', 'objects', 'materials', 'primitives', 'bytes', 'sha256')} | {'coloredPrimitives': 1, 'baseColorTex': st['baseColorTex'], 'normalTex': st['normalTex'], 'images': st['images'], 'alphaMASK': st['alphaMASK'], 'alphaBLEND': st['alphaBLEND']},
        'sourceProject': 'models/v2/projects/batch-summit-b',
        'notes': [
            '1:1 米制，无垂直夸张、无放大：主刻岩通高约 3.3 m（石群主石文献称 3.19 m），五嶽獨尊刻面 0.68×2.18 m（文献摩崖 2.10×0.65 m），字径约 0.55×0.42 m。',
            '“五嶽獨尊”四字竖排单列、楷书繁体；“昂頭天外”在主刻右侧相邻岩面（以 video frame t208 为准），非“五岳之尊”（快活三里 1921 王普另刻），亦非“五岳独尊”简体。',
            '周边岩面另刻“登高壯觀天地寬”“絕頂”“仰觀俯察”（t208 / 齐鲁晚报 2026 名录），位置为推定；其余“奇觀”“登峰造極”等未逐一核，不刻。',
            '岩群形态、石台、台阶、栏边、松树为按 t208 与官网冬季照片（references/wuyueduzun-official.jpg）的推定复原，非测绘级；测量数据以文献尺寸为准，地形/树石为估算。',
            '无专属实拍站图：data/media.json 无 wuyueduzun 条目，故 references 留空；核对用官方石刻页图与 t208 视频帧见 research/v2/batch-summit-b.md。',
            'GLB 自包含：嵌入 baseColor + normal 贴图（题刻面为 720×2304/512×1536 独立贴图），无外部 URI；针叶为 alpha MASK 卡片，云海/雾气/日晕为 alpha BLEND 面片。',
            '远山云海为氛围背景，不在实测范围；bbox 远大于核心石群。四个题刻面贴图为平面法线自发光感较弱的石面嵌板，与岩体交接处有轻微边界。',
        ],
    }
    json.dump(w, open(os.path.join(OUT, 'wuyueduzun.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

    # ---------------- yuhuangding
    m = load_metrics('yuhuangding')
    st = m['stats'] if m else glb_stats(os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks', 'yuhuangding.glb'))
    cams = m['cameras'] if m else []
    bbox = st['bbox']
    yh = {
        'id': 'yuhuangding',
        'name': '玉皇顶·玉皇庙',
        'glb': 'v2/models/landmarks/yuhuangding.glb',
        'units': 'm',
        'dimensionsM': {'x': round(bbox['max'][0] - bbox['min'][0], 2), 'y': round(bbox['max'][1] - bbox['min'][1], 2), 'z': round(bbox['max'][2] - bbox['min'][2], 2)},
        'bbox': bbox,
        'coreBBox': {'min': [-22.0, -6.5, -20.0], 'max': [16.5, 6.3, 43.0]},
        'elevationM': 1532.7,
        'originNote': '局部米制坐标：+X 东、+Y 上、+Z 南。原点在玉皇庙院落中心（极顶石与玉皇殿之间），y=0 为院落地面（海拔 1532.7 m）。山门朝南，院南北 23.5 m × 东西 28.5 m；前方为下院、月台与台阶，后方西北为丈人峰。GLB 根节点无缩放，1 单位=1 米。',
        'compoundM': {'northSouth': 23.5, 'eastWest': 28.5, 'areaM2': 669.75, 'source': '《泰安市志·岱顶名胜》/《泰安市情》2016：南北 23.5 m、东西 28.5 m，总面积约 669.8 m²' },
        'buildingsM': {
            'shanmen': {'width': 3.57, 'depth': 2.5, 'height': 4.45, 'archW': 1.48, 'archH': 2.38, 'source': '《泰安市志》：面阔 3.57、进深 2.5、通高 4.45；券门高 2.35、宽 1.5（本模按 1.48×2.38 近似）'},
            'yuhuangdian': {'width': 10.0, 'depth': 8.0, 'height': 6.1, 'source': '《泰安市志》：面阔 3 间 10 m、进深 8 m、通高 6.1 m，五脊硬山'},
            'yingxuTing': {'width': 8.27, 'depth': 6.8, 'height': 5.8, 'source': '《泰安市志》：迎旭亭（殿前东）面阔 3 间 8.27、进深 6.8、通高 5.8，悬山卷棚'},
            'wangheTing': {'width': 8.27, 'depth': 6.8, 'height': 5.8, 'source': '同上，殿前西；按 30° 内倾面向院心（由官方航拍推断）'},
            'dongchanfang': {'width': 9.0, 'depth': 4.1, 'height': 4.35, 'source': '《泰安市志》东禅房 3 间 10.2×4.1×3.7；因院宽 28.5 只能容 9.2 m，按 9.0 m 收（已注）'},
            'xichanfang': {'width': 6.8, 'depth': 4.1, 'height': 4.35, 'source': '《泰安市志》西禅房 2 间 6.8×4.1×3.7'},
            'wuzibei': {'height': 4.95, 'source': '泰山无字碑（石表）：高 4.95 m，顶盖石+顶柱石+石柱；位置按“山门前”置于下院西侧（推定）'},
        },
        'cameras': cams,
        'defaultCamera': 'hero',
        'orbit': {'target': [0.0, 2.6, 2.0], 'minDistance': 2.0, 'maxDistance': 110},
        'references': [{'file': 'media/images/yuhuangding-1.jpg', 'caption': '玉皇顶岩体（泰山世界地质公园资料图，实为唐摩崖大观峰岩壁，非玉皇庙建筑；仅作山体岩性参考）'}],
        'inscriptions': [
            {'text': '敕修玉皇頂', 'layout': '山门门额外侧石匾，横匾，传统右起；模型按右起排（观者左→右：頂皇玉修敕）', 'evidence': '泰山景区官网《玉皇庙》2026-03-23：山门门额上外嵌“敕修玉皇顶”；中国网 2019 图注“勅修玉皇頂”', 'note': '字依官方作“敕修玉皇頂”（繁体）。'},
            {'text': '泰山極頂', 'layout': '山门门额内侧石匾，横匾右起', 'evidence': '泰山景区官网《玉皇庙》2026-03-23：内嵌“泰山极顶”石匾', 'note': ''},
            {'text': '柴望遺風', 'layout': '玉皇殿明间门额上方木匾，深青底金字，横匾右起', 'evidence': '泰山景区官网《玉皇庙》2026-03-23：大殿匾额“柴望遗风”', 'note': '本模为深色木匾金字（材质/底色为推测）。'},
            {'text': '極頂', 'layout': '院中极顶石正面阴刻红字', 'evidence': '《泰山志》：1921 年增修石栏时王钧题“极顶”；泰山景区官网“院中央有象征着泰山最高点的极顶石”', 'note': ''},
            {'text': '泰山極頂 / 海拔 1545 米', 'layout': '极顶石西侧立碑，石面双行（上“泰山極頂”横排，下“海拔1545米”）', 'evidence': '中国网 2019《泰山——玉皇顶》：玉皇庙院内中间石碑上刻着“泰山极顶”和“1545米”两行字', 'note': '1545 为旧标海拔，现行 1532.7 m；作为历史碑刻保留，不作海拔文案。'},
            {'text': '古登封臺', 'layout': '极顶石东侧立碑，竖排', 'evidence': '泰山景区官网《玉皇庙》2026：清乾隆三十五年（1770）《古登封台碑》；《泰山志》院中有“古登封台”', 'note': ''},
            {'text': '雄峙天東', 'layout': '下院东侧石牌，竖排单列红字', 'evidence': 'video frame t306 实拍；审计 §8.2', 'note': ''},
            {'text': '孔子小天下處', 'layout': '下院东侧带瓦顶石牌，竖排单列红字', 'evidence': 'video frame t306 实拍；《泰山志》平顶峰康熙二十三年（1684）乾坤亭“孔子小天下处”', 'note': ''},
            {'text': '果然似我', 'layout': '下院东侧天然岩面横刻红字', 'evidence': 'video frame t306 实拍', 'note': '字位/排列为推定（原刻倚岩面，横排）。'},
            {'text': '天下第一山（附“丈人峰”）', 'layout': '西北丈人峰巨石竖排红字，旁小字“丈人峰”', 'evidence': '《学习平台》2022“泰山丈人峰石壁上刻有‘天下第一山’五个字”；《泰山志》等载丈人峰有“丈人峰”“天下第一山”“中天独立”等刻', 'note': '位置在玉皇顶西北（丈人峰），行款为推定；未见于 t306 画面。'},
        ],
        'inscriptionsExcluded': ['无字碑（通体无字，不刻字）', '“玉皇頂”三字未见古刻录文，不造匾', '“天下第一山”以外的丈人峰别刻未录，不刻'],
        'stats': {k: st[k] for k in ('triangles', 'vertices', 'objects', 'materials', 'primitives', 'bytes', 'sha256')} | {'coloredPrimitives': 1, 'baseColorTex': st.get('baseColorTex', 0), 'normalTex': st.get('normalTex', 0), 'images': st.get('images', 0), 'alphaMASK': st.get('alphaMASK', 0), 'alphaBLEND': st.get('alphaBLEND', 0)},
        'sourceProject': 'models/v2/projects/batch-summit-by'.replace('by', 'b'),
        'notes': [
            '1:1 米制，无垂直夸张：玉皇庙院落 28.5 m（东西）× 23.5 m（南北），山门 3.57×2.5×4.45 m、玉皇殿 10×8×6.1 m、迎旭亭/望河亭 8.27×6.8×5.8 m、东/西禅房 9.0/6.8×4.1×~4.35 m；尺寸据《泰安市志·岱顶名胜》《泰安市情》2016。',
            '平面形制据官方航拍（references/yuhuangmiao-official-2.png，泰山景区官网《玉皇庙》2026）：前墙中轴券门山门、两侧红墙围合、玉皇殿居北居中（硬山灰瓦）、迎旭亭（东）/望河亭（西）内倾约 30° 夹院、东禅房 3 间、西禅房 2 间、前院月台与中轴台阶、月台前弧形挡墙。',
            '院中极顶石（约 0.9 m 高，石栏围护）、香炉、泰山極頂/古登封臺碑、山门前西侧无字碑（4.95 m，通体无字）；下院东侧据 t306 置“雄峙天東”“孔子小天下處”“果然似我”；西北丈人峰置“天下第一山”+“丈人峰”。',
            '玉皇殿明间开门，可见殿内玉皇大帝铜像（简化坐像）+ 二侍童 + 暖色背光；材质为发光铜/金，非写实塑像级。',
            '屋面瓦垄、瓦当、脊吻、斗拱为程序化概括（硬山/悬山/歇山轮廓与瓦垄方向正确），非逐件校核的官式大木作；红墙为程序化 redwall 贴图。',
            '参考图限制：media/images/yuhuangding-1.jpg 实为唐摩崖大观峰岩壁（非玉皇庙），references 中已注明；玉皇庙建筑核对依据为下载的官方航拍与 t312。',
            '场地高程：y=0 院落，前部月台 y=0，台阶下至下院 y=−3.4，再下 y=−5.3；周边地形为推定（高程 1532.7 m）。',
            '预算：约 69k 三角面 / 10.8 MB；GLB 自包含（无外部 URI），PBR baseColor + normal；针叶 alpha MASK，云海/雾 alpha BLEND；室内发光材质 emissive。',
        ],
    }
    yh['sourceProject'] = 'models/v2/projects/batch-summit-b'
    json.dump(yh, open(os.path.join(OUT, 'yuhuangding.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

    # ---------------- riguanfeng
    m = load_metrics('riguanfeng')
    st = m['stats'] if m else glb_stats(os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks', 'riguanfeng.glb'))
    cams = m['cameras'] if m else []
    bbox = st['bbox']
    rg = {
        'id': 'riguanfeng',
        'name': '日观峰·拱北石',
        'glb': 'v2/models/landmarks/riguanfeng.glb',
        'units': 'm',
        'dimensionsM': {'x': round(bbox['max'][0] - bbox['min'][0], 2), 'y': round(bbox['max'][1] - bbox['min'][1], 2), 'z': round(bbox['max'][2] - bbox['min'][2], 2)},
        'bbox': bbox,
        'coreBBox': {'min': [-7.5, -0.6, -10.0], 'max': [21.0, 8.0, 27.0]},
        'elevationM': 1534,
        'originNote': '局部米制坐标：+X 东、+Y 上、+Z 南。原点在日观峰观日平台中心，y=0 为平台地面（海拔约 1534 m）。拱北石根在 (0.45, 0.92, −1.3)，向北偏西 8°、与地面夹角 30° 伸出；观日长廊沿东崖（x≈15.6–20.3）南北向 30 m。GLB 根节点无缩放，1 单位=1 米。',
        'gongbeiRock': {'lengthM': 6.5, 'tiltDeg': 30.0, 'azimuth': 'N 8° W', 'source': '《泰山志·日观峰》/泰山景区官网：石长 6.5 m，北偏西 8 度，与地面夹角 30 度' },
        'corridor': {'lengthM': 30.0, 'source': '《泰山志·日观峰》/百度百科：1984 年于峰东侧依崖筑观日长廊，全长 30 m，亭廊衔接；六角亭 1983–84 建' },
        'cameras': cams,
        'defaultCamera': 'hero',
        'orbit': {'target': [0.5, 2.2, -0.5], 'minDistance': 1.5, 'maxDistance': 100},
        'references': [
            {'file': 'media/images/riguanfeng-1.jpg', 'caption': '拱北石（泰山景区官网《地质遗产·拱北石》）：斜出巨石、根部乱石与铁艺围栏' },
            {'file': 'media/images/riguanfeng-2.jpg', 'caption': '拱北石日出云海（官网《泰山奇观》）：云海、日观平台、前景“雄峙天東”岩刻' },
        ],
        'inscriptions': [
            {'text': '雄峙天東', 'layout': '观日平台西侧天然岩面，竖排单列红字', 'evidence': 'riguanfeng-2 左下实拍；同 t306 玉皇顶一带（审计 §8.3）', 'note': '与玉皇顶条目同属一处，不重复计数。'},
            {'text': '絕妙', 'layout': '拱北石上表面小刻（横排）', 'evidence': '《泰山志·日观峰》列“絕妙”“船石岩”“醉石”等题刻', 'note': '具体位置为推定（原刻位置未核）。'},
            {'text': '船石岩', 'layout': '拱北石上表面小刻（竖排）', 'evidence': '同上', 'note': '具体位置为推定。'},
            {'text': '醉石', 'layout': '拱北石上表面小刻（竖排）', 'evidence': '同上', 'note': '具体位置为推定。'},
            {'text': '拱北石 / 探海石', 'layout': '平台入口旁现代标识石（横排）；非古刻', 'evidence': '《泰山志》只列石上旧刻，未录“拱北石”古刻；审计 §8.3 建议若做则标现代', 'note': '模型作为现代景名标识石，已在 research 说明。'},
        ],
        'inscriptionsExcluded': ['“日觀峰”未见独立匾额/刻石（无法确认）→ 不造字', '臧克家、方毅等现当代题名（未录文，不刻）'],
        'stats': {k: st[k] for k in ('triangles', 'vertices', 'objects', 'materials', 'primitives', 'bytes', 'sha256')} | {'coloredPrimitives': 1, 'baseColorTex': st.get('baseColorTex', 0), 'normalTex': st.get('normalTex', 0), 'images': st.get('images', 0), 'alphaMASK': st.get('alphaMASK', 0), 'alphaBLEND': st.get('alphaBLEND', 0)},
        'sourceProject': 'models/v2/projects/batch-summit-b',
        'notes': [
            '1:1 米制：拱北石长 6.5 m、横向约 3.1 m、厚约 1.7 m，北偏西 8°、仰角 30°（据《泰山志》）；根部乱石、铁艺围栏、观日平台与台阶、观日长廊（30 m）与六角亭、东侧气象站塔（背景）均为 1:1 建模。',
            '取材：riguanfeng-1（拱北石、根部乱石、铁艺围栏）、riguanfeng-2（日出云海、前景“雄峙天東”岩刻）；观日长廊与六角亭按《泰山志》“1983–84 年峰东侧建六角亭及观日长廊”布置，具体柱网为推定。',
            '日出来光：在东侧 120 m 处设发光日轮 + 柔光晕（emissive/alpha BLEND），并在东侧低处铺云海面片（-16.5 m / -23 m），用于 sunrise 机位；属氛围布置，不是测绘几何。',
            '“拱北石”三字匾为现代标识石（非古刻）；古刻仅复刻《泰山志》所列“絕妙”“船石岩”“醉石”（位置推定）。不造“日觀峰”石刻。',
            '铁艺围栏按 riguanfeng-1 的菱形花饰铁栏概括；长廊/六角亭/气象站为简化概括，不逐构件校核。',
            '预算：约 63k 三角面 / 9.1 MB；GLB 自包含，无外部 URI；PBR baseColor+normal；针叶 alpha MASK，云海/雾/日晕 alpha BLEND，日轮 emissive。',
        ],
    }
    json.dump(rg, open(os.path.join(OUT, 'riguanfeng.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print('wrote layouts:', [x for x in ('wuyueduzun', 'yuhuangding', 'riguanfeng')])


if __name__ == '__main__':
    main()