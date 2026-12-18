import { useCallback, useEffect, useState } from 'react'
import { asset } from '../lib/asset'
import { PILOT_IDS } from './pilots'

const CHECK_INTERVAL_MS = 15000

async function hasLayout(id: string): Promise<boolean> {
  try {
    const response = await fetch(asset('v2/layout/' + id + '.json'), { cache: 'no-store' })
    if (!response.ok) return false
    const text = await response.text()
    try {
      const layout = JSON.parse(text) as { cameras?: unknown }
      return Array.isArray(layout.cameras) && layout.cameras.length > 0
    } catch {
      // Vite's SPA fallback serves index.html while a layout is not generated yet.
      return false
    }
  } catch {
    return false
  }
}

export interface StopAvailability {
  ready: Record<string, boolean>
  checked: boolean
  probing: boolean
  refresh: () => void
  mark: (id: string, available: boolean) => void
}

/** Probe every stop's layout, poll while any is still pending, and let panels report their own result. */
export function useStopAvailability(): StopAvailability {
  const [ready, setReady] = useState<Record<string, boolean>>({})
  const [checked, setChecked] = useState(false)
  const [probing, setProbing] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const run = async () => {
      setProbing(true)
      const list = await Promise.all(PILOT_IDS.map(async (id) => [id, await hasLayout(id)] as const))
      if (cancelled) return
      setReady(Object.fromEntries(list))
      setChecked(true)
      setProbing(false)
      if (list.some(([, ok]) => !ok)) timer = window.setTimeout(() => { void run() }, CHECK_INTERVAL_MS)
    }
    void run()
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [nonce])

  const refresh = useCallback(() => setNonce((value) => value + 1), [])
  const mark = useCallback((id: string, available: boolean) => {
    setReady((previous) => (previous[id] === available ? previous : { ...previous, [id]: available }))
  }, [])

  return { ready, checked, probing, refresh, mark }
}
