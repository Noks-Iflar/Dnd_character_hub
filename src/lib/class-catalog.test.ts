import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lookupFrom, normUuid, parseClassesExport, spellListKey } from './class-catalog'

const path = 'fixtures/compendia/classes.json'

describe('class catalog', () => {
  it('normalises compendium uuids without the document type', () => {
    expect(normUuid('Compendium.laaru-dnd5-hw.classfeatures.rSc3mH2mS9m1KPoy')).toBe('Compendium.laaru-dnd5-hw.classfeatures.Item.rSc3mH2mS9m1KPoy')
    expect(normUuid('Compendium.a.b.Item.x')).toBe('Compendium.a.b.Item.x')
    expect(normUuid('Actor.a.Item.b')).toBe('Actor.a.Item.b')
  })

  it('rejects other files', () => {
    expect(parseClassesExport('nope')).toEqual({ ok: false, error: 'Это не JSON-файл.' })
    expect(parseClassesExport('{"kind": "dndhub-library"}').ok).toBe(false)
  })

  it.skipIf(!existsSync(path))('reads the real export: classes, subclasses by class, features, spell lists', () => {
    const r = parseClassesExport(readFileSync(path, 'utf8'))
    if (!r.ok) throw new Error(r.error)
    expect(r.counts.class).toBeGreaterThan(20)
    expect(r.counts.feature).toBeGreaterThan(1000)
    const lookup = lookupFrom(r.rows, 'warlock')
    expect(lookup.subclasses.map((s) => s.nameEn)).toContain('Vestige Patron')
    expect(lookup.subclasses.every((s) => s.classIdentifier === 'warlock')).toBe(true)
    const warlock = lookup.spellLists.get(spellListKey('class', 'warlock'))
    expect(warlock?.has('Compendium.ag-fifthpendium.spells.Item.phbsplEldritchBl')).toBe(true)
    // a Laaru grant written without ".Item." is found
    expect(lookup.byUuid.get(normUuid('Compendium.laaru-dnd5-hw.classfeatures.rSc3mH2mS9m1KPoy'))?.name).toBe('Извивающаяся волна')
    // names are split like in the library
    const vestige = lookup.subclasses.find((s) => s.nameEn === 'Vestige Patron')
    expect(vestige?.name).toBe('Покровительство Отголоска')
  })
})

describe('lists from the new export', () => {
  it('keeps option lists, trait lists, prerequisites and twins', () => {
    const file = {
      kind: 'dndhub-classes',
      classes: [{ uuid: 'Compendium.a.classes.Item.warlock000000000', type: 'class', name: 'Колдун', identifier: 'warlock' }],
      features: [
        { uuid: 'Compendium.a.classes.Item.inv0000000000000', type: 'feat', subtype: 'class', featureType: 'eldritchInvocation', name: 'Разряд агонии', prerequisites: { level: 2, repeatable: true } },
        { uuid: 'Compendium.gone.pack.Item.phbfstArchery000', type: 'feat', name: 'Стрельба', foundAt: 'Compendium.a.feats.Item.phbfstArchery000', foundIn: 'Черты' },
      ],
      optionLists: { 'class:eldritchInvocation': ['Compendium.a.classes.inv0000000000000'] },
      traitLists: { weapon: [{ key: 'weapon:mar:whip', label: 'Кнут', leaf: true }, { key: 'bad' }] },
    }
    const r = parseClassesExport(JSON.stringify(file))
    if (!r.ok) throw new Error(r.error)
    const lookup = lookupFrom(r.rows, 'warlock')
    expect([...(lookup.spellLists.get('option-list:class:eldritchInvocation') ?? [])]).toEqual(['Compendium.a.classes.Item.inv0000000000000'])
    expect(lookup.traitLists.get('trait-list:weapon')).toEqual([{ key: 'weapon:mar:whip', label: 'Кнут', leaf: true }])
    expect(lookup.byUuid.get('Compendium.a.classes.Item.inv0000000000000')?.data).toMatchObject({ featureType: 'eldritchInvocation', prerequisites: { level: 2, repeatable: true } })
    expect(lookup.byUuid.get('Compendium.gone.pack.Item.phbfstArchery000')?.data).toMatchObject({ foundIn: 'Черты' })
  })
})
