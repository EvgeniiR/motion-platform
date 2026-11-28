import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Dialog, Icon } from '../app/ui'
import { displayUnit } from '../domain/units'
import { approximateVariantAnswer, type CheckedVariant } from './engine'
import { cardPlan, hasVariantRoom, variantCount, variantShortfall, variantValuesKey, type VariantSettings, type VariantValues } from './model'
import { VariantCard, VariantSheets } from './sheets'
import { variantInputs, type VariantInput } from './sources'
import { useVariantWorkbench, type VariantWorkbenchProps } from './useVariantWorkbench'
import './variantWorkbench.css'

type Workbench = ReturnType<typeof useVariantWorkbench>

const printModes = {cards:'Только карточки',answers:'Только ключ ответов',both:'Карточки и ключ ответов'} as const

function valueLabel(input: VariantInput, value: string) {
  return [value,displayUnit(input.unit)].filter(Boolean).join(' ')
}

function Numbers({inputs, values, changed = false}: {
  inputs: readonly VariantInput[]; values: VariantValues; changed?: boolean
}) {
  const visible = inputs.filter(input => Object.hasOwn(values,input.id) && (!changed || values[input.id] !== input.value))
  return <dl className="cv-numbers">{visible.map(input => <div key={input.id}>
    <dt>{input.label}</dt><dd>{valueLabel(input,values[input.id])}</dd>
  </div>)}</dl>
}

function VariantDetails({entry, number, drawing}: {entry: CheckedVariant; number: number; drawing: boolean}) {
  return <>
    <details className="cv-disclosure">
      <summary>Показать условие</summary>
      <VariantCard entry={entry} number={number} drawing={drawing}/>
    </details>
    <details className="cv-disclosure">
      <summary>Показать ответ</summary>
      <p className="cv-answer">{entry.answer}</p>
    </details>
  </>
}

function VariantRow({entry, number, inputs, expanded, blocked, toggle, open, replace, remove, register}: {
  entry: CheckedVariant; number: number; inputs: readonly VariantInput[]; expanded: boolean; blocked: boolean
  toggle: () => void; open: () => void; replace: () => void; remove: () => void
  register: (node: HTMLButtonElement | null) => void
}) {
  const id = useId()
  const changed = inputs.filter(input => Object.hasOwn(entry.values,input.id) && entry.values[input.id] !== input.value)
  return <li className="cv-row" data-variant-number={number}>
    <button type="button" ref={register} className="cv-row-trigger" aria-expanded={expanded} aria-controls={id} aria-describedby={id + '-values'} onClick={toggle}>
      <span className="cv-row-title">Вариант № {number}</span>
      <span className="cv-row-values" id={id + '-values'} aria-hidden="true">
        {changed.slice(0,3).map(input => <span key={input.id}>
          {input.label} <strong>{valueLabel(input,entry.values[input.id])}</strong>
        </span>)}
        {changed.length > 3 && <span>ещё {changed.length - 3}</span>}
      </span>
      {(entry.source === 'teacher' || entry.warnings.length > 0) && <span className="cv-row-origin">
        {entry.warnings.length > 0 ? 'С замечаниями' : 'Свой вариант'}
      </span>}
      <Icon name="chevron" size={18}/>
    </button>
    <div id={id} hidden={!expanded} className="cv-row-detail">
      {expanded && <>
        {changed.length > 3 && <Numbers inputs={inputs} values={entry.values} changed/>}
        {entry.warnings.length > 0 && <ul className="cv-warning">{entry.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        <VariantDetails entry={entry} number={number} drawing/>
        <div className="cv-actions">
          <button type="button" className="wb-secondary" onClick={open} disabled={blocked}>Открыть в песочнице</button>
          <button type="button" className="wb-text" onClick={replace} disabled={blocked}>Заменить</button>
          <button type="button" className="wb-text" onClick={remove} disabled={blocked}>Убрать</button>
        </div>
      </>}
    </div>
  </li>
}

function TeacherVariant({inputs, number, busy, check, add, cancel}: {
  inputs: readonly VariantInput[]; number: number; busy: boolean
  check: Workbench['checkTeacher']; add: (entry: CheckedVariant) => void; cancel: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmation = useRef<HTMLParagraphElement>(null)
  const refusal = useRef<HTMLParagraphElement>(null)
  const [values, setValues] = useState<VariantValues>(() => Object.fromEntries(inputs.map(input => [input.id,input.value])))
  const [candidate, setCandidate] = useState<CheckedVariant>()
  const [error, setError] = useState('')
  const id = useId()
  useEffect(() => { heading.current?.focus() }, [])
  useEffect(() => { if (candidate) confirmation.current?.focus() }, [candidate])
  useEffect(() => { if (error) refusal.current?.focus() }, [error])
  return <form className="cv-teacher" onSubmit={event => {
    event.preventDefault()
    if (candidate || busy) return
    setError('')
    check(values, (entry, message) => {
      setCandidate(entry)
      setError(entry ? '' : message)
    })
  }}>
    <h3 ref={heading} tabIndex={-1}>Свой вариант</h3>
    <p className="wb-hint" id={id}>Измените хотя бы одну величину. Можно вводить целые числа, десятичные и обыкновенные дроби.</p>
    <div className="cv-inputs">{inputs.map(input => <label className="wb-field" key={input.id}>
      {input.label}{input.unit && ` (${displayUnit(input.unit)})`}
      <input type="text" required value={values[input.id]} aria-describedby={id} disabled={busy}
        onChange={event => {
          setValues({...values,[input.id]:event.target.value})
          setCandidate(undefined)
          setError('')
        }}/>
    </label>)}</div>
    {error && <p ref={refusal} tabIndex={-1} className="cv-error" role="alert">{error}</p>}
    {candidate && <div className="cv-candidate">
      <p ref={confirmation} tabIndex={-1} role="status">Вариант проверен. Его можно добавить в набор.</p>
      {candidate.warnings.length > 0 && <ul className="cv-warning">{candidate.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
      <VariantDetails entry={candidate} number={number} drawing/>
    </div>}
    <div className="cv-actions">
      {candidate
        ? <button type="button" className="wb-primary" onClick={() => add(candidate)}>Добавить в набор</button>
        : <button type="submit" className="wb-primary" disabled={busy}>{busy ? 'Проверяем…' : 'Проверить вариант'}</button>}
      <button type="button" className="wb-text" onClick={cancel} disabled={busy}>Отмена</button>
    </div>
  </form>
}

function PrintOptions({settings, change}: {
  settings: VariantSettings; change: Workbench['changeSettings']
}) {
  return <div className="cv-print-options">
    <label className="wb-field">На листе A4
      <select value={settings.perPage} disabled={settings.print === 'answers'} onChange={event => change({perPage:event.target.value === '4' ? 4 : 2})}>
        <option value="2">2 карточки</option><option value="4">4 карточки</option>
      </select>
    </label>
    <label className="wb-field">Печатать
      <select value={settings.print} onChange={event => change({print:event.target.value as VariantSettings['print']})}>
        {Object.entries(printModes).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="wb-check"><input type="checkbox" checked={settings.drawing} disabled={settings.print === 'answers'}
      onChange={event => change({drawing:event.target.checked})}/>Схема в карточке</label>
    <label className="wb-check"><input type="checkbox" checked={settings.nameLine} disabled={settings.print === 'answers'}
      onChange={event => change({nameLine:event.target.checked})}/>Строка для имени</label>
    <label className="wb-check"><input type="checkbox" checked={settings.decimals} disabled={settings.print === 'cards'}
      onChange={event => change({decimals:event.target.checked})}/>Приближения в ключе ответов</label>
  </div>
}

export function ClassVariantsDialog(props: VariantWorkbenchProps & {onClose: () => void; onEditSource: () => void}) {
  const { doc, onClose, onEditSource } = props
  const wb = useVariantWorkbench(props)
  const { current, view, work, partial } = wb
  const [printing, setPrinting] = useState(false)
  const [showPrintControls, setShowPrintControls] = useState(false)
  const [manual, setAdding] = useState(false)
  const adding = manual && !!current
  const [expanded, setExpanded] = useState<number>()
  const [target, setTarget] = useState<number | 'count' | 'excluded'>()
  const countInput = useRef<HTMLInputElement>(null)
  const sceneFallbackButton = useRef<HTMLButtonElement>(null)
  const excludedSummary = useRef<HTMLElement>(null)
  const printHeading = useRef<HTMLHeadingElement>(null)
  const printOptions = useRef<HTMLButtonElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const keepButton = useRef<HTMLButtonElement>(null)
  const rows = useRef(new Map<number, HTMLButtonElement>())
  const countHelp = useId()
  const printControlsId = useId()
  const inputs = useMemo(() => variantInputs(doc.lesson), [doc.lesson])
  const set = current?.set
  const found = current?.entries.length ?? 0
  const shortfall = set ? variantShortfall(set) : 0
  const authored = doc.statement !== undefined || doc.statementOverride !== undefined
  const fallback = authored && !wb.sceneMode && (view.kind === 'unavailable' || view.kind === 'stale' || shortfall > 0)
  const blocked = !!work || !!partial
  const canPrint = !blocked && !adding && !!set && wb.count === set.count && found >= variantCount.min
  const plan = useMemo(() => set ? cardPlan(set) : [], [set])
  const sheetEntries = useMemo(() => set?.decimals ? current?.entries.map(entry => ({
    ...entry,approximation:approximateVariantAnswer(entry.answer),
  })) : current?.entries, [current?.entries,set?.decimals])
  const summary = !set ? '' : set.print === 'answers' ? `${printModes.answers} · ответов: ${found}` :
    `${printModes[set.print]} · ${plan.length}${shortfall && set.repeat ? ' с повторами' : ''} · до ${set.perPage} карточек на листе A4`
  const printReason = adding ? 'Завершите проверку своего варианта.' :
    set && !blocked && wb.count !== set.count ? 'Примените новое число вариантов или верните прежнее.' :
    set && !blocked && found < variantCount.min ? 'Для печати нужны хотя бы два разных проверенных варианта.' : ''
  const countAction = view.kind === 'stale' ? 'Пересчитать набор' : !set ? 'Подобрать варианты' :
    wb.count === set.count && shortfall ? 'Дополнить набор' : 'Изменить число вариантов'

  useEffect(() => { if (printing) printHeading.current?.focus() }, [printing])
  useEffect(() => { if (partial) keepButton.current?.focus() }, [partial])
  useEffect(() => {
    if (target === undefined || work || partial) return
    const control = target === 'count' ? countInput.current :
      target === 'excluded' ? excludedSummary.current : rows.current.get(target)
    const next = control ?? addButton.current ?? countInput.current ?? sceneFallbackButton.current
    next?.focus()
    setTarget(undefined)
  }, [target,work,partial])

  function closeForm() {
    setAdding(false)
    requestAnimationFrame(() => addButton.current?.focus())
  }

  return <Dialog title="Варианты задачи" className="cv-dialog" onClose={onClose}>
    <div className="cv-body">
      {!printing && <div className="cv-source">
        <span>Исходная задача <strong>{doc.lesson.title}</strong></span>
        <button type="button" className="wb-text" onClick={() => { wb.preserve(); onEditSource() }} disabled={blocked || adding}>Изменить исходные данные</button>
      </div>}
      {!printing && wb.sceneMode && <p className="cv-source-mode">Карточки составлены по данным сцены. Авторское условие сохранено в исходной задаче.</p>}
      {!printing && view.kind !== 'unavailable' && view.kind !== 'check-error' && <form className="cv-count" noValidate
        onSubmit={event => {
          event.preventDefault()
          if (blocked || adding) return
          wb.applyCount()
          setTarget('count')
        }}>
        <label className="wb-field">Число вариантов
          <input ref={countInput} type="number" inputMode="numeric" min={variantCount.min} max={variantCount.max} step={1} value={wb.countText}
            aria-invalid={wb.count === undefined} aria-describedby={countHelp} disabled={blocked || adding}
            onChange={event => wb.setCountText(event.target.value)}/>
        </label>
        <button type="submit" className={view.kind === 'stale' || !set ? 'wb-primary' : 'wb-secondary'}
          disabled={blocked || adding || wb.count === undefined || (!!set && wb.count === set.count && !shortfall)}>{countAction}</button>
        <span id={countHelp} className="wb-hint">{wb.count === undefined
          ? `Введите целое число от ${variantCount.min} до ${variantCount.max}.` : `${variantCount.min}–${variantCount.max}`}</span>
      </form>}
      {work && <div className="cv-progress">
        <div role="status">
          <strong>{work.stopping ? 'Останавливаем подбор' : work.title}</strong>
          {work.total !== undefined && <span>Найдено {work.progress?.found ?? 0} из {work.total}</span>}
        </div>
        {work.total !== undefined && <button type="button" className="wb-secondary" onClick={() => { wb.stop(); setTarget('count') }} disabled={work.stopping}>Остановить подбор</button>}
      </div>}
      {partial && <div className="cv-progress">
        <div role="status"><strong>Подбор остановлен</strong><span>Найдено вариантов: {partial.count}</span></div>
        <div className="cv-actions">
          <button ref={keepButton} type="button" className="wb-secondary" onClick={() => wb.settlePartial(true)}>Оставить найденные</button>
          <button type="button" className="wb-text" onClick={() => wb.settlePartial(false)}>Не сохранять найденные</button>
        </div>
      </div>}
      {!work && (view.kind === 'stale' || view.kind === 'unavailable' || view.kind === 'check-error') && <div className="cv-warning" role="status">
        <strong>{view.kind === 'stale' ? 'Набор устарел' : view.kind === 'unavailable' ? 'Подбор недоступен' : 'Проверка не завершилась'}</strong>
        <p>{view.message}</p>
        {view.kind === 'check-error' && <button type="button" className="wb-secondary" onClick={wb.recheck}>Повторить проверку</button>}
      </div>}
      {!printing && fallback && <div className="cv-scene-fallback">
        <p>Можно попробовать подобрать карточки по данным сцены. Авторский текст сохранится в исходной задаче.</p>
        <button ref={sceneFallbackButton} type="button" className="wb-secondary" disabled={blocked || adding} onClick={() => {
          wb.prepareScene()
          setTarget('count')
        }}>Подготовить по сцене</button>
      </div>}
      {wb.error && <p className="cv-error" role="alert">{wb.error}</p>}
      {wb.saveError && <p className="cv-error" role="alert">Набор остался в этой вкладке. {wb.saveError}</p>}
      {wb.notice && <p className="cv-notice" role="status">{wb.notice}</p>}

      {!printing && current && <section aria-label="Проверенные варианты">
        <div className="cv-list-title">
          <p><strong>{found} из {current.set.count}</strong> проверено{shortfall > 0 && <small>Можно дополнить набор вручную.</small>}</p>
          <div className="cv-actions">
            <button type="button" ref={addButton} className="wb-secondary"
              disabled={blocked || adding || !hasVariantRoom(current.set)}
              onClick={() => setAdding(true)}><Icon name="plus" size={17}/>Добавить свой вариант</button>
            {wb.canUndo && <button type="button" className="wb-text" disabled={blocked || adding} onClick={() => {
              wb.undoChange()
              setExpanded(undefined)
              setTarget('count')
            }}><Icon name="undo" size={17}/>Отменить изменение набора</button>}
          </div>
        </div>
        {!hasVariantRoom(current.set) && <p className="wb-hint">В наборе уже {variantCount.max} вариантов.</p>}
        {adding && <TeacherVariant inputs={inputs} number={found + 1} busy={blocked} check={wb.checkTeacher} cancel={closeForm}
          add={entry => {
            wb.addTeacher(entry)
            setAdding(false)
            setExpanded(found + 1)
            setTarget(found + 1)
          }}/>}
        {found > 0 && <ol className="cv-rows">
          {current.entries.map((entry,index) => <VariantRow key={variantValuesKey(entry.values)} entry={entry}
            number={index+1} inputs={inputs} expanded={expanded === index+1} blocked={blocked || adding}
            toggle={() => setExpanded(value => value === index+1 ? undefined : index+1)}
            register={node => { if (node) rows.current.set(index+1,node); else rows.current.delete(index+1) }}
            open={() => wb.open(index)}
            replace={() => { wb.replace(index); setTarget(index+1) }}
            remove={() => {
              wb.remove(index)
              setExpanded(undefined)
              setTarget(Math.min(index+1,found-1))
            }}/>)}
        </ol>}
        {current.set.excluded.length > 0 && <details className="cv-disclosure cv-excluded">
          <summary ref={excludedSummary}>Исключено из автоподбора ({current.set.excluded.length})</summary>
          <ul>{current.set.excluded.map((values,index) => <li key={variantValuesKey(values)}>
            <Numbers inputs={inputs} values={values} changed/>
            <button type="button" className="wb-text" disabled={blocked || adding} onClick={() => { wb.restoreExcluded(index); setTarget('excluded') }}>Вернуть в подбор</button>
          </li>)}</ul>
        </details>}
      </section>}

      {printing && <>
        <h3 ref={printHeading} className="cv-print-title" tabIndex={-1}>Настройки печати</h3>
        {wb.sceneMode && <p className="cv-source-mode">В карточках используется условие, составленное по данным сцены.</p>}
      </>}
      {canPrint && set && sheetEntries && <div className={printing ? 'cv-print-layout' : undefined}>
        {printing && <div className="cv-print-controls">
          <button type="button" className="wb-secondary cv-print-controls-trigger" aria-expanded={showPrintControls}
            aria-controls={printControlsId} onClick={() => setShowPrintControls(value => !value)}>
            Параметры печати<Icon name="chevron" size={17}/>
          </button>
          <div id={printControlsId} className="cv-print-controls-content" data-expanded={showPrintControls}>
            <PrintOptions settings={set} change={wb.changeSettings}/>
            {shortfall > 0 && <div className="cv-repeat">
              <p>Проверено {found} из {set.count}. {set.repeat ? 'В комплект входят повторные карточки с теми же номерами.' : 'Будут напечатаны доступные карточки.'}</p>
              <label className="wb-check"><input type="checkbox" checked={set.repeat} disabled={set.print === 'answers'}
                onChange={event => wb.changeSettings({repeat:event.target.checked})}/>Заполнить недостающие места повторными карточками</label>
            </div>}
          </div>
        </div>}
        <VariantSheets entries={sheetEntries} plan={plan} settings={set} preview={printing}/>
      </div>}
    </div>
    <footer className="cv-footer">
      <p role="status">{printReason || (canPrint ? summary : '')}</p>
      <div className="cv-actions">
        {printing
          ? <button type="button" className="wb-secondary" onClick={() => {
              setPrinting(false)
              requestAnimationFrame(() => printOptions.current?.focus())
            }}>К вариантам</button>
          : <button ref={printOptions} type="button" className="wb-secondary" disabled={!canPrint} onClick={() => setPrinting(true)}>Настроить печать</button>}
        <button type="button" className="wb-primary" onClick={wb.print} disabled={!canPrint}>Печать</button>
      </div>
    </footer>
  </Dialog>
}
