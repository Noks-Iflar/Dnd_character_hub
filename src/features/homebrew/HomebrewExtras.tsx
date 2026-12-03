import { BrushButton } from '../../components/BrushButton'
import { DAMAGE_RU, type DamageType, type HomebrewHeal, type HomebrewSave, type HomebrewSpell } from '../../lib/homebrew'
import { EFFECT_KINDS, EFFECTS, newEffect, RIDER_DURATIONS, RIDER_RU, TARGETS, type EffectKind, type HomebrewEffect, type HomebrewRider } from '../../lib/homebrew-effects'
import { ABILITIES, ABILITY_LABEL, type AbilityKey } from '../../lib/snapshot/sheet'
import { LibraryPicker } from '../library/LibraryPicker'

const num = (v: string, fallback: number): number => (v.trim() === '' ? fallback : Number(v))
const DICE = [4, 6, 8, 10, 12] as const
type Die = (typeof DICE)[number]

function DieSelect({ value, onChange }: { value: Die; onChange: (d: Die) => void }) {
  return (
    <label className="field">
      Кость
      <select className="select" value={value} onChange={(e) => onChange(Number(e.target.value) as Die)}>
        {DICE.map((d) => (
          <option key={d} value={d}>
            d{d}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Charges spent per use; shown only when the item has uses to spend. */
function CostField({ value, onChange, show }: { value: number; onChange: (n: number) => void; show: boolean }) {
  if (!show) return null
  return (
    <label className="field">
      Зарядов за раз
      <input type="number" min={0} max={20} value={value} onChange={(e) => onChange(num(e.target.value, 0))} />
    </label>
  )
}

/** Passive properties: each row is a kind, what it applies to and a number. */
export function EffectsEditor({ effects, onChange }: { effects: HomebrewEffect[]; onChange: (list: HomebrewEffect[]) => void }) {
  const update = (i: number, patch: Partial<HomebrewEffect>) => onChange(effects.map((e, j) => (j === i ? { ...e, ...patch } : e)))
  return (
    <>
      {effects.map((e, i) => {
        const def = EFFECTS[e.kind]
        const targets = def.targets === 'none' ? null : TARGETS[def.targets]
        return (
          <div key={i} className="card effect-row">
            <label className="field">
              Свойство
              <select className="select" value={e.kind} onChange={(ev) => update(i, newEffect(ev.target.value as EffectKind))}>
                {EFFECT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {EFFECTS[k].label}
                  </option>
                ))}
              </select>
            </label>
            <div className="filter-grid">
              {targets && (
                <label className="field">
                  К чему
                  <select className="select" value={e.target} onChange={(ev) => update(i, { target: ev.target.value })}>
                    {Object.entries(targets).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {def.value && (
                <label className="field">
                  {def.value.unit ? `Значение, ${def.value.unit}` : 'Значение'}
                  <input
                    type="number"
                    min={def.value.min}
                    max={def.value.max}
                    step={def.value.step}
                    value={e.value}
                    onChange={(ev) => update(i, { value: num(ev.target.value, 0) })}
                  />
                </label>
              )}
            </div>
            <BrushButton variant="link" onClick={() => onChange(effects.filter((_, j) => j !== i))}>
              Убрать
            </BrushButton>
          </div>
        )
      })}
      {effects.length < 12 && (
        <BrushButton variant="secondary" onClick={() => onChange([...effects, newEffect('ac')])}>
          Добавить свойство
        </BrushButton>
      )}
    </>
  )
}

/** Spells cast from the item, picked from the library. */
export function SpellsEditor({ spells, onChange, showCost }: { spells: HomebrewSpell[]; onChange: (list: HomebrewSpell[]) => void; showCost: boolean }) {
  const update = (i: number, patch: Partial<HomebrewSpell>) => onChange(spells.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  return (
    <>
      {spells.map((s, i) => (
        <div key={s.uuid} className="card effect-row">
          <strong>{s.name}</strong>
          <div className="filter-grid">
            <label className="field">
              Круг
              <input type="number" min={0} max={9} value={s.level} onChange={(e) => update(i, { level: num(e.target.value, 0) })} />
            </label>
            <CostField show={showCost} value={s.cost} onChange={(cost) => update(i, { cost })} />
          </div>
          <BrushButton variant="link" onClick={() => onChange(spells.filter((_, j) => j !== i))}>
            Убрать
          </BrushButton>
        </div>
      ))}
      {spells.length < 8 && (
        <LibraryPicker
          label="Добавить заклинание из библиотеки"
          placeholder="Например: щит"
          filter={(r) => r.category === 'spells' && !spells.some((s) => s.uuid === r.uuid)}
          detail={(r) => (r.level ? `${r.level} круг` : 'заговор')}
          onPick={(r) => onChange([...spells, { uuid: r.uuid, name: r.name.replace(/\s*\[.*$/, ''), level: r.level ?? 0, cost: r.level ? 1 : 0 }])}
        />
      )}
    </>
  )
}

export function HealEditor({ heal, onChange, showCost }: { heal: HomebrewHeal; onChange: (h: HomebrewHeal) => void; showCost: boolean }) {
  const set = (patch: Partial<HomebrewHeal>) => onChange({ ...heal, ...patch })
  return (
    <>
      <label className="field">
        Название действия
        <input value={heal.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="filter-grid">
        <label className="field">
          Костей
          <input type="number" min={1} max={10} value={heal.dice} onChange={(e) => set({ dice: num(e.target.value, 1) })} />
        </label>
        <DieSelect value={heal.die} onChange={(die) => set({ die })} />
        <label className="field">
          Прибавка
          <input type="number" min={0} max={50} value={heal.bonus} onChange={(e) => set({ bonus: num(e.target.value, 0) })} />
        </label>
        <CostField show={showCost} value={heal.cost} onChange={(cost) => set({ cost })} />
      </div>
    </>
  )
}

export function SaveEditor({ save, onChange, showCost }: { save: HomebrewSave; onChange: (s: HomebrewSave) => void; showCost: boolean }) {
  const set = (patch: Partial<HomebrewSave>) => onChange({ ...save, ...patch })
  return (
    <>
      <label className="field">
        Название действия
        <input value={save.name} maxLength={60} placeholder="Огненное дыхание" onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="filter-grid">
        <label className="field">
          Спасбросок
          <select className="select" value={save.ability} onChange={(e) => set({ ability: e.target.value as AbilityKey })}>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {ABILITY_LABEL[a]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          СЛ
          <input type="number" min={8} max={25} value={save.dc} onChange={(e) => set({ dc: num(e.target.value, 13) })} />
        </label>
        <label className="field">
          Костей
          <input type="number" min={1} max={10} value={save.dice} onChange={(e) => set({ dice: num(e.target.value, 1) })} />
        </label>
        <DieSelect value={save.die} onChange={(die) => set({ die })} />
        <label className="field">
          Тип урона
          <select className="select" value={save.damageType} onChange={(e) => set({ damageType: e.target.value as DamageType })}>
            {(Object.keys(DAMAGE_RU) as DamageType[]).map((d) => (
              <option key={d} value={d}>
                {DAMAGE_RU[d]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Дальность, фт (0 — на себя)
          <input type="number" min={0} max={600} step={5} value={save.range} onChange={(e) => set({ range: num(e.target.value, 0) })} />
        </label>
        <CostField show={showCost} value={save.cost} onChange={(cost) => set({ cost })} />
      </div>
      <label className="check-row">
        <input type="checkbox" checked={save.half} onChange={(e) => set({ half: e.target.checked })} />
        При успешном спасброске — половина урона
      </label>
      <RiderFields rider={save.rider} note={save.note} when="При провале цель" onChange={set} />
    </>
  )
}

/** A condition put on the target (prone, grappled...) and a free-text note for what Foundry cannot do (pushing). */
export function RiderFields({
  rider,
  note,
  when,
  onChange,
}: {
  rider: HomebrewRider | null | undefined
  note: string | undefined
  when: string
  onChange: (patch: { rider?: HomebrewRider | null; note?: string }) => void
}) {
  return (
    <>
      <div className="filter-grid">
        <label className="field">
          {when}
          <select
            className="select"
            value={rider?.status ?? ''}
            onChange={(e) => onChange({ rider: e.target.value ? { status: e.target.value, seconds: rider?.seconds ?? null } : null })}
          >
            <option value="">ничего</option>
            {Object.entries(RIDER_RU).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {rider && (
          <label className="field">
            Сколько длится
            <select
              className="select"
              value={rider.seconds ?? ''}
              onChange={(e) => onChange({ rider: { ...rider, seconds: e.target.value === '' ? null : Number(e.target.value) } })}
            >
              {RIDER_DURATIONS.map((d) => (
                <option key={d.label} value={d.seconds ?? ''}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="field">
        Что ещё происходит (покажется в чате при использовании)
        <input value={note ?? ''} maxLength={300} placeholder="Например: цель отталкивается на 10 фт" onChange={(e) => onChange({ note: e.target.value })} />
      </label>
    </>
  )
}
