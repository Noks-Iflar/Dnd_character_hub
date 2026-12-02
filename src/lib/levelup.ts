// Level-up, phase 1: the player makes the level-up choices in the app, the GM accepts them and
// levels the character in Foundry's own advancement dialog with those choices.
// What a level gives comes from the class/subclass `system.advancement` in the snapshot
// (dnd5e 6.1, see fixtures/snapshots/party.json): HitPoints, ItemGrant, AbilityScoreImprovement,
// Subclass, ScaleValue, Trait. Anything else is listed for the GM to choose in Foundry.

import { arr, get, isObject, num, str, type JsonObject } from './snapshot/read'
import type { Change } from './snapshot/changes'
import { ABILITIES, ABILITY_LABEL, SKILL_LABEL, type AbilityKey } from './snapshot/sheet'

export const MAX_LEVEL = 20

export type AsiOption = {
  advId: string
  title: string
  points: number
  /** most one ability may grow */
  cap: number
  /** scores never go above this */
  max: number
  locked: AbilityKey[]
  /** current scores, to check the max */
  scores: Record<AbilityKey, number>
}

export type TraitOption = {
  advId: string
  title: string
  mode: 'default' | 'expertise'
  count: number
  /** trait keys like "skills:acr" the player may pick */
  options: string[]
}

export type ScaleChange = { title: string; from: string; to: string; spells: boolean }

/** What the next level of one class gives, read from the snapshot. */
export type LevelUpPlan = {
  classItemId: string
  className: string
  classIdentifier: string
  subclassName: string | null
  fromLevel: number
  toLevel: number
  characterLevel: number
  hitDie: number
  conMod: number
  /** dnd5e "avg": half the die + 1 (the CON modifier is added by Foundry) */
  hpAverage: number
  /** features granted automatically: compendium uuids */
  grants: string[]
  asi: AsiOption | null
  /** the class gets its subclass at this level and has none yet */
  subclass: { advId: string } | null
  traits: TraitOption[]
  scales: ScaleChange[]
  /** how many new spells/cantrips the scales allow (0 when not a caster) */
  newSpells: number
  /** highest spell circle at the new level (0: not a caster) */
  maxSpellLevel: number
  /** advancements the app cannot offer: the GM chooses in Foundry */
  manual: string[]
}

export type LevelUpForm = {
  v: 1
  classItemId: string
  className: string
  classIdentifier: string
  fromLevel: number
  toLevel: number
  hp: { mode: 'avg' } | { mode: 'roll'; roll: number }
  asi: { advId: string; kind: 'asi'; increases: Partial<Record<AbilityKey, number>> } | { advId: string; kind: 'feat'; uuid: string; name: string } | null
  subclass: { advId: string; uuid: string; name: string } | null
  traits: { advId: string; title: string; chosen: string[] }[]
  spells: { uuid: string; name: string }[]
  notes: string
}

const ADVANCEMENT_RU: Record<string, string> = {
  ItemChoice: 'выбор умений',
  Size: 'размер',
  SpellcastingValue: 'заклинания',
}

function advancements(item: JsonObject): JsonObject[] {
  const adv = get(item, 'system', 'advancement')
  const list = Array.isArray(adv) ? adv : isObject(adv) ? Object.values(adv) : []
  return list.filter(isObject)
}

/** Value of a scale at a level: the entry with the highest level not above it. */
function scaleAt(adv: JsonObject, level: number): string | null {
  const scale = get(adv, 'configuration', 'scale')
  if (!isObject(scale)) return null
  const steps = Object.keys(scale)
    .map(Number)
    .filter((l) => Number.isFinite(l) && l <= level)
    .sort((a, b) => a - b)
  const last = steps.at(-1)
  if (last === undefined) return null
  const v = scale[String(last)]
  if (!isObject(v)) return null
  if (get(adv, 'configuration', 'type') === 'dice') {
    const faces = num(v.faces)
    return faces === null ? null : `${num(v.number) ?? 1}d${faces}`
  }
  const value = v.value
  return typeof value === 'number' || typeof value === 'string' ? String(value) : null
}

const SPELL_SCALE = /prepared|known|cantrip|spells/i

export function classItems(source: JsonObject): JsonObject[] {
  return arr(source.items).filter((i): i is JsonObject => isObject(i) && i.type === 'class')
}

function subclassOf(source: JsonObject, classIdentifier: string): JsonObject | null {
  return arr(source.items).find((i): i is JsonObject => isObject(i) && i.type === 'subclass' && get(i, 'system', 'classIdentifier') === classIdentifier) ?? null
}

const abilityMod = (score: number) => Math.floor((score - 10) / 2)

/** Options for raising one class by a level; null when the class is missing or at 20. */
export function levelUpPlan(source: JsonObject, classItemId: string): LevelUpPlan | null {
  const cls = classItems(source).find((c) => c._id === classItemId)
  if (!cls) return null
  const fromLevel = num(get(cls, 'system', 'levels')) ?? 0
  const toLevel = fromLevel + 1
  const characterLevel = classItems(source).reduce((sum, c) => sum + (num(get(c, 'system', 'levels')) ?? 0), 0)
  if (fromLevel < 1 || toLevel > MAX_LEVEL || characterLevel >= MAX_LEVEL) return null
  const identifier = str(get(cls, 'system', 'identifier')) ?? ''
  const sub = identifier ? subclassOf(source, identifier) : null
  const hitDie = Number((str(get(cls, 'system', 'hd', 'denomination')) ?? 'd8').replace('d', '')) || 8
  const scores = Object.fromEntries(ABILITIES.map((k) => [k, num(get(source, 'system', 'abilities', k, 'value')) ?? 10])) as Record<AbilityKey, number>
  const skills = get(source, 'system', 'skills')

  const plan: LevelUpPlan = {
    classItemId,
    className: str(cls.name) ?? 'Класс',
    classIdentifier: identifier,
    subclassName: sub ? (str(sub.name) ?? null) : null,
    fromLevel,
    toLevel,
    characterLevel,
    hitDie,
    conMod: abilityMod(scores.con),
    hpAverage: hitDie / 2 + 1,
    grants: [],
    asi: null,
    subclass: null,
    traits: [],
    scales: [],
    newSpells: 0,
    maxSpellLevel: Math.max(spellCircle(cls, toLevel), sub ? spellCircle(sub, toLevel) : 0),
    manual: [],
  }

  for (const [owner, item] of [['class', cls], ['subclass', sub]] as const) {
    if (!item) continue
    for (const adv of advancements(item)) {
      const type = str(adv.type) ?? ''
      const advId = str(adv._id) ?? ''
      const title = str(adv.title) || str(adv.name) || ''
      if (type === 'ScaleValue') {
        const from = scaleAt(adv, fromLevel)
        const to = scaleAt(adv, toLevel)
        if (to !== null && to !== from) {
          const identifierKey = str(get(adv, 'configuration', 'identifier')) ?? ''
          const spells = SPELL_SCALE.test(identifierKey)
          plan.scales.push({ title: title || identifierKey, from: from ?? '—', to, spells })
          if (spells) plan.newSpells += Math.max(0, Number(to) - Number(from ?? 0)) || 0
        }
        continue
      }
      // Trait advancements restricted to the first class only apply at character level 1
      if (num(adv.level) !== toLevel || type === 'HitPoints') continue
      if (type === 'ItemGrant') {
        for (const it of arr(get(adv, 'configuration', 'items'))) {
          const uuid = str(get(it, 'uuid'))
          if (uuid) plan.grants.push(uuid)
        }
      } else if (type === 'AbilityScoreImprovement' && owner === 'class') {
        const cfg = isObject(adv.configuration) ? adv.configuration : {}
        plan.asi = {
          advId,
          title: title || 'Увеличение характеристик',
          points: num(cfg.points) ?? 2,
          cap: num(cfg.cap) ?? 2,
          max: num(cfg.max) ?? 20,
          locked: arr(cfg.locked).filter((k): k is AbilityKey => ABILITIES.includes(k as AbilityKey)),
          scores,
        }
      } else if (type === 'Subclass') {
        if (!sub) plan.subclass = { advId }
      } else if (type === 'Trait') {
        const mode = get(adv, 'configuration', 'mode') === 'expertise' ? 'expertise' : 'default'
        for (const choice of arr(get(adv, 'configuration', 'choices'))) {
          const count = num(get(choice, 'count')) ?? 0
          const pool = arr(get(choice, 'pool')).filter((p): p is string => typeof p === 'string')
          const options = traitOptions(pool, mode, skills)
          if (count > 0 && options) plan.traits.push({ advId, title: title || (mode === 'expertise' ? 'Экспертность' : 'Навыки'), mode, count, options })
          else if (count > 0) plan.manual.push(title || 'выбор умений')
        }
      } else {
        plan.manual.push(title || ADVANCEMENT_RU[type] || type)
      }
    }
  }
  return plan
}

/**
 * Highest spell circle for a class level by its spellcasting progression (5e tables):
 * full 1/3/5/…/17, half (2024: from level 1) and third (from level 3), pact up to the 5th.
 */
function spellCircle(item: JsonObject, level: number): number {
  const progression = str(get(item, 'system', 'spellcasting', 'progression')) ?? 'none'
  if (progression === 'full') return Math.min(9, Math.ceil(level / 2))
  if (progression === 'half' || progression === 'artificer') return Math.min(5, Math.ceil(level / 4))
  if (progression === 'third') return level < 3 ? 0 : Math.min(4, Math.ceil(level / 6))
  if (progression === 'pact') return Math.min(5, Math.ceil(level / 2))
  return 0
}

/** Skills a Trait choice offers; null when the pool is not about skills (the GM picks in Foundry). */
function traitOptions(pool: string[], mode: 'default' | 'expertise', skills: unknown): string[] | null {
  if (!pool.length || !pool.every((p) => p.startsWith('skills:'))) return null
  const all = Object.keys(SKILL_LABEL).map((k) => `skills:${k}`)
  const candidates = pool.includes('skills:*') ? all : pool.filter((p) => all.includes(p))
  const level = (key: string) => num(get(skills, key.slice('skills:'.length), 'value')) ?? 0
  // Expertise needs proficiency and no expertise yet; a new proficiency needs none yet
  return candidates.filter((k) => (mode === 'expertise' ? level(k) >= 1 && level(k) < 2 : level(k) < 1))
}

export const traitLabel = (key: string): string => SKILL_LABEL[key.replace(/^skills:/, '')] ?? key

export function emptyLevelUp(plan: LevelUpPlan): LevelUpForm {
  return {
    v: 1,
    classItemId: plan.classItemId,
    className: plan.className,
    classIdentifier: plan.classIdentifier,
    fromLevel: plan.fromLevel,
    toLevel: plan.toLevel,
    hp: { mode: 'avg' },
    asi: plan.asi ? { advId: plan.asi.advId, kind: 'asi', increases: {} } : null,
    subclass: null,
    traits: plan.traits.map((t) => ({ advId: t.advId, title: t.title, chosen: [] })),
    spells: [],
    notes: '',
  }
}

/** HP the new level adds (with the CON modifier), at least 1. */
export function hpGain(plan: Pick<LevelUpPlan, 'hpAverage' | 'conMod'>, hp: LevelUpForm['hp']): number {
  return Math.max(1, (hp.mode === 'avg' ? plan.hpAverage : hp.roll) + plan.conMod)
}

/** What still needs fixing before sending, in Russian. */
export function levelUpProblems(plan: LevelUpPlan, f: LevelUpForm): string[] {
  const out: string[] = []
  if (f.hp.mode === 'roll' && !(Number.isInteger(f.hp.roll) && f.hp.roll >= 1 && f.hp.roll <= plan.hitDie)) out.push(`Брось к${plan.hitDie} на хиты или возьми среднее.`)
  if (plan.asi) {
    if (!f.asi) out.push('Выбери увеличение характеристик или черту.')
    else if (f.asi.kind === 'feat' && !f.asi.uuid) out.push('Выбери черту.')
    else if (f.asi.kind === 'asi') {
      const inc = f.asi.increases
      const total = ABILITIES.reduce((s, k) => s + (inc[k] ?? 0), 0)
      if (total !== plan.asi.points) out.push(`Распредели ${plan.asi.points} очка характеристик (сейчас ${total}).`)
      for (const k of ABILITIES) {
        const n = inc[k] ?? 0
        if (n < 0 || n > plan.asi.cap) out.push(`${ABILITY_LABEL[k]}: не больше +${plan.asi.cap}.`)
        if (n > 0 && plan.asi.scores[k] + n > plan.asi.max) out.push(`${ABILITY_LABEL[k]}: выше ${plan.asi.max} нельзя.`)
        if (n > 0 && plan.asi.locked.includes(k)) out.push(`${ABILITY_LABEL[k]}: эту характеристику не повысить.`)
      }
    }
  }
  if (plan.subclass && !f.subclass) out.push('Выбери подкласс.')
  for (const t of plan.traits) {
    const chosen = f.traits.find((x) => x.advId === t.advId)?.chosen ?? []
    const need = Math.min(t.count, t.options.length)
    if (chosen.length !== need) out.push(`${t.title}: выбери ${need}.`)
    else if (chosen.some((c) => !t.options.includes(c))) out.push(`${t.title}: недопустимый выбор.`)
  }
  if (f.spells.length > plan.newSpells) out.push(`Заклинаний можно выбрать не больше ${plan.newSpells}.`)
  if (f.notes.length > 2000) out.push('Пожелания слишком длинные.')
  return out
}

/** Short Russian lines for the GM screen and the sheet. */
export function levelUpSummary(f: LevelUpForm, conMod?: number): string[] {
  const out = [`${f.className}: ${f.fromLevel} → ${f.toLevel} уровень`]
  const hp = f.hp.mode === 'avg' ? 'среднее' : `бросок ${f.hp.roll}`
  out.push(conMod === undefined ? `Хиты: ${hp}` : `Хиты: ${hp}, ${conMod >= 0 ? '+' : ''}${conMod} ТЕЛ`)
  const asi = f.asi
  if (asi?.kind === 'asi') {
    const parts = ABILITIES.filter((k) => asi.increases[k]).map((k) => `${ABILITY_LABEL[k]} +${asi.increases[k]}`)
    out.push(`Характеристики: ${parts.join(', ')}`)
  } else if (asi?.kind === 'feat') out.push(`Черта: ${asi.name}`)
  if (f.subclass) out.push(`Подкласс: ${f.subclass.name}`)
  for (const t of f.traits) if (t.chosen.length) out.push(`${t.title}: ${t.chosen.map(traitLabel).join(', ')}`)
  if (f.spells.length) out.push(`Заклинания: ${f.spells.map((s) => s.name).join(', ')}`)
  if (f.notes.trim()) out.push(`Пожелания: ${f.notes.trim()}`)
  return out
}

/** Reads a stored form back; null when it is not one. */
export function parseLevelUp(v: unknown): LevelUpForm | null {
  if (!isObject(v) || v.v !== 1 || typeof v.classItemId !== 'string' || typeof v.toLevel !== 'number') return null
  const o = v as Partial<LevelUpForm>
  return {
    v: 1,
    classItemId: o.classItemId ?? '',
    className: o.className ?? 'Класс',
    classIdentifier: o.classIdentifier ?? '',
    fromLevel: o.fromLevel ?? (o.toLevel ?? 1) - 1,
    toLevel: o.toLevel ?? 1,
    hp: o.hp?.mode === 'roll' && typeof o.hp.roll === 'number' ? o.hp : { mode: 'avg' },
    asi: o.asi ?? null,
    subclass: o.subclass ?? null,
    traits: Array.isArray(o.traits) ? o.traits : [],
    spells: Array.isArray(o.spells) ? o.spells : [],
    notes: typeof o.notes === 'string' ? o.notes : '',
  }
}

/**
 * For the Foundry file: what the GM picks in the advancement dialog, keyed for the macro.
 * `hp` follows the HitPoints advancement value ("avg" or the rolled number).
 */
export type LevelUpFileEntry = {
  kind: 'level_up'
  classItemId: string
  className: string
  toLevel: number
  hp: 'avg' | number
  steps: string[]
}

export function levelUpFileEntry(f: LevelUpForm): LevelUpFileEntry {
  return {
    kind: 'level_up',
    classItemId: f.classItemId,
    className: f.className,
    toLevel: f.toLevel,
    hp: f.hp.mode === 'avg' ? 'avg' : f.hp.roll,
    steps: levelUpSummary(f).slice(1),
  }
}

/** An open level-up: not applied in Foundry yet and not rejected (at most one, the database makes sure). */
export const openLevelUp = (changes: Change[]): Change | undefined =>
  changes.find((c) => c.kind === 'level_up' && !c.appliedAt && c.review !== 'rejected')
