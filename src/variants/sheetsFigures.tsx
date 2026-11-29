import { tr } from '../i18n/messages'
import { Fragment, type ReactNode } from 'react'
import { workRunLabel } from '../content/workComparisonText'
import { graphRunEnd, resolveStatementAtom, resolveStatementQuantity } from '../content/statementNodes'
import { conventionalClockStart } from '../domain/clock'
import { declaredGraphSegments } from '../domain/graphMotion'
import { isAccumulation, isCyclic, parameterIds, type Actor, type GraphQuantity, type Lesson, type Scalar } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { graphAxes } from '../graphAuthoring/GraphPaper'
import { Figure } from '../scene/Figures'
import { angle, coordinate, roundPoint } from '../scene/projection'
import { exact } from '../timeline/labels'

// Give the two vertices used in the question their exact scale readings.
// A nearby regular tick gives way to the stated vertex. Very long or crowded
// coordinates remain available as exact pairs below the graph.
function paperTicks(regular:readonly Rational[], requested:Rational[], position:(v:Rational)=>number, horizontal:boolean) {
  const ticks:Rational[] = []
  const candidates = [...new Map([...requested,...regular].map(value => [value.toString(),value])).values()]
  for (const candidate of candidates) {
    const text = exact(candidate)
    if (text.length > 12) continue
    const fits = ticks.every(tick => {
      const clearance = horizontal ? (text.length + exact(tick).length) * 4 + 10 : 16
      return Math.abs(position(tick) - position(candidate)) >= clearance
    })
    if (fits) ticks.push(candidate)
  }
  return ticks
}

function MotionGraph({lesson,actor,quantity,statement}: {lesson:Lesson; actor:Actor; quantity:GraphQuantity; statement:string}) {
  const segments = declaredGraphSegments(lesson, actor.id, quantity)
  const vertices = segments.flatMap(({minutes,graph}) => [
    {minutes, value:graph.from}, {minutes:graph.endMinutes, value:graph.to},
  ])
  const points = [...new Map(vertices.map(point => [point.minutes + '/' + point.value, point])).values()]
  const axis = graphAxes(points, 368, .84)
  const question = lesson.question
  const chosen = question.kind === 'graphSpeed' && question.actorId === actor.id
    ? segments.find(segment => segment.stageId === question.stageId) : undefined
  const times = chosen ? [q(chosen.minutes),q(chosen.graph.endMinutes)] : []
  const values = chosen ? [q(chosen.graph.from),q(chosen.graph.to)] : []
  const timeTicks = paperTicks(axis.time.ticks,times,axis.x,true)
  const valueTicks = paperTicks(axis.value.ticks,values,axis.y,false)
  const marked = (ticks:Rational[],required:Rational[]) => required.every(v => ticks.some(t => t.cmp(v) === 0))
  const leftInset = Math.max(0,...valueTicks.map(value => exact(value).length*8+9-axis.left),
    ...timeTicks.map(time => exact(time).length*4+2-axis.x(time)))
  const rightInset = Math.max(0,...timeTicks.map(time => axis.x(time)+exact(time).length*4+2-axis.width))
  const allLabelsFit = marked(timeTicks,times) && marked(valueTicks,values)
  const label = quantity === 'position' ? tr('Координата x', 'Position x') : tr('Путь s', 'Distance s')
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
    <svg className="variant-graph-plot" viewBox={`${-leftInset} 0 ${axis.width+leftInset+rightInset} ${axis.height}`} role="img" aria-label={label + tr(' от времени', ' against time')}>
      {valueTicks.map(value => <g key={value.toString()}>
        <line x1={axis.left} x2={axis.right} y1={axis.y(value)} y2={axis.y(value)} className={value.cmp(0) === 0 ? 'gm-zero' : ''}/>
        <text textAnchor="end" dominantBaseline="middle" x={axis.left-7} y={axis.y(value)}>{exact(value)}</text>
      </g>)}
      {timeTicks.map(time => <g key={time.toString()}>
        <line x1={axis.x(time)} x2={axis.x(time)} y1={axis.top} y2={axis.bottom}/>
        <text textAnchor="middle" x={axis.x(time)} y={axis.bottom+18}>{exact(time)}</text>
      </g>)}
      {segments.map(({minutes, graph, stageId}) => <line key={stageId} className="variant-segment"
        x1={axis.x(q(minutes))} y1={axis.y(q(graph.from))} x2={axis.x(q(graph.endMinutes))} y2={axis.y(q(graph.to))}/>)}
      {points.map(({minutes,value},i) => <circle key={i} cx={axis.x(q(minutes))} cy={axis.y(q(value))} r="2.7"/>)}
    </svg>
    <div className="variant-axis-label">{tr('Время t, мин', 'Time t, min')}</div>
    {(!hasAllVerticesInText || !allLabelsFit) && <p className="variant-vertices">{tr('Вершины (мин,', 'Vertices (min,')} {unit}) {points.map(({minutes,value}) => '(' + exact(q(minutes)) + '; ' + exact(q(value)) + ')').join(', ')}</p>}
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
  return <svg role="img" aria-label={tr('Начало отсчёта ', 'Starting time ') + time} className="variant-start-clock" viewBox="-31 -31 62 62">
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
  return <svg className="variant-route-track" viewBox="0 0 300 28" role="img" aria-label={tr('Ось начальных координат, ', 'Initial position axis, ') + unit}>
    <path d="M12 8H281l-5-3m5 3-5 3" stroke="currentColor" fill="none"/>
    {sorted.map((point,i) => <circle key={i} r="2.5" cx={coordinate(point,lo,hi,18,260)} cy="8"/>)}
    <text x="12" y="24">{exact(lo)}</text><text x="260" y="24" textAnchor="end">{exact(hi)}</text>
    <text x="288" y="11">x</text>
  </svg>
}

function RingTrack({points,extent}:{points:Rational[];extent:Rational|undefined}) {
  if (!extent || extent.cmp(0) <= 0 || !points.length) return null
  return <svg className="variant-start-clock" viewBox="-34 -34 68 68" role="img" aria-label={tr('Отметки и исходные положения на круге', 'Marks and starting positions on the circle')}>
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
  return <svg className="variant-start-stock" viewBox="0 0 49 45" role="img" aria-label={tank ? tr('Вода в ёмкости в начале', 'Water in the tank at the start') : tr('Доля работы, выполненная к началу отсчёта', 'Fraction of work completed at the start')}>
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
        : workRunLabel(lesson,fact.longer) + tr(' дольше на', ' takes longer by')
      rows.push([label, exact(q(fact.value)) + ' ' + displayUnit(fact.unit)])
    }
    return <DataRows title={tr('Время в опытах', 'Trial times')} rows={rows}/>
  }
  if (isAccumulation(scene.environment)) {
    rows.push([scene.environment === 'tank' ? tr('Начальный объём', 'Initial volume') : tr('Выполнено в начале', 'Completed at the start'), amount(scene.initialStock ?? '0')])
    if (question.kind === 'stockTarget') rows.push([tr('Сколько должно получиться', 'Target amount'),amount(question.target)])
    if (scene.environment === 'tank' && (question.kind !== 'stockTarget' || amount(question.target) !== amount(scene.extent)))
      rows.push([tr('Вместимость', 'Capacity'),amount(scene.extent)])
    for (const actor of scene.actors) {
      for (const stage of actor.stages) {
        const start = resolveStatementAtom(lesson,{kind:'stage',actorId:actor.id,stageId:stage.id,field:'start'}).text
        rows.push([actor.name + ' · ' + start, amount(stage.rate,units.rate)])
      }
    }
    const tank = scene.environment === 'tank'
    const capacity = tank ? scene.extent : question.kind === 'stockTarget' ? question.target : undefined
    const graphic = capacity !== undefined && <StockDiagram tank={tank} initial={known(scene.initialStock ?? '0')} capacity={known(capacity)}/>
    return <DataRows title={tank ? tr('Заполнение ёмкости', 'Tank level') : tr('Выполнение работы', 'Work completed')} rows={rows} graphic={graphic}/>
  }
  const clock = conventionalClockStart(lesson)
  if (clock) return <DataRows title={tr('Начало отсчёта', 'Starting time')} rows={[[tr('На часах', 'Clock time'),clock]]} graphic={<StartingClock time={clock}/>}/>
  if (isCyclic(scene.environment)) rows.push([scene.environment === 'ring' ? tr('Длина круга', 'Lap length') : tr('Полный оборот', 'Full turn'),amount(scene.extent)])
  for (const mark of scene.landmarks) rows.push([mark.label,amount(mark.at)])
  for (const actor of scene.actors) {
    const label = actor.glyph === 'train' && actor.length ? actor.name + tr(' · правый конец', ' · right end') : actor.name
    rows.push([label,amount(actor.initial),isCyclic(scene.environment) ? undefined : actor])
  }
  const starts = [...scene.landmarks.map(mark => mark.at), ...scene.actors.map(actor => actor.initial)]
  const points = starts.map(known).filter((value):value is Rational => value !== undefined)
  if (isCyclic(scene.environment)) return <DataRows title={tr('Начальные положения на круге', 'Starting positions on the circle')} rows={rows}
    graphic={<RingTrack points={points} extent={known(scene.extent)}/>}/>
  return <DataRows title={tr('Отметки и начальные координаты · x, ', 'Marks and starting positions · x, ') + displayUnit(units.quantity)} rows={rows}
    track={<RouteTrack points={points} unit={displayUnit(units.quantity)}/>}/>
}

export function CardFigures({lesson,drawing,statement}:{lesson:Lesson; drawing:boolean; statement:string}) {
  const graphs = lesson.scene.actors.flatMap(actor => {
    const quantities = [...new Set(actor.stages.flatMap(stage => stage.graph ? [stage.graph.quantity] : []))]
    return quantities.map(quantity => <MotionGraph key={actor.id + quantity} {...{lesson,actor,quantity,statement}}/>)
  })
  if (!graphs.length) return drawing ? <InitialData lesson={lesson}/> : null
  // The graph already identifies the actor and start. The companion route
  // legend gives the exact positions of landmarks without a second diagram.
  return <Fragment>{graphs}{drawing && lesson.scene.landmarks.length > 0 &&
    <figure className="variant-premises variant-graph-marks"><figcaption>{tr('Отметки на оси x', 'Marks on the x-axis')}</figcaption>
      <dl>{lesson.scene.landmarks.map(mark => <div key={mark.id}><dt>{mark.label}</dt>
        <dd>{resolveStatementQuantity(lesson,mark.at,lesson.scene.unit).text}</dd></div>)}</dl>
    </figure>}</Fragment>
}
