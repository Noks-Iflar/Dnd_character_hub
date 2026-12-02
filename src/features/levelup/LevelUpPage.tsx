import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { AppHeader } from '../../components/AppHeader'
import { BrushButton } from '../../components/BrushButton'
import { emptyLookup, loadCatalogFor, type CatalogLookup } from '../../lib/class-catalog'
import { addLevelUpChange, getCharacter, latestSnapshot, listChanges, type Character, type StoredSnapshot } from '../../lib/db'
import { defaultRandomDie } from '../../lib/dice/dice'
import {
  classItems,
  emptyLevelUp,
  hpGain,
  levelUpPlan,
  levelUpProblems,
  levelUpSummary,
  openLevelUp,
  parseLevelUp,
  traitLabel,
  type LevelUpForm,
  type LevelUpPlan,
} from '../../lib/levelup'
import type { Change } from '../../lib/snapshot/changes'
import { ABILITIES, ABILITY_LABEL } from '../../lib/snapshot/sheet'
import { LibraryPicker } from '../library/LibraryPicker'
import { grantedNames, knownSpellNames, missingGrants, spellFits } from '../../lib/levelup-catalog'
import { ChoiceSection, GrantsList, ManualChoices, SubclassChoice } from './LevelUpChoices'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const signed = (n: number) => (n >= 0 ? `+${n}` : String(n))

type Loaded = { character: Character | null; base: StoredSnapshot; changes: Change[] }

/** The player picks what the next level gives; the GM accepts and levels the character in Foundry. */
export function LevelUpPage() {
  const { id = '' } = useParams()
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [classId, setClassId] = useState('')
  const [form, setForm] = useState<LevelUpForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([latestSnapshot(id), getCharacter(id)])
      .then(async ([base, character]) => {
        if (!base) throw new Error('У персонажа ещё нет снимка из Foundry.')
        const changes = await listChanges(base.id)
        if (!cancelled) setData({ base, character, changes })
      })
      .catch((e: unknown) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
    }
  }, [id])

  const source = data?.base.snapshot.source
  const classes = useMemo(() => (source ? classItems(source) : []), [source])
  const chosenClass = classId || String(classes[0]?._id ?? '')
  const plan = useMemo(() => (source && chosenClass ? levelUpPlan(source, chosenClass) : null), [source, chosenClass])
  const current = form && plan && form.classItemId === plan.classItemId ? form : plan ? emptyLevelUp(plan) : null
  const pending = data ? openLevelUp(data.changes) : undefined
  const pendingForm = pending ? parseLevelUp(pending.levelUp) : null
  const inGame = data?.character?.status === 'in_game'
  const problems = plan && current ? levelUpProblems(plan, current) : []
  const set = (patch: Partial<LevelUpForm>) => current && setForm({ ...current, ...patch })
  const [lookup, setLookup] = useState<CatalogLookup>(emptyLookup)
  const [catalogError, setCatalogError] = useState(false)

  useEffect(() => {
    if (!plan) return
    let cancelled = false
    const uuids = [...plan.grants, ...plan.choices.flatMap((c) => c.pool)]
    const lists = [...new Set([...plan.spellLists, ...plan.choices.flatMap((c) => c.spells?.lists ?? [])])]
    loadCatalogFor(plan.classIdentifier, uuids, lists).then(
      (l) => !cancelled && (setLookup(l), setCatalogError(false)),
      () => !cancelled && (setLookup(emptyLookup()), setCatalogError(true)),
    )
    return () => {
      cancelled = true
    }
  }, [plan])

  async function send() {
    if (!current) return
    setBusy(true)
    setError(null)
    try {
      const ready = plan ? { ...current, granted: grantedNames(plan, lookup), missing: missingGrants(plan, lookup) } : current
      await addLevelUpChange({ characterId: id, form: ready })
      setSent(true)
      setData((d) => (d ? { ...d, changes: [...d.changes, { id: 'new', kind: 'level_up', path: 'level-up', oldValue: null, newValue: current.toLevel, createdAt: new Date().toISOString(), appliedAt: null, levelUp: ready }] } : d))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <AppHeader />
      <div>
        <h1 style={{ fontSize: 32 }}>Повышение уровня</h1>
        <span className="brush-underline" aria-hidden="true" />
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Выбери, что даёт новый уровень. Мастер посмотрит выбор и поднимет уровень в Foundry перед игрой.
        </p>
      </div>
      {!data && !error && <p className="muted">Загружаю лист…</p>}
      {error && <p className="error">{error}</p>}

      {pending && (
        <div className="card homebrew-summary">
          <span className={`chip ${pending.review === 'accepted' ? 'chip-tech' : 'chip-blood'}`} style={{ alignSelf: 'flex-start' }}>
            {pending.review === 'accepted' ? 'Мастер принял, поднимет уровень в Foundry' : 'Ждёт мастера'}
          </span>
          <ul className="plain-list">
            {(pendingForm ? levelUpSummary(pendingForm) : ['Повышение уровня']).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {sent && <span className="small" aria-live="polite">Отправлено мастеру.</span>}
          <span className="muted small">Следующее повышение — после того, как мастер применит это или отклонит.</span>
          <BrushButton variant="link" to={`/character/${id}`}>
            К листу
          </BrushButton>
        </div>
      )}

      {data && !pending && inGame && <p className="chip chip-blood">Идёт игра: повысить уровень можно после сессии.</p>}
      {data && !pending && !inGame && classes.length === 0 && <p className="muted">У персонажа нет класса в снимке.</p>}

      {data && !pending && !inGame && classes.length > 1 && (
        <label className="field">
          Какой класс повышаем
          <select className="select" value={chosenClass} onChange={(e) => (setClassId(e.target.value), setForm(null))}>
            {classes.map((c) => (
              <option key={String(c._id)} value={String(c._id)}>
                {String(c.name)} ({String((c.system as { levels?: number } | undefined)?.levels ?? '?')})
              </option>
            ))}
          </select>
        </label>
      )}
      {data && !pending && !inGame && chosenClass && !plan && <p className="muted">Этот класс уже на максимальном уровне.</p>}

      {!pending && !inGame && plan && current && (
        <>
          {catalogError && <p className="muted small">Каталог классов не загрузился: названия умений и списки заклинаний не показаны.</p>}
          <LevelUpForm plan={plan} form={current} set={set} lookup={lookup} known={knownSpellNames(Array.isArray(source?.items) ? source.items : [])} />
        </>
      )}

      {!pending && !inGame && plan && current && (
        <>
          <h2 className="section-title">Итог</h2>
          <div className="card homebrew-summary">
            <ul className="plain-list">
              {levelUpSummary(current, plan).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          {problems.length > 0 && (
            <ul className="plain-list error small">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <BrushButton variant="primary" block disabled={busy || problems.length > 0} onClick={() => void send()}>
            {busy ? 'Отправляю…' : 'Отправить мастеру'}
          </BrushButton>
        </>
      )}
    </>
  )
}

type FormProps = { plan: LevelUpPlan; form: LevelUpForm; set: (patch: Partial<LevelUpForm>) => void; lookup: CatalogLookup; known: ReadonlySet<string> }

function LevelUpForm({ plan, form, set, lookup, known }: FormProps) {
  // One roll per visit: switching to the average and back keeps the first result
  const [rolled] = useState(() => defaultRandomDie(plan.hitDie))
  const asi = plan.asi
  const increases = form.asi?.kind === 'asi' ? form.asi.increases : {}
  return (
    <>
      <div className="card homebrew-summary">
        <strong>
          {plan.className}
          {plan.subclassName ? ` · ${plan.subclassName}` : ''}: {plan.fromLevel} → {plan.toLevel} уровень
        </strong>
        <span className="muted small">Уровень персонажа станет {plan.characterLevel + 1}.</span>
      </div>

      <h2 className="section-title">Хиты</h2>
      <div className="segmented" role="group" aria-label="Хиты" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button type="button" aria-pressed={form.hp.mode === 'avg'} onClick={() => set({ hp: { mode: 'avg' } })}>
          Среднее: {signed(hpGain(plan, { mode: 'avg' }))}
        </button>
        <button
          type="button"
          aria-pressed={form.hp.mode === 'roll'}
          onClick={() => form.hp.mode !== 'roll' && set({ hp: { mode: 'roll', roll: rolled } })}
        >
          {form.hp.mode === 'roll' ? `Бросок к${plan.hitDie}: ${form.hp.roll} → ${signed(hpGain(plan, form.hp))}` : `Бросить к${plan.hitDie}`}
        </button>
      </div>
      <span className="muted small">
        Среднее — {plan.hpAverage}, к броску и среднему прибавляется модификатор ТЕЛ ({signed(plan.conMod)})
        {plan.hpPerLevel ? ` и ещё ${signed(plan.hpPerLevel)} за уровень от черт` : ''}. Бросок один, перебросить нельзя.
      </span>

      {asi && (
        <>
          <h2 className="section-title">{asi.title}</h2>
          <div className="segmented" role="group" aria-label={asi.title} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <button type="button" aria-pressed={form.asi?.kind === 'asi'} onClick={() => set({ asi: { advId: asi.advId, kind: 'asi', increases: {} } })}>
              Характеристики
            </button>
            <button type="button" aria-pressed={form.asi?.kind === 'feat'} onClick={() => set({ asi: { advId: asi.advId, kind: 'feat', uuid: '', name: '' } })}>
              Черта
            </button>
          </div>
          {form.asi?.kind === 'asi' && (
            <>
              <span className="muted small">
                Распредели {asi.points} очка: не больше +{asi.cap} в одну, выше {asi.max} нельзя.
              </span>
              <div className="filter-grid">
                {ABILITIES.map((k) => (
                  <label className="field" key={k}>
                    {ABILITY_LABEL[k]} ({asi.scores[k]})
                    <select
                      className="select"
                      value={increases[k] ?? 0}
                      disabled={asi.locked.includes(k)}
                      onChange={(e) => set({ asi: { advId: asi.advId, kind: 'asi', increases: { ...increases, [k]: Number(e.target.value) } } })}
                    >
                      {Array.from({ length: asi.cap + 1 }, (_, n) => (
                        <option key={n} value={n} disabled={n > 0 && asi.scores[k] + n > asi.max}>
                          {n ? `+${n}` : '—'}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </>
          )}
          {form.asi?.kind === 'feat' &&
            (form.asi.uuid ? (
              <div className="card base-picked">
                <span className="grow">
                  <span className="muted small">Черта</span>
                  <br />
                  <strong>{form.asi.name}</strong>
                </span>
                <BrushButton variant="link" onClick={() => set({ asi: { advId: asi.advId, kind: 'feat', uuid: '', name: '' } })}>
                  Сменить
                </BrushButton>
              </div>
            ) : (
              <LibraryPicker
                label="Найти черту в библиотеке"
                placeholder="Например: атлет"
                filter={(r) => r.type === 'feat' && r.subtype === 'feat'}
                onPick={(r) => set({ asi: { advId: asi.advId, kind: 'feat', uuid: r.uuid, name: r.name } })}
              />
            ))}
        </>
      )}

      <SubclassChoice plan={plan} form={form} set={set} lookup={lookup} />

      {plan.traits.map((t) => {
        const chosen = form.traits.find((x) => x.advId === t.advId)?.chosen ?? []
        const need = Math.min(t.count, t.options.length)
        const toggle = (key: string, on: boolean) =>
          set({ traits: form.traits.map((x) => (x.advId === t.advId ? { ...x, chosen: on ? [...x.chosen, key] : x.chosen.filter((c) => c !== key) } : x)) })
        return (
          <section key={t.advId} className="form">
            <h2 className="section-title">{t.title}</h2>
            <span className="muted small">
              {t.mode === 'expertise' ? 'Двойной бонус мастерства в навыках, которыми уже владеешь.' : 'Новые навыки.'} Выбери {need}.
            </span>
            {t.options.map((key) => (
              <label className="check-row" key={key}>
                <input type="checkbox" checked={chosen.includes(key)} disabled={!chosen.includes(key) && chosen.length >= need} onChange={(e) => toggle(key, e.target.checked)} />
                {traitLabel(key)}
              </label>
            ))}
          </section>
        )
      })}

      {plan.choices.map((c) => (
        <ChoiceSection key={c.advId} choice={c} form={form} set={set} lookup={lookup} known={known} />
      ))}

      <ManualChoices plan={plan} form={form} set={set} />

      {(plan.grants.length > 0 || plan.scales.length > 0) && (
        <>
          <h2 className="section-title">Что ещё даст уровень</h2>
          <GrantsList plan={plan} lookup={lookup} />
          {plan.scales.length > 0 && (
            <ul className="plain-list">
              {plan.scales.map((s) => (
                <li key={s.title}>
                  {s.title}: {s.from} → <strong>{s.to}</strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {plan.newSpells > 0 && (
        <>
          <h2 className="section-title">Заклинания</h2>
          <span className="muted small">
            Можно взять новых: {plan.newSpells} (заговоры и заклинания до {plan.maxSpellLevel} круга).
          </span>
          {form.spells.length > 0 && (
            <ul className="plain-list">
              {form.spells.map((s) => (
                <li key={s.uuid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="grow">{s.name}</span>
                  <BrushButton variant="link" onClick={() => set({ spells: form.spells.filter((x) => x.uuid !== s.uuid) })}>
                    Убрать
                  </BrushButton>
                </li>
              ))}
            </ul>
          )}
          {form.spells.length < plan.newSpells && (
            <LibraryPicker
              label="Найти заклинание"
              placeholder="Например: огненный шар"
              filter={(r) => !form.spells.some((s) => s.uuid === r.uuid) && spellFits(r, { lists: plan.spellLists, minLevel: 0, maxLevel: plan.maxSpellLevel }, lookup, known)}
              detail={(r) => (r.level ? `${r.level} круг` : 'заговор')}
              onPick={(r) => set({ spells: [...form.spells, { uuid: r.uuid, name: r.name }] })}
            />
          )}
        </>
      )}

      <h2 className="section-title">Пожелания мастеру</h2>
      <label className="field">
        Например, какое умение выбрать в Foundry
        <textarea className="notes-text" style={{ minHeight: 90 }} maxLength={2000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
    </>
  )
}
