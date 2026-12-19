import { useEffect, useState } from 'react'
import { isPilotId } from '../v2/pilots'

export type RouteName = 'home' | 'tour' | 'hike' | 'routes' | 'atlas' | 'media' | 'pilot'

export interface HashRoute {
  name: RouteName
  params: URLSearchParams
  raw: string
  /** Set for `#/pilot/<id>` routes. */
  pilotId?: string
  /** When set, App replaces the hash with this canonical path. */
  redirectTo?: string
}

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString()
  return query ? path + '?' + query : path
}

export function parseHash(hash: string): HashRoute {
  const raw = hash || ''
  // Plain `#main-content` anchors are not routes; the browser handles them natively.
  if (raw && !raw.startsWith('#/') && raw !== '#') {
    return { name: 'home', params: new URLSearchParams(), raw }
  }
  const clean = raw.replace(/^#\/?/, '') || ''
  const [pathPart, queryPart = ''] = clean.split('?')
  const path = pathPart.replace(/\/+$/, '') || ''
  const params = new URLSearchParams(queryPart)

  // The model archive is retired: every old address lands back on the mountain home.
  if (path === 'making') {
    return { name: 'home', params: new URLSearchParams(), raw, redirectTo: '/' }
  }
  // Old preview URL → the homepage or the matching stop's detail page.
  if (path === 'v2') {
    const pilot = params.get('pilot')
    return { name: 'home', params, raw, redirectTo: pilot && isPilotId(pilot) ? '/pilot/' + pilot : '/' }
  }
  if (path === '' || path === 'home') {
    // `#/?pilot=<id>` and `#/home?pilot=<id>` predate the dedicated stop page.
    const pilot = params.get('pilot')
    if (pilot) {
      params.delete('pilot')
      return { name: 'home', params, raw, redirectTo: isPilotId(pilot) ? withQuery('/pilot/' + pilot, params) : withQuery('/', params) }
    }
    if (path === 'home') return { name: 'home', params, raw, redirectTo: withQuery('/', params) }
    return { name: 'home', params, raw }
  }
  if (path.startsWith('pilot/')) {
    const id = decodeURIComponent(path.slice('pilot/'.length))
    if (isPilotId(id)) return { name: 'pilot', params, raw, pilotId: id }
    return { name: 'home', params, raw, redirectTo: '/' }
  }
  // The old v1 route long-scroll now lives in the guided tour; keep ?stop deep links alive.
  if (path === 'route') {
    return { name: 'tour', params, raw, redirectTo: withQuery('/tour', params) }
  }
  if (path === 'tour' || path === 'hike' || path === 'routes' || path === 'atlas' || path === 'media') {
    return { name: path, params, raw }
  }
  return { name: 'home', params, raw, redirectTo: withQuery('/', params) }
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const next = to.startsWith('#') ? to : '#' + (to.startsWith('/') ? to : '/' + to)
  if (window.location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  if (options.replace) {
    window.history.replaceState(null, '', next)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  window.location.hash = next
}

export function useHashRoute(): HashRoute {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return parseHash(hash)
}
