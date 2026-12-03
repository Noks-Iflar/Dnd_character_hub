import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lookupFrom, parseClassesExport, type CatalogRow } from './class-catalog'
import { classItems, levelUpPlan } from './levelup'
import { catalogName, grantedNames, itemNames, optionChoices, traitChoices, knownSpellNames, missingGrants, spellFits } from './levelup-catalog'
import { parseLibraryExport } from './library'
import type { JsonObject } from './snapshot/read'

const files = { classes: 'fixtures/compendia/classes.json', library: 'fixtures/compendia/library.json', merik: 'fixtures/levelup/merik-1.json', daiden: 'fixtures/levelup/daiden-1.json' }
const has = Object.values(files).every((f) => existsSync(f))

describe.skipIf(!has)('level-up with the real class catalog and library', () => {
  const catalog = () => {
    const r = parseClassesExport(readFileSync(files.classes, 'utf8'))
    if (!r.ok) throw new Error(r.error)
    return r.rows
  }
  const library = () => {
    const r = parseLibraryExport(readFileSync(files.library, 'utf8'))
    if (!r.ok) throw new Error(r.error)
    return r.rows
  }
  const load = (path: string) => {
    const raw = JSON.parse(readFileSync(path, 'utf8'))
    const src: JsonObject = raw.source ?? raw
    return { src, plan: levelUpPlan(src, String(classItems(src)[0]!._id))! }
  }
  // read lazily: a skipped describe still runs its body, and CI has no fixtures/
  let cached: ReturnType<typeof catalog> | null = null
  const rowsOf = () => (cached ??= catalog())

  it('Merik 9 → 10: Improved Combat Superiority is missing from the world, the GM adds it by hand', () => {
    const { plan } = load(files.merik)
    const lookup = lookupFrom(rowsOf(), plan.classIdentifier)
    expect(grantedNames(plan, lookup)).toEqual([])
    expect(missingGrants(plan, lookup)).toEqual(['Improved Co'])
    expect(lookup.subclasses.map((s) => s.name)).toEqual(expect.arrayContaining(['Мастер битвы']))
    // the fighting styles point at the same missing pack: their twins by id give the names
    const style = plan.choices.find((c) => c.title === 'Боевой стиль')!
    expect(style.pool.slice(0, 3).map((u) => catalogName(lookup, u))).toEqual(['Стрельба', 'Бой вслепую', 'Защита'])
    expect(style.listKey).toBe('option-list:feat:fightingStyle')
  })

  it('Daiden warlock 9 → 10: cantrips only from the warlock list and not already known', () => {
    const { src, plan } = load(files.daiden)
    const lookup = lookupFrom(rowsOf(), plan.classIdentifier)
    expect(grantedNames(plan, lookup)).toHaveLength(1)
    const cantrip = plan.choices.find((c) => c.title === 'Фокусы')!
    const known = knownSpellNames(src.items as unknown[])
    const fit = library().filter((r) => spellFits(r, cantrip.spells!, lookup, known))
    expect(fit.length).toBeGreaterThan(5)
    expect(fit.every((r) => r.level === 0)).toBe(true)
    const names = fit.map((r) => r.name)
    expect(names).not.toContain('Священное пламя') // cleric cantrip
    for (const c of cantrip.current) expect(names).not.toContain(c.name.replace(/\s*\[.*\]$/, ''))
  })
})

describe('features from packs the world lacks', () => {
  const row = (uuid: string, name: string, data: JsonObject = {}) => ({ uuid, kind: 'feature' as const, source: null, identifier: null, classIdentifier: null, name, nameEn: null, itemType: 'feat', itemSubtype: null, level: null, data })
  const lookup = lookupFrom(
    [
      row('Compendium.a.b.Item.ok00000000000000', 'Обычное'),
      row('Compendium.ag-dnd2024.phb-classes.Item.phbftrExtraAttac', 'Дополнительная атака', { foundAt: 'Compendium.dnd5e.classes24.Item.phbftrExtraAttac', foundIn: 'Классы (SRD)' }),
    ],
    'fighter',
  )
  const plan = { grants: ['Compendium.a.b.Item.ok00000000000000', 'Compendium.ag-dnd2024.phb-classes.Item.phbftrExtraAttac', 'Compendium.ag-dnd2024.phb-classes.Item.phbftrImprovedCo'] } as Parameters<typeof missingGrants>[0]

  it('names the twin pack for the GM and keeps found ones as granted', () => {
    expect(grantedNames(plan, lookup)).toEqual(['Обычное'])
    expect(missingGrants(plan, lookup)).toEqual(['Дополнительная атака (есть в «Классы (SRD)»)', 'Improved Co'])
  })

  it('without a catalog nothing is called missing', () => {
    expect(missingGrants(plan, { ...lookup, loaded: false, byUuid: new Map() })).toEqual([])
  })
})

describe('option and trait lists', () => {
  const feat = (id: string, name: string, level: number | null, repeatable = false, pkg = 'ag-fifthpendium') => ({
    uuid: `Compendium.${pkg}.classes.Item.${id}`, kind: 'feature' as const, source: pkg, identifier: null, classIdentifier: null, name, nameEn: null, itemType: 'feat', itemSubtype: 'class', level: null,
    data: { prerequisites: { level, repeatable } },
  })
  const rows = [
    feat('a000000000000000', 'Разряд агонии [Agonizing Blast]', 2, true),
    feat('b000000000000000', 'Единство с тенями', 5),
    feat('c000000000000000', 'Мастер мириад форм', 15),
    feat('d000000000000000', 'Посредник демонов', 18),
    feat('e000000000000000', 'Инвокация: Мистический разум', null, false, 'laaru-dnd5-hw'),
    feat('f000000000000000', 'Единство с тенями [One with Shadows]', 5, false, 'laaru-dnd5-hw'),
  ]
  const list = { uuid: 'option-list:class:eldritchInvocation', kind: 'spell_list' as const, source: null, identifier: null, classIdentifier: null, name: 'x', nameEn: null, itemType: 'list', itemSubtype: null, level: null, data: { uuids: rows.map((r) => r.uuid) } }
  const weapons = { ...list, uuid: 'trait-list:weapon', data: { entries: [
    { key: 'weapon:sim', label: 'Простое', leaf: false },
    { key: 'weapon:sim:club', label: 'Дубинка', leaf: true },
    { key: 'weapon:mar', label: 'Воинское', leaf: false },
    { key: 'weapon:mar:longsword', label: 'Длинный меч', leaf: true },
    { key: 'weapon:mar:whip', label: 'Кнут', leaf: true },
  ] } }
  const lookup = lookupFrom([...rows, list, weapons], 'warlock')

  it('invocations: within the level, no duplicates across packs, taken ones hidden unless repeatable', () => {
    const have = itemNames([{ name: 'Разряд агонии [Agonizing Blast]' }, { name: 'Инвокация: Мистический разум' }])
    const choice = { listKey: 'option-list:class:eldritchInvocation', maxLevel: 15 } as Parameters<typeof optionChoices>[0]
    expect(optionChoices(choice, lookup, have).map((r) => r.name)).toEqual(['Единство с тенями', 'Мастер мириад форм', 'Разряд агонии [Agonizing Blast]'])
  })

  it('weapon mastery: martial and simple weapons the character has not mastered', () => {
    const t = { listKey: 'trait-list:weapon', pool: ['weapon:sim:*', 'weapon:mar:*'], held: ['longsword'] } as Parameters<typeof traitChoices>[0]
    expect(traitChoices(t, lookup).map((e) => e.label)).toEqual(['Дубинка', 'Кнут'])
    expect(traitChoices({ ...t, pool: ['weapon:mar:*'] }, lookup).map((e) => e.key)).toEqual(['weapon:mar:whip'])
    // with mastery properties read from Foundry, weapons without one are not offered
    const withMastery = lookupFrom(
      [{ ...weapons, data: { entries: [{ key: 'weapon:mar:whip', label: 'Кнут', leaf: true, mastery: 'slow' }, { key: 'weapon:mar:revolver', label: 'Револьвер', leaf: true, mastery: '' }] } }],
      'fighter',
    )
    expect(traitChoices({ ...t, mode: 'mastery' }, withMastery).map((e) => e.label)).toEqual(['Кнут'])
    expect(traitChoices({ ...t, mode: 'default' }, withMastery).map((e) => e.label)).toEqual(['Кнут', 'Револьвер'])
  })
})

const party12 = 'fixtures/snapshots/party-2026-12.json'
describe.skipIf(!existsSync(party12) || !existsSync(files.classes))('current party (December) with the new class export', () => {
  // read lazily: a skipped describe still runs its body, and CI has no fixtures/
  let rows: CatalogRow[] | null = null
  const r = {
    get rows() {
      if (!rows) {
        const parsed = parseClassesExport(readFileSync(files.classes, 'utf8'))
        if (!parsed.ok) throw new Error(parsed.error)
        rows = parsed.rows
      }
      return rows
    },
  }
  const who = (name: string) =>
    (JSON.parse(readFileSync(party12, 'utf8')).snapshots as { source: JsonObject }[]).map((s) => s.source).find((s) => s.name === name)!

  it('Muaren, ranger 5 / rogue 4: each class levels on its own, the character becomes 10', () => {
    const src = who('Муарен')
    const [ranger, rogue] = classItems(src).map((c) => levelUpPlan(src, String(c._id))!)
    expect([ranger!.className, ranger!.toLevel, ranger!.hitDie, rogue!.className, rogue!.toLevel, rogue!.hitDie]).toEqual(['Следопыт [Ranger]', 6, 10, 'Плут [Rogue]', 5, 8])
    expect([ranger!.characterLevel, rogue!.characterLevel]).toEqual([9, 9])
    expect(grantedNames(rogue!, lookupFrom(r.rows, rogue!.classIdentifier))).toEqual(['Невероятное уклонение', 'Хитроумный удар'])
    // ranger's fighting style: Druidic Warrior from the pool plus every fighting style feat
    const style = ranger!.choices.find((c) => c.title === 'Боевой стиль')!
    expect([style.pool.length, style.listKey]).toEqual([1, 'option-list:feat:fightingStyle'])
    expect(optionChoices(style, lookupFrom(r.rows, 'ranger'), itemNames(src.items as unknown[])).length).toBeGreaterThan(5)
  })

  it('Daiden warlock 9 → 10: may swap an invocation for one he does not have', () => {
    const src = who('Дайдэн')
    const plan = levelUpPlan(src, String(classItems(src)[0]!._id))!
    const inv = plan.choices.find((c) => c.title === 'Потусторонние инвокации')!
    const offered = optionChoices(inv, lookupFrom(r.rows, 'warlock'), itemNames(src.items as unknown[]))
    expect(inv.count).toBe(0)
    expect(offered.length).toBeGreaterThan(30)
    const names = new Set(offered.map((o) => o.name))
    for (const c of inv.current) expect(names.has(c.name)).toBe(false)
  })

  it('Merik 9 → 10: weapons to master have Russian names, mastered ones are left out', () => {
    const src = who('Мерик')
    const plan = levelUpPlan(src, String(classItems(src)[0]!._id))!
    const mastery = plan.traits.find((t) => t.mode === 'mastery')!
    const labels = traitChoices(mastery, lookupFrom(r.rows, 'fighter')).map((e) => e.label)
    expect(labels).toContain('Булава [Mace]')
    expect(labels).not.toContain('Длинный меч [Longsword]')
  })
})
