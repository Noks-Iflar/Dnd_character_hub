import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classItems, emptyLevelUp, hpGain, levelUpFileEntry, levelUpPlan, levelUpProblems, levelUpSummary, parseLevelUp } from './levelup'
import type { JsonObject } from './snapshot/read'

const partyPath = 'fixtures/snapshots/party.json'
const has = existsSync(partyPath)
const party = (): JsonObject[] => (has ? JSON.parse(readFileSync(partyPath, 'utf8')).snapshots.map((s: { source: JsonObject }) => s.source) : [])
const byName = (name: string) => party().find((s) => s.name === name)!
const planFor = (name: string) => {
  const src = byName(name)
  return { src, plan: levelUpPlan(src, String(classItems(src)[0]!._id))! }
}

describe.skipIf(!has)('level-up plan from real snapshots', () => {
  it('fighter 9 → 10: subclass features, scales, no ASI', () => {
    const { plan } = planFor('Мерик')
    expect([plan.className, plan.fromLevel, plan.toLevel, plan.hitDie, plan.hpAverage, plan.conMod]).toEqual(['Воин', 9, 10, 10, 6, 2])
    expect(plan.subclassName).toBe('Мастер битвы [Battle Master]')
    expect(plan.asi).toBeNull()
    expect(plan.subclass).toBeNull()
    expect(plan.grants.length).toBeGreaterThan(0)
    expect(plan.scales).toEqual(
      expect.arrayContaining([
        { title: 'Второе дыхание', from: '3', to: '4', spells: false },
        { title: 'Оружейное мастерство', from: '4', to: '5', spells: false },
        { title: 'Кости превосходства', from: '5d8', to: '5d10', spells: false },
      ]),
    )
    expect(plan.newSpells).toBe(0)
    expect(plan.maxSpellLevel).toBe(0)
  })

  it('bard 8 → 9: expertise in two proficient skills, more prepared spells', () => {
    const { src, plan } = planFor('Дайдэн')
    expect(plan.toLevel).toBe(9)
    expect(plan.traits).toHaveLength(1)
    const t = plan.traits[0]!
    expect(t.mode).toBe('expertise')
    expect(t.count).toBe(2)
    const skills = (src.system as JsonObject).skills as Record<string, { value: number }>
    for (const k of t.options) expect(skills[k.slice(7)]!.value).toBe(1)
    expect(t.options).not.toContain('skills:inv') // already an expert
    expect(plan.scales.some((s) => s.spells)).toBe(true)
    expect(plan.newSpells).toBe(0) // the bard picks spells through the Spellcasting feature's ItemChoice
    expect(plan.choices.find((c) => c.title === 'Заклинания')).toMatchObject({ count: 2, replacement: true, kind: 'spell', spells: { lists: ['spell-list:class:bard'], minLevel: 0, maxLevel: 5 } })
    expect(plan.maxSpellLevel).toBe(5)
  })

  it('a form is checked and summarised', () => {
    const { plan } = planFor('Дайдэн')
    const form = emptyLevelUp(plan)
    expect(levelUpProblems(plan, form)).toEqual(['Экспертность: выбери 2.', 'Заклинания: выбери 2.'])
    form.choices = form.choices.map((c) => ({ ...c, chosen: [{ uuid: 'Compendium.x.spells.Item.y', name: 'Опутывание' }, { uuid: 'Compendium.x.spells.Item.z', name: 'Порыв ветра' }] }))
    form.traits[0]!.chosen = plan.traits[0]!.options.slice(0, 2)
    form.hp = { mode: 'roll', roll: 9 }
    expect(levelUpProblems(plan, form)).toEqual(['Брось к8 на хиты или возьми среднее.'])
    form.hp = { mode: 'roll', roll: 3 }
    expect(levelUpProblems(plan, form)).toEqual([])
    expect(hpGain(plan, form.hp)).toBe(4)
    expect(levelUpSummary(form, plan).slice(0, 2)).toEqual(['Бард: 8 → 9 уровень', 'Хиты: бросок 3, всего +4 (с ТЕЛ)'])
    expect(parseLevelUp(JSON.parse(JSON.stringify(form)))).toEqual(form)
    expect(levelUpFileEntry(form)).toMatchObject({ kind: 'level_up', hp: 3, toLevel: 9 })
  })
})

describe('ASI and subclass choices', () => {
  const source: JsonObject = {
    system: { abilities: { str: { value: 19 }, dex: { value: 14 }, con: { value: 13 }, int: { value: 10 }, wis: { value: 10 }, cha: { value: 8 } }, skills: {} },
    items: [
      {
        _id: 'cls0000000000001',
        type: 'class',
        name: 'Воин',
        system: {
          identifier: 'fighter',
          levels: 3,
          hd: { denomination: 'd10' },
          advancement: {
            a: { _id: 'asi0000000000001', type: 'AbilityScoreImprovement', level: 4, configuration: { points: 2, cap: 2 } },
            s: { _id: 'sub0000000000001', type: 'Subclass', level: 3 },
            c: { _id: 'chc0000000000001', type: 'ItemChoice', level: 4, title: 'Боевой стиль', configuration: { choices: { 4: { count: 1 } }, pool: [] } },
          },
        },
      },
    ],
  }
  const plan = levelUpPlan(source, 'cls0000000000001')!

  it('ASI respects the cap and the maximum of 20', () => {
    expect(plan.asi?.points).toBe(2)
    expect(plan.subclass).toBeNull() // subclass level already passed
    expect(plan.manual).toEqual([{ key: 'choice:chc0000000000001', title: 'Боевой стиль', detail: 'выбери 1' }])
    const form = emptyLevelUp(plan)
    form.asi = { advId: 'asi0000000000001', kind: 'asi', increases: { str: 2 } }
    expect(levelUpProblems(plan, form)).toEqual(['СИЛ: выше 20 нельзя.'])
    form.asi = { advId: 'asi0000000000001', kind: 'asi', increases: { str: 1, con: 1 } }
    expect(levelUpProblems(plan, form)).toEqual([])
    expect(levelUpSummary(form)[2]).toBe('Характеристики: СИЛ +1, ТЕЛ +1')
    form.asi = { advId: 'asi0000000000001', kind: 'feat', uuid: 'Compendium.x.Item.f', name: 'Атлет' }
    expect(levelUpProblems(plan, form)).toEqual([])
  })

  it('subclass is asked for when the class reaches it without one', () => {
    const lower = structuredClone(source)
    ;((lower.items as JsonObject[])[0]!.system as JsonObject).levels = 2
    const p = levelUpPlan(lower, 'cls0000000000001')!
    expect(p.subclass).toEqual({ advId: 'sub0000000000001' })
    expect(levelUpProblems(p, emptyLevelUp(p))).toEqual(['Выбери подкласс.'])
  })

  it('no plan at level 20 or for a missing class', () => {
    const top = structuredClone(source)
    ;((top.items as JsonObject[])[0]!.system as JsonObject).levels = 20
    expect(levelUpPlan(top, 'cls0000000000001')).toBeNull()
    expect(levelUpPlan(source, 'nope')).toBeNull()
  })
})

// Real exports before and after a level-up in Foundry (dnd5e 6.1.2)
const lvPath = (n: string) => `fixtures/levelup/${n}.json`
const hasLv = existsSync(lvPath('merik-1')) && existsSync(lvPath('daiden-1')) && existsSync(lvPath('ladybidon-1'))
const lv = (n: string): JsonObject => {
  const raw = JSON.parse(readFileSync(lvPath(n), 'utf8'))
  return raw.source ?? raw
}
const lvPlan = (n: string) => {
  const src = lv(n)
  return levelUpPlan(src, String(classItems(src)[0]!._id))!
}

describe.skipIf(!hasLv)('level-up v2 on real level-ups', () => {
  it('Merik 9 → 10: Tough adds 2 per level, Weapon Mastery is a manual pick, fighting style may be swapped', () => {
    const plan = lvPlan('merik-1')
    expect(plan.hpPerLevel).toBe(2)
    expect(hpGain(plan, { mode: 'avg' })).toBe(10) // 62 - 52 in the real export
    expect(plan.grants).toEqual(['Compendium.ag-dnd2024.phb-classes.Item.phbftrImprovedCo'])
    expect(plan.manual).toEqual([])
    const mastery = plan.traits.find((t) => t.mode === 'mastery')!
    expect(mastery).toMatchObject({ title: 'Оружейное мастерство', count: 1, listKey: 'trait-list:weapon', pool: ['weapon:sim:*', 'weapon:mar:*'] })
    expect(mastery.held).toEqual(expect.arrayContaining(['longsword', 'flail', 'javelin', 'dart']))
    const style = plan.choices.find((c) => c.title === 'Боевой стиль')!
    expect([style.count, style.replacement, style.kind, style.current.length]).toEqual([0, true, 'pool', 1])
    expect(style.pool.length).toBeGreaterThan(5)
  })

  it('Merik 10 → 11 and 11 → 12 with rolls 8 and 7: 62 → 85', () => {
    const plan = lvPlan('merik-2')
    expect(hpGain(plan, { mode: 'roll', roll: 8 }) + hpGain(plan, { mode: 'roll', roll: 7 })).toBe(85 - 62)
  })

  it('Daiden warlock 9 → 10: one cantrip from the warlock list, spells may be swapped', () => {
    const plan = lvPlan('daiden-1')
    expect(plan.hpPerLevel).toBe(0)
    expect(plan.newSpells).toBe(0)
    const cantrip = plan.choices.find((c) => c.title === 'Фокусы')!
    expect(cantrip).toMatchObject({ count: 1, kind: 'spell', spells: { lists: ['spell-list:class:warlock'], minLevel: 0, maxLevel: 0 } })
    expect(cantrip.current).toHaveLength(3)
    const spells = plan.choices.find((c) => c.title === 'Получение заклинаний')!
    expect(spells).toMatchObject({ count: 0, replacement: true, spells: { minLevel: 1, maxLevel: 5 } })
  })

  it('Daiden warlock 10 → 11: a new spell and Mystic Arcanum of circle 6', () => {
    const plan = lvPlan('daiden-2')
    expect(plan.choices.find((c) => c.title === 'Получение заклинаний')?.count).toBe(1)
    expect(plan.choices.find((c) => c.title.startsWith('Мистический арканум'))).toMatchObject({ count: 1, spells: { minLevel: 6, maxLevel: 6 } })
  })

  it('choices must be complete before sending and end up in the summary', () => {
    const plan = lvPlan('daiden-1')
    const form = emptyLevelUp(plan)
    expect(levelUpProblems(plan, form)).toContain('Фокусы: выбери 1.')
    const done = {
      ...form,
      choices: form.choices.map((c) => (c.title === 'Фокусы' ? { ...c, chosen: [{ uuid: 'Compendium.x.y.Item.z', name: 'Мистический заряд' }] } : c)),
      missing: ['Улучшенное боевое превосходство'],
    }
    expect(levelUpProblems(plan, done)).toEqual([])
    expect(levelUpSummary(done)).toEqual(expect.arrayContaining(['Фокусы: Мистический заряд', 'Добавить вручную (нет в компендиумах): Улучшенное боевое превосходство']))
    expect(parseLevelUp(JSON.parse(JSON.stringify(done)))).toEqual(done)
  })

  it('Ladybidon ranger 5 → 6: nothing to choose', () => {
    const plan = lvPlan('ladybidon-1')
    expect([plan.choices, plan.manual, plan.traits, plan.asi]).toEqual([[], [], [], null])
    expect(hpGain(plan, { mode: 'roll', roll: 1 })).toBe(4)
  })
})

describe.skipIf(!hasLv)('summary shows the total hit points', () => {
  it('Merik with Tough: average gives +10', () => {
    const plan = lvPlan('merik-1')
    expect(levelUpSummary(emptyLevelUp(plan), plan)[1]).toBe('Хиты: среднее, всего +10 (с ТЕЛ и чертами)')
  })
})

describe.skipIf(!hasLv)('choices by item type', () => {
  it('Daiden warlock 14 → 15: one eldritch invocation from the catalog list, replacement allowed', () => {
    const src = lv('daiden-3')
    const cls = classItems(src)[0]!
    ;(cls.system as JsonObject).levels = 14
    const plan = levelUpPlan(src, String(cls._id))!
    const inv = plan.choices.find((c) => c.title === 'Потусторонние инвокации')!
    expect(inv).toMatchObject({ count: 1, replacement: true, kind: 'pool', pool: [], listKey: 'option-list:class:eldritchInvocation', maxLevel: 15 })
    expect(inv.current.length).toBeGreaterThan(5)
    expect(plan.manual).toEqual([])
    // without a catalog list nothing is required: the GM picks in Foundry
    expect(levelUpProblems(plan, emptyLevelUp(plan)).some((p) => p.startsWith('Потусторонние'))).toBe(false)
    expect(levelUpProblems(plan, emptyLevelUp(plan), new Map([[inv.advId, 20]]))).toContain('Потусторонние инвокации: выбери 1.')
  })
})

const decPath = 'fixtures/snapshots/party-2026-12.json'
describe.skipIf(!existsSync(decPath))('wizard spellbook', () => {
  it('wizard 5 → 6: two spells of circles 1–3 for the spellbook', () => {
    const src = (JSON.parse(readFileSync(decPath, 'utf8')).snapshots as { source: JsonObject }[]).map((s) => s.source).find((s) => String(s.name).includes('Аврелион'))!
    const plan = levelUpPlan(src, String(classItems(src)[0]!._id))!
    expect(plan.classIdentifier).toBe('wizard')
    expect([plan.newSpells, plan.newSpellsMinLevel, plan.maxSpellLevel]).toEqual([2, 1, 3])
  })
})
