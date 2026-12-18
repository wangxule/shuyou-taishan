export interface ChapterMeta {
  id: string
  index: string
  name: string
  subtitle: string
  description: string
  accent: string
  glyph: string
}

export const CHAPTER_META: ChapterMeta[] = [
  {
    id: '山麓',
    index: '01',
    name: '山麓',
    subtitle: '入山 · 岱庙晨钟',
    description: '岱庙的殿宇、岱宗坊的石坊、关帝庙的红墙与一天门的石阶，是千年御道的序章。',
    accent: '#d7b16b',
    glyph: '麓',
  },
  {
    id: '红门幽境',
    index: '02',
    name: '红门幽境',
    subtitle: '寻幽 · 松石古刹',
    description: '万仙楼至回马岭，斗母宫、经石峪的摩崖与壶天阁的圆门，把山路走成一卷经书。',
    accent: '#88b49d',
    glyph: '幽',
  },
  {
    id: '中天云梯',
    index: '03',
    name: '中天云梯',
    subtitle: '问天 · 松涛十八盘',
    description: '中天门一分为二，云步桥的水声、五大夫松的旧事与十八盘的天梯，在此叠成泰山最陡峭的一段。',
    accent: '#dd8c60',
    glyph: '梯',
  },
  {
    id: '岱顶天街',
    index: '04',
    name: '岱顶天街',
    subtitle: '凌绝 · 天街云海',
    description: '南天门以上，天街、碧霞祠、唐摩崖与玉皇顶铺展在云海之上，是登山者心中的「天上人间」。',
    accent: '#cfc2a0',
    glyph: '顶',
  },
]

export function chapterMeta(id: string): ChapterMeta {
  return CHAPTER_META.find((chapter) => chapter.id === id) || CHAPTER_META[0]
}
