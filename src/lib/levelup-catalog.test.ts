import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lookupFrom, parseClassesExport } from './class-catalog'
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
  const rows = catalog()

  it('Merik 9 → 10: Improved Combat Superiority is missing from the world, the GM adds it by hand', () => {
    const { plan } = load(files.merik)
    const lookup = lookupFrom(rows, plan.classIdentifier)
    expect(grantedNames(plan, lookup)).toEqual([])
    expect(missingGrants(plan, lookup)).toEqual(['Improved Co'])
    expect(lookup.subclasses.map((s) => s.name)).toEqual(expect.arrayContaining(['Мастер битвы']))
    // the fighting styles point at the same missing pack: readable names from the ids
    const style = plan.choices.find((c) => c.title === 'Боевой стиль')!
    expect(style.pool.slice(0, 3).map((u) => catalogName(lookup, u))).toEqual(['Archery', 'Blind Fight', 'Defense'])
  })

  it('Daiden warlock 9 → 10: cantrips only from the warlock list and not already known', () => {
    const { src, plan } = load(files.daiden)
    const lookup = lookupFrom(rows, plan.classIdentifier)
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
    expect(optionChoices(choice, lookup, have).map((r) => r.name)).toEqual(['Разряд агонии [Agonizing Blast]', 'Единство с тенями', 'Мастер мириад форм'])
  })

  it('weapon mastery: martial and simple weapons the character has not mastered', () => {
    const t = { listKey: 'trait-list:weapon', pool: ['weapon:sim:*', 'weapon:mar:*'], held: ['longsword'] } as Parameters<typeof traitChoices>[0]
    expect(traitChoices(t, lookup).map((e) => e.label)).toEqual(['Дубинка', 'Кнут'])
    expect(traitChoices({ ...t, pool: ['weapon:mar:*'] }, lookup).map((e) => e.key)).toEqual(['weapon:mar:whip'])
  })
})
