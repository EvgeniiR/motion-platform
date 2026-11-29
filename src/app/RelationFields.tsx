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
  return <fieldset className="wb-group"><legend>Допустимые значения{unit && ' (' + unit + ')'}</legend>
    <div className="wb-fields">{(['min', 'max'] as const).map(side => {
      const lower = side === 'min'
      const flag = lower ? 'minExclusive' : 'maxExclusive'
      return <div key={side}>
        <TextField path={parameter.id + '.' + side} label={lower ? 'Нижняя граница' : 'Верхняя граница'} value={domain[side] ?? ''} required={false} set={v => bound(side, v)}/>
        <label className="wb-check"><input type="checkbox" disabled={domain[side] === undefined}
          checked={domain[flag] ?? false} onChange={e => set({...domain, [flag]: e.target.checked})}/>
          {lower ? 'Строго больше' : 'Строго меньше'}</label>
      </div>
    })}</div>
    <label className="wb-check" data-field={parameter.id + '.integer'}><input type="checkbox" checked={!!domain.integer} onChange={e => {
      const next = {...domain}
      if (e.target.checked) next.integer = true
      else delete next.integer
      set(Object.keys(next).length ? next : undefined)
    }}/>Только целые значения</label>
  </fieldset>
}

export function RelationFields({lesson, set}: {lesson: Lesson; set: (next: Relation[]) => void}) {
  const relations = lesson.relations ?? []
  function update(id: string, change: Partial<Relation>) {
    set(relations.map(relation => relation.id === id ? {...relation, ...change} : relation))
  }
  return <>
    {relations.map((relation, index) => <fieldset className="wb-group" key={relation.id}><legend>Равенство {index + 1}</legend>
      <TextField path={relation.id + '.label'} label="Что связывает равенство" value={relation.label ?? ''} required={false} set={label => update(relation.id, {label:label || undefined})}/>
      <UnitField path={relation.id + '.unit'} label="Единица обеих частей" value={relation.unit} required={false} set={unit => update(relation.id, {unit})}/>
      <div className="wb-fields">
        <ScalarField path={relation.id + '.left'} unit={relation.unit} label="Левая часть"  value={relation.left} parameters={lesson.parameters} set={left => update(relation.id, {left})}/>
        <ScalarField path={relation.id + '.right'} unit={relation.unit} label="Правая часть"  value={relation.right} parameters={lesson.parameters} set={right => update(relation.id, {right})}/>
      </div>
      <button type="button" className="wb-text" onClick={() => set(relations.filter(r => r.id !== relation.id))}>Удалить равенство</button>
    </fieldset>)}
    <button type="button" className="wb-secondary" onClick={() => {
      const first = lesson.parameters[0]
      set([...relations, {
        id: newId('relation'), left: first ? {param: first.id} : '0', right: '0',
        unit: first?.unit ?? sceneUnits(lesson.scene).quantity,
      }])
    }}>Добавить равенство</button>
  </>
}

export function ParameterTargetField({lesson, value, set}: {lesson: Lesson; value: string; set: (id: string) => void}) {
  return <Choice path="question.paramId" label="Искомая величина" value={value} set={set}
    options={lesson.parameters.map(p => [p.id, p.label])}/>
}

export function IllustrationNotice({lesson, simulation}: {lesson: Lesson; simulation: Simulation}) {
  const issues = useMemo(() => illustrationIssues(lesson, simulation), [lesson, simulation])
  if (!issues.length) return null
  return <details className="wb-unreached" data-testid="illustration-mismatch">
    <summary>Значения на сцене расходятся с условиями задачи</summary>
    <ul>{issues.map(issue => {
      let label: string
      if (issue.kind === 'domain') {
        const parameter = lesson.parameters.find(p => p.id === issue.id)!
        label = parameter.label + ' вне допустимых границ.'
      } else if (issue.kind === 'graph') {
        const actor = lesson.scene.actors.find(a => a.stages.some(s => s.id === issue.id))
        label = 'Пробное движение участника «' + (actor?.name ?? '') + '» расходится с вершиной заданного графика.'
      } else if (issue.kind === 'eventFact') {
        const index = lesson.eventFacts!.findIndex(fact => fact.id === issue.id) + 1
        label = 'Измерение по этапам ' + index + ' расходится с движением на сцене.'
      } else if (issue.kind === 'observation') {
        const observation = lesson.observations!.find(o => o.id === issue.id)!
        label = 'Данное измерение на ' + observation.minutes + ' мин расходится со сценой.'
      } else {
        const index = lesson.relations!.findIndex(relation => relation.id === issue.id) + 1
        label = 'Равенство ' + index + (issue.kind === 'undefinedRelation'
          ? ' содержит деление на ноль при этой подстановке.'
          : ' не выполняется при этой подстановке.')
      }
      return <li key={issue.kind + ':' + issue.id}>{label}</li>
    })}</ul>
  </details>
}
