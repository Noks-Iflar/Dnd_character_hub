import { useState, type ChangeEvent } from 'react'
import { FileButton, BrushButton } from '../../components/BrushButton'
import { parseClassesExport, uploadClassCatalog, type CatalogKind, type CatalogRow } from '../../lib/class-catalog'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** GM: uploads the "Выгрузка классов" file (classes, features, spell lists) for level-ups. */
export function ClassCatalogUpload() {
  const [pending, setPending] = useState<{ rows: CatalogRow[]; counts: Record<CatalogKind, number> } | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setProgress('Читаю файл…')
    const parsed = parseClassesExport(await file.text())
    if (parsed.ok) {
      setPending({ rows: parsed.rows, counts: parsed.counts })
      setProgress(null)
    } else {
      setPending(null)
      setProgress(parsed.error)
    }
  }

  async function run() {
    if (!pending) return
    const all = pending.rows.length
    setBusy(true)
    try {
      const removed = await uploadClassCatalog(pending.rows, (done) => setProgress(`Загружаю: ${done} из ${all}…`))
      setProgress(`Каталог классов загружен: ${all} записей${removed ? `, удалено устаревших: ${removed}` : ''}.`)
      setPending(null)
    } catch (err) {
      setProgress(`Загрузка прервалась: ${errorText(err)}. Можно запустить ещё раз — уже загруженное не задвоится.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <FileButton icon="sealed-letter" accept=".json,application/json" onChange={onFile}>
        Загрузить выгрузку классов
      </FileButton>
      {pending && (
        <>
          <span className="small">
            Классов {pending.counts.class}, подклассов {pending.counts.subclass}, умений и заклинаний {pending.counts.feature}, списков заклинаний{' '}
            {pending.counts.spell_list}. Нужно для повышения уровня.
          </span>
          <div className="action-row">
            <BrushButton variant="primary" disabled={busy} onClick={() => void run()}>
              Загрузить
            </BrushButton>
            <BrushButton disabled={busy} onClick={() => setPending(null)}>
              Отмена
            </BrushButton>
          </div>
        </>
      )}
      {progress && (
        <span className="muted small" aria-live="polite">
          {progress}
        </span>
      )}
    </>
  )
}
