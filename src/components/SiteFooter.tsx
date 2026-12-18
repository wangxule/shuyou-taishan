import { ArrowUpRight } from 'lucide-react'
import { navigate } from '../lib/hash'
import { SOURCE_LINKS } from '../lib/constants'

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <div className="site-footer__brandline"><span className="brand__seal">岱</span><span className="brand__word">数游泰山</span></div>
          <p>一座可旋转、可检视的数字泰山。<br />一山一米：从岱庙中轴到日观峰，全山25景、26 站逐站 1:1 精雕。</p>
          <p className="site-footer__fine">非官方开源数字文旅演示 · 仅作文化与技术展示</p>
        </div>
        <div className="site-footer__col"><h4>游览</h4><button onClick={() => navigate('/')}>泰山世界</button><button onClick={() => navigate('/tour')}>红门朝圣</button><button onClick={() => navigate('/routes')}>全山路线</button><button onClick={() => navigate('/atlas')}>景点志</button><button onClick={() => navigate('/media')}>影像志</button></div>
        <div className="site-footer__col"><h4>档案</h4><button onClick={() => navigate('/making')}>模型档案</button><a href={`${SOURCE_LINKS.appRepo}`} target="_blank" rel="noreferrer">GitHub 仓库 <ArrowUpRight size={12} /></a><a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/CREDITS.md`} target="_blank" rel="noreferrer">影像与来源 <ArrowUpRight size={12} /></a><a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/SOURCES.md`} target="_blank" rel="noreferrer">资料出处 <ArrowUpRight size={12} /></a></div>
        <div className="site-footer__col"><h4>工具</h4><a href={SOURCE_LINKS.pluginRepo} target="_blank" rel="noreferrer">dsh-blender-anything <ArrowUpRight size={12} /></a><a href={SOURCE_LINKS.officialSite} target="_blank" rel="noreferrer">泰山风景名胜区官网 <ArrowUpRight size={12} /></a><a href={SOURCE_LINKS.routePage} target="_blank" rel="noreferrer">红门游览路（官方） <ArrowUpRight size={12} /></a></div>
      </div>
      <div className="site-footer__bottom"><span>© 2026 数游泰山 · 开源演示</span><span>影像版权归原作者及原机构所有 · 模型为艺术化重建，非测绘产品</span><span>Made with Blender · Three.js · dsh-blender-anything</span></div>
    </footer>
  )
}
