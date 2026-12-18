/** Short chapter descriptions used by the tour player and the chapter overview below it. */

export const CHAPTER_BLURB: Record<string, string> = {
  shanlu: '从岱庙中轴起笔，过岱宗坊、关帝庙、一天门，在古柏与石坊之间走进红门。',
  hongmen: '红门宫、万仙楼、斗母宫、经石峪、壶天阁、回马岭——松涛、摩崖与溪声一路相伴。',
  zhongtian: '中天门之后，快活三里、云步桥、对松山渐次展开；十八盘三段，一步比一步陡。',
  daiding: '天街、碧霞祠、唐摩崖、五岳独尊、玉皇顶，直到日观峰拱北石看日出。',
}

export function chapterBlurb(id: string): string {
  return CHAPTER_BLURB[id] ?? ''
}

/** One-line chapter subtitles for compact labels (not shown as a heading). */
export const CHAPTER_TAGLINE: Record<string, string> = {
  shanlu: '岱庙 → 一天门',
  hongmen: '红门宫 → 回马岭',
  zhongtian: '中天门 → 南天门',
  daiding: '天街 → 日观峰',
}
