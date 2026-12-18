import { RefreshCw } from 'lucide-react'
import type { PilotDef } from './pilots'

interface PilotPendingProps {
  def: PilotDef
  expectedGlb: string
  expectedLayout: string
  detail?: string | null
  onRetry?: () => void
  compact?: boolean
}

/** Friendly placeholder while a stop's 3D scene is still being prepared. */
export function PilotPending({ def, expectedGlb, expectedLayout, detail, onRetry, compact }: PilotPendingProps) {
  void expectedGlb
  void expectedLayout
  return (
    <div className={'v2-pending' + (compact ? ' v2-pending--compact' : '')} role="status">
      <span className="v2-pending__glyph" aria-hidden="true">{def.glyph}</span>
      <p className="eyebrow eyebrow--gold">{def.name} · 三维实景</p>
      <h3>这一站的三维实景正在准备</h3>
      <p className="v2-pending__text">
        {def.name} 的三维画面还没有就绪，稍后再来看看；也可以先读一读下面的故事。
      </p>
      {detail && <p className="v2-pending__detail">{detail}</p>}
      {onRetry && (
        <button type="button" className="btn btn--ghost v2-pending__retry" onClick={onRetry}>
          <RefreshCw size={13} /> 再试一次
        </button>
      )}
    </div>
  )
}
