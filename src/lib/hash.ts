import { useEffect, useState } from 'react'
import { isPilotId } from '../v2/pilots'

export type RouteName = 'home' | 'tour' | 'routes' | 'atlas' | 'media' | 'making'

export interface HashRoute {
  name: RouteName
  params: URLSearchParams
  raw: string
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

  // Old preview URL → the homepage / the matching pilot deep link.
  if (path === 'v2') {
    const pilot = params.get('pilot')
    return { name: 'home', params, raw, redirectTo: pilot && isPilotId(pilot) ? '/pilot/' + pilot : '/' }
  }
  if (path === '' || path === 'home') {
    const pilot = params.get('pilot')
    if (path === 'home' || (pilot && !isPilotId(pilot))) {
      return { name: 'home', params, raw, redirectTo: withQuery('/', params) }
    }
    return { name: 'home', params, raw }
  }
  if (path.startsWith('pilot/')) {
    const id = decodeURIComponent(path.slice('pilot/'.length))
    if (isPilotId(id)) {
      params.set('pilot', id)
      return { name: 'home', params, raw }
    }
    return { name: 'home', params, raw, redirectTo: '/' }
  }
  // The old v1 route long-scroll now lives in the guided tour; keep ?stop deep links alive.
  if (path === 'route') {
    return { name: 'tour', params, raw, redirectTo: withQuery('/tour', params) }
  }
  if (path === 'tour' || path === 'routes' || path === 'atlas' || path === 'media' || path === 'making') {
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
