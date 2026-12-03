// Level-up screen helpers that need the class catalog: names of features, which spells fit a choice.

import { normUuid, type CatalogLookup, type CatalogRow, type TraitEntry } from './class-catalog'
import type { ChoiceOption, LevelUpPlan, SpellFilter, TraitOption } from './levelup'
import type { LibraryRow } from './library'
import { get, isObject, num } from './snapshot/read'

export const plainName = (name: string) => name.replace(/\s*\[[^\]]*\]\s*$/, '').trim().toLowerCase()

/** Name without a kind prefix ("Инвокация: Мистический разум" → "мистический разум"). */
const baseName = (name: string) => plainName(stripKind(name))

/** Name of a granted or offered feature: from the catalog without a kind prefix ("Инвокация: "), else from the uuid. */
export function catalogName(lookup: CatalogLookup, uuid: string): string {
  const name = lookup.byUuid.get(normUuid(uuid))?.name
  return name ? stripKind(name) : idToWords(uuid.split('.').pop() ?? uuid)
}

const stripKind = (name: string) => name.replace(/^(Инвокация|Манёвр|Маневр|Метамагия|Инфузия|Боевой стиль):\s*/i, '')

/** AG ids read like names: "phbfstBlindFight" → "Blind Fight", "phbftrImprovedCo" → "Improved Co". */
export function idToWords(id: string): string {
  const words = id
    .replace(/^[a-z0-9]+(?=[A-Z])/, '')
    .replace(/0+$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
  return words.length >= 3 ? words : id
}

/** The world lacks the pack a uuid points at: Foundry skips it. Where its twin by id lives, if anywhere. */
export function missingInWorld(lookup: CatalogLookup, uuid: string): { foundIn: string | null } | null {
  if (!lookup.loaded) return null
  const row = lookup.byUuid.get(normUuid(uuid))
  if (!row) return { foundIn: null }
  return typeof row.data.foundAt === 'string' ? { foundIn: typeof row.data.foundIn === 'string' ? row.data.foundIn : row.data.foundAt } : null
}

/** Granted features Foundry will skip (pack missing in the world): the GM adds them by hand. */
export function missingGrants(plan: LevelUpPlan, lookup: CatalogLookup): string[] {
  return plan.grants.flatMap((u) => {
    const m = missingInWorld(lookup, u)
    return m ? [`${catalogName(lookup, u)}${m.foundIn ? ` (есть в «${m.foundIn}»)` : ''}`] : []
  })
}

export function grantedNames(plan: LevelUpPlan, lookup: CatalogLookup): string[] {
  return plan.grants.filter((u) => lookup.byUuid.has(normUuid(u)) && !missingInWorld(lookup, u)).map((u) => catalogName(lookup, u))
}

/** Does a library spell fit the filter: circle and (when the catalog knows the lists) the class list. */
export function spellFits(row: LibraryRow, filter: SpellFilter, lookup: CatalogLookup, known: ReadonlySet<string>): boolean {
  if (row.category !== 'spells') return false
  const level = row.level ?? 0
  if (level < filter.minLevel || level > filter.maxLevel) return false
  if (filter.schools.length && !filter.schools.includes(row.school ?? '')) return false
  if (known.has(plainName(row.name))) return false
  const lists = filter.lists.map((k) => lookup.spellLists.get(k)).filter((l): l is Set<string> => !!l)
  return lists.length === 0 || lists.some((l) => l.has(normUuid(row.uuid)))
}

/** Spells the character already has, by name without the English part. */
export function knownSpellNames(items: unknown[]): Set<string> {
  const out = new Set<string>()
  for (const i of items) if (isObject(i) && i.type === 'spell' && typeof i.name === 'string') out.add(plainName(i.name))
  return out
}


/** Does a trait key fit a pool pattern: "weapon:mar:*" takes every martial weapon, others must match exactly. */
const fitsPattern = (key: string, pattern: string) => (pattern.endsWith(':*') ? key.startsWith(pattern.slice(0, -1)) : key === pattern)

/** Catalog trait choices for a trait advancement (weapons for mastery...), without what the character has. */
export function traitChoices(t: TraitOption, lookup: CatalogLookup): TraitEntry[] {
  if (!t.listKey) return []
  const held = new Set(t.held)
  return (lookup.traitLists.get(t.listKey) ?? [])
    .filter((e) => e.leaf && t.pool.some((p) => fitsPattern(e.key, p)) && !held.has(e.key.split(':').pop() ?? ''))
    // mastery needs a weapon with a mastery property (firearms have none); unknown in older exports
    .filter((e) => t.mode !== 'mastery' || e.mastery === undefined || e.mastery !== '')
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'))
}

/** Level needed for an offered item ("Колдун 5-го уровня"), from dnd5e `system.prerequisites.level`. */
export const prerequisiteLevel = (row: CatalogRow | undefined): number => num(get(row?.data, 'prerequisites', 'level')) ?? 0

/**
 * Items an option-list choice offers (eldritch invocations): within the class level, not already
 * taken unless repeatable, one per name (the same invocation can sit in several packs).
 */
export function optionChoices(c: ChoiceOption, lookup: CatalogLookup, have: ReadonlySet<string>): CatalogRow[] {
  if (!c.listKey) return []
  const byName = new Map<string, CatalogRow>()
  for (const uuid of lookup.spellLists.get(c.listKey) ?? []) {
    const row = lookup.byUuid.get(uuid)
    if (!row || prerequisiteLevel(row) > c.maxLevel) continue
    const key = baseName(row.name)
    const repeatable = get(row.data, 'prerequisites', 'repeatable') === true
    if (have.has(key) && !repeatable) continue
    if (!byName.has(key) || (row.source?.startsWith('ag-') && !byName.get(key)?.source?.startsWith('ag-'))) byName.set(key, row)
  }
  return [...byName.values()].sort((a, b) => baseName(a.name).localeCompare(baseName(b.name), 'ru'))
}

/** Names of the character's items without the English part, to hide what is already taken. */
export function itemNames(items: unknown[]): Set<string> {
  const out = new Set<string>()
  for (const i of items) if (isObject(i) && typeof i.name === 'string') out.add(baseName(i.name))
  return out
}
