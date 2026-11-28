import { Fragment, type ReactNode } from 'react'
import { workRunLabel } from '../content/workComparisonText'
import { resolveStatementQuantity } from '../content/statementNodes'
import { conventionalClockStart } from '../domain/clock'
import { declaredGraphSegments } from '../domain/graphMotion'
import { isAccumulation, isCyclic, type Actor, type GraphQuantity, type Lesson, type Scalar } from '../domain/model'
import { q } from '../domain/rational'
import { displayUnit, sceneUnits } from '../domain/units'
import { graphAxes, GraphGrid } from '../graphAuthoring/GraphPaper'
import { Figure } from '../scene/Figures'
import { exact } from '../timeline/labels'

function MotionGraph({lesson, actor, quantity}: {lesson: Lesson; actor: Actor; quantity: GraphQuantity}) {
  const segments = declaredGraphSegments(lesson, actor.id, quantity)
  const vertices = segments.flatMap(({minutes,graph}) => [
    {minutes, value:graph.from}, {minutes:graph.endMinutes, value:graph.to},
  ])
  const points = [...new Map(vertices.map(point => [point.minutes + '/' + point.value, point])).values()]
  const axis = graphAxes(points, 368, .84)
  const label = quantity === 'position' ? 'Координата x' : 'Путь s'
  const unit = displayUnit(lesson.scene.unit)
  return <figure className="variant-graph">
    <figcaption>{actor.name} · {label}, {unit}</figcaption>
    <svg className="variant-graph-plot" viewBox={`0 0 ${axis.width} ${axis.height}`} role="img" aria-label={label + ' от времени'}>
      <GraphGrid axis={axis} labelScale={.84}/>
      {segments.map(({minutes, graph, stageId}) => <line key={stageId} className="variant-segment"
        x1={axis.x(q(minutes))} y1={axis.y(q(graph.from))} x2={axis.x(q(graph.endMinutes))} y2={axis.y(q(graph.to))}/>)}
      {points.map(({minutes,value},i) => <circle key={i} cx={axis.x(q(minutes))} cy={axis.y(q(value))} r="2.7"/>)}
    </svg>
    <div className="variant-axis-label">Время t, мин</div>
    <p className="variant-vertices">Вершины (мин, {unit}) {points.map(({minutes,value}) => '(' + exact(q(minutes)) + '; ' + exact(q(value)) + ')').join(', ')}</p>
  </figure>
}

function DataRows({title,rows,graphic}: {title:string; rows:readonly [string, string][]; graphic?:ReactNode}) {
  return <figure className="variant-premises"><figcaption>{title}</figcaption>
    <div className="variant-facts-body">{graphic}
      <dl>{rows.map(([label,value],i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  </figure>
}

function StartingClock({time}: {time:string}) {
  const [hour, minute] = time.split(':').map(Number)
  return <svg role="img" aria-label={'Начало отсчёта ' + time} className="variant-start-clock" viewBox="-31 -31 62 62">
    <circle r="28" fill="none" stroke="currentColor"/>
    {Array.from({length:12},(_,i) => <path key={i} d="M0 -27v3" transform={`rotate(${i*30})`} stroke="currentColor"/>)}
    <path d="M0 0v-15" transform={`rotate(${hour*30 + minute/2})`} stroke="currentColor" strokeWidth="3.5"/>
    <path d="M0 0v-22" transform={`rotate(${minute*6})`} stroke="currentColor" strokeWidth="1.8"/>
    <circle r="2.2"/>
  </svg>
}

// Only read the authored initial setup and measurements. A proved solution can
// still contain the very unknown that the pupil must find.
function InitialData({lesson}: {lesson:Lesson}) {
  const {scene,workComparison,question} = lesson
  const units = sceneUnits(scene)
  const amount = (value:Scalar,unit = units.quantity) => resolveStatementQuantity(lesson,value,unit).text
  const rows: [string,string][] = []
  if (workComparison) {
    for (const fact of workComparison.facts) {
      const label = fact.kind === 'completion' ? workRunLabel(lesson,fact.run)
        : workRunLabel(lesson,fact.longer) + ' дольше на'
      rows.push([label, amount(fact.value,fact.unit)])
    }
    return <DataRows title="Время в опытах" rows={rows}/>
  }
  if (isAccumulation(scene.environment)) {
    rows.push([scene.environment === 'tank' ? 'Начальный объём' : 'Выполнено в начале', amount(scene.initialStock ?? '0')])
    if (question.kind === 'stockTarget') rows.push(['Цель',amount(question.target)])
    if (scene.environment === 'tank') rows.push(['Вместимость',amount(scene.extent)])
    return <DataRows title={scene.environment === 'tank' ? 'Заполнение ёмкости' : 'Выполнение работы'} rows={rows}/>
  }
  const clock = conventionalClockStart(lesson)
  if (clock) return <DataRows title="Начало отсчёта" rows={[['На часах',clock]]} graphic={<StartingClock time={clock}/>}/>
  if (isCyclic(scene.environment)) rows.push([scene.environment === 'ring' ? 'Длина круга' : 'Полный оборот',amount(scene.extent)])
  for (const mark of scene.landmarks) rows.push([mark.label,amount(mark.at)])
  for (const actor of scene.actors) {
    const label = actor.glyph === 'train' && actor.length ? actor.name + ' · правый конец' : actor.name
    rows.push([label,amount(actor.initial)])
  }
  const actors = scene.actors.filter(actor => ['boat','raft','train','cyclist','runner','car'].includes(actor.glyph))
  const graphic = actors.length > 0 && <div className="variant-route-symbols" aria-hidden="true">
    {actors.map(actor => <svg key={actor.id} viewBox="-41 -65 82 70"><Figure glyph={actor.glyph} vessel={actor.vessel}/></svg>)}
  </div>
  return <DataRows title={isCyclic(scene.environment) ? 'Начальные положения на круге' : 'Отметки и начальные координаты'}
    rows={rows} graphic={graphic}/>
}

export function CardFigures({lesson,drawing}:{lesson:Lesson; drawing:boolean}) {
  const graphs = lesson.scene.actors.flatMap(actor => {
    const quantities = [...new Set(actor.stages.flatMap(stage => stage.graph ? [stage.graph.quantity] : []))]
    return quantities.map(quantity => <MotionGraph key={actor.id + quantity} {...{lesson,actor,quantity}}/>)
  })
  return <Fragment>{graphs}{drawing && (graphs.length === 0 || lesson.scene.landmarks.length > 0) && <InitialData lesson={lesson}/>}</Fragment>
}
