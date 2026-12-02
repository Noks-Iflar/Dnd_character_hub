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
    expect(plan.newSpells).toBeGreaterThan(0)
    expect(plan.maxSpellLevel).toBe(5)
  })

  it('a form is checked and summarised', () => {
    const { plan } = planFor('Дайдэн')
    const form = emptyLevelUp(plan)
    expect(levelUpProblems(plan, form)).toEqual(['Экспертность: выбери 2.'])
    form.traits[0]!.chosen = plan.traits[0]!.options.slice(0, 2)
    form.hp = { mode: 'roll', roll: 9 }
    expect(levelUpProblems(plan, form)).toEqual(['Брось к8 на хиты или возьми среднее.'])
    form.hp = { mode: 'roll', roll: 3 }
    expect(levelUpProblems(plan, form)).toEqual([])
    expect(hpGain(plan, form.hp)).toBe(4)
    expect(levelUpSummary(form, plan.conMod)[0]).toBe('Бард: 8 → 9 уровень')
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
            c: { _id: 'chc0000000000001', type: 'ItemChoice', level: 4, title: 'Боевой стиль' },
          },
        },
      },
    ],
  }
  const plan = levelUpPlan(source, 'cls0000000000001')!

  it('ASI respects the cap and the maximum of 20', () => {
    expect(plan.asi?.points).toBe(2)
    expect(plan.subclass).toBeNull() // subclass level already passed
    expect(plan.manual).toEqual(['Боевой стиль'])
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
