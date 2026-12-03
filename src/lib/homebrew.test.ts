import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  attackActivity,
  buildFoundryItem,
  castActivity,
  damageFormula,
  descriptionHtml,
  emptyForm,
  formProblems,
  formSummary,
  healActivity,
  parseForm,
  saveActivity,
  type HomebrewForm,
} from './homebrew'
import { EFFECTS, type EffectKind } from './homebrew-effects'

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

const partyPath = 'fixtures/snapshots/party-2026-12.json'
const fixtureKeys = ['fixtures/snapshots/party-2026-12.json', 'fixtures/levelup/ladybidon-1.json', 'fixtures/compendia/library.json']

type J = Record<string, unknown>
/** Every effect change key (with its type) and every activity found in a fixture. */
function walkFixture(path: string, keys: Set<string>, activities: J[]) {
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) return o.forEach(walk)
    if (!o || typeof o !== 'object') return
    const r = o as J
    const sys = r.system as J | undefined
    if (sys && Array.isArray(sys.changes)) for (const c of sys.changes as J[]) keys.add(`${String(c.key)}|${String(c.type)}`)
    if (typeof r.type === 'string' && typeof r._id === 'string' && r.activation && r.consumption) activities.push(r)
    Object.values(r).forEach(walk)
  }
  walk(JSON.parse(readFileSync(path, 'utf8')))
}

describe('homebrew effects and actions', () => {
  const potion = (): HomebrewForm => ({
    ...emptyForm(),
    name: 'Зелье ворона',
    scratchKind: 'potion',
    heal: { name: 'Выпить зелье', dice: 2, die: 4, bonus: 2, cost: 1 },
  })

  it('properties become one transferred effect on the item', () => {
    let n = 0
    const out = buildFoundryItem(
      {
        ...emptyForm(),
        name: 'Плащ защиты',
        effects: [
          { kind: 'ac', target: '', value: 1 },
          { kind: 'saves', target: '', value: 1 },
          { kind: 'resist', target: 'fire', value: 0 },
        ],
      },
      () => `id${++n}`,
    )
    const [effect] = out.data.effects as J[]
    expect(effect).toMatchObject({ name: 'Плащ защиты', type: 'base', transfer: true, disabled: false })
    const changes = (effect.system as J).changes as J[]
    expect(changes.map((c) => [c.key, c.type, c.value])).toEqual([
      ['system.attributes.ac.bonus', 'add', '1'],
      ['system.bonuses.abilities.save', 'add', '1'],
      ['system.traits.dr.value', 'add', 'fire'],
    ])
    expect(changes[0]).toMatchObject({ phase: 'initial', conditions: '{}', replacement: '' })
    expect(formSummary({ ...emptyForm(), name: 'x', effects: [{ kind: 'skillAdv', target: 'ste', value: 0 }] })).toContain('преимущество: Скрытность')
  })

  it.skipIf(!fixtureKeys.every(existsSync))('every change key is one Foundry really uses', () => {
    const keys = new Set<string>()
    for (const p of fixtureKeys) walkFixture(p, keys, [])
    // rwak damage and burrow speed are the dnd5e siblings of mwak / fly, not met in the fixtures
    const unseen = new Set(['system.bonuses.rwak.damage|add', 'system.attributes.movement.speeds.burrow|upgrade', 'system.attributes.movement.speeds.burrow|add'])
    const samples: [EffectKind, string][] = [
      ['ac', ''], ['saves', ''], ['spellAttack', ''], ['spellDc', ''], ['weaponDamage', ''], ['hpPerLevel', ''],
      ['abilitySet', 'str'], ['skillAdv', 'ste'], ['skillBonus', 'ste'], ['speed', 'fly'], ['speedAdd', 'walk'],
      ['sense', 'darkvision'], ['resist', 'necrotic'], ['immune', 'healing'], ['conditionImmune', 'invisible'],
    ]
    for (const [kind, target] of samples) {
      for (const c of EFFECTS[kind].changes(target, 1)) {
        const k = `${c.key}|${c.type}`
        if (!unseen.has(k)) expect(keys.has(k), `${kind}: ${k}`).toBe(true)
      }
    }
  })

  it.skipIf(!existsSync(partyPath))('actions look like the real potion, flask and hat', () => {
    const acts: J[] = []
    walkFixture(partyPath, new Set(), acts)
    const real = (type: string, name: string) => acts.find((a) => a.type === type && JSON.stringify(a).length > 0 && (name === '' || a.name === name))!
    const heal = healActivity({ name: 'Выпить зелье', dice: 2, die: 4, bonus: 2, cost: 1 }, 'x', 1, 'bonus')
    const realHeal = real('heal', 'Выпить зелье')
    for (const key of ['activation', 'consumption', 'healing', 'target']) expect(heal[key], key).toEqual(realHeal[key])

    const realSave = acts.find((a) => a.type === 'save' && JSON.stringify(a.damage).includes('"fire"') && JSON.stringify(a.damage).includes('"denomination":4'))!
    const save = saveActivity({ name: 'Огонь', ability: 'dex', dc: 13, dice: 1, die: 4, damageType: 'fire', half: true, range: 20, cost: 1 }, 'x', 1)
    expect((save.consumption as J).targets).toEqual((realSave.consumption as J).targets)
    expect((save.damage as J).parts).toEqual((realSave.damage as J).parts)
    expect(Object.keys(save.save as J).sort()).toEqual(Object.keys(realSave.save as J).sort())

    const realCast = acts.find((a) => a.type === 'cast')!
    const cast = castActivity({ uuid: 'Compendium.x.spells.Item.y', name: 'Маскировка', level: 1, cost: 0 }, 'x', 0)
    expect(Object.keys(cast.spell as J).sort()).toEqual(Object.keys(realCast.spell as J).sort())
    expect(cast.consumption).toEqual(realCast.consumption)
  })

  it('a new potion is used up; actions spend charges only when there are some', () => {
    const out = buildFoundryItem(potion(), () => 'A')
    const sys = out.data.system as J
    expect(sys.uses).toEqual({ max: '1', spent: 0, recovery: [], autoDestroy: true })
    const heal = (sys.activities as J).A as J
    expect((heal.activation as J).type).toBe('bonus')
    expect(((heal.consumption as J).targets as J[])[0]).toMatchObject({ type: 'itemUses', value: '1' })

    const amulet = buildFoundryItem({ ...emptyForm(), name: 'Амулет', spells: [{ uuid: 'u', name: 'Щит', level: 1, cost: 1 }] }, () => 'B')
    const cast = ((amulet.data.system as J).activities as J).B as J
    expect((cast.consumption as J).targets).toEqual([])
    expect(formSummary({ ...emptyForm(), name: 'Амулет', charges: 3, spells: [{ uuid: 'u', name: 'Щит', level: 1, cost: 2 }] })).toContain(
      'Заклинание «Щит» (1 круг), зарядов: 2',
    )
  })

  it('weapon bonus only for weapons; bad rows are reported or dropped', () => {
    const sword = buildFoundryItem({ ...emptyForm(), name: 'Меч', baseUuid: 'u', baseType: 'weapon', weaponBonus: 2 })
    expect((sword.data.system as J).magicalBonus).toBe(2)
    expect(sword.data.effects).toBeUndefined()
    expect(formProblems({ ...emptyForm(), name: 'x', effects: [{ kind: 'ac', target: '', value: 9 }, { kind: 'skillAdv', target: 'nope', value: 0 }] })).toEqual([
      'Бонус к КД: число от -5 до 5.',
      'Преимущество на навык: выбери, к чему.',
    ])
    const parsed = parseForm({ v: 1, name: 'x', effects: [{ kind: 'ac', target: '', value: 1 }, { kind: 'hack' }, 5], spells: 'no' })
    expect(parsed?.effects).toEqual([{ kind: 'ac', target: '', value: 1 }])
    expect(parsed?.spells).toEqual([])
  })
})

describe('conditions on the target', () => {
  it.skipIf(!existsSync(shieldPath))('knocking prone is built like the real knight shield', () => {
    const real = JSON.parse(readFileSync(shieldPath, 'utf8'))
    const realEffect = real.effects[0]
    const realRef = real.system.activities.ABPaLpY5mrKpB4ou.effects[0]
    let n = 0
    const out = buildFoundryItem({ ...knight(), attack: { ...knight().attack!, rider: { status: 'prone', seconds: null }, note: 'Толчок на 5 фт' } }, () => `id${++n}`)
    const [effect] = out.data.effects as J[]
    for (const key of ['type', 'transfer', 'statuses', 'duration', 'disabled']) expect(effect[key], key).toEqual(realEffect[key])
    const attack = Object.values((out.data.system as J).activities as J)[0] as J
    expect(attack.effects).toEqual([{ ...realRef, _id: effect._id }])
    expect((attack.description as J).chatFlavor).toBe('Толчок на 5 фт')
    expect(formSummary({ ...knight(), attack: { ...knight().attack!, rider: { status: 'prone', seconds: null } } })[3]).toContain('цель сбита с ног')
  })

  it('a failed save poisons the target for a minute; passive properties stay first', () => {
    let n = 0
    const out = buildFoundryItem(
      {
        ...emptyForm(),
        name: 'Ядовитый флакон',
        scratchKind: 'consumable',
        effects: [{ kind: 'ac', target: '', value: 1 }],
        save: { name: 'Яд', ability: 'con', dc: 12, dice: 1, die: 6, damageType: 'poison', half: false, range: 20, cost: 1, rider: { status: 'poisoned', seconds: 60 } },
      },
      () => `id${++n}`,
    )
    const effects = out.data.effects as J[]
    expect(effects.map((e) => [e.transfer, e.statuses])).toEqual([
      [true, []],
      [false, ['poisoned']],
    ])
    expect(effects[1].duration).toMatchObject({ value: 60, units: 'seconds' })
    const save = Object.values((out.data.system as J).activities as J)[0] as J
    expect(save.effects).toEqual([{ _id: effects[1]._id, level: {}, onSave: false, uuid: null }])
  })
})
