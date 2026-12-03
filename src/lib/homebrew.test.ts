import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { attackActivity, buildFoundryItem, damageFormula, descriptionHtml, emptyForm, formProblems, formSummary, type HomebrewForm } from './homebrew'

const shieldPath = 'fixtures/items/shield-of-the-knight.json'

const knight = (): HomebrewForm => ({
  ...emptyForm(),
  name: 'Щит Рыцаря',
  description: 'Пока вы держите этот Щит, вы получаете бонус +2 к КБ.\n\nСиловой удар щитом.',
  baseUuid: 'Compendium.dnd5e.equipment24.Item.dmgShieldOfTheCa',
  baseName: 'Щит рыцаря',
  baseType: 'equipment',
  baseSubtype: 'shield',
  rarity: 'veryRare',
  attunement: true,
  acBonus: 2,
  charges: null,
  attack: { name: 'Forceful Bash', melee: true, range: 5, dice: 1, die: 8, bonus: 2, addMod: true, damageType: 'bludgeoning' },
})

describe('homebrew items', () => {
  it('a shield on a library base: only what changes, magic joined to the base properties', () => {
    const out = buildFoundryItem(knight(), () => 'ABPaLpY5mrKpB4ou')
    expect(out.base).toBe('Compendium.dnd5e.equipment24.Item.dmgShieldOfTheCa')
    expect(out.addProperties).toEqual(['mgc'])
    const sys = (out.data.system ?? {}) as Record<string, unknown>
    expect(sys.rarities).toEqual(['veryRare'])
    expect(sys.attunement).toBe('required')
    expect(sys.armor).toEqual({ magicalBonus: '2' })
    expect(sys.description).toEqual({ value: '<p>Пока вы держите этот Щит, вы получаете бонус +2 к КБ.</p><p>Силовой удар щитом.</p>' })
    expect(Object.keys(sys.activities as object)).toEqual(['ABPaLpY5mrKpB4ou'])
  })

  it.skipIf(!existsSync(shieldPath))('the attack has the same shape as the Forceful Bash made in Foundry', () => {
    const real = JSON.parse(readFileSync(shieldPath, 'utf8')).system.activities.ABPaLpY5mrKpB4ou
    const ours = attackActivity(knight().attack!, 'ABPaLpY5mrKpB4ou') as Record<string, Record<string, unknown>>
    for (const key of ['type', 'activation', 'consumption', 'duration', 'target']) expect(ours[key], key).toEqual(real[key])
    expect(ours.attack).toEqual(real.attack)
    expect(ours.damage.parts).toEqual(real.damage.parts)
    expect(ours.range).toEqual({ ...real.range, override: true })
  })

  it('a new wondrous item has the fields of a fresh dnd5e item', () => {
    const out = buildFoundryItem({ ...emptyForm(), name: 'Перо ворона', rarity: '', charges: 3, recovery: 'lr', weight: 0.1, priceGp: 50 })
    expect(out.base).toBe(null)
    expect(out.data.type).toBe('equipment')
    expect(out.data.system).toMatchObject({
      type: { value: 'trinket', baseItem: '' },
      rarities: [],
      attunement: '',
      properties: [],
      quantity: 1,
      weight: { value: 0.1, units: 'lb' },
      price: { value: 50, denomination: 'gp' },
      uses: { max: '3', spent: 0, recovery: [{ period: 'lr', type: 'recoverAll' }] },
    })
  })

  it('AC bonus only for armor and shields; text is escaped', () => {
    const ring = buildFoundryItem({ ...emptyForm(), name: 'Кольцо', acBonus: 1 })
    expect((ring.data.system as Record<string, unknown>).armor).toBeUndefined()
    expect(descriptionHtml('<b>не тег</b>\nстрока')).toBe('<p>&lt;b&gt;не тег&lt;/b&gt;<br>строка</p>')
  })

  it('checks the form and describes it', () => {
    expect(formProblems({ ...emptyForm(), charges: 0 })).toEqual(['Нужно название.', 'Заряды — от 1 до 20.'])
    expect(formProblems(knight())).toEqual([])
    expect(formSummary(knight())).toEqual([
      'Основа: Щит рыцаря',
      'очень редкий, требует настройки',
      '+2 к КД',
      'Forceful Bash: 1d8 + 2 + мод., урон дробящий, рукопашная, 5 фт',
    ])
    expect(damageFormula({ dice: 2, die: 6, bonus: -1, addMod: false })).toBe('2d6 - 1')
  })
})
