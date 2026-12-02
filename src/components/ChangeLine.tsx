import { formSummary, parseForm } from '../lib/homebrew'
import { levelUpSummary, parseLevelUp } from '../lib/levelup'
import type { ReviewLine } from '../lib/review'
import { describePath, describeValue } from '../lib/snapshot/describe'
import type { JsonObject } from '../lib/snapshot/read'

/** What the line changes, in words: "Хиты: 59 → 40" or "Добавить: Зелье ×2". */
export function ChangeLine({ line, source }: { line: ReviewLine; source: JsonObject | null }) {
  const c = line.last
  if (line.kind === 'level_up') {
    const form = parseLevelUp(c.levelUp)
    const [head, ...rest] = form ? levelUpSummary(form) : ['Повышение уровня']
    return (
      <>
        <span>Повышение уровня: </span>
        <strong>{head}</strong>
        {rest.length > 0 && <span className="muted small"> — {rest.join(' · ')}</span>}
      </>
    )
  }
  if (line.kind === 'add_homebrew') {
    const form = parseForm(c.homebrew)
    return (
      <>
        <span>Свой предмет: </span>
        <strong>{c.itemName ?? 'предмет'}</strong>
        {form && <span className="muted small"> — {formSummary(form).join(' · ')}</span>}
      </>
    )
  }
  if (line.kind === 'add_item') {
    return (
      <>
        <span>Добавить: </span>
        <strong>{c.itemName ?? 'предмет'}</strong>
        {c.itemType === 'spell' ? ' (заклинание)' : c.itemType === 'feat' ? ' (черта)' : ` ×${describeValue(c.newValue)}`}
      </>
    )
  }
  return (
    <>
      <span>{describePath(line.path, source)}: </span>
      <span className="muted">{describeValue(line.oldValue)}</span> → <strong>{describeValue(line.newValue)}</strong>
    </>
  )
}
