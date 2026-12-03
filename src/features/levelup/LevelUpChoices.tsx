import type { ReactNode } from 'react'
import { BrushButton } from '../../components/BrushButton'
import { normUuid, type CatalogLookup } from '../../lib/class-catalog'
import { catalogName, missingInWorld, optionChoices, plainName, prerequisiteLevel, spellFits, traitChoices } from '../../lib/levelup-catalog'
import { traitLabel, type ChoiceOption, type LevelUpForm, type LevelUpPlan, type TraitOption } from '../../lib/levelup'
import type { LibraryRow } from '../../lib/library'
import { Description } from '../sheet/bits'
import { LibraryPicker } from '../library/LibraryPicker'

type SetForm = (patch: Partial<LevelUpForm>) => void
type Picked = { uuid: string; name: string }

/** Features the new level gives on its own, with descriptions from the catalog. */
export function GrantsList({ plan, lookup }: { plan: LevelUpPlan; lookup: CatalogLookup }) {
  if (!plan.grants.length) return null
  if (!lookup.loaded) return <p className="muted small">Новые умения класса: {plan.grants.length} — появятся сами, когда мастер поднимет уровень.</p>
  return (
    <div className="card list">
      {plan.grants.map((uuid) => (
        <FeatureRow key={uuid} uuid={uuid} lookup={lookup} />
      ))}
    </div>
  )
}

function MissingNote({ foundIn }: { foundIn: string | null }) {
  return (
    <p className="muted small description">
      Ссылка ведёт в компендиум, которого нет в мире, Foundry это пропустит. Мастер добавит вручную
      {foundIn ? ` из «${foundIn}»` : ''}.
    </p>
  )
}

function FeatureRow({ uuid, lookup, note, children }: { uuid: string; lookup: CatalogLookup; note?: string; children?: ReactNode }) {
  const row = lookup.byUuid.get(normUuid(uuid))
  const missing = missingInWorld(lookup, uuid)
  return (
    <details className="list-details">
      <summary>
        <span className="grow">{catalogName(lookup, uuid)}</span>
        {note && <span className="muted small">{note}</span>}
        {missing && <span className="chip chip-blood">вручную</span>}
      </summary>
      {missing && <MissingNote foundIn={missing.foundIn} />}
      {row ? <Description html={String(row.data.description ?? '')} /> : !missing && <p className="muted description">Описания нет.</p>}
      {children}
    </details>
  )
}

/** Subclass: a list of this class's subclasses from the catalog, or a library search without it. */
export function SubclassChoice({ plan, form, set, lookup }: { plan: LevelUpPlan; form: LevelUpForm; set: SetForm; lookup: CatalogLookup }) {
  const advId = plan.subclass?.advId
  if (!advId) return null
  return (
    <>
      <h2 className="section-title">Подкласс</h2>
      {lookup.subclasses.length > 0 ? (
        <div className="card list">
          {lookup.subclasses.map((s) => (
            <label className="check-row" key={s.uuid}>
              <input type="radio" name="subclass" checked={form.subclass?.uuid === s.uuid} onChange={() => set({ subclass: { advId, uuid: s.uuid, name: s.name } })} />
              {s.name}
            </label>
          ))}
        </div>
      ) : form.subclass ? (
        <div className="card base-picked">
          <strong className="grow">{form.subclass.name}</strong>
          <BrushButton variant="link" onClick={() => set({ subclass: null })}>
            Сменить
          </BrushButton>
        </div>
      ) : (
        <LibraryPicker
          label={`Найти подкласс (${plan.className})`}
          placeholder="Название подкласса"
          filter={(r) => r.type === 'subclass'}
          onPick={(r) => set({ subclass: { advId, uuid: r.uuid, name: r.name } })}
        />
      )}
    </>
  )
}

type ChoiceProps = { choice: ChoiceOption; form: LevelUpForm; set: SetForm; lookup: CatalogLookup; known: ReadonlySet<string>; owned: ReadonlySet<string> }

/** One ItemChoice: new picks (spells from the class list or a fixed pool) and an optional replacement. */
export function ChoiceSection({ choice, form, set, lookup, known, owned }: ChoiceProps) {
  const entry = form.choices.find((c) => c.advId === choice.advId) ?? { advId: choice.advId, title: choice.title, chosen: [], replace: null }
  const update = (patch: Partial<typeof entry>) =>
    set({
      choices: form.choices.some((c) => c.advId === choice.advId)
        ? form.choices.map((c) => (c.advId === choice.advId ? { ...entry, ...patch } : c))
        : [...form.choices, { ...entry, ...patch }],
    })
  const taken = new Set([...entry.chosen.map((c) => c.uuid), ...(entry.replace?.with ? [entry.replace.with.uuid] : [])])
  const fits = (r: LibraryRow) => !taken.has(r.uuid) && (choice.spells ? spellFits(r, choice.spells, lookup, known) : false)
  const circles = choice.spells
    ? choice.spells.maxLevel === 0
      ? 'заговоры'
      : choice.spells.minLevel === choice.spells.maxLevel
        ? `${choice.spells.maxLevel} круг`
        : `${choice.spells.minLevel === 0 ? 'заговоры и круги' : 'круги'} ${Math.max(1, choice.spells.minLevel)}–${choice.spells.maxLevel}`
    : ''
  const listKnown = choice.spells ? choice.spells.lists.some((k) => lookup.spellLists.has(k)) : false
  const offered = choice.listKey ? optionChoices(choice, lookup, owned) : null
  const need = offered ? Math.min(choice.count, choice.pool.length + offered.length) : choice.count
  const pool = [...new Set([...choice.pool, ...(offered ?? []).map((r) => r.uuid)])]
  const picker = (onPick: (p: Picked) => void) => <Picker choice={choice} pool={pool} lookup={lookup} fits={fits} taken={taken} onPick={onPick} />

  return (
    <section className="form">
      <h2 className="section-title">{choice.title}</h2>
      {choice.hint && (
        <div className="card list">
          <details className="list-details">
            <summary>
              <span className="grow">Как это работает</span>
            </summary>
            <Description html={choice.hint} />
          </details>
        </div>
      )}
      {need > 0 && (
        <span className="muted small">
          Выбери {need}
          {circles ? ` (${circles}${choice.spells?.schools.length ? `, школы: ${choice.spells.schools.map((x) => SCHOOL_RU[x] ?? x).join(', ')}` : ''}${listKnown ? ', из списка класса' : ''})` : ''}.
        </span>
      )}
      {offered && offered.length === 0 && choice.pool.length === 0 && (
        <span className="muted small">Списка пока нет: мастер ещё не загрузил новую выгрузку классов. Выберешь вместе с мастером.</span>
      )}

      {entry.chosen.length > 0 && (
        <ul className="plain-list">
          {entry.chosen.map((c) => (
            <li key={c.uuid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="grow">{c.name}</span>
              <BrushButton variant="link" onClick={() => update({ chosen: entry.chosen.filter((x) => x.uuid !== c.uuid) })}>
                Убрать
              </BrushButton>
            </li>
          ))}
        </ul>
      )}
      {entry.chosen.length < need && picker((p) => update({ chosen: [...entry.chosen, p] }))}

      {choice.replacement && choice.current.length > 0 && (choice.kind === 'spell' || pool.length > 0) && (
        <>
          <label className="field">
            Заменить одно из прежних (по желанию)
            <select
              className="select"
              value={entry.replace?.itemId ?? ''}
              onChange={(e) => {
                const cur = choice.current.find((c) => c.itemId === e.target.value)
                update({ replace: cur ? { itemId: cur.itemId, name: cur.name, with: null } : null })
              }}
            >
              <option value="">Ничего не менять</option>
              {choice.current.map((c) => (
                <option key={c.itemId} value={c.itemId}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {entry.replace &&
            (entry.replace.with ? (
              <div className="card base-picked">
                <span className="grow">
                  <span className="muted small">Вместо «{entry.replace.name}»</span>
                  <br />
                  <strong>{entry.replace.with.name}</strong>
                </span>
                <BrushButton variant="link" onClick={() => entry.replace && update({ replace: { ...entry.replace, with: null } })}>
                  Сменить
                </BrushButton>
              </div>
            ) : (
              picker((p) => entry.replace && update({ replace: { ...entry.replace, with: p } }))
            ))}
        </>
      )}
    </section>
  )
}

const SCHOOL_RU: Record<string, string> = { abj: 'ограждение', con: 'вызов', div: 'прорицание', enc: 'очарование', evo: 'воплощение', ill: 'иллюзия', nec: 'некромантия', trs: 'преобразование' }

type PickerProps = { choice: ChoiceOption; pool: string[]; lookup: CatalogLookup; fits: (r: LibraryRow) => boolean; taken: ReadonlySet<string>; onPick: (p: Picked) => void }

function Picker({ choice, pool, lookup, fits, taken, onPick }: PickerProps) {
  if (choice.kind === 'spell')
    return (
      <LibraryPicker
        label="Найти заклинание"
        placeholder="Например: огненный шар"
        filter={fits}
        browse={30}
        detail={(r) => (r.level ? `${r.level} круг` : 'заговор')}
        onPick={(r) => onPick({ uuid: r.uuid, name: r.name })}
      />
    )
  const current = new Set(choice.current.map((c) => plainName(c.name)))
  // the same feature can come from the pool and from the type list (or from two packs): one per name
  const seen = new Set<string>()
  const options = pool.filter((u) => {
    const name = plainName(catalogName(lookup, u))
    if (taken.has(u) || current.has(name) || seen.has(name)) return false
    seen.add(name)
    return true
  })
  return (
    <div className="card list">
      {options.map((u) => (
        <FeatureRow key={u} uuid={u} lookup={lookup} note={prerequisiteLevel(lookup.byUuid.get(normUuid(u))) ? `с ${prerequisiteLevel(lookup.byUuid.get(normUuid(u)))} ур.` : ''}>
          <div style={{ padding: '0 14px 10px' }}>
            <BrushButton variant="secondary" onClick={() => onPick({ uuid: u, name: catalogName(lookup, u) })}>
              Выбрать
            </BrushButton>
          </div>
        </FeatureRow>
      ))}
    </div>
  )
}

/** Skills, expertise, weapon mastery, tools, languages: checkboxes. */
export function TraitSection({ trait, form, set, lookup }: { trait: TraitOption; form: LevelUpForm; set: SetForm; lookup: CatalogLookup }) {
  const entry = form.traits.find((x) => x.advId === trait.advId) ?? { advId: trait.advId, title: trait.title, chosen: [] }
  const options = trait.listKey ? traitChoices(trait, lookup).map((e) => ({ key: e.key, label: e.label })) : trait.options.map((k) => ({ key: k, label: traitLabel(k) }))
  const need = Math.min(trait.count, options.length)
  const toggle = (key: string, label: string, on: boolean) => {
    const next = { ...entry, chosen: on ? [...entry.chosen, key] : entry.chosen.filter((c) => c !== key), labels: { ...entry.labels, [key]: label } }
    set({ traits: form.traits.some((x) => x.advId === trait.advId) ? form.traits.map((x) => (x.advId === trait.advId ? next : x)) : [...form.traits, next] })
  }
  const intro =
    trait.mode === 'expertise'
      ? 'Двойной бонус мастерства в навыках, которыми уже владеешь.'
      : trait.mode === 'mastery'
        ? 'Свойство мастерства у ещё одного вида оружия.'
        : trait.listKey
          ? 'Новое владение.'
          : 'Новые навыки.'
  return (
    <section className="form">
      <h2 className="section-title">{trait.title}</h2>
      <span className="muted small">
        {intro} {need > 0 ? `Выбери ${need}.` : ''}
      </span>
      {trait.listKey && options.length === 0 && (
        <span className="muted small">Списка пока нет: мастер ещё не загрузил новую выгрузку классов. Выберешь вместе с мастером.</span>
      )}
      {options.length > 0 && (
        <div className="card list">
          {options.map(({ key, label }) => (
            <label className="check-row" key={key}>
              <input type="checkbox" checked={entry.chosen.includes(key)} disabled={!entry.chosen.includes(key) && entry.chosen.length >= need} onChange={(e) => toggle(key, label, e.target.checked)} />
              {label}
            </label>
          ))}
        </div>
      )}
    </section>
  )
}

/** Choices the app cannot list (invocations, weapon mastery...): the player writes a wish. */
export function ManualChoices({ plan, form, set }: { plan: LevelUpPlan; form: LevelUpForm; set: SetForm }) {
  if (!plan.manual.length) return null
  return (
    <>
      <h2 className="section-title">Выбор в Foundry</h2>
      <span className="muted small">Этого нет списком в приложении. Напиши, что хочешь, мастер выберет это в окне Foundry.</span>
      {plan.manual.map((m) => {
        const text = form.manual.find((x) => x.key === m.key)?.text ?? ''
        return (
          <label className="field" key={m.key}>
            {m.title} — {m.detail}
            <input
              maxLength={300}
              value={text}
              onChange={(e) =>
                set({
                  manual: form.manual.some((x) => x.key === m.key)
                    ? form.manual.map((x) => (x.key === m.key ? { ...x, text: e.target.value } : x))
                    : [...form.manual, { key: m.key, title: m.title, text: e.target.value }],
                })
              }
            />
          </label>
        )
      })}
    </>
  )
}
