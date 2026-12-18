import { useEffect } from 'react'
import { SiteHeader, type ViewName } from './components/SiteHeader'
import { SiteFooter } from './components/SiteFooter'
import { AtlasPage } from './pages/AtlasPage'
import { MediaPage } from './pages/MediaPage'
import { MakingPage } from './pages/MakingPage'
import { V2Page } from './pages/V2Page'
import { TourPage } from './pages/TourPage'
import { RoutesPage } from './pages/RoutesPage'
import { media, modelMeta, stops } from './lib/data'
import { navigate, useHashRoute } from './lib/hash'

export default function App() {
  const route = useHashRoute()
  const view = route.name as ViewName
  const isOverlay = view === 'tour'
  const initialStopId = route.params.get('stop')
  const initialPilot = route.params.get('pilot')
  const rawT = route.params.get('t')
  const initialT = rawT !== null && rawT !== '' && Number.isFinite(Number(rawT)) ? Number(rawT) : null

  useEffect(() => {
    if (route.redirectTo) navigate(route.redirectTo, { replace: true })
  }, [route.redirectTo])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [view])

  if (route.redirectTo) {
    return (
      <div className="app app--home">
        <div className="app-redirect" role="status">正在进入泰山…</div>
      </div>
    )
  }

  return (
    <div className={`app app--${view}`}>
      <SiteHeader view={view} overlay={isOverlay} />
      <div id="main-content" tabIndex={-1}>
        {view === 'home' && <V2Page initialPilot={initialPilot} />}
        {view === 'tour' && <TourPage initialStopId={initialStopId} initialT={initialT} />}
        {view === 'routes' && <RoutesPage />}
        {view === 'atlas' && <AtlasPage stops={stops} media={media} initialStopId={initialStopId} />}
        {view === 'media' && <MediaPage stops={stops} media={media} />}
        {view === 'making' && <MakingPage stops={stops} media={media} modelMeta={modelMeta} />}
      </div>
      <SiteFooter />
    </div>
  )
}
