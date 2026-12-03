// Level-up, phase 1: the player makes the level-up choices in the app, the GM accepts them and
// levels the character in Foundry's own advancement dialog with those choices.
// What a level gives comes from `system.advancement` of the class, its subclass and the features
// they granted (dnd5e 6.1, see fixtures/levelup/*: real exports before and after a level-up):
// HitPoints, ItemGrant, AbilityScoreImprovement, Subclass, ScaleValue, Trait, ItemChoice.
// Names of features and spell lists come from the class catalog (lib/class-catalog.ts).

import { normUuid, optionListKey, spellListKey, traitListKey } from './class-catalog'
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
  mode: 'default' | 'expertise' | 'mastery'
  count: number
  /** skill keys like "skills:acr" the player may pick (empty for catalog traits) */
  options: string[]
  /** catalog traits (weapons, tools, languages): the trait list to pick from, its pool patterns and what the character has */
  listKey: string | null
  pool: string[]
  held: string[]
}

export type ScaleChange = { title: string; from: string; to: string; spells: boolean }

/** Which spells an ItemChoice offers: circles from..to, from these lists (empty: any list). */
export type SpellFilter = { lists: string[]; minLevel: number; maxLevel: number; schools: string[] }

/** An ItemChoice (cantrips, spells, invocations, fighting styles...) at the new level. */
export type ChoiceOption = {
  advId: string
  title: string
  /** how many new ones to pick (0: only an optional replacement) */
  count: number
  /** one earlier pick may be swapped for a new one */
  replacement: boolean
  kind: 'spell' | 'pool'
  /** the advancement's explanation (HTML from Foundry) */
  hint: string
  spells: SpellFilter | null
  /** compendium uuids to choose from (kind "pool") */
  pool: string[]
  /** items offered by type (eldritch invocations): catalog option list; prerequisites up to `maxLevel` */
  listKey: string | null
  maxLevel: number
  /** earlier picks of this advancement still on the character: candidates for a replacement */
  current: { itemId: string; name: string }[]
}

/** Something the level gives that the app cannot offer as a list: the player writes a wish, the GM picks in Foundry. */
export type ManualChoice = { key: string; title: string; detail: string }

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
  /** extra hit points per level from effects (Tough: +2) */
  hpPerLevel: number
  /** features granted automatically: normalised compendium uuids */
  grants: string[]
  asi: AsiOption | null
  /** the class gets its subclass at this level and has none yet */
  subclass: { advId: string } | null
  traits: TraitOption[]
  choices: ChoiceOption[]
  scales: ScaleChange[]
  /**
   * How many new spells/cantrips the scales allow, for casters that prepare spells from their list
   * (0 when the class picks spells through ItemChoice, see `choices`)
   */
  newSpells: number
  /** lowest circle for `newSpells`: 1 for the wizard's spellbook (no cantrips) */
  newSpellsMinLevel: number
  /** highest spell circle at the new level (0: not a caster) */
  maxSpellLevel: number
  /** spell lists of the class and subclass (spellListKey) */
  spellLists: string[]
  /** choices the app cannot offer as a list */
  manual: ManualChoice[]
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
  /** labels: names of catalog trait keys ("weapon:mar:longsword" → "Длинный меч") */
  traits: { advId: string; title: string; chosen: string[]; labels?: Record<string, string> }[]
  choices: { advId: string; title: string; chosen: { uuid: string; name: string }[]; replace: { itemId: string; name: string; with: { uuid: string; name: string } | null } | null }[]
  manual: { key: string; title: string; text: string }[]
  spells: { uuid: string; name: string }[]
  /** names of the features the level grants (from the catalog) */
  granted: string[]
  /** granted features the catalog does not know: the GM adds them by hand */
  missing: string[]
  notes: string
}

const ADVANCEMENT_RU: Record<string, string> = {
  ItemChoice: 'выбор умений',
  Size: 'размер',
  SpellcastingValue: 'заклинания',
}

const TRAIT_POOL_RU: [RegExp, string][] = [
  [/^weapon:/, 'вид оружия'],
  [/^armor:/, 'доспехи'],
  [/^tool:/, 'инструменты'],
  [/^languages:/, 'язык'],
  [/^saves:/, 'спасбросок'],
  [/^di:|^dr:|^dv:|^ci:/, 'сопротивление'],
]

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

/** Hit points per level from active effects on items and the actor (Tough adds 2). */
function hpPerLevelBonus(source: JsonObject): number {
  let total = num(get(source, 'system', 'attributes', 'hp', 'bonuses', 'level')) ?? 0
  for (const item of arr(source.items).filter(isObject)) {
    for (const effect of arr(item.effects).filter(isObject)) {
      if (effect.disabled === true || effect.transfer === false) continue
      const changes = arr(get(effect, 'system', 'changes')).concat(arr(effect.changes))
      for (const c of changes) {
        const isAdd = get(c, 'type') === 'add' || get(c, 'mode') === 2
        const value = num(get(c, 'value'))
        if (get(c, 'key') === 'system.attributes.hp.bonuses.level' && isAdd && value !== null) total += value
      }
    }
  }
  return total
}

/** Items on the actor that an advancement of `owner` granted (flags.dnd5e.advancementOrigin "<owner>.<adv>"). */
function grantedBy(source: JsonObject, ownerId: string): JsonObject[] {
  return arr(source.items).filter(
    (i): i is JsonObject => isObject(i) && String(get(i, 'flags', 'dnd5e', 'advancementRoot') ?? '').startsWith(`${ownerId}.`) && i._id !== ownerId,
  )
}

/** ItemChoice at a level: count, replacement and what it offers. */
function itemChoice(source: JsonObject, adv: JsonObject, level: number, classLists: string[], maxSpellLevel: number, ownerName: string): ChoiceOption | ManualChoice | null {
  const cfg = isObject(adv.configuration) ? adv.configuration : {}
  const step = get(cfg, 'choices', String(level))
  const count = num(get(step, 'count')) ?? 0
  const replacement = get(step, 'replacement') === true
  if (count <= 0 && !replacement) return null
  const advId = str(adv._id) ?? ''
  const restriction = isObject(cfg.restriction) ? cfg.restriction : {}
  const pool = arr(cfg.pool)
    .map((p) => (typeof p === 'string' ? p : str(get(p, 'uuid'))))
    .filter((u): u is string => !!u)
    .map(normUuid)
  const lists = arr(restriction.list).filter((l): l is string => typeof l === 'string')
  const levelRule = str(restriction.level) ?? ''
  const isSpell = isSpellChoice(adv)
  const hint = str(adv.hint) ?? ''
  const shortOwner = ownerName.replace(/\s*\[[^\]]*\]\s*$/, '')
  const title = str(adv.title) || str(adv.name) || (isSpell && levelRule === '0' ? 'Заговоры' : shortOwner || (isSpell ? 'Заклинания' : 'Выбор'))
  // earlier picks still on the actor (replaced ones are gone)
  const added = get(adv, 'value', 'added')
  const ids = isObject(added) ? Object.values(added).flatMap((byLevel) => (isObject(byLevel) ? Object.keys(byLevel) : [])) : []
  const items = arr(source.items).filter(isObject)
  const current = ids
    .map((id) => items.find((i) => i._id === id))
    .filter((i): i is JsonObject => !!i)
    .map((i) => ({ itemId: String(i._id), name: str(i.name) ?? '?' }))
  if (isSpell) {
    const n = Number(levelRule)
    const [minLevel, maxLevel] =
      levelRule === '0' ? [0, 0] : levelRule === 'available' ? [0, maxSpellLevel] : levelRule === 'availableNoCantrips' ? [1, maxSpellLevel] : Number.isFinite(n) && levelRule ? [n, n] : [0, maxSpellLevel]
    const spellLists = lists.map((l) => {
      const [type, id] = l.split(':')
      return type === 'subclass' ? spellListKey('subclass', id ?? '') : spellListKey('class', id ?? '')
    })
    const schools = arr(restriction.school).filter((x): x is string => typeof x === 'string')
    const filter = { lists: spellLists.length ? spellLists : lists.length ? [] : classLists, minLevel, maxLevel, schools }
    return { advId, title, count, replacement, kind: 'spell', hint, spells: filter, pool: [], listKey: null, maxLevel: level, current }
  }
  // Offered by item type (invocations, fighting styles, origin feats): the list comes from the class
  // catalog, next to the items the pool names (the ranger's pool holds only Druidic Warrior)
  const type = str(restriction.type)
  const listKey = type ? optionListKey(type, str(restriction.subtype) ?? '') : null
  if (pool.length || listKey) return { advId, title, count, replacement, kind: 'pool', hint, spells: null, pool, listKey, maxLevel: level, current }
  if (count <= 0) return null
  return { key: `choice:${advId}`, title, detail: `выбери ${count}` }
}

const isManual = (c: ChoiceOption | ManualChoice): c is ManualChoice => 'detail' in c

function isSpellChoice(adv: JsonObject): boolean {
  const cfg = isObject(adv.configuration) ? adv.configuration : {}
  return cfg.type === 'spell' || arr(get(cfg, 'restriction', 'list')).length > 0 || !!str(get(cfg, 'restriction', 'level'))
}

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
    hpPerLevel: hpPerLevelBonus(source),
    grants: [],
    asi: null,
    subclass: null,
    traits: [],
    choices: [],
    scales: [],
    newSpells: 0,
    newSpellsMinLevel: 0,
    maxSpellLevel: Math.max(spellCircle(cls, toLevel), sub ? spellCircle(sub, toLevel) : 0),
    spellLists: [spellListKey('class', identifier), ...(sub && str(get(sub, 'system', 'identifier')) ? [spellListKey('subclass', String(get(sub, 'system', 'identifier')))] : [])],
    manual: [],
  }
  let picksSpells = false

  // Features granted by the class keep advancements of their own (Weapon Mastery picks weapons at 4, 10, 16)
  const owners: ['class' | 'subclass' | 'feature', JsonObject][] = [['class', cls]]
  if (sub) owners.push(['subclass', sub])
  for (const f of grantedBy(source, classItemId)) owners.push(['feature', f])
  for (const [owner, item] of owners) {
    for (const adv of advancements(item)) {
      const type = str(adv.type) ?? ''
      const advId = str(adv._id) ?? ''
      const title = str(adv.title) || str(adv.name) || (owner === 'feature' ? (str(item.name) ?? '') : '')
      if (type === 'ItemChoice') {
        if (isSpellChoice(adv)) picksSpells = true
        const c = itemChoice(source, adv, toLevel, plan.spellLists, plan.maxSpellLevel, str(item.name) ?? '')
        if (c && isManual(c)) plan.manual.push(c)
        else if (c) plan.choices.push(c)
        continue
      }
      if (owner === 'feature' && type === 'ScaleValue') continue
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
          if (uuid) plan.grants.push(normUuid(uuid))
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
        const rawMode = get(adv, 'configuration', 'mode')
        const mode = rawMode === 'expertise' ? 'expertise' : rawMode === 'mastery' ? 'mastery' : 'default'
        for (const choice of arr(get(adv, 'configuration', 'choices'))) {
          const count = num(get(choice, 'count')) ?? 0
          const pool = arr(get(choice, 'pool')).filter((p): p is string => typeof p === 'string')
          if (count <= 0) continue
          const options = mode === 'mastery' ? null : traitOptions(pool, mode, skills)
          const trait = pool[0]?.split(':')[0] ?? ''
          if (options) plan.traits.push({ advId, title: title || (mode === 'expertise' ? 'Экспертность' : 'Навыки'), mode, count, options, listKey: null, pool, held: [] })
          else if (CATALOG_TRAITS.includes(trait) && pool.every((p) => p.startsWith(`${trait}:`)))
            plan.traits.push({ advId, title: title || 'Выбор', mode, count, options: [], listKey: traitListKey(trait), pool, held: heldTraits(source, trait, mode) })
          else plan.manual.push({ key: `trait:${advId}`, title: title || 'Выбор', detail: `выбери ${count}${poolLabel(pool)}` })
        }
      } else if (owner !== 'feature' || type !== 'AbilityScoreImprovement') {
        plan.manual.push({ key: `adv:${advId}`, title: title || ADVANCEMENT_RU[type] || type, detail: 'выбор в Foundry' })
      }
    }
  }
  // Classes that pick spells through ItemChoice get them in `choices`; the scale only counts them
  if (picksSpells) plan.newSpells = 0
  // The wizard writes two wizard spells into the spellbook every level (PHB); the class data does not say so
  if (identifier === 'wizard' && plan.maxSpellLevel > 0) {
    plan.newSpells = 2
    plan.newSpellsMinLevel = 1
  }
  return plan
}

function poolLabel(pool: string[]): string {
  const label = TRAIT_POOL_RU.find(([re]) => pool.some((p) => re.test(p)))?.[1]
  return label ? ` (${label})` : ''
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
/** Traits whose choices come from the class catalog (labels in the world's language). */
const CATALOG_TRAITS = ['weapon', 'armor', 'tool', 'languages']

/** Ids the character already has for a trait: the last part of a key like "weapon:mar:longsword". */
function heldTraits(source: JsonObject, trait: string, mode: TraitOption['mode']): string[] {
  const traits = get(source, 'system', 'traits')
  const values = (v: unknown) => arr(v).filter((x): x is string => typeof x === 'string')
  if (trait === 'weapon') return mode === 'mastery' ? values(get(traits, 'weaponProf', 'mastery', 'value')) : values(get(traits, 'weaponProf', 'value'))
  if (trait === 'armor') return values(get(traits, 'armorProf', 'value'))
  if (trait === 'languages') return values(get(traits, 'languages', 'value'))
  if (trait === 'tool') {
    const tools = get(source, 'system', 'tools')
    return isObject(tools) ? Object.keys(tools).filter((k) => (num(get(tools, k, 'value')) ?? 0) >= 1) : []
  }
  return []
}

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
    choices: plan.choices.map((c) => ({ advId: c.advId, title: c.title, chosen: [], replace: null })),
    manual: plan.manual.map((m) => ({ key: m.key, title: m.title, text: '' })),
    spells: [],
    granted: [],
    missing: [],
    notes: '',
  }
}

/** HP the new level adds (with the CON modifier and per-level bonuses like Tough), at least 1. */
export function hpGain(plan: Pick<LevelUpPlan, 'hpAverage' | 'conMod' | 'hpPerLevel'>, hp: LevelUpForm['hp']): number {
  return Math.max(1, (hp.mode === 'avg' ? plan.hpAverage : hp.roll) + plan.conMod) + plan.hpPerLevel
}

/** What still needs fixing before sending, in Russian. */
/**
 * What is missing before the form can go to the GM. `available`: how many options the screen could
 * offer for catalog traits and option lists, by advId (none offered: nothing to require).
 */
export function levelUpProblems(plan: LevelUpPlan, f: LevelUpForm, available: ReadonlyMap<string, number> = new Map()): string[] {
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
    const need = Math.min(t.count, t.listKey ? (available.get(t.advId) ?? 0) : t.options.length)
    if (chosen.length !== need) out.push(`${t.title}: выбери ${need}.`)
    else if (!t.listKey && chosen.some((c) => !t.options.includes(c))) out.push(`${t.title}: недопустимый выбор.`)
  }
  for (const c of plan.choices) {
    const picked = f.choices.find((x) => x.advId === c.advId)
    const chosen = picked?.chosen ?? []
    const need = c.listKey ? Math.min(c.count, available.get(c.advId) ?? 0) : c.count
    if (need > 0 && chosen.length !== need) out.push(`${c.title}: выбери ${need}.`)
    if (picked?.replace && !picked.replace.with) out.push(`${c.title}: выбери, на что заменить «${picked.replace.name}».`)
  }
  if (f.spells.length > plan.newSpells) out.push(`Заклинаний можно выбрать не больше ${plan.newSpells}.`)
  if (f.manual.some((m) => m.text.length > 300)) out.push('Пожелание к выбору слишком длинное.')
  if (f.notes.length > 2000) out.push('Пожелания слишком длинные.')
  return out
}

/** Short Russian lines for the GM screen and the sheet. */
export function levelUpSummary(f: LevelUpForm, plan?: Pick<LevelUpPlan, 'hpAverage' | 'conMod' | 'hpPerLevel'>): string[] {
  const out = [`${f.className}: ${f.fromLevel} → ${f.toLevel} уровень`]
  const hp = f.hp.mode === 'avg' ? 'среднее' : `бросок ${f.hp.roll}`
  out.push(plan === undefined ? `Хиты: ${hp}` : `Хиты: ${hp}, всего +${hpGain(plan, f.hp)} (с ТЕЛ${plan.hpPerLevel ? ' и чертами' : ''})`)
  const asi = f.asi
  if (asi?.kind === 'asi') {
    const parts = ABILITIES.filter((k) => asi.increases[k]).map((k) => `${ABILITY_LABEL[k]} +${asi.increases[k]}`)
    out.push(`Характеристики: ${parts.join(', ')}`)
  } else if (asi?.kind === 'feat') out.push(`Черта: ${asi.name}`)
  if (f.subclass) out.push(`Подкласс: ${f.subclass.name}`)
  for (const t of f.traits) if (t.chosen.length) out.push(`${t.title}: ${t.chosen.map((k) => t.labels?.[k] ?? traitLabel(k)).join(', ')}`)
  for (const c of f.choices) {
    if (c.chosen.length) out.push(`${c.title}: ${c.chosen.map((x) => x.name).join(', ')}`)
    if (c.replace?.with) out.push(`${c.title}: заменить «${c.replace.name}» на «${c.replace.with.name}»`)
  }
  for (const m of f.manual) out.push(`${m.title}: ${m.text.trim() || 'выбрать в Foundry'}`)
  if (f.spells.length) out.push(`Заклинания: ${f.spells.map((s) => s.name).join(', ')}`)
  if (f.granted.length) out.push(`Новые умения: ${f.granted.join(', ')}`)
  if (f.missing.length) out.push(`Добавить вручную (нет в компендиумах): ${f.missing.join(', ')}`)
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
    choices: Array.isArray(o.choices) ? o.choices : [],
    manual: Array.isArray(o.manual) ? o.manual : [],
    spells: Array.isArray(o.spells) ? o.spells : [],
    granted: Array.isArray(o.granted) ? o.granted.filter((m): m is string => typeof m === 'string') : [],
    missing: Array.isArray(o.missing) ? o.missing.filter((m): m is string => typeof m === 'string') : [],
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
