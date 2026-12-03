import { useEffect, useMemo, useRef, useState } from 'react'
import { BrushButton } from '../../components/BrushButton'
import { toSafeHtml } from '../../lib/enrichers/enrichers'
import { libraryDescription, type LibraryRow } from '../../lib/library'
import { browseSpells, circleTitle, SCHOOL_RU, spellFacets } from '../../lib/spell-browser'
import { cachedLibrary, loadLibrary } from '../library/library-cache'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const CLOSE_ICON = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true } as const

type Props = {
  /** which library spells may be taken (class list, circles, not known yet) */
  fits: (row: LibraryRow) => boolean
  /** how many can still be taken; 0 hides the button */
  left: number
  onPick: (row: LibraryRow) => void
}

/** One spell: the description opens on tap and loads on first open. */
function SpellRow({ row, disabled, onPick }: { row: LibraryRow; disabled: boolean; onPick: () => void }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="spell-browse-row">
      <details
        className="list-details grow"
        onToggle={(e) => {
          if (!e.currentTarget.open || html !== null) return
          libraryDescription(row.uuid)
            .then((d) => setHtml(toSafeHtml(d).trim()))
            .catch((err: unknown) => setError(errorText(err)))
        }}
      >
        <summary>
          <span className="grow spell-name">
            <span>{row.name.replace(/\s*\[.*$/, '')}</span>
            <span className="muted small">{[row.nameEn, SCHOOL_RU[row.school ?? ''], row.source === 'ag' ? 'AG 2024' : row.source === 'laaru' ? 'Laaru 2014' : null].filter(Boolean).join(' · ')}</span>
          </span>
        </summary>
        {error && <p className="error description">{error}</p>}
        {html === null && !error && <p className="muted description">Загружаю описание…</p>}
        {html !== null && (html ? <div className="description" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="muted description">Описания нет.</p>)}
      </details>
      <BrushButton variant="link" disabled={disabled} onClick={onPick}>
        Взять
      </BrushButton>
    </div>
  )
}

/** A button that opens the full list of spells that fit, with filters and descriptions. */
export function SpellBrowser({ fits, left, onPick }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<LibraryRow[] | null>(cachedLibrary)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState<number | null>(null)
  const [school, setSchool] = useState('')

  useEffect(() => {
    if (!open || rows) return
    let cancelled = false
    loadLibrary().then(
      (list) => !cancelled && setRows(list),
      (e: unknown) => !cancelled && setError(errorText(e)),
    )
    return () => {
      cancelled = true
    }
  }, [open, rows])

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const fitting = useMemo(() => (rows ?? []).filter((r) => r.type === 'spell' && fits(r)), [rows, fits])
  const facets = useMemo(() => spellFacets(fitting), [fitting])
  const groups = useMemo(() => browseSpells(fitting, { query, level, school }), [fitting, query, level, school])
  const count = groups.reduce((n, g) => n + g.rows.length, 0)

  if (left <= 0 && !open) return null
  return (
    <>
      <BrushButton variant="secondary" onClick={() => setOpen(true)}>
        Открыть список заклинаний
      </BrushButton>
      <dialog ref={dialog} className="spell-browser" aria-label="Список заклинаний" onClose={() => setOpen(false)}>
        {open && (
          <div className="spell-browser-body">
            <div className="spell-browser-head">
              <div className="grow">
                <h2 style={{ fontSize: 26, margin: 0 }}>Заклинания</h2>
                <span className="muted small" aria-live="polite">
                  {left > 0 ? `Можно взять ещё: ${left}` : 'Всё выбрано'}
                </span>
              </div>
              <button type="button" className="icon-btn" aria-label="Закрыть список" onClick={() => setOpen(false)}>
                <svg {...CLOSE_ICON}>
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <label className="field">
              Поиск
              <input type="search" value={query} placeholder="Название по-русски или по-английски" onChange={(e) => setQuery(e.target.value)} />
            </label>
            {facets.levels.length > 1 && (
              <div className="chip-row" role="group" aria-label="Круг">
                <button type="button" className="toggle" aria-pressed={level === null} onClick={() => setLevel(null)}>
                  Все
                </button>
                {facets.levels.map((l) => (
                  <button key={l} type="button" className="toggle" aria-pressed={level === l} onClick={() => setLevel(l)}>
                    {l === 0 ? 'Заговоры' : l}
                  </button>
                ))}
              </div>
            )}
            {facets.schools.length > 1 && (
              <label className="field">
                Школа
                <select className="select" value={school} onChange={(e) => setSchool(e.target.value)}>
                  <option value="">любая</option>
                  {facets.schools.map((s) => (
                    <option key={s} value={s}>
                      {SCHOOL_RU[s] ?? s}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {error && <p className="error">{error}</p>}
            {!rows && !error && <span className="muted small">Загружаю библиотеку…</span>}
            {rows && count === 0 && <span className="muted small">{fitting.length ? 'Ничего не нашлось.' : 'Подходящих заклинаний в библиотеке нет.'}</span>}
            {groups.map((g) => (
              <section key={g.level} className="form">
                <h3 className="section-title">
                  {circleTitle(g.level)} <span className="muted small">· {g.rows.length}</span>
                </h3>
                <div className="card list">
                  {g.rows.map((r) => (
                    <SpellRow key={r.uuid} row={r} disabled={left <= 0} onPick={() => onPick(r)} />
                  ))}
                </div>
              </section>
            ))}

            <div className="spell-browser-foot">
              <BrushButton variant="primary" block onClick={() => setOpen(false)}>
                Готово
              </BrushButton>
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
