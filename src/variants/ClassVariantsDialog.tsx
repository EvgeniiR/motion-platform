import { tr } from '../i18n/messages'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Dialog, Icon } from '../app/ui'
import { displayLesson } from '../content/builtinLocale'
import { displayUnit } from '../domain/units'
import { approximateVariantAnswer, type CheckedVariant } from './engine'
import { cardPlan, hasVariantRoom, variantCount, variantShortfall, variantStorageLimits, variantValuesKey, type ClassVariantSet, type VariantSettings, type VariantValues } from './model'
import { VariantCard, VariantSheets } from './sheets'
import { catalogWordingInputs } from './catalogVariantStatement'
import { variantInputs, type VariantInput } from './sources'
import { useVariantWorkbench, type VariantWorkbenchProps } from './useVariantWorkbench'
import './variantWorkbench.css'

type Workbench = ReturnType<typeof useVariantWorkbench>

function printModes() {
  return {cards:tr('Только карточки', 'Cards only'),answers:tr('Только ответы', 'Answer key only'),both:tr('Карточки и ответы', 'Cards and answer key')}
}

function valueLabel(input: VariantInput, value: string) {
  return [value,displayUnit(input.unit)].filter(Boolean).join(' ')
}

function differs(input: VariantInput, values: VariantValues) {
  return (values[input.id] ?? input.value) !== input.value
}

function Numbers({inputs, values}: {inputs: readonly VariantInput[]; values: VariantValues}) {
  return <dl className="cv-numbers">{inputs.map(input => <div key={input.id}>
    <dt>{input.label}</dt><dd>{valueLabel(input,values[input.id] ?? input.value)}</dd>
  </div>)}</dl>
}

function VariantDetails({entry, number, instruction}: {entry: CheckedVariant; number: number; instruction?: string}) {
  return <>
    <details className="cv-disclosure">
      <summary>
        <span className="cv-disclosure-show">{tr('Показать условие', 'Show problem statement')}</span>
        <span className="cv-disclosure-hide">{tr('Скрыть условие', 'Hide problem statement')}</span>
      </summary>
      <VariantCard entry={entry} number={number} instruction={instruction} drawing/>
    </details>
    <details className="cv-disclosure">
      <summary>
        <span className="cv-disclosure-show">{tr('Показать ответ', 'Show answer')}</span>
        <span className="cv-disclosure-hide">{tr('Скрыть ответ', 'Hide answer')}</span>
      </summary>
      <p className="cv-answer">{entry.answer}</p>
    </details>
  </>
}

function VariantRow({entry, number, instruction, varying, compare, expanded, blocked, toggle, open, replace, remove, register}: {
  entry: CheckedVariant; number: number; varying: readonly VariantInput[]; compare: boolean; expanded: boolean; blocked: boolean
  instruction?: string
  toggle: () => void; open: () => void; replace: () => void; remove: () => void
  register: (node: HTMLButtonElement | null) => void
}) {
  const id = useId()
  const changed = varying.filter(input => differs(input,entry.values))
  const shown = compare ? varying : changed.slice(0,3)
  const origin = [entry.source === 'teacher' && tr('Свой вариант', 'Custom variant'), entry.warnings.length > 0 && tr('Стоит проверить', 'Review this variant')].filter(Boolean).join(' · ')
  return <li className="cv-row" data-variant-number={number}>
    <button type="button" ref={register} className="cv-row-trigger" aria-expanded={expanded}
      aria-labelledby={id + '-title'} aria-controls={id} aria-describedby={origin ? id + '-values ' + id + '-origin' : id + '-values'} onClick={toggle}>
      <span className="cv-row-heading">
        <span className="cv-row-title" id={id + '-title'}>{tr('Вариант №', 'Variant')} {number}</span>
        {origin && <span className="cv-row-origin" id={id + '-origin'}>{origin}</span>}
      </span>
      <span className="cv-row-values" id={id + '-values'}>
        {shown.map(input => {
          const changedFromSource = differs(input,entry.values)
          return <span key={input.id} data-changed={changedFromSource}>
            <span className="cv-quantity-label">{input.label} </span>
            <span className="cv-quantity-value">{entry.values[input.id] ?? input.value}</span>
            {input.unit && <span className="cv-quantity-unit"> {displayUnit(input.unit)}</span>}
            <span className="cv-quantity-status"> ({changedFromSource ? tr('изменено', 'changed') : tr('исходное значение', 'original value')})</span>
          </span>
        })}
        {changed.length > shown.length && <span>{tr('ещё {{0}}', '{{0}} more', changed.length - shown.length)}</span>}
      </span>
      <Icon name="chevron" size={18}/>
    </button>
    <div id={id} hidden={!expanded} className="cv-row-detail">
      {expanded && <>
        {varying.length > 1 && <details className="cv-disclosure cv-row-numbers">
          <summary>{tr('Сравнить с исходной задачей', 'Compare with the original problem')}</summary>
          <Numbers inputs={varying} values={entry.values}/>
        </details>}
        {entry.warnings.length > 0 && <ul className="cv-warning">{entry.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        <VariantDetails entry={entry} number={number} instruction={instruction}/>
        <div className="cv-actions">
          <button type="button" className="wb-secondary" onClick={open} disabled={blocked}>{tr('Открыть в песочнице', 'Open in sandbox')}</button>
          <button type="button" className="wb-text" onClick={replace} disabled={blocked}>{tr('Заменить', 'Replace')}</button>
          <button type="button" className="wb-text" onClick={remove} disabled={blocked}>{tr('Убрать', 'Remove')}</button>
        </div>
      </>}
    </div>
  </li>
}

function TeacherVariant({title, inputs, number, instruction, busy, check, add, cancel}: {
  title: string; inputs: readonly VariantInput[]; number: number; busy: boolean
  instruction?: string
  check: Workbench['checkTeacher']; add: (entry: CheckedVariant) => void; cancel: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmation = useRef<HTMLParagraphElement>(null)
  const refusal = useRef<HTMLParagraphElement>(null)
  const [values, setValues] = useState<VariantValues>(() => Object.fromEntries(inputs.map(input => [input.id,input.value])))
  const [candidate, setCandidate] = useState<CheckedVariant>()
  const [error, setError] = useState('')
  const id = useId()
  const helpId = id + '-help'
  useEffect(() => { heading.current?.focus() }, [])
  useEffect(() => { if (candidate) confirmation.current?.focus() }, [candidate])
  useEffect(() => { if (error) refusal.current?.focus() }, [error])
  return <>
    <div className="cv-body">
      <form className="cv-teacher" id={id} aria-labelledby={id + '-title'} onSubmit={event => {
        event.preventDefault()
        if (candidate || busy) return
        setError('')
        check(values, (entry, message) => {
          setCandidate(entry)
          setError(entry ? '' : message)
        })
      }}>
        <h3 ref={heading} id={id + '-title'} tabIndex={-1}>{tr('Свой вариант', 'Custom variant')}</h3>
        <p className="cv-teacher-source">{title}</p>
        <p className="wb-hint" id={helpId}>{tr('Измените значение хотя бы одной величины. Можно ввести целое число, десятичную или обыкновенную дробь.', 'Change at least one value. Use whole numbers, decimals, or fractions.')}</p>
        <div className="cv-inputs">{inputs.map(input => <label className="wb-field" key={input.id}>
          {input.label}{input.unit && ` (${displayUnit(input.unit)})`}
          <input type="text" required value={values[input.id]} aria-describedby={helpId} disabled={busy}
            onChange={event => {
              setValues({...values,[input.id]:event.target.value})
              setCandidate(undefined)
              setError('')
            }}/>
        </label>)}</div>
        {error && <p ref={refusal} tabIndex={-1} className="cv-error" role="alert">{error}</p>}
        {candidate && <div className="cv-candidate">
          <p ref={confirmation} tabIndex={-1} role="status">{tr('Вариант проверен. Его можно добавить в набор.', 'Variant checked. You can add it to the set.')}</p>
          {candidate.warnings.length > 0 && <ul className="cv-warning">{candidate.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
          <VariantDetails entry={candidate} number={number} instruction={instruction}/>
        </div>}
      </form>
    </div>
    <footer className="cv-footer">
      <p role="status">{busy ? tr('Проверяем введённые числа…', 'Checking your numbers…') : ''}</p>
      <div className="cv-actions">
        <button type="button" className="wb-text" onClick={cancel} disabled={busy}>{tr('Отмена', 'Cancel')}</button>
        {candidate
          ? <button type="button" className="wb-primary" onClick={() => add(candidate)}>{tr('Добавить в набор', 'Add to set')}</button>
          : <button type="submit" form={id} className="wb-primary" disabled={busy}>{tr('Проверить вариант', 'Check variant')}</button>}
      </div>
    </footer>
  </>
}

function PrintOptions({settings, change}: {
  settings: VariantSettings; change: Workbench['changeSettings']
}) {
  return <div className="cv-print-options">
    <label className="wb-field">{tr('На листе A4', 'Per A4 sheet')}
      <select value={settings.perPage} disabled={settings.print === 'answers'} onChange={event => change({perPage:event.target.value === '4' ? 4 : 2})}>
        <option value="2">{tr('2 карточки', '2 cards')}</option><option value="4">{tr('4 карточки', '4 cards')}</option>
      </select>
    </label>
    <label className="wb-field">{tr('Печатать', 'Print')}
      <select value={settings.print} onChange={event => change({print:event.target.value as VariantSettings['print']})}>
        {Object.entries(printModes()).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label className="wb-check"><input type="checkbox" checked={settings.drawing} disabled={settings.print === 'answers'}
      onChange={event => change({drawing:event.target.checked})}/>{tr('Схема в карточке', 'Include a diagram')}</label>
    <label className="wb-check"><input type="checkbox" checked={settings.nameLine} disabled={settings.print === 'answers'}
      onChange={event => change({nameLine:event.target.checked})}/>{tr('Строка для имени', 'Include a name line')}</label>
    <label className="wb-check"><input type="checkbox" checked={settings.decimals} disabled={settings.print === 'cards'}
      onChange={event => change({decimals:event.target.checked})}/>{tr('Приближённые значения в ответах', 'Include approximate answers')}</label>
  </div>
}

export function ClassVariantsDialog(props: VariantWorkbenchProps & {onClose: () => void; onEditSource: () => void}) {
  const { doc, onClose, onEditSource } = props
  const wb = useVariantWorkbench(props)
  const { current, view, work, partial } = wb
  const [printing, setPrinting] = useState(false)
  const [showPrintControls, setShowPrintControls] = useState(false)
  const [editing, setEditing] = useState<ClassVariantSet>()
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
  const lesson = useMemo(() => displayLesson(doc.lesson), [doc.lesson])
  const inputs = useMemo(() => wb.usesCatalogWording && !wb.sceneMode
    ? catalogWordingInputs(doc) : variantInputs(doc.lesson),
  [doc.lesson, doc.statement, wb.usesCatalogWording, wb.sceneMode])
  const set = current?.set
  const adding = !!set && editing === set
  const found = current?.entries.length ?? 0
  const varying = useMemo(() => inputs.filter(input => current?.entries.some(entry => differs(input,entry.values))), [inputs,current?.entries])
  const shared = useMemo(() => inputs.filter(input => !varying.includes(input)), [inputs,varying])
  const compare = varying.length > 0 && varying.length <= 3
  const shortfall = set ? variantShortfall(set) : 0
  const authored = doc.statement !== undefined || doc.statementOverride !== undefined
  const fallback = authored && !wb.sceneMode && (view.kind === 'unavailable' || view.kind === 'stale' || shortfall > 0)
  const blocked = !!work || !!partial
  const countChanged = !!set && wb.count !== set.count
  const canPrint = !blocked && !!set && !countChanged && found >= variantCount.min
  const plan = useMemo(() => set ? cardPlan(set) : [], [set])
  const sheetEntries = useMemo(() => set?.decimals ? current?.entries.map(entry => ({
    ...entry,approximation:approximateVariantAnswer(entry.answer),
  })) : current?.entries, [current?.entries,set?.decimals])
  const modes = printModes()
  const summary = !set ? '' : set.print === 'answers'
    ? tr('{{0}} · ответов — {{1}}', '{{0}} · {{1}} answers', modes.answers, found)
    : tr('{{0}} · карточек — {{1}}{{2}} · до {{3}} на листе A4', '{{0}} · {{1}}{{2}} · up to {{3}} cards per A4 sheet',
      modes[set.print], plan.length, shortfall && set.repeat ? tr(' с повторами', ' with repeats') : '', set.perPage)
  const printReason = countChanged && !blocked ? tr('Перед печатью подберите нужное число вариантов или верните прежнее число.', 'Before printing, find the requested number of variants or restore the previous count.') :
    set && !blocked && found < variantCount.min ? tr('Для печати нужны хотя бы два разных проверенных варианта.', 'At least two different checked variants are needed for printing.') : ''
  const countAction = view.kind === 'stale' ? tr('Пересчитать набор', 'Recalculate set') : !set ? tr('Подобрать варианты', 'Find variants') :
    wb.count === set.count && shortfall ? tr('Дополнить набор', 'Complete set') : tr('Изменить число вариантов', 'Change variant count')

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

  if (adding) return <Dialog title={tr('Варианты задачи', 'Problem variants')} className="cv-dialog" onClose={onClose}>
    <TeacherVariant title={lesson.title} inputs={inputs} number={found + 1} instruction={set.instruction} busy={blocked} check={wb.checkTeacher}
      cancel={() => {
        setEditing(undefined)
        requestAnimationFrame(() => addButton.current?.focus())
      }}
      add={entry => {
        wb.addTeacher(entry)
        setEditing(undefined)
        setExpanded(found + 1)
        setTarget(found + 1)
      }}/>
  </Dialog>

  return <Dialog title={tr('Варианты задачи', 'Problem variants')} className="cv-dialog" onClose={onClose}>
    <div className="cv-body">
      {!printing && <div className="cv-source">
        <span>{tr('Исходная задача', 'Original problem')} <strong>{lesson.title}</strong></span>
        <button type="button" className="wb-text" onClick={() => { wb.preserve(); onEditSource() }} disabled={blocked}>{tr('Изменить данные исходной задачи', 'Edit the original problem’s givens')}</button>
      </div>}
      {!printing && wb.sceneMode && <p className="cv-source-mode">{tr('Условия на карточках составлены по данным сцены. Исходная задача сохранила вашу формулировку.', 'The app wrote the card statements from the scene data. Your own wording stays in the original problem.')}</p>}
      {!printing && view.kind !== 'unavailable' && view.kind !== 'check-error' && <form className="cv-count" noValidate
        onSubmit={event => {
          event.preventDefault()
          if (blocked) return
          wb.applyCount()
          setTarget('count')
        }}>
        <label className="wb-field">{tr('Число вариантов', 'Number of variants')}
          <input ref={countInput} type="number" inputMode="numeric" min={variantCount.min} max={variantCount.max} step={1} value={wb.countText}
            aria-invalid={wb.count === undefined} aria-describedby={countHelp} disabled={blocked}
            onChange={event => wb.setCountText(event.target.value)}/>
        </label>
        <button type="submit" className={view.kind === 'stale' || !set ? 'wb-primary' : 'wb-secondary'}
          disabled={blocked || wb.count === undefined || (!!set && wb.count === set.count && !shortfall)}>{countAction}</button>
        <span id={countHelp} className="wb-hint">{wb.count === undefined
          ? tr('Введите целое число от {{0}} до {{1}}.', 'Enter a whole number from {{0}} to {{1}}.', variantCount.min, variantCount.max) : `${variantCount.min}–${variantCount.max}`}</span>
        {set && countChanged && <button type="button" className="wb-text" disabled={blocked}
          onClick={() => {
            wb.setCountText(String(set.count))
            countInput.current?.focus()
          }}>{tr('Вернуть прежнее число', 'Restore previous count')}</button>}
      </form>}
      {work && <div className="cv-progress">
        <div role="status">
          <strong>{work.stopping ? tr('Останавливаем подбор', 'Stopping search') : work.title}</strong>
          {work.total !== undefined && <span>{tr('Найдено', 'Found')} {work.progress?.found ?? 0} {tr('из', 'of')} {work.total}</span>}
        </div>
        {work.total !== undefined && <button type="button" className="wb-secondary" onClick={() => { wb.stop(); setTarget('count') }} disabled={work.stopping}>{tr('Остановить подбор', 'Stop search')}</button>}
      </div>}
      {partial && <div className="cv-progress">
        <div role="status"><strong>{tr('Подбор остановлен', 'Search stopped')}</strong><span>{tr('Найдено вариантов — {{0}}', 'Variants found — {{0}}', partial.count)}</span></div>
        <div className="cv-actions">
          <button ref={keepButton} type="button" className="wb-secondary" onClick={() => wb.settlePartial(true)}>{tr('Оставить найденные', 'Keep results')}</button>
          <button type="button" className="wb-text" onClick={() => wb.settlePartial(false)}>{tr('Не сохранять найденные', 'Discard results')}</button>
        </div>
      </div>}
      {!work && (view.kind === 'stale' || view.kind === 'unavailable' || view.kind === 'check-error') && <div className="cv-warning" role="status">
        <strong>{view.kind === 'stale' ? tr('Набор нужно пересчитать', 'Set needs updating') : view.kind === 'unavailable' ? tr('Не удалось подобрать варианты', 'Couldn’t find variants') : tr('Не удалось проверить варианты', 'Couldn’t finish checking variants')}</strong>
        <p>{view.message}</p>
        {view.kind === 'check-error' && <button type="button" className="wb-secondary" onClick={wb.recheck}>{tr('Повторить проверку', 'Retry check')}</button>}
      </div>}
      {!printing && fallback && <div className="cv-scene-fallback">
        <p>{tr('Можно составить карточки по данным сцены. В исходной задаче сохранится ваша формулировка.', 'You can make cards from the scene data and keep your wording in the original problem.')}</p>
        <button ref={sceneFallbackButton} type="button" className="wb-secondary" disabled={blocked} onClick={() => {
          wb.prepareScene()
          setTarget('count')
        }}>{tr('Подготовить по сцене', 'Use scene data')}</button>
      </div>}
      {!printing && wb.usesCatalogWording && wb.sceneMode && current && <div className="cv-scene-fallback">
        <p>{tr('В наборе есть числа, которые нельзя подставить в условие урока. Можно подобрать новый набор с его формулировкой.',
          'Some numbers in this set cannot be substituted into the lesson statement. You can find a new set using its wording.')}</p>
        <button type="button" className="wb-secondary" disabled={blocked} onClick={() => {
          wb.rebuildWithCatalogWording()
          setTarget('count')
        }}>{tr('Пересобрать по тексту урока', 'Rebuild using the lesson wording')}</button>
      </div>}
      {wb.error && <p className="cv-error" role="alert">{wb.error}</p>}
      {wb.saveError && <p className="cv-error" role="alert">{tr('Набор пока доступен в этой вкладке.', 'The set is still available in this tab.')} {wb.saveError}</p>}
      {!printing && wb.notice && <p className="cv-notice" role="status">{wb.notice}</p>}

      {!printing && current && <section aria-label={tr('Проверенные варианты', 'Checked variants')}>
        <label className="wb-field">{tr('Указание для всех вариантов', 'Instructions for all variants')}
          <textarea rows={2} maxLength={variantStorageLimits.instructionLength} disabled={blocked}
            value={current.set.instruction ?? ''} onChange={event => wb.changeSettings({instruction:event.target.value})}/>
        </label>
        <div className="cv-list-title">
          <p>
            <strong>{found} {tr('из', 'of')} {current.set.count}</strong> {tr('проверено', 'checked')}
            {compare && <small className="cv-comparison-key">{tr('Жирным выделены отличия от исходных данных.', 'Bold values differ from the source problem.')}</small>}
            {shortfall > 0 && <small>{tr('Можно дополнить набор вручную.', 'You can add more variants manually.')}</small>}
          </p>
          <div className="cv-actions">
            <button type="button" ref={addButton} className="wb-secondary"
              disabled={blocked || !hasVariantRoom(current.set)}
              onClick={() => setEditing(current.set)}><Icon name="plus" size={17}/>{tr('Добавить свой вариант', 'Add custom variant')}</button>
            {wb.canUndo && <button type="button" className="wb-text" disabled={blocked} onClick={() => {
              wb.undoChange()
              setExpanded(undefined)
              setTarget('count')
            }}><Icon name="undo" size={17}/>{tr('Отменить изменение набора', 'Undo set change')}</button>}
          </div>
        </div>
        {!hasVariantRoom(current.set) && <p className="wb-hint">{tr('В наборе уже {{0}} вариантов — это максимум.', 'The set already has the maximum of {{0}} variants.', variantCount.max)}</p>}
        {found > 0 && <div className="cv-comparison" data-columns={compare || undefined}
          style={compare ? {'--cv-quantity-columns':varying.length} as CSSProperties : undefined}>
          {compare && <div className="cv-comparison-head" aria-hidden="true">
            <span>{tr('Вариант', 'Variant')}</span>
            <div>
              {varying.map(input => <span key={input.id}>{input.label}{input.unit && `, ${displayUnit(input.unit)}`}</span>)}
            </div>
          </div>}
          <ol className="cv-rows">
            {current.entries.map((entry,index) => <VariantRow key={variantValuesKey(entry.values)} entry={entry}
              number={index+1} instruction={current.set.instruction} varying={varying} compare={compare} expanded={expanded === index+1} blocked={blocked}
              toggle={() => setExpanded(value => value === index+1 ? undefined : index+1)}
              register={node => { if (node) rows.current.set(index+1,node); else rows.current.delete(index+1) }}
              open={() => wb.open(index)}
              replace={() => { wb.replace(index); setTarget(index+1) }}
              remove={() => {
                wb.remove(index)
                setExpanded(undefined)
                setTarget(Math.min(index+1,found-1))
              }}/>)}
          </ol>
        </div>}
        {found > 0 && shared.length > 0 && <details className="cv-disclosure cv-shared">
          <summary>{tr('Общие данные ({{0}})', 'Givens shared by all variants ({{0}})', shared.length)}</summary>
          <Numbers inputs={shared} values={{}}/>
        </details>}
        {current.set.excluded.length > 0 && <details className="cv-disclosure cv-excluded">
          <summary ref={excludedSummary}>{tr('Убранные варианты ({{0}})', 'Removed variants ({{0}})', current.set.excluded.length)}</summary>
          <ul>{current.set.excluded.map((values,index) => <li key={variantValuesKey(values)}>
            <Numbers inputs={inputs.filter(input => differs(input,values))} values={values}/>
            <button type="button" className="wb-text" disabled={blocked} onClick={() => { wb.restoreExcluded(index); setTarget('excluded') }}>{tr('Вернуть в подбор', 'Include in search')}</button>
          </li>)}</ul>
        </details>}
      </section>}

      {printing && <>
        <h3 ref={printHeading} className="cv-print-title" tabIndex={-1}>{tr('Настройки печати', 'Print settings')}</h3>
        {wb.sceneMode && <p className="cv-source-mode">{tr('В карточках используется условие, составленное по данным сцены.', 'The cards use a problem statement generated from the scene.')}</p>}
      </>}
      {canPrint && set && sheetEntries && <div className={printing ? 'cv-print-layout' : undefined} data-options-open={printing ? showPrintControls : undefined}>
        {printing && <div className="cv-print-controls">
          <button type="button" className="wb-secondary cv-print-controls-trigger" aria-expanded={showPrintControls}
            aria-controls={printControlsId} onClick={() => setShowPrintControls(value => !value)}>
            {tr('Параметры печати', 'Print options')}<Icon name="chevron" size={17}/>
          </button>
          <div id={printControlsId} className="cv-print-controls-content" data-expanded={showPrintControls}>
            <PrintOptions settings={set} change={wb.changeSettings}/>
            {shortfall > 0 && set.print !== 'answers' && <div className="cv-repeat">
              <p>{tr('Проверено', 'Checked')} {found} {tr('из', 'of')} {set.count}. {set.repeat ? tr('Некоторые карточки будут напечатаны повторно под теми же номерами.', 'Repeated cards keep the same numbers.') : tr('На печать пойдут только найденные карточки.', 'Only the cards found so far will print.')}</p>
              <label className="wb-check"><input type="checkbox" checked={set.repeat}
                onChange={event => wb.changeSettings({repeat:event.target.checked})}/>{tr('Добавить копии карточек до нужного числа', 'Repeat cards to reach the requested count')}</label>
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
            }}>{tr('К вариантам', 'Back to variants')}</button>
          : <button ref={printOptions} type="button" className="wb-secondary" disabled={!canPrint} onClick={() => setPrinting(true)}>{tr('Настроить печать', 'Set up printing')}</button>}
        <button type="button" className="wb-primary" onClick={wb.print} disabled={!canPrint}>{tr('Печать', 'Print')}</button>
      </div>
    </footer>
  </Dialog>
}
