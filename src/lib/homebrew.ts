// Homebrew items made by players: the form they fill in, and the Foundry item data built from it.
// Field names follow dnd5e 6.1 as seen in fixtures/ (party snapshots, fixtures/items/shield-of-the-knight.json).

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
}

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
})

/** Armor and shields can carry an AC bonus. */
export const takesAcBonus = (f: Pick<HomebrewForm, 'baseType' | 'baseSubtype'>): boolean =>
  f.baseType === 'equipment' && ['light', 'medium', 'heavy', 'shield'].includes(f.baseSubtype ?? '')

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
  return out
}

/** Short lines for the GM and the sheet: what this item does. */
export function formSummary(f: HomebrewForm): string[] {
  const out: string[] = []
  out.push(f.baseName ? `Основа: ${f.baseName}` : SCRATCH_RU[f.scratchKind])
  out.push([f.rarity ? RARITY_RU[f.rarity] : null, f.attunement ? 'требует настройки' : null].filter(Boolean).join(', ') || 'без редкости')
  if (f.acBonus) out.push(`+${f.acBonus} к КД`)
  if (f.charges) out.push(`Зарядов: ${f.charges}, восстанавливаются ${RECOVERY_RU[f.recovery]}`)
  if (f.attack) out.push(`${f.attack.name}: ${damageFormula(f.attack).replace('@mod', 'мод.')}, урон ${DAMAGE_RU[f.attack.damageType]}, ${f.attack.melee ? 'рукопашная' : 'дальнобойная'}, ${f.attack.range} фт`)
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
export function attackActivity(a: HomebrewAttack, id: string): Json {
  return {
    _id: id,
    type: 'attack',
    name: a.name.trim(),
    sort: 0,
    activation: { type: 'action', value: null, override: false, condition: '' },
    consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] },
    description: { chatFlavor: '' },
    duration: { units: 'inst', concentration: false, override: false, expiry: null },
    effects: [],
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

/**
 * What the Foundry macro gets. With a base, `data` holds only what changes (merged over the
 * compendium item); without one, `data` is a whole new item. `addProperties` is joined with
 * the base's own properties instead of replacing them.
 */
export type HomebrewFileItem = { base: string | null; data: Json; addProperties: string[] }

export function buildFoundryItem(f: HomebrewForm, newId: () => string = () => randomId()): HomebrewFileItem {
  const system: Json = {}
  const magic = f.rarity !== ''
  system.rarities = f.rarity ? [f.rarity] : []
  system.attunement = f.attunement ? 'required' : ''
  if (f.description.trim()) system.description = { value: descriptionHtml(f.description) }
  if (f.charges) system.uses = { max: String(f.charges), spent: 0, recovery: [{ period: f.recovery, type: 'recoverAll' }] }
  if (f.acBonus && takesAcBonus(f)) system.armor = { magicalBonus: String(f.acBonus) }
  if (f.attack) {
    const id = newId()
    system.activities = { [id]: attackActivity(f.attack, id) }
  }
  const flags = { dndhub: { homebrew: true } }

  if (f.baseUuid) {
    return { base: f.baseUuid, data: { name: f.name.trim(), system, flags }, addProperties: magic ? ['mgc'] : [] }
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
  return { base: null, data: { name: f.name.trim(), type, img: 'icons/svg/item-bag.svg', system, flags }, addProperties: [] }
}

/** Reads a stored form back; null when it is not one. */
export function parseForm(v: unknown): HomebrewForm | null {
  if (typeof v !== 'object' || v === null) return null
  const o = v as Partial<HomebrewForm>
  if (o.v !== 1 || typeof o.name !== 'string') return null
  return { ...emptyForm(), ...o } as HomebrewForm
}
