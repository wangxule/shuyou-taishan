import { useEffect } from 'react'
import { SiteHeader, type ViewName } from './components/SiteHeader'
import { SiteFooter } from './components/SiteFooter'
import { AtlasPage } from './pages/AtlasPage'
import { HikePage } from './pages/HikePage'
import { HikePhysicsPage } from './pages/HikePhysicsPage'
import { HomePage } from './pages/HomePage'
import { MediaPage } from './pages/MediaPage'
import { PilotPage } from './pages/PilotPage'
import { TourPage } from './pages/TourPage'
import { RoutesPage } from './pages/RoutesPage'
import { media, stops } from './lib/data'
import { navigate, useHashRoute } from './lib/hash'

export default function App() {
  const route = useHashRoute()
  const view = route.name as ViewName
  const isOverlay = view === 'home' || view === 'tour'
  const initialStopId = route.params.get('stop')
  const rawT = route.params.get('t')
  const initialT = rawT !== null && rawT !== '' && Number.isFinite(Number(rawT)) ? Number(rawT) : null
  const pageKey = view + ':' + (route.pilotId ?? '')

  useEffect(() => {
    if (route.redirectTo) navigate(route.redirectTo, { replace: true })
  }, [route.redirectTo])

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pageKey])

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
        {view === 'home' && <HomePage />}
        {view === 'pilot' && <PilotPage pilotId={route.pilotId ?? 'daimiao'} />}
        {view === 'tour' && <TourPage initialStopId={initialStopId} initialT={initialT} />}
        {view === 'hike' && (route.params.get('physics') === '1'
          ? <HikePhysicsPage key={route.params.get('area') ?? 'hongmen'} area={route.params.get('area') ?? undefined} />
          : <HikePage initialStopId={initialStopId} />)}
        {view === 'routes' && <RoutesPage />}
        {view === 'atlas' && <AtlasPage stops={stops} media={media} initialStopId={initialStopId} />}
        {view === 'media' && <MediaPage stops={stops} media={media} />}
      </div>
      <SiteFooter />
    </div>
  )
}
