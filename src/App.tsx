import { useEffect } from 'react'
import { SiteHeader, type ViewName } from './components/SiteHeader'
import { SiteFooter } from './components/SiteFooter'
import { RoutePage } from './pages/RoutePage'
import { AtlasPage } from './pages/AtlasPage'
import { MediaPage } from './pages/MediaPage'
import { MakingPage } from './pages/MakingPage'
import { V2Page } from './pages/V2Page'
import { media, modelMeta, routeInfo, stops } from './lib/data'
import { navigate, useHashRoute } from './lib/hash'
import { useJson } from './lib/useJson'
import { asset } from './lib/asset'
import type { SceneLayout } from './types'

export default function App() {
  const route = useHashRoute()
  const view = route.name as ViewName
  const isOverlay = view === 'route'
  const layoutUrl = view === 'route' ? asset('models/route-layout.json') : null
  const { data: layout } = useJson<SceneLayout>(layoutUrl)
  const initialStopId = route.params.get('stop')
  const initialPilot = route.params.get('pilot')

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
        {view === 'route' && <RoutePage stops={stops} routeInfo={routeInfo} layout={layout} initialStopId={initialStopId} />}
        {view === 'atlas' && <AtlasPage stops={stops} media={media} initialStopId={initialStopId} />}
        {view === 'media' && <MediaPage stops={stops} media={media} />}
        {view === 'making' && <MakingPage stops={stops} media={media} modelMeta={modelMeta} />}
      </div>
      {view !== 'route' && <SiteFooter />}
    </div>
  )
}
