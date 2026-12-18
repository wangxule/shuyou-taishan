import { useEffect, useState } from 'react'

export interface HashRoute {
  name: 'home' | 'route' | 'atlas' | 'media' | 'making' | 'v2'
  params: URLSearchParams
  raw: string
}

export function parseHash(hash: string): HashRoute {
  const clean = (hash || '').replace(/^#\/?/, '') || ''
  const [pathPart, queryPart = ''] = clean.split('?')
  const path = pathPart.replace(/\/$/, '') || 'home'
  const known: HashRoute['name'][] = ['route', 'atlas', 'media', 'making', 'v2']
  const name = (known as string[]).includes(path) ? (path as HashRoute['name']) : 'home'
  return { name, params: new URLSearchParams(queryPart), raw: hash }
}

export function navigate(to: string) {
  const next = to.startsWith('#') ? to : '#' + (to.startsWith('/') ? to : '/' + to)
  if (window.location.hash === next) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = next
  }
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
