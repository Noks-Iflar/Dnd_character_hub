// Homebrew items made by players: the form they fill in, and the Foundry item data built from it.
// Field names follow dnd5e 6.1 as seen in fixtures/ (party snapshots, fixtures/items/shield-of-the-knight.json).
import { ABILITY_LABEL, type AbilityKey } from './snapshot/sheet'
import { buildEffect, buildRiderEffect, EFFECTS, effectLine, effectProblems, isRider, riderLine, type HomebrewEffect, type HomebrewRider } from './homebrew-effects'

export type Rarity = '' | 'common' | 'uncommon' | 'rare' | 'veryRare' | 'legendary' | 'artifact'
export type Recovery = 'dawn' | 'lr' | 'sr'
export type DamageType =
  | 'acid' | 'bludgeoning' | 'cold' | 'fire' | 'force' | 'lightning' | 'necrotic'
  | 'piercing' | 'poison' | 'psychic' | 'radiant' | 'slashing' | 'thunder'

/** A brand-new item without a library base. */
export type ScratchKind = 'trinket' | 'potion' | 'consumable'

export type HomebrewAttack = {
  name: string
  melee: boolean
  /** feet */
  range: number
  dice: number
  die: 4 | 6 | 8 | 10 | 12
  bonus: number
  /** adds the attacker's ability modifier to the damage (@mod) */
  addMod: boolean
  damageType: DamageType
  /** a condition put on the target on a hit */
  rider?: HomebrewRider | null
  /** what else happens (pushed 10 ft...): shown in the chat when used */
  note?: string
}

/** A spell cast from the item (a library spell), like the Hat of Disguise. */
export type HomebrewSpell = { uuid: string; name: string; level: number; /** charges per cast; 0 = free */ cost: number }

/** Healing, like a Potion of Healing. */
export type HomebrewHeal = { name: string; dice: number; die: 4 | 6 | 8 | 10 | 12; bonus: number; cost: number }

/** Damage with a saving throw, like Alchemist's Fire. */
export type HomebrewSave = {
  name: string
  ability: AbilityKey
  dc: number
  dice: number
  die: 4 | 6 | 8 | 10 | 12
  damageType: DamageType
  /** half damage on a successful save (otherwise none) */
  half: boolean
  /** feet; 0 = self (an aura or a breath) */
  range: number
  cost: number
  /** a condition put on the target when it fails the save */
  rider?: HomebrewRider | null
  note?: string
}

/** What the player fills in. Stored in changes.homebrew as is (version 1). */
export type HomebrewForm = {
  v: 1
  name: string
  description: string
  /** library uuid to start from (a shield, a sword...), or null for a new item */
  baseUuid: string | null
  baseName: string | null
  /** for a base item: its Foundry type and subtype (to know whether AC bonus applies) */
  baseType: string | null
  baseSubtype: string | null
  scratchKind: ScratchKind
  rarity: Rarity
  attunement: boolean
  weight: number | null
  priceGp: number | null
  /** extra AC for armor and shields (armor.magicalBonus) */
  acBonus: number | null
  charges: number | null
  recovery: Recovery
  attack: HomebrewAttack | null
  /** extra attack and damage for weapons (system.magicalBonus) */
  weaponBonus: number | null
  /** passive properties, see homebrew-effects.ts */
  effects: HomebrewEffect[]
  spells: HomebrewSpell[]
  heal: HomebrewHeal | null
  save: HomebrewSave | null
}

export const NEW_HEAL: HomebrewHeal = { name: 'Выпить', dice: 2, die: 4, bonus: 2, cost: 1 }
export const NEW_SAVE: HomebrewSave = { name: '', ability: 'dex', dc: 13, dice: 2, die: 6, damageType: 'fire', half: true, range: 30, cost: 1 }

export const RARITY_RU: Record<Exclude<Rarity, ''>, string> = {
  common: 'обычный',
  uncommon: 'необычный',
  rare: 'редкий',
  veryRare: 'очень редкий',
  legendary: 'легендарный',
  artifact: 'артефакт',
}

export const RECOVERY_RU: Record<Recovery, string> = { dawn: 'на рассвете', lr: 'после долгого отдыха', sr: 'после короткого отдыха' }

export const DAMAGE_RU: Record<DamageType, string> = {
  acid: 'кислотой', bludgeoning: 'дробящий', cold: 'холодом', fire: 'огнём', force: 'силовым полем',
  lightning: 'электричеством', necrotic: 'некротический', piercing: 'колющий', poison: 'ядом',
  psychic: 'психический', radiant: 'излучением', slashing: 'рубящий', thunder: 'звуком',
}

export const SCRATCH_RU: Record<ScratchKind, string> = { trinket: 'Чудесный предмет', potion: 'Зелье', consumable: 'Расходуемый предмет' }

export const emptyForm = (): HomebrewForm => ({
  v: 1,
  name: '',
  description: '',
  baseUuid: null,
  baseName: null,
  baseType: null,
  baseSubtype: null,
  scratchKind: 'trinket',
  rarity: 'uncommon',
  attunement: false,
  weight: null,
  priceGp: null,
  acBonus: null,
  charges: null,
  recovery: 'dawn',
  attack: null,
  weaponBonus: null,
  effects: [],
  spells: [],
  heal: null,
  save: null,
})

/** Armor and shields can carry an AC bonus. */
export const takesAcBonus = (f: Pick<HomebrewForm, 'baseType' | 'baseSubtype'>): boolean =>
  f.baseType === 'equipment' && ['light', 'medium', 'heavy', 'shield'].includes(f.baseSubtype ?? '')

export const takesWeaponBonus = (f: Pick<HomebrewForm, 'baseType'>): boolean => f.baseType === 'weapon'

/** A potion or another consumable: used up when its last use is spent. */
export const isConsumable = (f: Pick<HomebrewForm, 'baseUuid' | 'baseType' | 'scratchKind'>): boolean =>
  f.baseUuid ? f.baseType === 'consumable' : f.scratchKind !== 'trinket'

/** Whether actions can spend uses of the item: it has charges, or it is a one-use consumable. */
export const hasUses = (f: Pick<HomebrewForm, 'charges' | 'baseUuid' | 'baseType' | 'scratchKind'>): boolean => f.charges !== null || isConsumable(f)

const badDice = (n: number) => !Number.isInteger(n) || n < 1 || n > 10
const badCost = (n: number) => !Number.isInteger(n) || n < 0 || n > 20

/** What is wrong with the form, in Russian; empty when it can be sent. */
export function formProblems(f: HomebrewForm): string[] {
  const out: string[] = []
  if (!f.name.trim()) out.push('Нужно название.')
  if (f.name.length > 120) out.push('Название длиннее 120 знаков.')
  if (f.description.length > 5000) out.push('Описание длиннее 5000 знаков.')
  if (f.charges !== null && (!Number.isInteger(f.charges) || f.charges < 1 || f.charges > 20)) out.push('Заряды — от 1 до 20.')
  if (f.acBonus !== null && (!Number.isInteger(f.acBonus) || f.acBonus < 1 || f.acBonus > 3)) out.push('Бонус к КД — от +1 до +3.')
  if (f.attack) {
    if (!f.attack.name.trim()) out.push('У атаки нужно название.')
    if (!Number.isInteger(f.attack.dice) || f.attack.dice < 1 || f.attack.dice > 10) out.push('Костей урона — от 1 до 10.')
    if (!Number.isInteger(f.attack.bonus) || Math.abs(f.attack.bonus) > 10) out.push('Бонус урона — от −10 до +10.')
    if (!Number.isInteger(f.attack.range) || f.attack.range < 5 || f.attack.range > 600) out.push('Дальность атаки — от 5 до 600 фт.')
  }
  for (const note of [f.attack?.note, f.save?.note]) if (note && note.length > 300) out.push('Пояснение к действию длиннее 300 знаков.')
  if (f.weaponBonus !== null && (!Number.isInteger(f.weaponBonus) || f.weaponBonus < 1 || f.weaponBonus > 3)) out.push('Бонус оружия — от +1 до +3.')
  out.push(...effectProblems(f.effects))
  if (f.spells.length > 8) out.push('Заклинаний больше 8.')
  for (const s of f.spells) {
    if (!Number.isInteger(s.level) || s.level < 0 || s.level > 9) out.push(`${s.name}: круг от 0 до 9.`)
    if (badCost(s.cost)) out.push(`${s.name}: зарядов за применение — от 0 до 20.`)
  }
  if (f.heal) {
    if (badDice(f.heal.dice)) out.push('Лечение: костей от 1 до 10.')
    if (!Number.isInteger(f.heal.bonus) || f.heal.bonus < 0 || f.heal.bonus > 50) out.push('Лечение: прибавка от 0 до 50.')
    if (badCost(f.heal.cost)) out.push('Лечение: зарядов от 0 до 20.')
  }
  if (f.save) {
    if (!f.save.name.trim()) out.push('У урона со спасброском нужно название.')
    if (badDice(f.save.dice)) out.push('Урон со спасброском: костей от 1 до 10.')
    if (!Number.isInteger(f.save.dc) || f.save.dc < 8 || f.save.dc > 25) out.push('СЛ спасброска — от 8 до 25.')
    if (!Number.isInteger(f.save.range) || f.save.range < 0 || f.save.range > 600) out.push('Дальность — от 0 до 600 фт.')
    if (badCost(f.save.cost)) out.push('Урон со спасброском: зарядов от 0 до 20.')
  }
  return out
}

/** Short lines for the GM and the sheet: what this item does. */
export function formSummary(f: HomebrewForm): string[] {
  const out: string[] = []
  out.push(f.baseName ? `Основа: ${f.baseName}` : SCRATCH_RU[f.scratchKind])
  out.push([f.rarity ? RARITY_RU[f.rarity] : null, f.attunement ? 'требует настройки' : null].filter(Boolean).join(', ') || 'без редкости')
  if (f.acBonus) out.push(`+${f.acBonus} к КД`)
  if (f.weaponBonus) out.push(`+${f.weaponBonus} к атаке и урону`)
  out.push(...f.effects.map(effectLine))
  if (f.charges) out.push(`Зарядов: ${f.charges}, восстанавливаются ${RECOVERY_RU[f.recovery]}`)
  if (f.attack) out.push(`${f.attack.name}: ${damageFormula(f.attack).replace('@mod', 'мод.')}, урон ${DAMAGE_RU[f.attack.damageType]}, ${f.attack.melee ? 'рукопашная' : 'дальнобойная'}, ${f.attack.range} фт${f.attack.rider ? `, ${riderLine(f.attack.rider)}` : ''}${f.attack.note?.trim() ? `; ${f.attack.note.trim()}` : ''}`)
  const costText = (cost: number) => (cost && hasUses(f) ? `, ${cost === 1 ? '1 заряд' : `зарядов: ${cost}`}` : '')
  for (const s of f.spells) out.push(`Заклинание «${s.name}»${s.level ? ` (${s.level} круг)` : ''}${costText(s.cost)}`)
  if (f.heal) out.push(`${f.heal.name.trim() || 'Лечение'}: ${f.heal.dice}d${f.heal.die}${f.heal.bonus ? ` + ${f.heal.bonus}` : ''} хитов${costText(f.heal.cost)}`)
  if (f.save) {
    const s = f.save
    out.push(
      `${s.name}: спасбросок ${ABILITY_LABEL[s.ability]} СЛ ${s.dc}, ${s.dice}d${s.die} урон ${DAMAGE_RU[s.damageType]}, ${s.half ? 'половина при успехе' : 'ничего при успехе'}, ${s.range ? `${s.range} фт` : 'на себя'}${s.rider ? `, при провале ${riderLine(s.rider)}` : ''}${s.note?.trim() ? `; ${s.note.trim()}` : ''}${costText(s.cost)}`,
    )
  }
  return out
}

export function damageFormula(a: Pick<HomebrewAttack, 'dice' | 'die' | 'bonus' | 'addMod'>): string {
  return [`${a.dice}d${a.die}`, a.bonus ? String(Math.abs(a.bonus)) : null, a.addMod ? '@mod' : null]
    .filter(Boolean)
    .join(' + ')
    .replace(/\+ (\d+)/, (m, n: string) => (a.bonus < 0 ? `- ${n}` : m))
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Plain text with blank lines between paragraphs -> Foundry description HTML. */
export function descriptionHtml(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/** 16 characters, like Foundry ids. */
export function randomId(random: () => number = Math.random): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from({ length: 16 }, () => abc[Math.floor(random() * abc.length)]).join('')
}

type Json = Record<string, unknown>

/** The item's attack, shaped like the «Forceful Bash» activity of the knight's shield. */
export function attackActivity(a: HomebrewAttack, id: string, riderId: string | null = null): Json {
  return {
    _id: id,
    type: 'attack',
    name: a.name.trim(),
    sort: 0,
    activation: { type: 'action', value: null, override: false, condition: '' },
    consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] },
    description: { chatFlavor: a.note?.trim() ?? '' },
    duration: { units: 'inst', concentration: false, override: false, expiry: null },
    // like the knight's shield: the condition effect is offered on a hit
    effects: riderId ? [{ _id: riderId, level: { min: null, max: null }, uuid: null }] : [],
    range: { override: true, units: 'ft', special: '', value: String(a.range) },
    target: {
      template: { contiguous: false, units: 'ft', type: '', stationary: false },
      affects: { choice: false, count: '', type: '', special: '' },
      override: false,
      prompt: true,
    },
    uses: { recovery: [], max: '', spent: 0 },
    attack: {
      critical: { threshold: null },
      flat: false,
      type: { value: a.melee ? 'melee' : 'ranged', classification: 'weapon' },
      ability: '',
      bonus: '',
    },
    damage: {
      critical: { bonus: '' },
      includeBase: false,
      parts: [
        {
          custom: { enabled: false, formula: '' },
          number: a.dice,
          denomination: a.die,
          bonus: [a.bonus ? String(a.bonus) : null, a.addMod ? '@mod' : null].filter(Boolean).join(' + '),
          modifiers: [],
          types: [a.damageType],
          scaling: { number: 1 },
        },
      ],
    },
  }
}

const NO_TARGET = { template: { contiguous: false, units: 'ft', type: '', stationary: false }, affects: { choice: false, count: '', type: '', special: '' }, override: false, prompt: true }

/** Fields every activity has, as in the real Potion of Healing / Alchemist's Fire / Hat of Disguise. */
function activityBase(type: string, id: string, name: string, cost: number, activation: string): Json {
  return {
    _id: id,
    type,
    name,
    sort: 0,
    activation: { type: activation, value: null, override: false, condition: '' },
    consumption: { scaling: { allowed: false }, spellSlot: true, targets: cost > 0 ? [{ type: 'itemUses', value: String(cost), target: '', scaling: {} }] : [] },
    description: { chatFlavor: '' },
    duration: { units: 'inst', concentration: false, override: false, expiry: null },
    effects: [],
    target: NO_TARGET,
    uses: { recovery: [], max: '', spent: 0 },
  }
}

const damagePart = (dice: number, die: number, bonus: string, types: string[]): Json => ({
  custom: { enabled: false, formula: '' },
  number: dice,
  denomination: die,
  bonus,
  modifiers: [],
  types,
  scaling: { number: 1 },
})

/** Casting a library spell from the item; the spell shows in the spellbook (spellbook: true). */
export function castActivity(s: HomebrewSpell, id: string, cost: number): Json {
  return {
    ...activityBase('cast', id, '', cost, 'action'),
    range: { override: false, units: 'self' },
    spell: { challenge: { override: false }, level: s.level, properties: ['vocal', 'somatic', 'material'], spellbook: true, uuid: s.uuid, ability: '' },
  }
}

export function healActivity(h: HomebrewHeal, id: string, cost: number, activation: string): Json {
  return {
    ...activityBase('heal', id, h.name.trim(), cost, activation),
    range: { override: false, units: 'touch', special: '' },
    target: { ...NO_TARGET, affects: { choice: false, count: '1', type: 'creature', special: '' } },
    healing: { ...damagePart(h.dice, h.die, h.bonus ? String(h.bonus) : '', ['healing']), custom: { enabled: false } },
  }
}

export function saveActivity(v: HomebrewSave, id: string, cost: number, riderId: string | null = null): Json {
  return {
    ...activityBase('save', id, v.name.trim(), cost, 'action'),
    description: { chatFlavor: v.note?.trim() ?? '' },
    // like Alchemist's Fire: the condition goes on a target that fails the save
    effects: riderId ? [{ _id: riderId, level: {}, onSave: false, uuid: null }] : [],
    range: v.range ? { override: true, units: 'ft', special: '', value: String(v.range) } : { override: true, units: 'self', special: '' },
    damage: { parts: [damagePart(v.dice, v.die, '', [v.damageType])], onSave: v.half ? 'half' : 'none', critical: { allow: false } },
    save: { ability: [v.ability], dc: { calculation: '', formula: String(v.dc) }, visible: true },
  }
}

/**
 * What the Foundry macro gets. With a base, `data` holds only what changes (merged over the
 * compendium item); without one, `data` is a whole new item. `addProperties` is joined with
 * the base's own properties instead of replacing them; `data.effects` is added to the base's effects.
 */
export type HomebrewFileItem = { base: string | null; data: Json; addProperties: string[] }

export function buildFoundryItem(f: HomebrewForm, newId: () => string = () => randomId()): HomebrewFileItem {
  const system: Json = {}
  const magic = f.rarity !== ''
  const name = f.name.trim()
  const uses = hasUses(f)
  const cost = (n: number) => (uses ? n : 0)
  system.rarities = f.rarity ? [f.rarity] : []
  system.attunement = f.attunement ? 'required' : ''
  if (f.description.trim()) system.description = { value: descriptionHtml(f.description) }
  if (f.charges) system.uses = { max: String(f.charges), spent: 0, recovery: [{ period: f.recovery, type: 'recoverAll' }] }
  else if (uses && !f.baseUuid) system.uses = { max: '1', spent: 0, recovery: [], autoDestroy: true }
  if (f.acBonus && takesAcBonus(f)) system.armor = { magicalBonus: String(f.acBonus) }
  if (f.weaponBonus && takesWeaponBonus(f)) system.magicalBonus = f.weaponBonus

  const effects: Json[] = []
  const rider = (r: HomebrewRider | null | undefined): string | null => {
    if (!isRider(r)) return null
    const id = newId()
    effects.push(buildRiderEffect(r, magic, id))
    return id
  }
  const activities: Json = {}
  const put = (make: (id: string) => Json) => {
    const id = newId()
    activities[id] = make(id)
  }
  if (f.attack) put((id) => attackActivity(f.attack!, id, rider(f.attack!.rider)))
  for (const s of f.spells) put((id) => castActivity(s, id, cost(s.cost)))
  if (f.heal) put((id) => healActivity(f.heal!, id, cost(f.heal!.cost), f.scratchKind === 'potion' && !f.baseUuid ? 'bonus' : 'action'))
  if (f.save) put((id) => saveActivity(f.save!, id, cost(f.save!.cost), rider(f.save!.rider)))
  if (Object.keys(activities).length) system.activities = activities

  const flags = { dndhub: { homebrew: true } }
  if (f.effects.length) effects.unshift(buildEffect(name, f.effects, magic, newId))

  if (f.baseUuid) {
    const data: Json = { name, system, flags }
    if (effects.length) data.effects = effects
    return { base: f.baseUuid, data, addProperties: magic ? ['mgc'] : [] }
  }

  // A new item: the fields a fresh dnd5e item needs, the rest Foundry fills in
  const [type, subtype] = f.scratchKind === 'trinket' ? ['equipment', 'trinket'] : f.scratchKind === 'potion' ? ['consumable', 'potion'] : ['consumable', 'trinket']
  system.type = { value: subtype, baseItem: '' }
  system.quantity = 1
  system.weight = { value: f.weight ?? 0, units: 'lb' }
  system.price = { value: f.priceGp ?? 0, denomination: 'gp' }
  system.properties = magic ? ['mgc'] : []
  if (!system.description) system.description = { value: '' }
  if (!system.activities) system.activities = {}
  return { base: null, data: { name, type, img: 'icons/svg/item-bag.svg', system, flags, effects }, addProperties: [] }
}

/** Reads a stored form back; null when it is not one. */
export function parseForm(v: unknown): HomebrewForm | null {
  if (typeof v !== 'object' || v === null) return null
  const o = v as Partial<HomebrewForm>
  if (o.v !== 1 || typeof o.name !== 'string') return null
  const list = <T,>(v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] =>
    Array.isArray(v) ? (v.filter((x) => typeof x === 'object' && x !== null && ok(x as Record<string, unknown>)) as T[]) : []
  return {
    ...emptyForm(),
    ...o,
    effects: list<HomebrewEffect>(o.effects, (x) => typeof x.kind === 'string' && x.kind in EFFECTS),
    spells: list<HomebrewSpell>(o.spells, (x) => typeof x.uuid === 'string' && typeof x.name === 'string'),
  } as HomebrewForm
}
