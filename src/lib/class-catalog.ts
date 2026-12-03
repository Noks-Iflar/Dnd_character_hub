// Catalog of classes for level-ups: classes, subclasses, the features they grant or offer, and
// class spell lists. Comes from the "Выгрузка классов" macro (foundry/export-classes.js), the GM
// uploads it once; it lives only in the database (paid module texts never go to the repository).

import { splitName } from './library'
import { arr, get, isObject, num, str, type JsonObject } from './snapshot/read'
import { supabase } from './supabase'

export type CatalogKind = 'class' | 'subclass' | 'feature' | 'spell_list'

export type CatalogRow = {
  uuid: string
  kind: CatalogKind
  source: string | null
  identifier: string | null
  classIdentifier: string | null
  name: string
  nameEn: string | null
  itemType: string | null
  itemSubtype: string | null
  level: number | null
  data: JsonObject
}

/**
 * Compendium uuids come with and without the document type:
 * "Compendium.laaru-dnd5-hw.classfeatures.rSc3..." and "Compendium.laaru-dnd5-hw.classfeatures.Item.rSc3...".
 */
export function normUuid(uuid: string): string {
  const parts = uuid.split('.')
  if (parts[0] === 'Compendium' && parts.length === 4) return [...parts.slice(0, 3), 'Item', parts[3]].join('.')
  return uuid
}

export const spellListKey = (type: 'class' | 'subclass', identifier: string) => `spell-list:${type}:${identifier}`
/** Items an ItemChoice offers by type, e.g. eldritch invocations: optionListKey('class', 'eldritchInvocation'). */
export const optionListKey = (type: string, subtype: string) => `option-list:${type}:${subtype}`
/** Trait choices with labels: traitListKey('weapon') for weapon mastery. */
export const traitListKey = (trait: string) => `trait-list:${trait}`

/** mastery: the weapon's mastery property ("" none), absent when the export did not read it */
export type TraitEntry = { key: string; label: string; leaf: boolean; mastery?: string }

export type CatalogParse = { ok: true; rows: CatalogRow[]; counts: Record<CatalogKind, number> } | { ok: false; error: string }

/** Reads the macro's file into rows for the database. */
export function parseClassesExport(text: string): CatalogParse {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'Это не JSON-файл.' }
  }
  if (!isObject(raw) || raw.kind !== 'dndhub-classes') return { ok: false, error: 'Это не файл из макроса «Выгрузка классов».' }
  const rows = new Map<string, CatalogRow>()
  const counts: Record<CatalogKind, number> = { class: 0, subclass: 0, feature: 0, spell_list: 0 }
  const add = (row: CatalogRow) => {
    if (!rows.has(row.uuid)) counts[row.kind] += 1
    rows.set(row.uuid, row)
  }
  for (const c of arr(raw.classes).filter(isObject)) {
    const uuid = str(c.uuid)
    const rawName = str(c.name)
    const kind = c.type === 'class' || c.type === 'subclass' ? c.type : null
    if (!uuid || !rawName || !kind) continue
    const { ru, en } = splitName(rawName, str(c.originalName))
    add({
      uuid: normUuid(uuid),
      kind,
      source: str(c.packageName),
      identifier: str(c.identifier),
      classIdentifier: str(c.classIdentifier),
      name: ru,
      nameEn: en,
      itemType: kind,
      itemSubtype: null,
      level: null,
      data: { hitDie: str(c.hitDie), spellcasting: isObject(c.spellcasting) ? c.spellcasting : null, advancement: arr(c.advancement), description: str(c.description) ?? '' },
    })
  }
  for (const f of arr(raw.features).filter(isObject)) {
    const uuid = str(f.uuid)
    const rawName = str(f.name)
    if (!uuid || !rawName) continue
    const { ru, en } = splitName(rawName, str(f.originalName))
    add({
      uuid: normUuid(uuid),
      kind: 'feature',
      source: uuid.split('.')[1] ?? null,
      identifier: str(f.identifier),
      classIdentifier: null,
      name: ru,
      nameEn: en,
      itemType: str(f.type),
      itemSubtype: str(f.subtype) || null,
      level: num(f.level),
      // foundAt: the world lacks the pack the class points at, the same id was found in another pack
      data: {
        description: str(f.description) ?? '',
        requirements: str(f.requirements),
        featureType: str(f.featureType),
        prerequisites: isObject(f.prerequisites) ? f.prerequisites : null,
        ...(str(f.foundAt) ? { foundAt: str(f.foundAt), foundIn: str(f.foundIn) } : {}),
      },
    })
  }
  const lists = isObject(raw.spellLists) ? raw.spellLists : {}
  for (const [key, list] of Object.entries(lists)) {
    const [type, identifier] = key.split(':')
    if ((type !== 'class' && type !== 'subclass') || !identifier || !isObject(list)) continue
    add({
      uuid: spellListKey(type, identifier),
      kind: 'spell_list',
      source: null,
      identifier,
      classIdentifier: type === 'class' ? identifier : null,
      name: key,
      nameEn: null,
      itemType: type,
      itemSubtype: null,
      level: null,
      data: { uuids: arr(list.uuids).filter((u): u is string => typeof u === 'string').map(normUuid), identifiers: arr(list.identifiers).filter((u) => typeof u === 'string') },
    })
  }
  // Lists share the spell_list kind: a named list of uuids (or trait entries)
  const list = (uuid: string, name: string, data: JsonObject) =>
    add({ uuid, kind: 'spell_list', source: null, identifier: null, classIdentifier: null, name, nameEn: null, itemType: 'list', itemSubtype: null, level: null, data })
  for (const [key, uuids] of Object.entries(isObject(raw.optionLists) ? raw.optionLists : {})) {
    const [type, subtype] = key.split(':')
    if (type) list(optionListKey(type, subtype ?? ''), key, { uuids: arr(uuids).filter((u): u is string => typeof u === 'string').map(normUuid) })
  }
  for (const [trait, entries] of Object.entries(isObject(raw.traitLists) ? raw.traitLists : {})) {
    const clean = arr(entries)
      .filter(isObject)
      .map((e) => ({ key: str(e.key) ?? '', label: str(e.label) ?? '', leaf: e.leaf === true, ...(typeof e.mastery === 'string' ? { mastery: e.mastery } : {}) }))
      .filter((e) => e.key && e.label)
    if (clean.length) list(traitListKey(trait), trait, { entries: clean })
  }
  if (!counts.class) return { ok: false, error: 'В файле нет классов.' }
  return { ok: true, rows: [...rows.values()], counts }
}

// ---- database ----

function client() {
  if (!supabase) throw new Error('Приложение не подключено к серверу.')
  return supabase
}

const toDb = (r: CatalogRow, importedAt: string) => ({
  uuid: r.uuid,
  kind: r.kind,
  source: r.source,
  identifier: r.identifier,
  class_identifier: r.classIdentifier,
  name: r.name,
  name_en: r.nameEn,
  item_type: r.itemType,
  item_subtype: r.itemSubtype,
  level: r.level,
  data: r.data,
  imported_at: importedAt,
})

function fromDb(r: unknown): CatalogRow | null {
  const uuid = str(get(r, 'uuid'))
  const name = str(get(r, 'name'))
  const kind = str(get(r, 'kind'))
  if (!uuid || !name || (kind !== 'class' && kind !== 'subclass' && kind !== 'feature' && kind !== 'spell_list')) return null
  const data = get(r, 'data')
  return {
    uuid,
    kind,
    source: str(get(r, 'source')),
    identifier: str(get(r, 'identifier')),
    classIdentifier: str(get(r, 'class_identifier')),
    name,
    nameEn: str(get(r, 'name_en')),
    itemType: str(get(r, 'item_type')),
    itemSubtype: str(get(r, 'item_subtype')),
    level: num(get(r, 'level')),
    data: isObject(data) ? data : {},
  }
}

/** GM: upsert all rows in batches, then remove entries that are no longer in the export. */
export async function uploadClassCatalog(rows: CatalogRow[], onProgress: (done: number) => void): Promise<number> {
  const startedAt = new Date().toISOString()
  const BATCH = 200
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await client()
      .from('class_catalog')
      .upsert(rows.slice(i, i + BATCH).map((r) => toDb(r, startedAt)), { onConflict: 'uuid' })
    if (error) throw new Error(/row-level security/i.test(error.message) ? 'Загружать каталог классов может только мастер.' : error.message)
    onProgress(Math.min(rows.length, i + BATCH))
  }
  const { error, count } = await client().from('class_catalog').delete({ count: 'exact' }).lt('imported_at', startedAt)
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** How many catalog rows there are (0: the GM has not uploaded it yet). */
export async function catalogSize(): Promise<number> {
  const { count, error } = await client().from('class_catalog').select('uuid', { count: 'exact', head: true })
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** What the level-up screen needs to know about a class from the catalog. */
export type CatalogLookup = {
  /** catalog entries by normalised uuid */
  byUuid: Map<string, CatalogRow>
  /** subclasses of the class being levelled */
  subclasses: CatalogRow[]
  /** uuids on each list: spells by spellListKey, offered items by optionListKey */
  spellLists: Map<string, Set<string>>
  /** trait choices by traitListKey */
  traitLists: Map<string, TraitEntry[]>
  /** false: no catalog uploaded, names are unknown */
  loaded: boolean
}

export const emptyLookup = (): CatalogLookup => ({ byUuid: new Map(), subclasses: [], spellLists: new Map(), traitLists: new Map(), loaded: false })

/** Builds a lookup from rows (from the database or a file). */
export function lookupFrom(rows: CatalogRow[], classIdentifier: string): CatalogLookup {
  const byUuid = new Map<string, CatalogRow>()
  const spellLists = new Map<string, Set<string>>()
  const traitLists = new Map<string, TraitEntry[]>()
  for (const r of rows) {
    byUuid.set(r.uuid, r)
    if (r.kind !== 'spell_list') continue
    if (Array.isArray(r.data.entries))
      traitLists.set(
        r.uuid,
        r.data.entries.filter(isObject).map((e) => ({ key: String(e.key), label: String(e.label), leaf: e.leaf === true, ...(typeof e.mastery === 'string' ? { mastery: e.mastery } : {}) })),
      )
    else spellLists.set(r.uuid, new Set(arr(r.data.uuids).filter((u): u is string => typeof u === 'string').map(normUuid)))
  }
  const subclasses = rows.filter((r) => r.kind === 'subclass' && r.classIdentifier === classIdentifier).sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  return { byUuid, subclasses, spellLists, traitLists, loaded: rows.length > 0 }
}

const SMALL_COLUMNS = 'uuid, kind, source, identifier, class_identifier, name, name_en, item_type, item_subtype, level'

async function fetchRows(uuids: string[]): Promise<CatalogRow[]> {
  const rows: CatalogRow[] = []
  const wanted = [...new Set(uuids)]
  for (let i = 0; i < wanted.length; i += 40) {
    const { data, error } = await client().from('class_catalog').select(`${SMALL_COLUMNS}, data`).in('uuid', wanted.slice(i, i + 40))
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []).map(fromDb).filter((r): r is CatalogRow => r !== null))
  }
  return rows
}

/**
 * Loads what a level-up of one class needs: the given entries, its subclasses, the lists
 * (spell, option and trait lists by key) and the items on the option lists.
 */
export async function loadCatalogFor(classIdentifier: string, uuids: string[], listKeys: string[]): Promise<CatalogLookup> {
  const rows: CatalogRow[] = []
  rows.push(...(await fetchRows(uuids.map(normUuid))))
  const lists = await fetchRows(listKeys)
  rows.push(...lists)
  const offered = lists.filter((l) => l.uuid.startsWith('option-list:')).flatMap((l) => arr(l.data.uuids).filter((u): u is string => typeof u === 'string'))
  if (offered.length) rows.push(...(await fetchRows(offered)))
  if (classIdentifier) {
    const { data, error } = await client().from('class_catalog').select(SMALL_COLUMNS).eq('kind', 'subclass').eq('class_identifier', classIdentifier)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []).map((r) => fromDb({ ...(r as object), data: {} })).filter((r): r is CatalogRow => r !== null))
  }
  const lookup = lookupFrom(rows, classIdentifier)
  return { ...lookup, loaded: lookup.loaded || (await catalogSize()) > 0 }
}
