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

/** Friendly placeholder while a pilot GLB or layout is still being generated. */
export function PilotPending({ def, expectedGlb, expectedLayout, detail, onRetry, compact }: PilotPendingProps) {
  return (
    <div className={'v2-pending' + (compact ? ' v2-pending--compact' : '')} role="status">
      <span className="v2-pending__glyph" aria-hidden="true">{def.glyph}</span>
      <p className="eyebrow eyebrow--gold">1:1 精雕 · {def.index} · 生成中</p>
      <h3>精雕生成中</h3>
      <p className="v2-pending__text">
        {def.name} 的 1:1 模型与机位文件还没有就位，稍后再来看看。
      </p>
      <ul className="v2-pending__files">
        <li><span>模型</span><code>{expectedGlb.split('/').pop()}</code></li>
        <li><span>机位</span><code>{expectedLayout.split('/').pop()}</code></li>
      </ul>
      {detail && <p className="v2-pending__detail">{detail}</p>}
      {onRetry && (
        <button type="button" className="btn btn--ghost v2-pending__retry" onClick={onRetry}>
          <RefreshCw size={13} /> 重新检查
        </button>
      )}
    </div>
  )
}
