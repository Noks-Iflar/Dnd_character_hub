// Passive properties of a homebrew item, built as a dnd5e Active Effect that the item
// transfers to its owner (Foundry applies it while the item is equipped, and attuned if needed).
// Every change key here was seen in real dnd5e 6.1 data in fixtures/ (party snapshots, library).
import { ABILITIES, ABILITY_LABEL, SKILL_LABEL, type AbilityKey } from './snapshot/sheet'

export type EffectKind =
  | 'ac'
  | 'saves'
  | 'spellAttack'
  | 'spellDc'
  | 'weaponDamage'
  | 'initiative'
  | 'hpPerLevel'
  | 'abilitySet'
  | 'abilityAdd'
  | 'saveAdv'
  | 'checkAdv'
  | 'skillAdv'
  | 'skillBonus'
  | 'speed'
  | 'speedAdd'
  | 'sense'
  | 'resist'
  | 'immune'
  | 'conditionImmune'

/** One property: `target` is an ability, skill, speed, sense, damage type or condition, depending on the kind. */
export type HomebrewEffect = { kind: EffectKind; target: string; value: number }

type TargetSet = 'none' | 'ability' | 'skill' | 'speed' | 'sense' | 'damage' | 'condition'
type ChangeSpec = { key: string; type: 'add' | 'upgrade'; value: string }

export const SPEED_RU: Record<string, string> = { walk: 'ходьба', fly: 'полёт', swim: 'плавание', climb: 'лазание', burrow: 'копание' }
export const SENSE_RU: Record<string, string> = { darkvision: 'тёмное зрение', blindsight: 'слепое зрение', tremorsense: 'чувство вибрации', truesight: 'истинное зрение' }
export const DAMAGE_NOUN_RU: Record<string, string> = {
  acid: 'кислота', bludgeoning: 'дробящий', cold: 'холод', fire: 'огонь', force: 'силовое поле', lightning: 'электричество',
  necrotic: 'некротическая энергия', piercing: 'колющий', poison: 'яд', psychic: 'психическая энергия', radiant: 'излучение',
  slashing: 'рубящий', thunder: 'звук',
}
export const CONDITION_RU: Record<string, string> = {
  blinded: 'ослеплённость', charmed: 'очарованность', deafened: 'оглохлость', exhaustion: 'истощение', frightened: 'испуг',
  grappled: 'схваченность', incapacitated: 'недееспособность', invisible: 'невидимость', paralyzed: 'паралич',
  petrified: 'окаменение', poisoned: 'отравленность', prone: 'сбитость с ног', restrained: 'опутанность',
  stunned: 'ошеломлённость', unconscious: 'бессознательность',
}
const ABILITY_RU = ABILITY_LABEL as Record<string, string>

export const TARGETS: Record<Exclude<TargetSet, 'none'>, Record<string, string>> = {
  ability: Object.fromEntries(ABILITIES.map((a) => [a, ABILITY_LABEL[a]])),
  skill: SKILL_LABEL,
  speed: SPEED_RU,
  sense: SENSE_RU,
  damage: DAMAGE_NOUN_RU,
  condition: CONDITION_RU,
}

const plus = (n: number) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`)

type Def = {
  label: string
  targets: TargetSet
  /** null: no number (advantage, resistance) */
  value: { min: number; max: number; step: number; initial: number; unit?: string } | null
  changes: (target: string, value: number) => ChangeSpec[]
  line: (target: string, value: number) => string
}

const bonus = { min: -5, max: 5, step: 1, initial: 1 }
const add = (key: string, value: number | string): ChangeSpec => ({ key, type: 'add', value: String(value) })
const up = (key: string, value: number): ChangeSpec => ({ key, type: 'upgrade', value: String(value) })

export const EFFECTS: Record<EffectKind, Def> = {
  ac: { label: 'Бонус к КД', targets: 'none', value: bonus, changes: (_, v) => [add('system.attributes.ac.bonus', v)], line: (_, v) => `${plus(v)} к КД` },
  saves: { label: 'Бонус ко всем спасброскам', targets: 'none', value: bonus, changes: (_, v) => [add('system.bonuses.abilities.save', v)], line: (_, v) => `${plus(v)} ко всем спасброскам` },
  spellAttack: {
    label: 'Бонус к атаке заклинаниями',
    targets: 'none',
    value: bonus,
    changes: (_, v) => [add('system.bonuses.msak.attack', v), add('system.bonuses.rsak.attack', v)],
    line: (_, v) => `${plus(v)} к атаке заклинаниями`,
  },
  spellDc: { label: 'Бонус к СЛ заклинаний', targets: 'none', value: bonus, changes: (_, v) => [add('system.bonuses.spell.dc', v)], line: (_, v) => `${plus(v)} к СЛ заклинаний` },
  weaponDamage: {
    label: 'Бонус к урону оружием',
    targets: 'none',
    value: bonus,
    changes: (_, v) => [add('system.bonuses.mwak.damage', v), add('system.bonuses.rwak.damage', v)],
    line: (_, v) => `${plus(v)} к урону оружием`,
  },
  initiative: { label: 'Бонус к инициативе', targets: 'none', value: bonus, changes: (_, v) => [add('system.attributes.init.roll.bonus', v)], line: (_, v) => `${plus(v)} к инициативе` },
  hpPerLevel: {
    label: 'Хиты за каждый уровень',
    targets: 'none',
    value: { min: 1, max: 5, step: 1, initial: 1 },
    changes: (_, v) => [add('system.attributes.hp.bonuses.level', v)],
    line: (_, v) => `${plus(v)} хит за каждый уровень`,
  },
  abilitySet: {
    label: 'Характеристика становится равна',
    targets: 'ability',
    value: { min: 10, max: 30, step: 1, initial: 19 },
    changes: (t, v) => [up(`system.abilities.${t}.value`, v)],
    line: (t, v) => `${ABILITY_RU[t] ?? t} становится ${v} (если была ниже)`,
  },
  abilityAdd: {
    label: 'Бонус к характеристике',
    targets: 'ability',
    value: { min: -4, max: 4, step: 1, initial: 2 },
    changes: (t, v) => [add(`system.abilities.${t}.value`, v)],
    line: (t, v) => `${ABILITY_RU[t] ?? t} ${plus(v)}`,
  },
  saveAdv: { label: 'Преимущество на спасбросок', targets: 'ability', value: null, changes: (t) => [add(`system.abilities.${t}.save.roll.mode`, 1)], line: (t) => `преимущество на спасброски ${ABILITY_RU[t] ?? t}` },
  checkAdv: { label: 'Преимущество на проверки характеристики', targets: 'ability', value: null, changes: (t) => [add(`system.abilities.${t}.check.roll.mode`, 1)], line: (t) => `преимущество на проверки ${ABILITY_RU[t] ?? t}` },
  skillAdv: { label: 'Преимущество на навык', targets: 'skill', value: null, changes: (t) => [add(`system.skills.${t}.roll.mode`, 1)], line: (t) => `преимущество: ${SKILL_LABEL[t] ?? t}` },
  skillBonus: { label: 'Бонус к навыку', targets: 'skill', value: { min: -10, max: 10, step: 1, initial: 2 }, changes: (t, v) => [add(`system.skills.${t}.bonuses.check`, v)], line: (t, v) => `${SKILL_LABEL[t] ?? t} ${plus(v)}` },
  speed: {
    label: 'Скорость (не меньше)',
    targets: 'speed',
    value: { min: 5, max: 120, step: 5, initial: 30, unit: 'фт' },
    changes: (t, v) => [up(`system.attributes.movement.speeds.${t}`, v)],
    line: (t, v) => `скорость (${SPEED_RU[t] ?? t}) ${v} фт`,
  },
  speedAdd: {
    label: 'Прибавка к скорости',
    targets: 'speed',
    value: { min: 5, max: 60, step: 5, initial: 10, unit: 'фт' },
    changes: (t, v) => [add(`system.attributes.movement.speeds.${t}`, v)],
    line: (t, v) => `скорость (${SPEED_RU[t] ?? t}) +${v} фт`,
  },
  sense: {
    label: 'Чувство',
    targets: 'sense',
    value: { min: 5, max: 300, step: 5, initial: 60, unit: 'фт' },
    changes: (t, v) => [up(`system.attributes.senses.ranges.${t}`, v)],
    line: (t, v) => `${SENSE_RU[t] ?? t} ${v} фт`,
  },
  resist: { label: 'Сопротивление урону', targets: 'damage', value: null, changes: (t) => [add('system.traits.dr.value', t)], line: (t) => `сопротивление: ${DAMAGE_NOUN_RU[t] ?? t}` },
  immune: { label: 'Иммунитет к урону', targets: 'damage', value: null, changes: (t) => [add('system.traits.di.value', t)], line: (t) => `иммунитет: ${DAMAGE_NOUN_RU[t] ?? t}` },
  conditionImmune: { label: 'Иммунитет к состоянию', targets: 'condition', value: null, changes: (t) => [add('system.traits.ci.value', t)], line: (t) => `иммунитет к состоянию: ${CONDITION_RU[t] ?? t}` },
}

export const EFFECT_KINDS = Object.keys(EFFECTS) as EffectKind[]

/** A new row of this kind with sensible defaults. */
export function newEffect(kind: EffectKind): HomebrewEffect {
  const def = EFFECTS[kind]
  const target = def.targets === 'none' ? '' : Object.keys(TARGETS[def.targets])[0]
  return { kind, target, value: def.value?.initial ?? 0 }
}

export const effectLine = (e: HomebrewEffect): string => EFFECTS[e.kind]?.line(e.target, e.value) ?? e.kind

export function effectProblems(list: readonly HomebrewEffect[]): string[] {
  const out: string[] = []
  if (list.length > 12) out.push('Свойств больше 12.')
  for (const e of list) {
    const def = EFFECTS[e.kind]
    if (!def) {
      out.push('Неизвестное свойство.')
      continue
    }
    if (def.targets !== 'none' && !(e.target in TARGETS[def.targets])) out.push(`${def.label}: выбери, к чему.`)
    const v = def.value
    if (v && (!Number.isInteger(e.value) || e.value < v.min || e.value > v.max || e.value === 0)) out.push(`${def.label}: число от ${v.min} до ${v.max}.`)
  }
  return out
}

type Json = Record<string, unknown>

/** One transferred Active Effect with all the item's properties, shaped like dnd5e 6.1 item effects. */
export function buildEffect(name: string, list: readonly HomebrewEffect[], magical: boolean, newId: () => string): Json {
  const changes = list.flatMap((e) =>
    EFFECTS[e.kind].changes(e.target, e.value).map((c) => ({ ...c, phase: 'initial', priority: null, _id: newId(), conditions: '{}', replacement: '' })),
  )
  return {
    _id: newId(),
    name,
    img: 'icons/svg/aura.svg',
    type: 'base',
    description: '',
    transfer: true,
    disabled: false,
    statuses: [],
    tint: '#ffffff',
    duration: { value: null, units: 'seconds', expiry: null, expired: false },
    flags: { dnd5e: { riders: {} }, dndhub: { homebrew: true } },
    system: { changes, rider: { statuses: [] }, conditions: '{}', magical },
  }
}

export const isAbility = (v: string): v is AbilityKey => (ABILITIES as readonly string[]).includes(v)

/** A condition an attack or a save puts on the target (like the knight's shield knocking prone). */
export type HomebrewRider = { status: string; /** null: until removed */ seconds: number | null }

/** Conditions as they read on the target. Keys are dnd5e status ids. */
export const RIDER_RU: Record<string, string> = {
  prone: 'сбита с ног',
  grappled: 'схвачена',
  restrained: 'опутана',
  frightened: 'испугана',
  poisoned: 'отравлена',
  blinded: 'ослеплена',
  deafened: 'оглохла',
  charmed: 'очарована',
  stunned: 'ошеломлена',
  paralyzed: 'парализована',
  incapacitated: 'недееспособна',
}

export const RIDER_DURATIONS: { seconds: number | null; label: string }[] = [
  { seconds: null, label: 'пока не снимут' },
  { seconds: 6, label: '1 раунд' },
  { seconds: 60, label: '1 минута' },
  { seconds: 600, label: '10 минут' },
  { seconds: 3600, label: '1 час' },
]

export const riderLine = (r: HomebrewRider): string => {
  const d = RIDER_DURATIONS.find((x) => x.seconds === r.seconds)
  return `цель ${RIDER_RU[r.status] ?? r.status}${r.seconds ? ` (${d?.label ?? `${r.seconds} с`})` : ''}`
}

export const isRider = (r: unknown): r is HomebrewRider =>
  typeof r === 'object' && r !== null && typeof (r as HomebrewRider).status === 'string' && (r as HomebrewRider).status in RIDER_RU

/** The condition effect kept on the item and applied to the target by an activity (transfer: false), as on real items. */
export function buildRiderEffect(r: HomebrewRider, magical: boolean, id: string): Json {
  const label = CONDITION_RU[r.status] ?? r.status
  return {
    _id: id,
    name: label.charAt(0).toUpperCase() + label.slice(1),
    img: 'icons/svg/aura.svg',
    type: 'base',
    description: '',
    transfer: false,
    disabled: false,
    statuses: [r.status],
    tint: '#ffffff',
    duration: { value: r.seconds, units: 'seconds', expiry: null, expired: false },
    flags: { dndhub: { homebrew: true } },
    system: { changes: [], rider: { statuses: [] }, conditions: '{}', magical },
  }
}
