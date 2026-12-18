import { useEffect } from 'react'
import { SiteHeader, type ViewName } from './components/SiteHeader'
import { SiteFooter } from './components/SiteFooter'
import { HomePage } from './pages/HomePage'
import { RoutePage } from './pages/RoutePage'
import { AtlasPage } from './pages/AtlasPage'
import { MediaPage } from './pages/MediaPage'
import { MakingPage } from './pages/MakingPage'
import { media, modelMeta, routeInfo, stops } from './lib/data'
import { useHashRoute } from './lib/hash'
import { useJson } from './lib/useJson'
import { asset } from './lib/asset'
import type { SceneLayout } from './types'

export default function App() {
  const route = useHashRoute()
  const view = route.name as ViewName
  const isOverlay = view === 'home' || view === 'route'
  const layoutUrl = view === 'home' ? asset('models/panorama-layout.json') : view === 'route' ? asset('models/route-layout.json') : null
  const { data: layout } = useJson<SceneLayout>(layoutUrl)
  const initialStopId = route.params.get('stop')

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [view])

  return (
    <div className={`app app--${view}`}>
      <SiteHeader view={view} overlay={isOverlay} />
      <div id="main-content">
        {view === 'home' && <HomePage stops={stops} routeInfo={routeInfo} layout={layout} media={media} modelMeta={modelMeta} />}
        {view === 'route' && <RoutePage stops={stops} routeInfo={routeInfo} layout={layout} initialStopId={initialStopId} />}
        {view === 'atlas' && <AtlasPage stops={stops} media={media} initialStopId={initialStopId} />}
        {view === 'media' && <MediaPage stops={stops} media={media} />}
        {view === 'making' && <MakingPage stops={stops} media={media} modelMeta={modelMeta} />}
      </div>
      {view !== 'route' && <SiteFooter />}
    </div>
  )
}
