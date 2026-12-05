import { tr } from '../i18n/messages'
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { describeDomainError } from '../domain/errors'
import { displayUnit, normalizeScalar, resolveQuantity } from '../domain/units'
import { minutesPerPeriod, type Parameter, type Scalar, type Scene, type WorkTimeUnit } from '../domain/model'
import { q } from '../domain/rational'
import type { Destination } from './authoringNavigation'
import { Icon } from './ui'

interface FieldIssue {
  path: string
  id: string
  message: string
}

export const FieldIssueContext = createContext<FieldIssue | undefined>(undefined)

function useFieldIssue(path?: string) {
  const issue = useContext(FieldIssueContext)
  return issue?.path === path ? issue : undefined
}

function FieldIssueMessage({issue}: {issue?: FieldIssue}) {
  return issue && <span className="aw-field-issue" id={issue.id} role="alert">{issue.message}</span>
}

export function Field({ label, children, path }: { label: string; children: ReactNode; path?: string }) {
  const issue = useFieldIssue(path)
  return <label className="wb-field" data-field={path}><span>{label}</span>{children}<FieldIssueMessage issue={issue}/></label>
}

// Some controls keep unfinished input in the form until it can update the lesson.
export function TransientInput({ path, errorMessage, ...props }: ComponentProps<'input'> & {path: string; errorMessage: string}) {
  const issue = useFieldIssue(path)
  return <input {...props} data-transient={errorMessage} aria-invalid={issue ? true : undefined} aria-describedby={issue?.id}/>
}

// Keep a partially typed fraction or decimal intact while the draft stores exact base units.
function LiteralInput({ label, value, set, required, describedBy, invalid = !!describedBy, scale = 1, onBlur }: {
  label: string; value: string; set: (value: string) => void; required: boolean; describedBy?: string
  invalid?: boolean; scale?: number; onBlur?: () => void
}) {
  const [edit, setEdit] = useState<{text:string; stored:string; scale:number}>()
  let text = value
  if (scale !== 1) {
    if (edit?.stored === value && edit.scale === scale) text = edit.text
    else try { text = q(value).div(scale).toString() } catch { /* Incomplete draft. */ }
  }
  return <input aria-label={label} aria-invalid={invalid || undefined}
    aria-describedby={describedBy} value={text} required={required}
    onChange={event => {
      const input = event.target.value
      let stored = input
      if (scale !== 1) {
        try { stored = q(input).mul(scale).toString() } catch { /* Keep invalid input for validation. */ }
        setEdit({text:input, stored, scale})
      }
      set(stored)
    }} onBlur={() => { setEdit(undefined); onBlur?.() }}/>
}

export function TextField({ label, value, set, required = true, path, onBlur, scale }: {
  label: string; value: string; set: (value: string) => void; required?: boolean; path?: string; onBlur?: () => void; scale?: number
}) {
  const describedBy = useFieldIssue(path)?.id
  return <Field label={label} path={path}><LiteralInput {...{label, value, set, required, describedBy, scale, onBlur}}/></Field>
}

function unitInputText(unit: string): string {
  return displayUnit(unit, 'en') === 'job' ? tr('работа', 'job') : displayUnit(unit)
}

export function UnitField({ value, set, onBlur, ...props }: Parameters<typeof TextField>[0]) {
  const [edit, setEdit] = useState<{ original: string; originalText: string; text: string }>()
  return <TextField {...props} value={edit?.text ?? unitInputText(value)} onBlur={() => { setEdit(undefined); onBlur?.() }}
    set={text => {
      const original = edit?.original ?? value
      const originalText = edit?.originalText ?? unitInputText(original)
      setEdit({ original, originalText, text })
      set(text === originalText ? original : text)
    }}/>
}

// A native select owns keyboard, touch and accessibility. Its closed value
// wraps to the available width, including teacher-authored names.
function SelectFace({text, children}: {text: string; children: ReactNode}) {
  return <span className="aw-choice">
    <span className="aw-choice-face" aria-hidden="true"><span className="aw-choice-text">{text}</span></span>
    {children}
  </span>
}

export function Choice({ label, value, set, options, path }: {
  label: string; value: string; set: (value: string) => void; options: readonly (readonly [string, string])[]; path?: string
}) {
  const current = options.find(([id]) => id === value)
  const issue = useFieldIssue(path)
  const prompt = tr('Выберите из списка', 'Choose from the list')
  return <Field label={label} path={path}><SelectFace text={current?.[1] ?? prompt}>
    <select aria-label={label} aria-invalid={issue ? true : undefined} aria-describedby={issue?.id} value={value} onChange={e => set(e.target.value)}>
      {!current && <option value={value}>{prompt}</option>}
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </SelectFace></Field>
}

export function WorkTimeUnitField({label, value, set}: {
  label: string; value: WorkTimeUnit; set: (unit: WorkTimeUnit) => void
}) {
  return <Choice label={label} value={value} set={unit => set(unit as WorkTimeUnit)}
    options={[['min',tr('Минуты', 'Minutes')],['h',tr('Часы', 'Hours')],['d',tr('Дни', 'Days')]]}/>
}

export interface QuantityEditor {
  change: (id: string, value: string) => void
  navigate: (target: Destination) => void
  uses: (id: string) => (Destination & {label: string})[]
}
export const QuantityContext = createContext<QuantityEditor | null>(null)
type ScalarProps = { label: string; value: Scalar; set: (v: Scalar) => void; parameters: Parameter[]; unit?: string; path?: string; depth?: number; literalScale?: number }
const operations = [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷']] as const

export function SceneTimeField({period, label, ...props}: Omit<ScalarProps, 'unit' | 'literalScale'> & {period: Scene['period']}) {
  // Formulas use the model field's units. A linked quantity retains its own editable unit.
  const daily = period === 'day' && typeof props.value === 'string'
  return <ScalarField {...props} label={label + ', ' + displayUnit(daily ? 'd' : 'min')} unit="min"
    literalScale={daily ? minutesPerPeriod(period) : 1}/>
}

export function formulaText(value: Scalar, parameters: Parameter[]): string {
  if (typeof value === 'string') return value
  if ('param' in value) return parameters.find(p => p.id === value.param)?.label ?? tr('Величина удалена', 'Quantity removed')
  const sign = operations.find(([op]) => op === value.op)![1]
  return '(' + formulaText(value.left, parameters) + ' ' + sign + ' ' + formulaText(value.right, parameters) + ')'
}

export function ScalarField({ label, value, set, parameters, unit, path, depth = 0, literalScale }: ScalarProps) {
  const editor = useContext(QuantityContext)
  const formulaIssue = useFieldIssue(path)
  const issue = depth === 0 ? formulaIssue : undefined
  const [changeSource, setChangeSource] = useState(false)
  const [editFormula, setEditFormula] = useState(false)
  const sourceId = useId()
  const formulaId = useId()
  const linkedHintId = useId()
  const field = useRef<HTMLFieldSetElement>(null)
  const focusChangedSource = useRef(false)
  const literal = typeof value === 'string'
  const expression = typeof value === 'object' && 'op' in value ? value : undefined
  const bound = typeof value === 'object' && 'param' in value ? parameters.find(p => p.id === value.param) : undefined
  const linked = bound && editor
  const linkedUses = bound && editor ? editor.uses(bound.id).filter(use => use.path !== path) : []
  const sourceType = literal ? tr('Число', 'Number') : expression ? tr('Формула', 'Formula') : tr('Величина', 'Quantity')
  const fieldUnit = unit && displayUnit(unit)
  const sourceUnit = bound && displayUnit(bound.unit || unit || '')
  const unitSuffix = ', ' + fieldUnit
  const caption = linked && fieldUnit && label.endsWith(unitSuffix) ? label.slice(0, -unitSuffix.length) : label
  const editingLabel = caption !== label && sourceUnit ? caption + ', ' + sourceUnit : label
  const sourceLabel = tr('Как задано поле «{{0}}»', 'How “{{0}}” is set', editingLabel)
  let unitIssue = ''
  if (unit !== undefined && typeof value === 'object') {
    try { normalizeScalar(value, parameters, unit) } catch (err) { unitIssue = describeDomainError(err) }
  }
  const candidates = !changeSource || unit === undefined ? parameters : parameters.filter(p => {
    if (p === bound) return true
    try { normalizeScalar({param: p.id}, [p], unit); return true } catch { return false }
  })
  const nextValueInput = expression ? '.wb-formula input' : '.aw-scalar-value input'
  useLayoutEffect(() => {
    if (!focusChangedSource.current) return
    focusChangedSource.current = false
    const control = field.current?.querySelector<HTMLElement>(nextValueInput)
      ?? field.current?.querySelector<HTMLElement>('.aw-source-toggle')
    control?.focus()
  }, [changeSource, nextValueInput])
  function choose(next: string) {
    focusChangedSource.current = true
    setEditFormula(next === 'formula')
    if (next === 'formula') set({ op: 'add', left: value, right: '0' })
    else if (next.startsWith('p:')) set({ param: next.slice(2) })
    else {
      let literal = ''
      if (unit !== undefined) {
        try { literal = resolveQuantity(value, parameters, unit).toString() } catch { /* Let the author enter a replacement. */ }
      }
      set(literal)
    }
    setChangeSource(false)
  }
  return <fieldset className="wb-scalar aw-scalar" ref={field} data-field={depth === 0 ? path : undefined} tabIndex={-1}
    aria-label={caption === label ? undefined : editingLabel} aria-describedby={issue?.id}
    onKeyDown={event => {
      if (event.key !== 'Escape' || (!changeSource && !editFormula)) return
      const sourceToggle = event.currentTarget.querySelector<HTMLButtonElement>(':scope > .aw-scalar-value > .aw-source-toggle')
      const sourcePanel = event.currentTarget.querySelector(':scope > .aw-source-panel')
      const dismissSource = changeSource && (!editFormula || event.target === sourceToggle ||
        (event.target instanceof Node && sourcePanel?.contains(event.target)))
      event.preventDefault()
      event.stopPropagation()
      if (dismissSource) {
        setChangeSource(false)
        sourceToggle?.focus()
      } else {
        setEditFormula(false)
        event.currentTarget.querySelector<HTMLButtonElement>(':scope > .aw-formula-toggle')?.focus()
      }
    }}><legend>{caption}</legend>
    <div className="aw-scalar-value">
      {literal && <LiteralInput label={label} describedBy={formulaIssue?.id} invalid={!!issue} value={value} required set={set} scale={literalScale}/>}
      {bound && editor && <div className="aw-linked-amount">
        <input aria-label={bound.label + (sourceUnit ? ', ' + sourceUnit : '')}
          aria-invalid={issue ? true : undefined} aria-describedby={formulaIssue?.id ?? linkedHintId} value={bound.value} required
          onChange={e => editor.change(bound.id, e.target.value)}/>
        {sourceUnit && <span aria-hidden="true">{sourceUnit}</span>}
      </div>}
      {expression && <span className="aw-expression">{formulaText(expression, parameters).slice(1,-1)}</span>}
      {bound && !editor && <span className="aw-expression">{bound.label}</span>}
      {(!literal || depth < 4 || parameters.length > 0) && <button type="button" className="aw-source-toggle"
        aria-label={sourceLabel} title={sourceLabel} aria-expanded={changeSource} aria-controls={sourceId}
        onClick={() => setChangeSource(!changeSource)}>{sourceType}<Icon name="chevron" size={14}/></button>}
    </div>
    {bound && editor && <p className="aw-linked-hint" id={linkedHintId}>
      {bound.given ? tr('Связано с «{{0}}»', 'Linked to “{{0}}”', bound.label)
        : tr('Пробное значение «{{0}}»', 'Trial value for “{{0}}”', bound.label)}
      {fieldUnit && sourceUnit && fieldUnit !== sourceUnit && <> · {tr('на сцене в {{0}}', 'shown in {{0}} on the scene', fieldUnit)}</>}
      {linkedUses.length > 0 && <> · {tr('меняется и в других полях', 'also changes in other fields')}</>}
    </p>}
    {unitIssue && <small role="status" className="wb-error">{unitIssue}</small>}
    {!literal && !expression && !bound && <span className="wb-error">{tr('Эта величина удалена. Выберите число, величину или формулу.', 'This quantity was removed. Choose a number, a quantity, or a formula.')}</span>}
    {changeSource && <div id={sourceId} className="aw-source-panel">
      {bound && editor && <button type="button" className="aw-link" onClick={() => editor.navigate({section:'Величины', parameter:bound.id, path:bound.id + '.value'})}>
        {tr('Настройки величины', 'Quantity settings')}</button>}
      <SelectFace text={tr('Изменить источник', 'Change source')}><select aria-label={sourceLabel} value="" onChange={e => choose(e.target.value)}>
        <option value="" disabled>{tr('Изменить источник', 'Change source')}</option>
        {!literal && <option value="number">{tr('Число', 'Number')}</option>}
        {candidates.some(p => p !== bound) && <optgroup label={tr('Величины задачи', 'Problem quantities')}>
          {candidates.filter(p => p !== bound).map(p => <option key={p.id} value={'p:' + p.id}>{p.label}</option>)}
        </optgroup>}
        {depth < 4 && !expression && <option value="formula">{tr('Формула', 'Formula')}</option>}
      </select></SelectFace>
      {editor && linkedUses.length > 0 && <div className="aw-source-uses"><strong>{tr('Где ещё изменится значение', 'Where else this value will change')}</strong>
        {linkedUses.map(use => <button type="button" className="aw-link" key={use.path}
          onClick={() => editor.navigate(use)}>{use.label}</button>)}
      </div>}
    </div>}
    {(!expression || !editFormula) && <FieldIssueMessage issue={issue}/>}
    {expression && <button type="button" className="aw-link aw-formula-toggle" aria-controls={formulaId} aria-expanded={editFormula} aria-describedby={issue?.id}
      onClick={() => setEditFormula(!editFormula)}>{editFormula ? tr('Скрыть формулу', 'Hide formula') : tr('Изменить формулу', 'Edit formula')}</button>}
    {expression && editFormula && <div className="wb-formula" id={formulaId}>
      <FieldIssueMessage issue={issue}/>
      <ScalarField label={tr('Первое значение', 'First value')} value={expression.left} set={v => set({ ...expression, left: v })} parameters={parameters} depth={depth + 1} path={path}/>
      <Choice label={tr('Действие', 'Operation')} value={expression.op} set={op => set({ ...expression, op: op as typeof expression.op })} options={operations}/>
      <ScalarField label={tr('Второе значение', 'Second value')} value={expression.right} set={v => set({ ...expression, right: v })} parameters={parameters} depth={depth + 1} path={path}/>
    </div>}
  </fieldset>
}
