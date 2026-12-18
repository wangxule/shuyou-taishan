import { useEffect, useState } from 'react'

export interface JsonState<T> { data: T | null; loading: boolean; error: string | null }

export function useJson<T>(url: string | null): JsonState<T> {
  const [state, setState] = useState<JsonState<T>>({ data: null, loading: Boolean(url), error: null })
  useEffect(() => {
    if (!url) { setState({ data: null, loading: false, error: null }); return }
    const controller = new AbortController()
    setState((prev) => ({ data: prev.data, loading: true, error: null }))
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return (await response.json()) as T
      })
      .then((data) => { if (!controller.signal.aborted) setState({ data, loading: false, error: null }) })
      .catch((error) => {
        if (controller.signal.aborted) return
        setState({ data: null, loading: false, error: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [url])
  return state
}
