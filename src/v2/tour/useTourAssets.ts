import { useCallback, useEffect, useRef, useState } from 'react'
import { asset } from '../../lib/asset'
import { resolveAssetPath } from '../data'
import type { PilotLayout } from '../types'
import type { TourStop } from './types'

export interface TourAsset {
  status: 'loading' | 'ready' | 'error'
  layout?: PilotLayout
  glb?: ArrayBuffer
  error?: string
}

/**
 * Load the current stop's 1:1 GLB plus its layout, and prefetch the next stop.
 * Only the current + next stop are kept; everything else is dropped (and GC'd)
 * when the stop advances. Layouts supply their own GLB path.
 *
 * Pass prefetchIds to keep an explicit set instead of activeIndex + 1 (the
 * essence tour only loads its five dwell stops while flying over the rest).
 */
export function useTourAssets(stops: TourStop[], activeIndex: number | null, prefetchIds?: string[]) {
  const cacheRef = useRef(new Map<string, TourAsset>())
  const aliveRef = useRef(true)
  const [, setTick] = useState(0)
  const bump = useCallback(() => {
    if (aliveRef.current) setTick((value) => value + 1)
  }, [])

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const load = useCallback(
    (id: string) => {
      if (cacheRef.current.has(id)) return
      cacheRef.current.set(id, { status: 'loading' })
      bump()
      const fail = (error: unknown) => {
        if (!cacheRef.current.has(id)) return
        cacheRef.current.set(id, { status: 'error', error: error instanceof Error ? error.message : String(error) })
        bump()
      }
      fetch(asset('v2/layout/' + id + '.json'), { cache: 'force-cache' })
        .then(async (response) => {
          if (!response.ok) throw new Error('layout HTTP ' + response.status)
          return (await response.json()) as PilotLayout
        })
        .then(async (layout) => {
          const current = cacheRef.current.get(id)
          if (!current) return
          cacheRef.current.set(id, { status: 'loading', layout })
          bump()
          const glbPath = layout.glb || 'v2/models/landmarks/' + id + '.glb'
          const response = await fetch(resolveAssetPath(glbPath), { cache: 'force-cache' })
          if (!response.ok) throw new Error('GLB HTTP ' + response.status)
          const glb = await response.arrayBuffer()
          if (!cacheRef.current.has(id)) return
          cacheRef.current.set(id, { status: 'ready', layout, glb })
          bump()
        })
        .catch(fail)
    },
    [bump],
  )

  useEffect(() => {
    const cache = cacheRef.current
    const keep = new Set<string>()
    if (activeIndex !== null) {
      const active = stops[activeIndex]
      if (active) keep.add(active.id)
      if (prefetchIds === undefined) {
        const next = stops[activeIndex + 1]
        if (next) keep.add(next.id)
      }
    }
    if (prefetchIds) {
      for (const id of prefetchIds) keep.add(id)
    }
    for (const id of Array.from(cache.keys())) {
      if (!keep.has(id)) cache.delete(id)
    }
    for (const id of keep) load(id)
  }, [activeIndex, stops, load, prefetchIds])

  const retry = useCallback(
    (id: string) => {
      cacheRef.current.delete(id)
      load(id)
    },
    [load],
  )

  return { assets: cacheRef.current, retry }
}
