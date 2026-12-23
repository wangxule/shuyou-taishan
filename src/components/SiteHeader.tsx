import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import { navigate } from '../lib/hash'
import { SOURCE_LINKS } from '../lib/constants'

export type ViewName = 'home' | 'tour' | 'hike' | 'routes' | 'atlas' | 'media' | 'pilot'

const LINKS: Array<{ view: ViewName; label: string; index: string; href: string }> = [
  { view: 'home', label: '全景', index: '01', href: '/' },
  { view: 'tour', label: '红门朝圣', index: '02', href: '/tour' },
  { view: 'hike', label: '键盘徒步', index: '03', href: '/hike' },
  { view: 'routes', label: '全山路线', index: '04', href: '/routes' },
  { view: 'atlas', label: '景点志', index: '05', href: '/atlas' },
  { view: 'media', label: '影像志', index: '06', href: '/media' },
]

interface SiteHeaderProps { view: ViewName; overlay: boolean }

export function SiteHeader({ view, overlay }: SiteHeaderProps) {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  // A stop detail page belongs to the 景点志 section of the navigation.
  const activeView: ViewName = view === 'pilot' ? 'atlas' : view

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => { setMenuOpen(false) }, [view])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previousOverflow }
  }, [menuOpen])

  const go = (href: string) => { setMenuOpen(false); navigate(href) }
  const skipToMain = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    const main = document.getElementById('main-content')
    main?.scrollIntoView()
    main?.focus({ preventScroll: true })
  }

  return (
    <>
      <a className="skip-link" href="#main-content" onClick={skipToMain}>跳到主要内容</a>
      <header className={'site-header' + (overlay ? ' site-header--overlay' : ' site-header--solid') + (scrolled ? ' is-scrolled' : '')}>
        <button className="brand" onClick={() => go('/')} aria-label="数游泰山 首页">
          <span className="brand__seal">岱</span>
          <span className="brand__word">数游泰山</span>
          <span className="brand__en">SHUYOU TAISHAN</span>
        </button>
        <nav className="main-nav" aria-label="主导航">
          {LINKS.map((link) => (
            <button key={link.view} className={'main-nav__link' + (activeView === link.view ? ' is-active' : '')} onClick={() => go(link.href)} aria-current={activeView === link.view ? 'page' : undefined}>
              <span className="main-nav__index">{link.index}</span>{link.label}
            </button>
          ))}
        </nav>
        <div className="site-header__side">
          <a className="header-ext" href="http://127.0.0.1:4180/" target="_blank" rel="noreferrer" data-entry="openworld">进入数游泰山游览 <ArrowUpRight size={13} /></a>
          <a className="header-ext" href={SOURCE_LINKS.officialSite} target="_blank" rel="noreferrer">泰山官网 <ArrowUpRight size={13} /></a>
          <button className="menu-toggle" onClick={() => setMenuOpen((value) => !value)} aria-label={menuOpen ? '关闭菜单' : '打开菜单'} aria-expanded={menuOpen}>{menuOpen ? <X size={22} /> : <Menu size={22} />}</button>
        </div>
      </header>
      {menuOpen && (
        <div className="mobile-menu" role="dialog" aria-modal="true" aria-label="站点菜单">
          <div className="mobile-menu__head">
            <span className="brand__seal">岱</span><span className="brand__word">数游泰山</span>
            <button className="menu-toggle" onClick={() => setMenuOpen(false)} aria-label="关闭菜单"><X size={22} /></button>
          </div>
          <nav className="mobile-menu__nav" aria-label="移动端导航">
            {LINKS.map((link) => (
              <button key={link.view} className={'mobile-menu__link' + (activeView === link.view ? ' is-active' : '')} onClick={() => go(link.href)}>
                <span>{link.index}</span><strong>{link.label}</strong><ArrowUpRight size={18} />
              </button>
            ))}
          </nav>
          <p className="mobile-menu__note">岱庙 → 红门 → 十八盘 → 玉皇顶<br />四章二十六站 · 登泰山，见山河。</p>
        </div>
      )}
    </>
  )
}
