import { statementDirection } from '../content/statementNodes'
import { displayQuantityUnit, sceneUnits } from '../domain/units'
import type { Observation } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { velocityObservationLabel } from '../domain/velocityScene'
import { tr } from '../i18n/messages'
import { exact } from '../timeline/labels'
import type { TeachingDiagramProps } from './teachingDiagramTypes'

function amount(value: Rational, unit: string) {
  const suffix = displayQuantityUnit(unit, value)
  return exact(value) + (suffix && suffix !== '1' ? ' ' + suffix : '')
}

function includesTerm(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  return new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'iu').test(text)
}

function observationLabel({lesson, premises}: TeachingDiagramProps, quantity: Observation['quantity']) {
  if (quantity.kind === 'stock') return lesson.scene.environment === 'tank'
    ? tr('Объём воды','Water volume') : tr('Объём работы','Work completed')
  const actor = lesson.scene.actors.find(item => item.id === quantity.actorId)
  const velocity = velocityObservationLabel(lesson.scene, quantity.kind)
  if (velocity) return actor ? actor.name + ' · ' + velocity : velocity
  const trainEnd = actor?.glyph === 'train' && actor.length !== undefined && quantity.kind !== 'distance'
  const singleStage = trainEnd && actor.stages.length === 1 ? actor.stages[0] : undefined
  const rate = sceneUnits(lesson.scene).rate
  const explicitRate = actor && singleStage && premises.quantity(singleStage.rate, rate,
    {kind:'stage',actorId:actor.id,stageId:singleStage.id,field:'rate',absolute:true},true)
  const direction = explicitRate && singleStage && statementDirection(lesson,singleStage.rate,rate)
  const label = quantity.kind === 'distance' ? tr('Путь','Distance')
    : direction ? ((quantity.kind === 'leftEnd') === (direction > 0) ? tr('Хвост','Rear') : tr('Голова','Front'))
    : quantity.kind === 'leftEnd' ? tr('Левый конец','Left end') : trainEnd ? tr('Правый конец','Right end') : tr('Координата','Position')
  return actor ? actor.name + ' · ' + label : label
}

/** An observation has to appear with its time and reading in the verified condition. */
export function RecordedMeasurements(props: TeachingDiagramProps) {
  const {lesson,premises} = props
  const units = sceneUnits(lesson.scene)
  const sentences = premises.condition.split(/(?<=[.!?])\s+/u).filter(line => !line.trim().endsWith('?'))
  const records = (lesson.observations ?? []).flatMap(observation => {
    const minutes = q(observation.minutes)
    const seconds = minutes.mul(60)
    const times = [amount(minutes,units.time)]
    if (premises.automatic && observation.quantity.kind === 'leftEnd' && seconds.denominator === 1n) {
      times.push(amount(seconds,'s'))
    }
    const value = amount(q(observation.value),units.quantity)
    const time = times.find(label => sentences.some(line => includesTerm(line,label) && includesTerm(line,value)))
    return time ? [{observation,time,value}] : []
  })
  if (!records.length) return null
  return <figure className="problem-schematic teaching-diagram" data-schematic="observations">
    <figcaption>{tr('Данные измерений','Recorded measurements')}</figcaption>
    <table className="problem-schematic__observations">
      <thead><tr><th scope="col">{tr('Время','Time')}</th><th scope="col">{tr('Что измеряли','Quantity')}</th><th scope="col">{tr('Значение','Reading')}</th></tr></thead>
      <tbody>{records.map(({observation,time,value}) => <tr key={observation.id}>
        <td>{time}</td><td>{observationLabel(props,observation.quantity)}</td><td>{value}</td>
      </tr>)}</tbody>
    </table>
  </figure>
}

/** Stay with labeled givens when the condition does not determine a useful picture. */
export function BoundGivens({lesson,premises}: TeachingDiagramProps) {
  const {scene} = lesson
  const units = sceneUnits(scene)
  const schedule = scene.actors.flatMap(actor => {
    const rows = actor.stages.flatMap((stage,index) => {
      const trigger = premises.valueOf({kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'})
      const command = {kind:'stage',actorId:actor.id,stageId:stage.id,field:'rate'} as const
      const magnitude = {...command,absolute:true} as const
      const rate = stage.graph || stage.docked ? undefined : premises.has(magnitude)
        ? premises.quantity(stage.rate,units.rate,magnitude,true)
        : premises.has(command) ? premises.quantity(stage.rate,units.rate,command) : undefined
      const value = [trigger,rate].filter(Boolean).join(' · ')
      const stop = scene.environment === 'road' && index > 0 && trigger && !stage.graph &&
        (stage.docked || typeof stage.rate === 'string' && q(stage.rate).cmp(0) === 0)
      return value ? [{key:actor.id + ':' + stage.id,value,stop}] : []
    })
    return rows.map(({key,value,stop},index) => ({key,value,label:stop
      ? tr('{{0}} · остановка','{{0}} · stop',actor.name) : rows.length > 1
        ? tr('{{0}} · этап {{1}}','{{0}} · stage {{1}}',actor.name,index + 1) : actor.name}))
  })
  const landmarks = scene.landmarks.flatMap(mark => {
    const coordinate = premises.valueOf({kind:'landmark',markId:mark.id,field:'coordinate'})
    if (!coordinate || !premises.has({kind:'landmark',markId:mark.id,field:'name'})) return []
    return [{key:'landmark:' + mark.id,label:mark.label,value:coordinate}]
  })
  const parameters = lesson.parameters.flatMap(parameter => {
    if (!parameter.given || premises.usedParameters.has(parameter.id)) return []
    const value = premises.valueOf({kind:'parameter',paramId:parameter.id,field:'value'})
    return value ? [{key:'parameter:' + parameter.id,label:parameter.label,value}] : []
  })
  const rows = [...schedule, ...landmarks, ...parameters]
  if (!rows.length) return null
  return <figure className="problem-schematic teaching-diagram" data-schematic="givens">
    <figcaption>{tr('Величины из условия','Given quantities')}</figcaption>
    <dl className="problem-schematic__rows">
      {rows.map(({key,label,value}) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </figure>
}
