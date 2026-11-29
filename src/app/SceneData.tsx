import { resolveStatementQuantity, resolveStatementReference } from '../content/statementBindings'
import { isAccumulation, type Lesson, type Scalar } from '../domain/model'
import { sceneUnits } from '../domain/units'
import { extentName, initialStockName, rateLabel, type Destination } from './authoringNavigation'
import { Icon } from './ui'

interface DataField extends Destination {
  path: string
  label: string
  value: string
}

export function SceneData({lesson, navigate}: {lesson: Lesson; navigate: (destination: Destination) => void}) {
  const {scene} = lesson
  const units = sceneUnits(scene)
  const stock = isAccumulation(scene.environment)
  function quantity(value: Scalar, unit: string) {
    try { return resolveStatementQuantity(lesson, value, unit).text }
    catch { return '—' }
  }
  const sceneFields: DataField[] = [
    {section:'Сцена', path:'extent', label:extentName(scene), value:quantity(scene.extent, units.quantity)},
  ]
  if (stock && !scene.independentStocks) sceneFields.push({section:'Сцена', path:'initialStock',
    label:initialStockName(scene), value:quantity(scene.initialStock ?? '0', units.quantity)})
  if (scene.environment === 'river' || (scene.environment === 'lake' && scene.current !== undefined))
    sceneFields.push({section:'Сцена', path:'current', label:'Скорость течения', value:quantity(scene.current ?? '0', units.rate)})
  const groups: {id: string; heading?: string; fields: DataField[]}[] = [
    {id:'scene', fields:sceneFields},
    ...scene.actors.map(actor => {
      const fields: DataField[] = []
      const add = (path: string, label: string, value: string) =>
        fields.push({section:'Участники', actor:actor.id, path, label, value})
      if (!stock || (scene.environment === 'work' && scene.independentStocks))
        add(actor.id + '.initial', stock ? 'Выполнено в начале' : 'Начальное положение', quantity(actor.initial, units.quantity))
      if (actor.current !== undefined) add(actor.id + '.current', 'Течение опыта', quantity(actor.current, units.rate))
      if (actor.length !== undefined) add(actor.id + '.length', 'Длина', quantity(actor.length, units.quantity))
      actor.stages.forEach((stage, index) => {
        const prefix = actor.stages.length > 1 ? 'Этап ' + (index + 1) + ' · ' : ''
        const {start, graph} = stage
        if (graph) {
          add(stage.id + '.rate', prefix + 'График движения', 'Ломаная')
          return
        }
        if (index > 0 || start.kind !== 'time' || start.minutes !== '0') {
          const path = 'minutes' in start ? 'minutes' : start.kind === 'distance' ? 'distance' : 'start'
          let value = '—'
          try { value = resolveStatementReference(lesson, {kind:'stage', actorId:actor.id, stageId:stage.id, field:'start'}).text }
          catch { /* The associated field remains editable in an incomplete draft. */ }
          add(stage.id + '.' + path, prefix + 'Начало', value)
        }
        const rate = rateLabel[scene.environment]
        add(stage.id + '.rate', prefix + rate[0].toUpperCase() + rate.slice(1), quantity(stage.rate, units.rate))
      })
      return {id:actor.id, heading:actor.name, fields}
    }),
  ]
  if (scene.landmarks.length > 0) groups.push({id:'landmarks', heading:'Отметки', fields:scene.landmarks.map(mark => ({
    section:'Отметки', path:mark.id + '.at', label:mark.label, value:quantity(mark.at, units.quantity),
  }))})
  return <>{groups.filter(group => group.fields.length > 0).map(({id, heading, fields}) =>
    <div className="aw-data-group" key={id}>
      {heading && <h4>{heading}</h4>}
      <ul className="aw-data-list">{fields.map(field => <li key={field.path}>
        <button type="button" className="aw-data-row" onClick={() => navigate(field)}>
          <span>{field.label}</span><strong>{field.value}</strong><Icon name="edit" size={16}/>
        </button>
      </li>)}</ul>
    </div>)}</>
}
