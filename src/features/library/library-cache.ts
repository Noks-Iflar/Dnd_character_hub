import { listLibrary, type LibraryRow } from '../../lib/library'

// The catalogue is large: load it once per visit
let cache: LibraryRow[] | null = null
let loading: Promise<LibraryRow[]> | null = null

export const cachedLibrary = (): LibraryRow[] | null => cache

export function loadLibrary(): Promise<LibraryRow[]> {
  if (cache) return Promise.resolve(cache)
  loading ??= listLibrary().then(
    (rows) => (cache = rows),
    (e: unknown) => {
      loading = null
      throw e
    },
  )
  return loading
}
