import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AppHeader } from '../../components/AppHeader'
import { BrushButton } from '../../components/BrushButton'
import { addHomebrewChange, listCharacters, type Character } from '../../lib/db'
import {
  DAMAGE_RU,
  emptyForm,
  formProblems,
  formSummary,
  RARITY_RU,
  RECOVERY_RU,
  SCRATCH_RU,
  takesAcBonus,
  type DamageType,
  type HomebrewAttack,
  type HomebrewForm,
  type Rarity,
  type Recovery,
  type ScratchKind,
} from '../../lib/homebrew'
import { listLibrary, type LibraryRow } from '../../lib/library'
import { useViewer } from '../lore/useViewer'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const NEW_ATTACK: HomebrewAttack = { name: '', melee: true, range: 5, dice: 1, die: 6, bonus: 0, addMod: true, damageType: 'bludgeoning' }
const num = (v: string): number | null => (v.trim() === '' ? null : Number(v))

// The catalogue is large: load it once per visit
let libraryCache: LibraryRow[] | null = null

/** Picks a library item to start from: weapons, armor, shields, wondrous items. */
function BasePicker({ onPick }: { onPick: (row: LibraryRow) => void }) {
  const [rows, setRows] = useState<LibraryRow[] | null>(libraryCache)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (libraryCache) return
    listLibrary().then(
      (list) => {
        libraryCache = list.filter((r) => r.category === 'items')
        setRows(libraryCache)
      },
      (e: unknown) => setError(errorText(e)),
    )
  }, [])
  const q = query.trim().toLowerCase()
  const found = q.length < 2 || !rows ? [] : rows.filter((r) => `${r.name} ${r.nameEn ?? ''}`.toLowerCase().includes(q)).slice(0, 12)
  return (
    <div className="form">
      <label className="field">
        Найти основу в библиотеке (щит, меч, плащ…)
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Например: щит" />
      </label>
      {error && <p className="error">{error}</p>}
      {!rows && !error && <span className="muted small">Загружаю библиотеку…</span>}
      {found.length > 0 && (
        <div className="card list">
          {found.map((r) => (
            <button key={r.uuid} type="button" className="list-row pick-row" onClick={() => onPick(r)}>
              <span className="grow">{r.name}</span>
              <span className="muted small">{r.source === 'ag' ? 'AG 2024' : 'Laaru 2014'}</span>
            </button>
          ))}
        </div>
      )}
      {q.length >= 2 && rows && found.length === 0 && <span className="muted small">Ничего не нашлось.</span>}
    </div>
  )
}

/** A player describes their own item; it goes to the GM as an edit to accept or reject. */
export function HomebrewPage() {
  const { isGm, userId } = useViewer()
  const [params] = useSearchParams()
  const [characters, setCharacters] = useState<Character[]>([])
  const [picked, setPicked] = useState(params.get('character') ?? '')
  const [form, setForm] = useState<HomebrewForm>(emptyForm)
  const [fromLibrary, setFromLibrary] = useState(true)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listCharacters()
      .then((list) => !cancelled && setCharacters(isGm ? list : list.filter((c) => c.ownerId === userId)))
      .catch((e: unknown) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
    }
  }, [isGm, userId])

  const characterId = characters.some((c) => c.id === picked) ? picked : (characters[0]?.id ?? '')
  const character = characters.find((c) => c.id === characterId)
  const inGame = character?.status === 'in_game'
  const problems = useMemo(() => formProblems(form), [form])
  const set = (patch: Partial<HomebrewForm>) => (setForm((f) => ({ ...f, ...patch })), setStatus(null))
  const setAttack = (patch: Partial<HomebrewAttack>) => set({ attack: { ...(form.attack ?? NEW_ATTACK), ...patch } })

  function pickBase(row: LibraryRow) {
    set({
      baseUuid: row.uuid,
      baseName: row.name,
      baseType: row.type,
      baseSubtype: row.subtype,
      name: form.name || row.name.replace(/\s*[[/].*$/, ''),
      rarity: (row.rarity as Rarity | null) ?? form.rarity,
      acBonus: null,
    })
  }

  async function send() {
    if (!character) return
    setBusy(true)
    setError(null)
    try {
      await addHomebrewChange({ characterId: character.id, form })
      setStatus(`«${form.name.trim()}» ушёл мастеру. Пока он не решит, предмет на листе с пометкой «ждёт мастера».`)
      setForm(emptyForm())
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
        <h1 style={{ fontSize: 32 }}>Свой предмет</h1>
        <span className="brush-underline" aria-hidden="true" />
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Опиши предмет — мастер увидит его среди правок, примет или отклонит, и макрос создаст его в Foundry.
        </p>
      </div>

      {characters.length === 0 && !error && <p className="muted">Нет персонажа, которому можно добавить предмет.</p>}
      {characters.length > 1 && (
        <label className="field">
          Персонаж
          <select className="select" value={characterId} onChange={(e) => setPicked(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <h2 className="section-title">Основа</h2>
      <div className="segmented" role="group" aria-label="Основа предмета" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button type="button" aria-pressed={fromLibrary} onClick={() => setFromLibrary(true)}>
          Из библиотеки
        </button>
        <button type="button" aria-pressed={!fromLibrary} onClick={() => (setFromLibrary(false), set({ baseUuid: null, baseName: null, baseType: null, baseSubtype: null, acBonus: null }))}>
          С нуля
        </button>
      </div>
      {fromLibrary ? (
        form.baseUuid ? (
          <div className="card base-picked">
            <span className="grow">
              <span className="muted small">Основа</span>
              <br />
              <strong>{form.baseName}</strong>
            </span>
            <BrushButton variant="link" onClick={() => set({ baseUuid: null, baseName: null, baseType: null, baseSubtype: null, acBonus: null })}>
              Сменить
            </BrushButton>
          </div>
        ) : (
          <BasePicker onPick={pickBase} />
        )
      ) : (
        <div className="filter-grid">
          <label className="field">
            Что это
            <select className="select" value={form.scratchKind} onChange={(e) => set({ scratchKind: e.target.value as ScratchKind })}>
              {(Object.keys(SCRATCH_RU) as ScratchKind[]).map((k) => (
                <option key={k} value={k}>
                  {SCRATCH_RU[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Вес, фнт
            <input type="number" min={0} step={0.1} value={form.weight ?? ''} onChange={(e) => set({ weight: num(e.target.value) })} />
          </label>
          <label className="field">
            Цена, зм
            <input type="number" min={0} value={form.priceGp ?? ''} onChange={(e) => set({ priceGp: num(e.target.value) })} />
          </label>
        </div>
      )}

      <h2 className="section-title">Описание</h2>
      <div className="form">
        <label className="field">
          Название
          <input value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="field">
          Описание (пустая строка — новый абзац{form.baseUuid ? '; если оставить пустым, останется описание основы' : ''})
          <textarea className="notes-text" style={{ minHeight: 140 }} maxLength={5000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <div className="filter-grid">
          <label className="field">
            Редкость
            <select className="select" value={form.rarity} onChange={(e) => set({ rarity: e.target.value as Rarity })}>
              <option value="">не магический</option>
              {(Object.keys(RARITY_RU) as Exclude<Rarity, ''>[]).map((r) => (
                <option key={r} value={r}>
                  {RARITY_RU[r]}
                </option>
              ))}
            </select>
          </label>
          {takesAcBonus(form) && (
            <label className="field">
              Бонус к КД
              <select className="select" value={form.acBonus ?? ''} onChange={(e) => set({ acBonus: num(e.target.value) })}>
                <option value="">нет</option>
                <option value="1">+1</option>
                <option value="2">+2</option>
                <option value="3">+3</option>
              </select>
            </label>
          )}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={form.attunement} onChange={(e) => set({ attunement: e.target.checked })} />
          Требует настройки
        </label>
      </div>

      <h2 className="section-title">Заряды</h2>
      <div className="form">
        <label className="check-row">
          <input type="checkbox" checked={form.charges !== null} onChange={(e) => set({ charges: e.target.checked ? 1 : null })} />
          У предмета есть заряды
        </label>
        {form.charges !== null && (
          <div className="filter-grid">
            <label className="field">
              Сколько
              <input type="number" min={1} max={20} value={form.charges} onChange={(e) => set({ charges: num(e.target.value) ?? 1 })} />
            </label>
            <label className="field">
              Восстанавливаются
              <select className="select" value={form.recovery} onChange={(e) => set({ recovery: e.target.value as Recovery })}>
                {(Object.keys(RECOVERY_RU) as Recovery[]).map((r) => (
                  <option key={r} value={r}>
                    {RECOVERY_RU[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      <h2 className="section-title">Атака предмета</h2>
      <div className="form">
        <label className="check-row">
          <input type="checkbox" checked={form.attack !== null} onChange={(e) => set({ attack: e.target.checked ? NEW_ATTACK : null })} />
          Предмет даёт свою атаку (например, удар щитом)
        </label>
        {form.attack && (
          <>
            <label className="field">
              Название атаки
              <input value={form.attack.name} maxLength={60} placeholder="Силовой удар" onChange={(e) => setAttack({ name: e.target.value })} />
            </label>
            <div className="segmented" role="group" aria-label="Вид атаки" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <button type="button" aria-pressed={form.attack.melee} onClick={() => setAttack({ melee: true, range: 5 })}>
                Рукопашная
              </button>
              <button type="button" aria-pressed={!form.attack.melee} onClick={() => setAttack({ melee: false, range: 30 })}>
                Дальнобойная
              </button>
            </div>
            <div className="filter-grid">
              <label className="field">
                Костей
                <input type="number" min={1} max={10} value={form.attack.dice} onChange={(e) => setAttack({ dice: num(e.target.value) ?? 1 })} />
              </label>
              <label className="field">
                Кость
                <select className="select" value={form.attack.die} onChange={(e) => setAttack({ die: Number(e.target.value) as HomebrewAttack['die'] })}>
                  {[4, 6, 8, 10, 12].map((d) => (
                    <option key={d} value={d}>
                      d{d}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Бонус урона
                <input type="number" min={-10} max={10} value={form.attack.bonus} onChange={(e) => setAttack({ bonus: num(e.target.value) ?? 0 })} />
              </label>
              <label className="field">
                Дальность, фт
                <input type="number" min={5} max={600} step={5} value={form.attack.range} onChange={(e) => setAttack({ range: num(e.target.value) ?? 5 })} />
              </label>
              <label className="field">
                Тип урона
                <select className="select" value={form.attack.damageType} onChange={(e) => setAttack({ damageType: e.target.value as DamageType })}>
                  {(Object.keys(DAMAGE_RU) as DamageType[]).map((d) => (
                    <option key={d} value={d}>
                      {DAMAGE_RU[d]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="check-row">
              <input type="checkbox" checked={form.attack.addMod} onChange={(e) => setAttack({ addMod: e.target.checked })} />
              Плюс модификатор характеристики к урону
            </label>
          </>
        )}
        <span className="muted small">Особые эффекты (сбить с ног, оттолкнуть) опиши текстом в описании — мастер добавит их в Foundry.</span>
      </div>

      <h2 className="section-title">Итог</h2>
      <div className="card homebrew-summary">
        <strong>{form.name.trim() || 'Без названия'}</strong>
        <ul className="plain-list">
          {formSummary(form).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      {problems.length > 0 && form.name.trim() !== '' && (
        <ul className="plain-list error small">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {inGame && <span className="muted small">{character?.name} сейчас в игре: отправить можно после сессии.</span>}
      {error && <p className="error">{error}</p>}
      {status && (
        <p className="small" aria-live="polite">
          {status} {character && <Link to={`/character/${character.id}`}>К листу</Link>}
        </p>
      )}
      <BrushButton variant="primary" block disabled={busy || !character || inGame || problems.length > 0} onClick={() => void send()}>
        {busy ? 'Отправляю…' : 'Отправить мастеру'}
      </BrushButton>
    </>
  )
}
