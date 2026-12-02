import { useEffect, useState } from 'react'
import { listLibrary, type LibraryRow } from '../../lib/library'

// The catalogue is large: load it once per visit
let cache: LibraryRow[] | null = null
let loading: Promise<LibraryRow[]> | null = null

function loadLibrary(): Promise<LibraryRow[]> {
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

type Props = {
  label: string
  placeholder: string
  /** which library rows may be picked */
  filter: (row: LibraryRow) => boolean
  onPick: (row: LibraryRow) => void
  /** small text after the name, e.g. the source */
  detail?: (row: LibraryRow) => string
  /** with an empty query, show every fitting entry when there are this many or fewer */
  browse?: number
}

/** Search in the library and pick one entry. */
export function LibraryPicker({ label, placeholder, filter, onPick, detail, browse = 0 }: Props) {
  const [rows, setRows] = useState<LibraryRow[] | null>(cache)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (cache) return
    let cancelled = false
    loadLibrary().then(
      (list) => !cancelled && setRows(list),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      cancelled = true
    }
  }, [])
  const q = query.trim().toLowerCase()
  const all = q.length < 2 && browse > 0 && rows ? rows.filter(filter) : null
  const found = all
    ? all.length <= browse
      ? [...all].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
      : []
    : q.length < 2 || !rows
      ? []
      : rows.filter((r) => filter(r) && `${r.name} ${r.nameEn ?? ''}`.toLowerCase().includes(q)).slice(0, 12)
  return (
    <div className="form">
      <label className="field">
        {label}
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} />
      </label>
      {error && <p className="error">{error}</p>}
      {!rows && !error && <span className="muted small">Загружаю библиотеку…</span>}
      {found.length > 0 && (
        <div className="card list">
          {found.map((r) => (
            <button key={r.uuid} type="button" className="list-row pick-row" onClick={() => (onPick(r), setQuery(''))}>
              <span className="grow">{r.name}</span>
              <span className="muted small">{detail ? detail(r) : r.source === 'ag' ? 'AG 2024' : 'Laaru 2014'}</span>
            </button>
          ))}
        </div>
      )}
      {all && all.length > browse && <span className="muted small">Подходит {all.length}: начни вводить название.</span>}
      {((q.length >= 2 && rows) || all) && found.length === 0 && !(all && all.length > browse) && <span className="muted small">Ничего не нашлось.</span>}
    </div>
  )
}
