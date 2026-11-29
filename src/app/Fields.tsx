import { tr } from '../i18n/messages'
import { createContext, useContext, useId, useState, type ReactNode } from 'react'
import { describeDomainError } from '../domain/errors'
import { displayUnit, normalizeScalar, resolveQuantity } from '../domain/units'
import type { Parameter, Scalar } from '../domain/model'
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

export function TextField({ label, value, set, required = true, path, onBlur }: {
  label: string; value: string; set: (value: string) => void; required?: boolean; path?: string; onBlur?: () => void
}) {
  const describedBy = useFieldIssue(path)?.id
  return <Field label={label} path={path}><input aria-label={label} aria-invalid={describedBy ? true : undefined}
    aria-describedby={describedBy} value={value} required={required} onChange={e => set(e.target.value)} onBlur={onBlur}/></Field>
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

export interface QuantityEditor {
  change: (id: string, value: string) => void
  navigate: (target: Destination) => void
  uses: (id: string) => (Destination & {label: string})[]
}
export const QuantityContext = createContext<QuantityEditor | null>(null)
type ScalarProps = { label: string; value: Scalar; set: (v: Scalar) => void; parameters: Parameter[]; unit?: string; path?: string; depth?: number }
const operations = [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷']] as const

export function formulaText(value: Scalar, parameters: Parameter[]): string {
  if (typeof value === 'string') return value
  if ('param' in value) return parameters.find(p => p.id === value.param)?.label ?? tr('Величина удалена', 'Quantity removed')
  const sign = operations.find(([op]) => op === value.op)![1]
  return '(' + formulaText(value.left, parameters) + ' ' + sign + ' ' + formulaText(value.right, parameters) + ')'
}

export function ScalarField({ label, value, set, parameters, unit, path, depth = 0 }: ScalarProps) {
  const editor = useContext(QuantityContext)
  const issue = useFieldIssue(depth === 0 ? path : undefined)
  const [changeSource, setChangeSource] = useState(false)
  const [editFormula, setEditFormula] = useState(false)
  const sourceId = useId()
  const formulaId = useId()
  const source = typeof value === 'string' ? 'number' : 'param' in value ? 'p:' + value.param : 'formula'
  const expression = typeof value === 'object' && 'op' in value ? value : undefined
  const bound = typeof value === 'object' && 'param' in value ? parameters.find(p => p.id === value.param) : undefined
  const linked = bound && editor
  const linkedUses = changeSource && bound && editor ? editor.uses(bound.id).filter(use => use.path !== path) : []
  const fieldUnit = unit && displayUnit(unit)
  const sourceUnit = bound && displayUnit(bound.unit || unit || '')
  const unitSuffix = ', ' + fieldUnit
  const caption = linked && fieldUnit && label.endsWith(unitSuffix) ? label.slice(0, -unitSuffix.length) : label
  const sourceLabel = tr('Как задано поле «{{0}}»', 'How “{{0}}” is set', label)
  let unitIssue = ''
  if (unit !== undefined && typeof value === 'object') {
    try { normalizeScalar(value, parameters, unit) } catch (err) { unitIssue = describeDomainError(err) }
  }
  const candidates = !changeSource || unit === undefined ? parameters : parameters.filter(p => {
    if (p === bound) return true
    try { normalizeScalar({param: p.id}, [p], unit); return true } catch { return false }
  })
  function choose(next: string) {
    if (next === 'formula') { set({ op: 'add', left: value, right: '0' }); setEditFormula(true) }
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
  return <fieldset className="wb-scalar aw-scalar" data-field={depth === 0 ? path : undefined} tabIndex={-1}
    aria-label={caption === label ? undefined : label} aria-describedby={issue?.id}><legend>{caption}</legend>
    {typeof value === 'string' && <div className="aw-literal">
      <input aria-label={label} aria-invalid={issue ? true : undefined} aria-describedby={issue?.id} value={value} required onChange={e => set(e.target.value)}/>
      <button type="button" aria-label={sourceLabel} title={tr('Выбрать величину или формулу', 'Choose a quantity or formula')}
        aria-expanded={changeSource} aria-controls={sourceId} onClick={() => setChangeSource(!changeSource)}>{tr('Число', 'Number')} <span aria-hidden="true">⌄</span></button>
    </div>}
    {bound && editor && <div className="aw-linked">
      {!bound.given && <small>{tr('Пробное значение', 'Trial value')}</small>}
      <div className="aw-linked-row">
        <div className="aw-linked-amount">
          <input aria-label={bound.label + (sourceUnit ? ', ' + sourceUnit : '')}
            aria-invalid={issue ? true : undefined} aria-describedby={issue?.id} value={bound.value} required
            onChange={e => editor.change(bound.id, e.target.value)}/>
          {sourceUnit && <span aria-hidden="true">{sourceUnit}</span>}
        </div>
        <button type="button" className="aw-source-toggle aw-linked-source" aria-label={sourceLabel}
          aria-expanded={changeSource} aria-controls={sourceId} onClick={() => setChangeSource(!changeSource)}>
          {tr('Источник', 'Source')} <Icon name="chevron" size={14}/>
        </button>
      </div>
    </div>}
    {unitIssue && <small role="status" className="wb-error">{unitIssue}</small>}
    {source.startsWith('p:') && !bound && <span className="wb-error">{tr('Эта величина удалена. Выберите число, величину или формулу.', 'This quantity was removed. Choose a number, a quantity, or a formula.')}</span>}
    {expression && <div className="aw-expression">
      <span>{formulaText(expression, parameters).slice(1,-1)}</span>
      <button type="button" className="wb-text" aria-controls={formulaId} aria-expanded={editFormula}
        onClick={() => setEditFormula(!editFormula)}>{editFormula ? tr('Скрыть формулу', 'Hide formula') : tr('Изменить формулу', 'Edit formula')}</button>
    </div>}
    {typeof value !== 'string' && !linked && <button type="button" className="aw-source-toggle" aria-label={sourceLabel}
      aria-expanded={changeSource} aria-controls={sourceId} onClick={() => setChangeSource(!changeSource)}>
      {expression ? tr('Задано формулой', 'Defined by a formula') : tr('Связано с величиной', 'Linked to a quantity')} <span aria-hidden="true">⌄</span>
    </button>}
    {changeSource && <div id={sourceId} className="aw-source-panel">
      {bound && editor && <div className="aw-source-owner">
        <strong>{bound.label}</strong>
        <button type="button" className="aw-link" onClick={() => editor.navigate({section:'Величины', parameter:bound.id, path:bound.id + '.value'})}>{tr('Настройки величины', 'Quantity settings')}</button>
      </div>}
      <SelectFace text={tr('Изменить источник', 'Change source')}><select aria-label={sourceLabel} value="" onChange={e => choose(e.target.value)}>
        <option value="" disabled>{tr('Изменить источник', 'Change source')}</option>
        {source !== 'number' && <option value="number">{tr('Число', 'Number')}</option>}
        {candidates.some(p => p !== bound) && <optgroup label={tr('Величины задачи', 'Problem quantities')}>
          {candidates.filter(p => p !== bound).map(p => <option key={p.id} value={'p:' + p.id}>{p.label}</option>)}
        </optgroup>}
        {depth < 4 && !expression && <option value="formula">{tr('Формула', 'Formula')}</option>}
      </select></SelectFace>
      {editor && linkedUses.length > 0 && <div className="aw-uses"><small>{tr('Где ещё изменится значение', 'Where else this value will change')}</small>
        {linkedUses.map(use => <button type="button" className="aw-link" key={use.path}
          onClick={() => editor.navigate(use)}>{use.label}</button>)}
      </div>}
    </div>}
    <FieldIssueMessage issue={issue}/>
    {expression && editFormula && <div className="wb-formula" id={formulaId}>
      <ScalarField label={tr('Первое значение', 'First value')} value={expression.left} set={v => set({ ...expression, left: v })} parameters={parameters} depth={depth + 1} path={path}/>
      <Choice label={tr('Действие', 'Operation')} value={expression.op} set={op => set({ ...expression, op: op as typeof expression.op })} options={operations}/>
      <ScalarField label={tr('Второе значение', 'Second value')} value={expression.right} set={v => set({ ...expression, right: v })} parameters={parameters} depth={depth + 1} path={path}/>
    </div>}
  </fieldset>
}
