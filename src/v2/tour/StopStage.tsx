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
}

/** Dwell stage: the stop's 1:1 GLB in its layout cameras, on demand. */
export function StopStage({ stop, asset, initialCamera, cameraRequest, onCameraChange, onRetry }: StopStageProps) {
  const def = pilotDef(stop.id)
  const ready = asset && asset.status === 'ready' && asset.layout && asset.glb

  if (!ready) {
    if (asset && asset.status === 'error') {
      return (
        <div className="tour-pilot tour-pilot--state" role="alert">
          <p className="eyebrow eyebrow--gold">1:1 精雕 · {def.index}</p>
          <h3>{stop.name} 的精雕暂时没有载入</h3>
          <p className="tour-pilot__state-text">{asset.error ?? '模型文件读取失败。'}</p>
          <button type="button" className="btn btn--ghost btn--small" onClick={onRetry}>
            <RefreshCw size={13} /> 重新载入
          </button>
        </div>
      )
    }
    return (
      <div className="tour-pilot tour-pilot--state" role="status">
        <span className="v2-pview__spinner" aria-hidden="true" />
        <p className="eyebrow eyebrow--gold">1:1 精雕 · {def.index}</p>
        <h3>正在载入 {stop.name}…</h3>
        <p className="tour-pilot__state-text">按站预取 1:1 模型与 layout 机位，前一站的 GLB 已在切换时释放。</p>
      </div>
    )
  }

  return (
    <div className="tour-pilot">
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
