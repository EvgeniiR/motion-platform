import type {Lesson} from '../domain/model'
import {q, type Rational} from '../domain/rational'
import type {Simulation} from '../domain/simulation'
import {displayUnit, unitConversion} from '../domain/units'
import type {ProvenCase} from '../solver/facts'
import {exact} from '../timeline/labels'

interface Choice {index:number; evidence:ProvenCase}

export function CaseSceneControls({selected, choices, select, close, lesson, simulation, seek}: {
  selected:Choice; choices:Choice[]; select:(value:ProvenCase) => void; close:() => void
  lesson:Lesson; simulation:Simulation; seek:(time:Rational) => void
}) {
  const completions = selected.evidence.checks.flatMap(check => check.soloTimes.flatMap((term, index) => {
    const actor = lesson.scene.actors.find(person => person.id === term.actorId)
    const start = simulation.events.find(event => event.actorId === term.actorId)
    const factor = unitConversion(term.unit, 'min')
    if (!actor || !start || !factor) return []
    const time = start.time.add(q(term.duration).mul(factor))
    if (time.cmp(simulation.duration) > 0) return []
    const frame = simulation.stateAt(time).actors.find(person => person.id === actor.id)
    if (!frame || frame.distance.cmp(term.amount) !== 0) return []
    const amount = exact(q(term.amount)) + ' ' + displayUnit(lesson.scene.unit)
    const duration = exact(q(term.duration)) + ' ' + displayUnit(term.unit)
    return [{key:check.relationId + '/' + index, amount, label:actor.name + ' · ' + duration, time}]
  }))
  const sameAmount = completions.every(cue => cue.amount === completions[0].amount)
  return <div className="cp-case-toolbar">
    <label>Проверка варианта
      <select data-case-picker aria-label="Вариант на сцене" value={selected.index} onChange={event => {
        const option = choices.find(item => item.index === Number(event.target.value))
        if (option) select(option.evidence)
      }}>{choices.map(option => <option key={option.index} value={option.index}>{option.evidence.label}</option>)}</select>
    </label>
    <button type="button" className="wb-text" onClick={close}>К условию</button>
    {completions.length > 0 && <div className="cp-case-times" role="group" aria-label="Показать готовую партию на сцене">
      <span>{sameAmount ? 'Время на ' + completions[0].amount : 'Время на партию'}</span>
      {completions.map(cue => <button key={cue.key} type="button" className="cp-replay" onClick={() => seek(cue.time)}>
        {cue.label}{!sameAmount && ' · ' + cue.amount}
      </button>)}
    </div>}
  </div>
}
