// Level-up screen helpers that need the class catalog: names of features, which spells fit a choice.

import { normUuid, type CatalogLookup } from './class-catalog'
import type { LevelUpPlan, SpellFilter } from './levelup'
import type { LibraryRow } from './library'
import { isObject } from './snapshot/read'

export const plainName = (name: string) => name.replace(/\s*\[[^\]]*\]\s*$/, '').trim().toLowerCase()

/** Name of a granted or offered feature: from the catalog, else the end of the uuid. */
export function catalogName(lookup: CatalogLookup, uuid: string): string {
  return lookup.byUuid.get(normUuid(uuid))?.name ?? idToWords(uuid.split('.').pop() ?? uuid)
}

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

