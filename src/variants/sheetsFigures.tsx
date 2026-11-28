import { Fragment, type ReactNode } from 'react'
import { workRunLabel } from '../content/workComparisonText'
import { graphRunEnd, resolveStatementAtom, resolveStatementQuantity } from '../content/statementNodes'
import { conventionalClockStart } from '../domain/clock'
import { declaredGraphSegments } from '../domain/graphMotion'
import { isAccumulation, isCyclic, parameterIds, type Actor, type GraphQuantity, type Lesson, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { graphAxes, GraphGrid } from '../graphAuthoring/GraphPaper'
import { Figure } from '../scene/Figures'
import { angle, coordinate, roundPoint } from '../scene/projection'
import { exact } from '../timeline/labels'

function MotionGraph({lesson,actor,quantity,statement}: {lesson:Lesson; actor:Actor; quantity:GraphQuantity; statement:string}) {
  const segments = declaredGraphSegments(lesson, actor.id, quantity)
  const vertices = segments.flatMap(({minutes,graph}) => [
    {minutes, value:graph.from}, {minutes:graph.endMinutes, value:graph.to},
  ])
  const points = [...new Map(vertices.map(point => [point.minutes + '/' + point.value, point])).values()]
  const axis = graphAxes(points, 368, .84)
  const label = quantity === 'position' ? 'Координата x' : 'Путь s'
  const unit = displayUnit(lesson.scene.unit)
  let hasAllVerticesInText = true
  for (let index = 0; index < actor.stages.length; index++) {
    const stage = actor.stages[index]
    if (stage.graph?.quantity !== quantity) continue
    const end = graphRunEnd(actor.stages,index)
    const ref = {kind:'stage', field:'graph', actorId:actor.id, stageId:stage.id} as const
    const group = resolveStatementAtom(lesson,{...ref,untilStageId:actor.stages[end+1]?.id})
    if (group.status === 'resolved' && statement.includes(group.text)) index = end
    else if (!statement.includes(resolveStatementAtom(lesson,ref).text)) hasAllVerticesInText = false
  }
  return <figure className="variant-graph">
    <figcaption>{actor.name} · {label}, {unit}</figcaption>
    <svg className="variant-graph-plot" viewBox={`0 0 ${axis.width} ${axis.height}`} role="img" aria-label={label + ' от времени'}>
      <GraphGrid axis={axis} labelScale={.84}/>
      {segments.map(({minutes, graph, stageId}) => <line key={stageId} className="variant-segment"
        x1={axis.x(q(minutes))} y1={axis.y(q(graph.from))} x2={axis.x(q(graph.endMinutes))} y2={axis.y(q(graph.to))}/>)}
      {points.map(({minutes,value},i) => <circle key={i} cx={axis.x(q(minutes))} cy={axis.y(q(value))} r="2.7"/>)}
    </svg>
    <div className="variant-axis-label">Время t, мин</div>
    {!hasAllVerticesInText && <p className="variant-vertices">Вершины (мин, {unit}) {points.map(({minutes,value}) => '(' + exact(q(minutes)) + '; ' + exact(q(value)) + ')').join(', ')}</p>}
  </figure>
}

type DataRow = [label:string, value:string, actor?:Actor]
function DataRows({title,rows,graphic,track}: {title:string; rows:DataRow[]; graphic?:ReactNode; track?:ReactNode}) {
  return <figure className="variant-premises"><figcaption>{title}</figcaption>
    {track}<div className="variant-facts-body">{graphic}
      <dl>{rows.map(([label,value,actor],i) => <div key={i}><dt>{actor && <svg aria-hidden="true" className="variant-actor-symbol"
        viewBox="-41 -65 82 70"><Figure glyph={actor.glyph} vessel={actor.vessel}/></svg>}{label}</dt><dd>{value}</dd></div>)}</dl>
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

function RouteTrack({points,unit}:{points:Rational[];unit:string}) {
  const sorted = [...points].sort((a,b) => a.cmp(b))
  const lo = sorted[0], hi = sorted.at(-1)
  if (!lo || !hi || lo.cmp(hi) === 0) return null
  return <svg className="variant-route-track" viewBox="0 0 300 28" role="img" aria-label={'Ось начальных координат, ' + unit}>
    <path d="M12 8H281l-5-3m5 3-5 3" stroke="currentColor" fill="none"/>
    {sorted.map((point,i) => <circle key={i} r="2.5" cx={coordinate(point,lo,hi,18,260)} cy="8"/>)}
    <text x="12" y="24">{exact(lo)}</text><text x="260" y="24" textAnchor="end">{exact(hi)}</text>
    <text x="288" y="11">x</text>
  </svg>
}

function RingTrack({points,extent}:{points:Rational[];extent:Rational|undefined}) {
  if (!extent || extent.cmp(0) <= 0 || !points.length) return null
  return <svg className="variant-start-clock" viewBox="-34 -34 68 68" role="img" aria-label="Отметки и исходные положения на круге">
    <circle r="24" fill="none" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M0 -28v7" stroke="currentColor"/><text x="0" y="-29" textAnchor="middle" fontSize="8">0</text>
    {points.map((value,i) => {
      const point = roundPoint(angle(value,extent),24)
      return <circle key={i} r="2.8" cx={point.x} cy={point.y}/>
    })}
  </svg>
}

function StockDiagram({initial,capacity,tank}:{initial?:Rational;capacity?:Rational;tank:boolean}) {
  if (!initial || !capacity || capacity.cmp(0)<=0 || initial.cmp(0)<0 || initial.cmp(capacity)>0) return null
  const height = initial.div(capacity).toNumber()*36
  return <svg className="variant-start-stock" viewBox="0 0 49 45" role="img" aria-label={tank ? 'Начальное заполнение ёмкости' : 'Выполненная в начале доля работы'}>
    <rect x="5" y={40-height} width="39" height={height} fill="#c6cec8"/>
    <path d={tank ? 'M5 4v36h39V4' : 'M5 4h39v36H5Z'} fill="none" stroke="currentColor" strokeWidth="1.4"/>
  </svg>
}

// Only read the authored initial setup and measurements. A proved solution can
// still contain the very unknown that the pupil must find.
function InitialData({lesson}: {lesson:Lesson}) {
  const {scene,workComparison,question} = lesson
  const units = sceneUnits(scene)
  const amount = (value:Scalar,unit = units.quantity) => resolveStatementQuantity(lesson,value,unit).text
  const givens = lesson.parameters.filter(parameter => parameter.given)
  const known = (value:Scalar) => parameterIds(value).every(id => givens.some(parameter => parameter.id === id))
    ? resolveQuantity(value,givens,units.quantity) : undefined
  const rows: DataRow[] = []
  if (workComparison) {
    for (const fact of workComparison.facts) {
      const label = fact.kind === 'completion' ? workRunLabel(lesson,fact.run)
        : workRunLabel(lesson,fact.longer) + ' дольше на'
      rows.push([label, exact(q(fact.value)) + ' ' + displayUnit(fact.unit)])
    }
    return <DataRows title="Время в опытах" rows={rows}/>
  }
  if (isAccumulation(scene.environment)) {
    rows.push([scene.environment === 'tank' ? 'Начальный объём' : 'Выполнено в начале', amount(scene.initialStock ?? '0')])
    if (question.kind === 'stockTarget') rows.push(['Цель',amount(question.target)])
    if (scene.environment === 'tank' && (question.kind !== 'stockTarget' || amount(question.target) !== amount(scene.extent)))
      rows.push(['Вместимость',amount(scene.extent)])
    for (const actor of scene.actors) {
      for (const stage of actor.stages) {
        const start = resolveStatementAtom(lesson,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'}).text
        rows.push([actor.name + ' · ' + start, amount(stage.rate,units.rate)])
      }
    }
    const tank = scene.environment === 'tank'
    const capacity = tank ? scene.extent : question.kind === 'stockTarget' ? question.target : undefined
    const graphic = capacity !== undefined && <StockDiagram tank={tank} initial={known(scene.initialStock ?? '0')} capacity={known(capacity)}/>
    return <DataRows title={tank ? 'Заполнение ёмкости' : 'Выполнение работы'} rows={rows} graphic={graphic}/>
  }
  const clock = conventionalClockStart(lesson)
  if (clock) return <DataRows title="Начало отсчёта" rows={[['На часах',clock]]} graphic={<StartingClock time={clock}/>}/>
  if (isCyclic(scene.environment)) rows.push([scene.environment === 'ring' ? 'Длина круга' : 'Полный оборот',amount(scene.extent)])
  for (const mark of scene.landmarks) rows.push([mark.label,amount(mark.at)])
  for (const actor of scene.actors) {
    const label = actor.glyph === 'train' && actor.length ? actor.name + ' · правый конец' : actor.name
    rows.push([label,amount(actor.initial),isCyclic(scene.environment) ? undefined : actor])
  }
  const starts = [...scene.landmarks.map(mark => mark.at), ...scene.actors.map(actor => actor.initial)]
  const points = starts.map(known).filter((value):value is Rational => value !== undefined)
  if (isCyclic(scene.environment)) return <DataRows title="Начальные положения на круге" rows={rows}
    graphic={<RingTrack points={points} extent={known(scene.extent)}/>}/>
  return <DataRows title={'Отметки и начальные координаты · x, ' + displayUnit(units.quantity)} rows={rows}
    track={<RouteTrack points={points} unit={displayUnit(units.quantity)}/>}/>
}

export function CardFigures({lesson,drawing,statement}:{lesson:Lesson; drawing:boolean; statement:string}) {
  const graphs = lesson.scene.actors.flatMap(actor => {
    const quantities = [...new Set(actor.stages.flatMap(stage => stage.graph ? [stage.graph.quantity] : []))]
    return quantities.map(quantity => <MotionGraph key={actor.id + quantity} {...{lesson,actor,quantity,statement}}/>)
  })
  return <Fragment>{graphs}{drawing && (graphs.length === 0 || lesson.scene.landmarks.length > 0) && <InitialData lesson={lesson}/>}</Fragment>
}
