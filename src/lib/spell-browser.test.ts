import { describe, expect, it } from 'vitest'
import type { LibraryRow } from './library'
import { browseSpells, spellFacets } from './spell-browser'

const spell = (name: string, level: number, school: string, nameEn: string | null = null): LibraryRow => ({
  uuid: name,
  source: 'ag',
  pack: 'spells',
  packLabel: 'Spells',
  category: 'spells',
  type: 'spell',
  subtype: null,
  name,
  nameEn,
  rarity: null,
  level,
  school,
  priceValue: null,
  priceDenomination: null,
  weight: null,
  attunement: null,
  properties: [],
})

const rows = [spell('Огненный шар', 3, 'evo', 'Fireball'), spell('Свет', 0, 'evo'), spell('Ёлочный щит', 1, 'abj'), spell('Волшебная стрела', 1, 'evo', 'Magic Missile')]

describe('spell list window', () => {
  it('groups by circle, cantrips first, alphabetical inside', () => {
    expect(browseSpells(rows, { query: '', level: null, school: '' }).map((g) => [g.title, g.rows.map((r) => r.name)])).toEqual([
      ['Заговоры', ['Свет']],
      ['1 круг', ['Волшебная стрела', 'Ёлочный щит']],
      ['3 круг', ['Огненный шар']],
    ])
  })

  it('filters by circle, school and name in either language, ё as е', () => {
    expect(browseSpells(rows, { query: '', level: 1, school: 'evo' }).flatMap((g) => g.rows.map((r) => r.name))).toEqual(['Волшебная стрела'])
    expect(browseSpells(rows, { query: 'missile', level: null, school: '' })[0].rows[0].name).toBe('Волшебная стрела')
    expect(browseSpells(rows, { query: 'елоч', level: null, school: '' })[0].rows[0].name).toBe('Ёлочный щит')
    expect(spellFacets(rows)).toEqual({ levels: [0, 1, 3], schools: ['evo', 'abj'] })
  })
})
