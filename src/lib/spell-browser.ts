// Filtering and grouping for the spell list window on the level-up screen.
import type { LibraryRow } from './library'

export const SCHOOL_RU: Record<string, string> = {
  abj: 'Ограждение',
  con: 'Вызов',
  div: 'Прорицание',
  enc: 'Очарование',
  evo: 'Воплощение',
  ill: 'Иллюзия',
  nec: 'Некромантия',
  trs: 'Преобразование',
}

export type SpellQuery = { query: string; level: number | null; school: string }
export type SpellGroup = { level: number; title: string; rows: LibraryRow[] }

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е')
export const circleTitle = (level: number) => (level === 0 ? 'Заговоры' : `${level} круг`)

/** Circles and schools present among the fitting spells: the filter offers only these. */
export function spellFacets(rows: readonly LibraryRow[]): { levels: number[]; schools: string[] } {
  const levels = [...new Set(rows.map((r) => r.level ?? 0))].sort((a, b) => a - b)
  const schools = [...new Set(rows.map((r) => r.school ?? '').filter(Boolean))].sort((a, b) => (SCHOOL_RU[a] ?? a).localeCompare(SCHOOL_RU[b] ?? b, 'ru'))
  return { levels, schools }
}

/** Spells matching the query, grouped by circle (cantrips first), alphabetical inside. */
export function browseSpells(rows: readonly LibraryRow[], q: SpellQuery): SpellGroup[] {
  const text = norm(q.query.trim())
  const found = rows.filter(
    (r) =>
      (q.level === null || (r.level ?? 0) === q.level) &&
      (!q.school || r.school === q.school) &&
      (!text || norm(r.name).includes(text) || norm(r.nameEn ?? '').includes(text)),
  )
  const groups = new Map<number, LibraryRow[]>()
  for (const r of found) groups.set(r.level ?? 0, [...(groups.get(r.level ?? 0) ?? []), r])
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([level, list]) => ({ level, title: circleTitle(level), rows: list.sort((a, b) => a.name.localeCompare(b.name, 'ru')) }))
}
