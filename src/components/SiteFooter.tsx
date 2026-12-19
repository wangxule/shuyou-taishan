import { ArrowUpRight } from 'lucide-react'
import { navigate } from '../lib/hash'
import { SOURCE_LINKS } from '../lib/constants'

const PILGRIM_STOPS: Array<{ id: string; label: string }> = [
  { id: 'daimiao', label: '岱庙' },
  { id: 'hongmengong', label: '红门宫' },
  { id: 'shibapan', label: '十八盘' },
  { id: 'bixiaci', label: '碧霞祠' },
  { id: 'yuhuangding', label: '玉皇顶' },
]

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <div className="site-footer__brandline"><span className="brand__seal">岱</span><span className="brand__word">数游泰山</span></div>
          <p>登泰山，见山河。<br />从岱庙的晨钟到玉皇顶的云海，沿红门御道走过四章二十六处胜迹。</p>
          <p className="site-footer__fine">非官方开源数字文旅演示 · 场景为艺术化再现，非测绘产品</p>
        </div>
        <div className="site-footer__col"><h4>游览</h4><button onClick={() => navigate('/')}>全景</button><button onClick={() => navigate('/tour')}>红门朝圣</button><button onClick={() => navigate('/hike')}>键盘徒步</button><button onClick={() => navigate('/routes')}>全山路线</button><button onClick={() => navigate('/atlas')}>景点志</button><button onClick={() => navigate('/media')}>影像志</button></div>
        <div className="site-footer__col"><h4>胜迹</h4>{PILGRIM_STOPS.map((stop) => <button key={stop.id} onClick={() => navigate('/pilot/' + stop.id)}>{stop.label}</button>)}</div>
        <div className="site-footer__col"><h4>关于</h4><a href={SOURCE_LINKS.appRepo} target="_blank" rel="noreferrer">GitHub 仓库 <ArrowUpRight size={12} /></a><a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/CREDITS.md`} target="_blank" rel="noreferrer">影像与来源 <ArrowUpRight size={12} /></a><a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/SOURCES.md`} target="_blank" rel="noreferrer">资料出处 <ArrowUpRight size={12} /></a><a href={SOURCE_LINKS.officialSite} target="_blank" rel="noreferrer">泰山风景名胜区官网 <ArrowUpRight size={12} /></a><a href={SOURCE_LINKS.routePage} target="_blank" rel="noreferrer">红门游览路（官方） <ArrowUpRight size={12} /></a></div>
      </div>
      <div className="site-footer__bottom"><span>© 2026 数游泰山 · 开源演示</span><span>影像版权归原作者及原机构所有 · 仅作非商业文化展示</span><span>卫星影像 © Esri, Maxar, Earthstar Geographics · 高程 SRTM / AWS Terrain Tiles</span><span>一山一世界 · 一步一千年</span></div>
    </footer>
  )
}