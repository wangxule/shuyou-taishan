/** Resolve a public asset path for both the Vite dev server and relative Pages builds. */
export function asset(path: string | null | undefined): string {
  if (!path) return ''
  const base = import.meta.env.BASE_URL || './'
  const prefix = base.endsWith('/') ? base : base + '/'
  return prefix + path.replace(/^\/+/, '')
}

export function normaliseMediaPath(path: string | null | undefined): string | null {
  if (!path) return null
  return path.replace(/^\/+/, '').replace(/^media\//, '')
}
