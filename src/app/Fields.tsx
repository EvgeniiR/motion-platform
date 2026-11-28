import type { ReactNode } from 'react'
import { displayUnit } from '../domain/units'
import type { Parameter, Scalar } from '../domain/model'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="wb-field"><span>{label}</span>{children}</label>
}

export function TextField({ label, value, set, required = true }: {
  label: string; value: string; set: (value: string) => void; required?: boolean
}) {
  return <Field label={label}><input value={value} required={required} onChange={e => set(e.target.value)} /></Field>
}

export function Choice({ label, value, set, options }: {
  label: string; value: string; set: (value: string) => void; options: readonly (readonly [string, string])[]
}) {
  return <Field label={label}><select aria-label={label} value={value} onChange={e => set(e.target.value)}>
    {options.every(([id]) => id !== value) && <option value={value}>Выберите из списка</option>}
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select></Field>
}

type ScalarProps = { label: string; value: Scalar; set: (v: Scalar) => void; parameters: Parameter[]; editParameter?: (id:string, value:string) => void; depth?: number }
const operations = [['add', '+'], ['sub', '−'], ['mul', '×'], ['div', '÷']] as const

export function ScalarField({ label, value, set, parameters, editParameter, depth = 0 }: ScalarProps) {
  const source = typeof value === 'string' ? 'number' : 'param' in value ? 'p:' + value.param : 'formula'
  const expression = typeof value === 'object' && 'op' in value ? value : undefined
  const bound = typeof value === 'object' && 'param' in value ? parameters.find(p => p.id === value.param) : undefined
  function choose(next: string) {
    if (next === 'formula') set({ op: 'add', left: value, right: '0' })
    else if (next.startsWith('p:')) set({ param: next.slice(2) })
    else set('0')
  }
  return <fieldset className="wb-scalar"><legend>{label}</legend>
    <div className="wb-scalar-line">
      {typeof value === 'string' && <input aria-label={label} value={value} required onChange={e => set(e.target.value)} />}
      <select aria-label={'Источник · ' + label} value={source} onChange={e => choose(e.target.value)}>
        <option value="number">Число</option>
        {parameters.map(p => <option key={p.id} value={'p:' + p.id}>{p.label}</option>)}
        {(depth < 4 || expression) && <option value="formula">Формула</option>}
      </select>
    </div>
    {bound && editParameter && <div className="wb-bound">
      <TextField label={bound.label + (bound.unit ? ', ' + displayUnit(bound.unit) : '')} value={bound.value} set={v => editParameter(bound.id, v)}/>
      <small>{bound.given ? 'Общая величина из условия' : 'Подстановка для иллюстрации'}</small>
    </div>}
    {expression && <div className="wb-formula">
      <ScalarField label="Первое значение" value={expression.left} set={v => set({ ...expression, left: v })} parameters={parameters} editParameter={editParameter} depth={depth + 1} />
      <Choice label="Действие" value={expression.op} set={op => set({ ...expression, op: op as typeof expression.op })} options={operations} />
      <ScalarField label="Второе значение" value={expression.right} set={v => set({ ...expression, right: v })} parameters={parameters} editParameter={editParameter} depth={depth + 1} />
    </div>}
  </fieldset>
}
