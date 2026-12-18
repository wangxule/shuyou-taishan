import { RefreshCw } from 'lucide-react'
import { PilotViewer } from '../PilotViewer'
import { pilotDef } from '../pilots'
import type { TourAsset } from './useTourAssets'
import type { TourStop } from './types'

const noop = () => undefined

export interface StopStageProps {
  stop: TourStop
  asset: TourAsset | undefined
  initialCamera?: string
  cameraRequest: { id: string; seq: number } | null
  onCameraChange: (id: string) => void
  onRetry: () => void
  /** Shibapan stair-climb shot: adds the first-person step-bob cadence. */
  climbing?: boolean
}

/** Dwell stage: the stop's 1:1 GLB in its layout cameras, on demand. */
export function StopStage({ stop, asset, initialCamera, cameraRequest, onCameraChange, onRetry, climbing = false }: StopStageProps) {
  const def = pilotDef(stop.id)
  const ready = asset && asset.status === 'ready' && asset.layout && asset.glb

  if (!ready) {
    if (asset && asset.status === 'error') {
      return (
        <div className="tour-pilot tour-pilot--state" role="alert">
          <p className="eyebrow eyebrow--gold">{stop.name} · 三维实景</p>
          <h3>这一站的三维实景暂时没有打开</h3>
          <p className="tour-pilot__state-text">{asset.error ?? '画面读取失败。'}</p>
          <button type="button" className="btn btn--ghost btn--small" onClick={onRetry}>
            <RefreshCw size={13} /> 重新载入
          </button>
        </div>
      )
    }
    return (
      <div className="tour-pilot tour-pilot--state" role="status">
        <span className="v2-pview__spinner" aria-hidden="true" />
        <p className="eyebrow eyebrow--gold">{stop.name} · 三维实景</p>
        <h3>正在打开 {stop.name} 的三维实景…</h3>
        <p className="tour-pilot__state-text">请稍候，画面马上为您呈现。</p>
      </div>
    )
  }

  return (
    <div className={'tour-pilot' + (climbing ? ' tour-pilot--climb' : '')}>
      <PilotViewer
        key={stop.id}
        pilotId={stop.id}
        layout={asset.layout!}
        def={def}
        onRuntimeStats={noop}
        initialCamera={initialCamera}
        cameraRequest={cameraRequest}
        onCameraChange={onCameraChange}
        glbBuffer={asset.glb}
        hideChrome
      />
    </div>
  )
}
