import { tr } from '../i18n/messages'
import { useMemo } from 'react'
import { illustrationIssues } from '../domain/illustration'
import type { Lesson, Parameter, ParameterDomain, Relation } from '../domain/model'
import type { Simulation } from '../domain/simulation'
import { displayUnit, sceneUnits } from '../domain/units'
import { Choice, ScalarField, TextField, UnitField } from './Fields'
import { newId } from './labels'

export function ParameterDomainFields({parameter, set}: {
  parameter: Parameter
  set: (next?: ParameterDomain) => void
}) {
  const domain = parameter.domain ?? {}
  const unit = displayUnit(parameter.unit)
  function bound(side: 'min' | 'max', value: string) {
    const next = {...domain}
    if (value) next[side] = value
    else {
      delete next[side]
      delete next[side === 'min' ? 'minExclusive' : 'maxExclusive']
    }
    set(next.min !== undefined || next.max !== undefined || next.integer ? next : undefined)
  }
  return <fieldset className="wb-group"><legend>{tr('Допустимые значения', 'Allowed values')}{unit && ' (' + unit + ')'}</legend>
    <div className="wb-fields">{(['min', 'max'] as const).map(side => {
      const lower = side === 'min'
      const flag = lower ? 'minExclusive' : 'maxExclusive'
      return <div key={side}>
        <TextField path={parameter.id + '.' + side} label={lower ? tr('Нижняя граница', 'Lower bound') : tr('Верхняя граница', 'Upper bound')} value={domain[side] ?? ''} required={false} set={v => bound(side, v)}/>
        <label className="wb-check"><input type="checkbox" disabled={domain[side] === undefined}
          checked={domain[flag] ?? false} onChange={e => set({...domain, [flag]: e.target.checked})}/>
          {lower ? tr('Исключить нижнюю границу', 'Exclude the lower bound') : tr('Исключить верхнюю границу', 'Exclude the upper bound')}</label>
      </div>
    })}</div>
    <label className="wb-check" data-field={parameter.id + '.integer'}><input type="checkbox" checked={!!domain.integer} onChange={e => {
      const next = {...domain}
      if (e.target.checked) next.integer = true
      else delete next.integer
      set(Object.keys(next).length ? next : undefined)
    }}/>{tr('Только целые значения', 'Integers only')}</label>
  </fieldset>
}

export function RelationFields({lesson, set, focusField}: {lesson: Lesson; set: (next: Relation[]) => void; focusField: (path: string) => void}) {
  const relations = lesson.relations ?? []
  function update(id: string, change: Partial<Relation>) {
    set(relations.map(relation => relation.id === id ? {...relation, ...change} : relation))
  }
  return <>
    {relations.length === 0 && <p className="wb-hint aw-empty">{tr(
      'Добавьте равенство, если в задаче сказано, что две величины или выражения равны.',
      'Add an equation when the problem says two quantities or expressions are equal.')}</p>}
    {relations.map((relation, index) => <fieldset className="wb-group" key={relation.id}><legend>{tr('Равенство {{0}}', 'Equation {{0}}', index + 1)}</legend>
      <TextField path={relation.id + '.label'} label={tr('Название равенства', 'Equation name')} value={relation.label ?? ''} required={false} set={label => update(relation.id, {label:label || undefined})}/>
      <UnitField path={relation.id + '.unit'} label={tr('Единица измерения в обеих частях', 'Unit of measure on both sides')} value={relation.unit} required={false} set={unit => update(relation.id, {unit})}/>
      <div className="wb-fields">
        <ScalarField path={relation.id + '.left'} unit={relation.unit} label={tr('Левая часть', 'Left side')}  value={relation.left} parameters={lesson.parameters} set={left => update(relation.id, {left})}/>
        <ScalarField path={relation.id + '.right'} unit={relation.unit} label={tr('Правая часть', 'Right side')}  value={relation.right} parameters={lesson.parameters} set={right => update(relation.id, {right})}/>
      </div>
      <button type="button" className="wb-text aw-remove" onClick={() => set(relations.filter(r => r.id !== relation.id))}>{tr('Удалить равенство', 'Remove equation')}</button>
    </fieldset>)}
    <button type="button" className="wb-secondary" onClick={() => {
      const first = lesson.parameters[0]
      const id = newId('relation')
      set([...relations, {
        id, left: first ? {param: first.id} : '0', right: '',
        unit: first?.unit ?? sceneUnits(lesson.scene).quantity,
      }])
      focusField(id + '.right')
    }}>{tr('Добавить равенство', 'Add equation')}</button>
  </>
}

export function ParameterTargetField({lesson, value, set}: {lesson: Lesson; value: string; set: (id: string) => void}) {
  return <Choice path="question.paramId" label={tr('Искомая величина', 'Quantity to find')} value={value} set={set}
    options={lesson.parameters.map(p => [p.id, p.label])}/>
}

export function IllustrationNotice({lesson, simulation}: {lesson: Lesson; simulation: Simulation}) {
  const issues = useMemo(() => illustrationIssues(lesson, simulation), [lesson, simulation])
  if (!issues.length) return null
  return <details className="wb-unreached" data-testid="illustration-mismatch">
    <summary>{tr('Значения на сцене расходятся с условиями задачи', 'Scene values differ from the problem givens')}</summary>
    <ul>{issues.map(issue => {
      let label: string
      if (issue.kind === 'domain') {
        const parameter = lesson.parameters.find(p => p.id === issue.id)!
        label = tr('{{0}} вне допустимых границ.', '{{0}} is outside its allowed range.', parameter.label)
      } else if (issue.kind === 'graph') {
        const actor = lesson.scene.actors.find(a => a.stages.some(s => s.id === issue.id))
        label = tr('Пробное движение участника «{{0}}» расходится с вершиной заданного графика.',
          'Trial motion for “{{0}}” differs from a vertex of the given graph.', actor?.name ?? '')
      } else if (issue.kind === 'eventFact') {
        const index = lesson.eventFacts!.findIndex(fact => fact.id === issue.id) + 1
        label = tr('Измерение по этапам {{0}} расходится с движением на сцене.',
          'Event measurement {{0}} differs from the motion in the scene.', index)
      } else if (issue.kind === 'observation') {
        const observation = lesson.observations!.find(o => o.id === issue.id)!
        label = tr('Данное измерение в момент {{0}} мин расходится со сценой.',
          'This measurement at {{0}} min differs from the scene.', observation.minutes)
      } else {
        const index = lesson.relations!.findIndex(relation => relation.id === issue.id) + 1
        label = issue.kind === 'undefinedRelation'
          ? tr('В равенстве {{0}} пробные значения приводят к делению на ноль.', 'The trial values cause division by zero in equation {{0}}.', index)
          : tr('Равенство {{0}} не выполняется при этих пробных значениях.', 'The trial values don’t satisfy equation {{0}}.', index)
      }
      return <li key={issue.kind + ':' + issue.id}>{label}</li>
    })}</ul>
  </details>
}
