import { withAppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import { ScrollableTable } from '../app/ScrollableTable'
import { declaredGraphSegments } from '../domain/graphMotion'
import type { PredictionSeed } from '../notebook/prediction'
import type { GraphChoice } from '../graphAuthoring/GraphStageEditor'
import type { StatedReadings } from '../scene/statedReadings'
import { seriesColor } from '../scene/seriesColor'
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { KeyboardEvent, PointerEvent } from 'react'
import { isMeasuredTrain } from '../domain/train'
import { isAccumulation, isCyclic, type Lesson, type Observation as GivenObservation } from '../domain/model'
import ObservationEditor from '../observations/ObservationEditor'
import type { NotebookObservation } from '../notebook/model'
import type { WorkRun } from '../domain/model'
import type { SceneResolution } from '../solver/sceneInference'
import { meetingPlanEnds, type MeetingPlanEnd } from '../solver/meetingPlans'
import type { Frame, Simulation, StockBoundary } from '../domain/simulation'
import { q, type Rational } from '../domain/rational'
import { compact, editableTimeUnit, exact, sceneTimeReading, sceneTimeTicks, sceneTimeUnit, timeInUnit, type SceneTimeUnit } from './labels'
import { readingScale, pausedReading, quantityReading } from './readings'
import { chartScale } from './chart'
import { ringLevels, ringCrossing } from './ringLevels'
import { displayQuantityUnit, displayUnit, sceneUnits } from '../domain/units'
import { velocityReadings, velocitySceneUnits } from '../domain/velocityScene'
import { classroomIncrement, clampTime, fractionSteps, fromSlider } from './transport'
import type { Direction, TimeInput } from './transport'
import './views.css'

export interface Observation {
  view: 'graph' | 'table'
  time: string
  quantity: GivenObservation['quantity']['kind'] | 'rate'
  actorId?: string
  value: string
  unit: string
  sourceUnit: string
}
type Metric = Observation['quantity']
export interface ObservationComparison {
  snapshot: NotebookObservation
  stepNumber: number
  basis: SceneResolution['kind'] | 'trial'
  run?: WorkRun
  back: () => void
}
interface Props {
  timeUnit?: SceneTimeUnit
  comparison?: ObservationComparison
  playing?: boolean
  lesson: Lesson
  simulation: Simulation
  frame: Frame
  onSeek: (time: TimeInput) => void
  onStep?: (direction: Direction) => void
  mode: 'graph' | 'table'
  referenceActorId?: string
  seedMeasurements?: boolean
  /** Only the combined work is determined, through this inclusive time. */
  totalThrough?: Rational
  showMeasurements?: boolean
  /** Exact stock contacts are worked-solution events, separate from model readings. */
  showStockBoundaries?: boolean
  stated?: Pick<StatedReadings,'points' | 'marks' | 'statedDistances' | 'eventNotes'>
  onRecord?: (observation: Observation) => void
  onEditGraph?: (choice:GraphChoice) => void
  onPredict?: (seed:PredictionSeed) => void
  onObservationsChange?: (observations: GivenObservation[]) => void
}
interface Series { id: string; label: string; color: string; index: number; dash?: string; end?: MeetingPlanEnd }
const noStockBoundaries: readonly StockBoundary[] = []
const dashStyles = [undefined, '8 4', '2 4', '12 4 2 4']
type VelocityUnits = ReturnType<typeof velocitySceneUnits>
type VelocityReadings = ReturnType<typeof velocityReadings>
type SeriesValue = (frame:Frame, metric:Metric, series:Series) => Rational
function availableMetrics(lesson:Lesson, measured:boolean, velocity:VelocityUnits):Metric[] {
  if (velocity) return measured ? ['position','distance','rate'] : ['position']
  const scene = lesson.scene
  const choices:Metric[] = scene.independentStocks ? ['position'] : isAccumulation(scene.environment) ? ['stock'] : ['position','distance']
  if (scene.actors.some(actor => isMeasuredTrain(scene.environment, actor))) choices.push('leftEnd')
  if (measured) choices.push('rate')
  return choices
}
function metricLabel(metric: Metric, lesson: Lesson, relative: boolean, velocity?:VelocityUnits): string {
  if (velocity && metric === 'position') return tr('Скорость', 'Velocity')
  if (velocity && metric === 'rate') return tr('Ускорение', 'Acceleration')
  if (relative) {
    if (metric === 'rate') return tr('Относительная скорость со знаком', 'Signed relative velocity')
    if (metric === 'distance') return tr('Путь в подвижной системе отсчёта', 'Distance traveled in the moving frame')
    return isCyclic(lesson.scene.environment) ? tr('Относительная развёрнутая координата', 'Relative unwrapped position') : tr('Относительная координата', 'Relative position')
  }
  if (lesson.scene.independentStocks && metric === 'position') return lesson.scene.environment === 'tank' ? tr('Объём в каждой ёмкости', 'Volume in each tank') : tr('Работа по каждому заказу', 'Work completed for each job')
  if (metric === 'stock') return lesson.scene.environment === 'work' ? tr('Выполненная работа', 'Work completed') : tr('Объём', 'Volume')
  if (metric === 'rate' && lesson.scene.environment === 'tank') return tr('Расход', 'Flow rate')
  if (metric === 'rate') return isAccumulation(lesson.scene.environment) ? tr('Производительность', 'Work rate') : tr('Скорость со знаком', 'Signed velocity')
  if (metric === 'distance') return tr('Путь', 'Distance traveled')
  if (metric === 'leftEnd') return tr('Левый конец поезда', 'Left end of train')
  if (lesson.scene.actors.length && lesson.scene.actors.every(actor => isMeasuredTrain(lesson.scene.environment, actor))) return tr('Правый конец поезда', 'Right end of train')
  return isCyclic(lesson.scene.environment) ? tr('Развёрнутая координата', 'Unwrapped position') : tr('Координата', 'Position')
}
function beyondEnd(series: Series, time: Rational) {
  return !!series.end && time.cmp(series.end.time) > 0
}
function seriesValue(frame: Frame, metric: Metric, series: Series): Rational {
  if (metric === 'stock') return frame.stock!
  // leftEnd series contain only compiled, measured trains.
  return frame.actors[series.index][metric]!
}
function metricSourceUnit(metric: Metric, lesson: Lesson, velocity:VelocityUnits): string {
  if (velocity && metric === 'distance') return velocity.distance
  const units = sceneUnits(lesson.scene)
  return metric === 'rate' ? units.rate : units.quantity
}
function useViewWidth() {
  const wrapper = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(700)
  useLayoutEffect(() => {
    if (!wrapper.current) return
    const element = wrapper.current
    function measure() { setWidth(Math.max(220, Math.round(element.getBoundingClientRect().width))) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return {wrapper, width}
}

interface PointGiven { id: string; seriesId: string; time: Rational; value: Rational; vertex?: boolean }
interface GivenLine {id:string; series:Series; start:Rational; end:Rational; from:Rational; to:Rational}

function graphFacts(lesson:Lesson, metric:Metric, series:Series[], duration:Rational, velocity:VelocityUnits) {
  const vertices = new Map<string,PointGiven>()
  const lines:GivenLine[] = []
  if (metric === 'position' || metric === 'distance' && !velocity) {
    for (const item of series) for (const {stageId, minutes, graph} of declaredGraphSegments(lesson,item.id,metric)) {
      const start = q(minutes), end = q(graph.endMinutes), from = q(graph.from), to = q(graph.to)
      for (const [time,value] of [[start,from],[end,to]]) {
        if (time.cmp(duration) > 0) continue
        const id = JSON.stringify([item.id,time.toString()])
        vertices.set(id,{id,seriesId:item.id,time,value,vertex:true})
      }
      if (start.cmp(duration) < 0) {
        const right = end.cmp(duration) > 0 ? duration : end
        const last = from.add(to.sub(from).mul(right.sub(start)).div(end.sub(start)))
        lines.push({id:stageId,series:item,start,end:right,from,to:last})
      }
    }
  }
  return {vertices:[...vertices.values()],lines}
}

function pointsForMetric(givens: readonly GivenObservation[], metric: Metric, series: Series[], duration: Rational) {
  return givens.flatMap<PointGiven>(given => {
    if (given.quantity.kind !== metric) return []
    const seriesId = given.quantity.kind === 'stock' ? 'stock' : given.quantity.actorId
    if (!series.some(s => s.id === seriesId)) return []
    const time = q(given.minutes)
    if (time.cmp(0) < 0 || time.cmp(duration) > 0) return []
    return [{id: given.id, seriesId, time, value: q(given.value)}]
  })
}

interface PlotData {
  strokePaths: string[]
  x: (time: Rational) => number
  y: (value: Rational) => number
  left: number
  right: number
  top: number
  bottom: number
  labelScale: number
  levels?: ReturnType<typeof ringLevels>
  yTicks: Rational[]
  xTicks: Rational[]
}

type ReferenceMarks = StatedReadings['marks']
const noMarks: ReferenceMarks = []
const noDistances: Rational[] = []

const ChartPaper = memo(function ChartPaper({plot, series, points, lines, unit, marks, reference, timeUnit}: {reference?:Series; marks: ReferenceMarks; unit: string; plot: PlotData; series: Series[]; points: PointGiven[]; lines:GivenLine[]; timeUnit:SceneTimeUnit}) {
  return <>
    <g className="mv-axis-title">
      <text x={plot.left} y={14 * plot.labelScale}>{unit}</text>
      <text x={plot.right} y={plot.bottom + 43 * plot.labelScale} textAnchor="end">{tr('Время, {{0}}', 'Time, {{0}}', displayUnit(timeUnit))}</text>
    </g>
    {plot.yTicks.map(tick => <g key={tick.toString()} className="mv-grid">
      <line x1={plot.left} y1={plot.y(tick)} x2={plot.right} y2={plot.y(tick)} className={tick.cmp(0) === 0 ? 'mv-zero' : undefined} />
      {!plot.levels?.values.some(level => Math.abs(plot.y(level)-plot.y(tick)) < 17*plot.labelScale) &&
        <text x={plot.left - 9 * plot.labelScale} y={plot.y(tick)} dominantBaseline="middle" textAnchor="end">{compact(tick)}</text>}
    </g>)}
    {plot.xTicks.map(tick => <g key={tick.toString()} className="mv-grid">
      <line className={tick.cmp(0) === 0 ? 'mv-zero' : undefined} x1={plot.x(tick)} y1={plot.top} x2={plot.x(tick)} y2={plot.bottom} />
      <text x={plot.x(tick)} y={plot.bottom + 23 * plot.labelScale} textAnchor="middle">{compact(timeInUnit(tick, timeUnit))}</text>
    </g>)}
    {reference && plot.levels?.values.map(level => <g key={level.toString()} data-ring-level={level.toString()} className="mv-ring-guide">
      {level.cmp(0) !== 0 && <line x1={plot.left} x2={plot.right} y1={plot.y(level)} y2={plot.y(level)}
        stroke={reference.color} strokeWidth="1.8" strokeDasharray="3 4"/>}
      <text x={plot.left - 9*plot.labelScale} y={plot.y(level)} fill={reference.color}
        dominantBaseline="middle" textAnchor="end">{compact(level)}</text>
      <title>{quantityReading(level, unit, exact)} · {tr('Точка участника «{{0}}» на круге', 'Position of “{{0}}” on the circuit', reference.label)}</title>
    </g>)}
    {marks.map(mark => <g key={mark.id} data-reference-mark={mark.id}>
      <path d={`M${plot.right+4} ${plot.y(mark.value)}h7`} stroke="var(--teal)" strokeWidth={2 * plot.labelScale}/>
      <title>{mark.label} · {quantityReading(mark.value, unit, exact)}</title>
    </g>)}
    {plot.strokePaths.map((path, i) => <g key={series[i].id} data-series={series[i].id}>
      <path d={path} fill="none" stroke={series[i].color}
        strokeWidth={2.7} strokeDasharray={series[i].dash} strokeLinejoin="round" strokeLinecap="round" />
      <path d={path} fill="none" stroke="transparent" strokeWidth="16"/>
    </g>)}
    {lines.map(line => <line key={line.id} data-series={line.series.id} data-graph-stage={line.id}
      x1={plot.x(line.start)} x2={plot.x(line.end)} y1={plot.y(line.from)} y2={plot.y(line.to)}
      stroke={line.series.color} strokeWidth="3" strokeDasharray="9 4"/>)}
    {points.map(point => <g key={(point.vertex ? 'vertex:' : 'point:') + point.id} data-given={point.vertex ? undefined : point.id} data-graph-vertex={point.vertex ? point.id : undefined} data-series={point.seriesId}
      transform={`translate(${plot.x(point.time)} ${plot.y(point.value)})`}>
      <circle r={point.vertex ? 18 : 11 * plot.labelScale} fill="transparent" />
      {point.vertex ? <circle r={5 * plot.labelScale} fill="var(--surface)" stroke="var(--teal)" strokeWidth="2.5"/> :
        <path transform={`scale(${plot.labelScale})`} d="M0 -8 8 0 0 8 -8 0Z" fill="var(--surface)" stroke="var(--notice-ink)" strokeWidth="2"/>}
      <title>{(point.vertex ? tr('Вершина · ', 'Vertex · ') : tr('Дано · ', 'Given · ')) +
        series.find(item => item.id === point.seriesId)!.label + ' · ' + sceneTimeReading(point.time, timeUnit) + ' · ' + exact(point.value)}</title>
    </g>)}
  </>
})

interface DataProps {
  simulation: Simulation
  series: Series[]
  metric: Metric
  frame: Frame
  onSeek: Props['onSeek']
  points: PointGiven[]
  stockBoundaries: readonly StockBoundary[]
  onSelect: (id: string) => void
  valueAt: SeriesValue
  timeUnit: SceneTimeUnit
}
function Chart({simulation, valueAt, velocity, metric, series, frame, onSeek, onStep, points, stockBoundaries, onSelect, showMeasurements, playing, lines, unit, marks, distances, reference, timeUnit}: DataProps & {reference?:Series; distances:Rational[]; marks:ReferenceMarks; unit:string; onStep:Props['onStep']; showMeasurements: boolean; playing:boolean; lines:GivenLine[]; velocity?:VelocityReadings}) {
  const timeScale = useMemo(() => readingScale(timeInUnit(simulation.duration, timeUnit)), [simulation.duration, timeUnit])
  const {wrapper, width} = useViewWidth()
  const ringKeyId = useId()
  const labelScale = useDisplayLabelScale()
  const top = 50 * labelScale, bottom = top + 126*(reference ? labelScale : 1), height = bottom + 49 * labelScale
  const distanceCurve = metric === 'distance' && velocity
  const knots = distanceCurve ? distanceCurve.distanceKnots : simulation.knots
  const knotFrames = useMemo(() => showMeasurements ? knots.map(time => simulation.stateAt(time)) : [], [simulation, knots, showMeasurements])
  const plot = useMemo<PlotData>(() => {
    const values = knotFrames.length ? series.map(item => {
      const samples = item.end ? knotFrames.filter(sample => !beyondEnd(item, sample.time)) : knotFrames
      return samples.map(sample => valueAt(sample, metric, item))
    }) : []
    const ordinates = [...values.flat(), ...points.map(point => point.value), ...lines.flatMap(l => [l.from,l.to]), ...marks.map(mark => mark.value), ...distances]
    if (!showMeasurements && ordinates.every(value => value.cmp(0) === 0)) ordinates.push(q(metric === 'stock' ? 1 : 10))
    const scale = chartScale(ordinates)
    const levels = reference && ringLevels(simulation.extent, scale.min, scale.max, Math.floor((bottom-top)/(22*labelScale)))
    const ticks = levels ? [...scale.ticks, ...levels.values] : scale.ticks
    const left = Math.min(width / 3, Math.max(40, ...ticks.map(t => (compact(t).length * 9 + 13) * labelScale)))
    const right = width - Math.min(width / 4, Math.max(18, compact(simulation.duration).length * 4 * labelScale))
    const x = (time: Rational) => left + time.div(simulation.duration).toNumber() * (right - left)
    const span = scale.max.sub(scale.min)
    const y = (value: Rational) => bottom - value.sub(scale.min).div(span).toNumber() * (bottom - top)
    const xs = knots.map(x)
    const midpoints = distanceCurve ? knots.slice(1).map((time,i) => simulation.stateAt(knots[i].add(time).div(2))) : []
    const strokePaths = values.map((line,j) => line.map((v,i) => {
      if (i === 0 || simulation.graphBreaks?.has(knots[i].toString())) return 'M ' + xs[i] + ' ' + y(v)
      if (metric === 'rate') return 'H ' + xs[i] + ' V ' + y(v)
      if (distanceCurve) {
        const midpoint = midpoints[i-1]
        const control = valueAt(midpoint,metric,series[j]).mul(2).sub(line[i-1].add(v).div(2))
        return 'Q ' + x(midpoint.time) + ' ' + y(control) + ' ' + xs[i] + ' ' + y(v)
      }
      return 'L ' + xs[i] + ' ' + y(v)
    }).join(' '))
    const divisions = Math.max(2, Math.min(5, Math.floor((right - left) / (57 * labelScale))))
    const xTicks = sceneTimeTicks({start: q(0), end: simulation.duration}, divisions, timeUnit)
    return {strokePaths, x, y, left, right, top, bottom, labelScale, yTicks: scale.ticks, xTicks, levels}
  }, [width, series, metric, knotFrames, simulation, knots, valueAt, distanceCurve, points, lines, marks, distances, reference, labelScale, top, bottom, showMeasurements, timeUnit])
  function scrub(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const local = (event.clientX - bounds.left) / bounds.width * width
    const ratio = Math.min(1, Math.max(0, (local - plot.left) / (plot.right - plot.left)))
    onSeek(fromSlider(ratio * fractionSteps, {start: q(0), end: simulation.duration}))
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1
      if (onStep) onStep(direction)
      else onSeek(clampTime(frame.time.add(classroomIncrement(simulation.duration).mul(direction)), {start:q(0), end:simulation.duration}))
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      onSeek(event.key === 'Home' ? q(0) : simulation.duration)
    }
  }
  const cursor = plot.x(frame.time)
  const presentedTime = timeInUnit(frame.time, timeUnit)
  const liveTime = playing ? timeScale.live(presentedTime) : undefined
  const cursorLabel = (liveTime ?? pausedReading(presentedTime)) + ' ' + displayUnit(timeUnit)
  const accessibleTime = (liveTime ?? exact(presentedTime)) + ' ' + displayUnit(timeUnit)
  // Keep the pointer on the selected instant even when the tag reaches an edge.
  const tagWidth = Math.min(width-2, (cursorLabel.length*8+14)*labelScale)
  const tagX = Math.max(1, Math.min(width-tagWidth-1, cursor-tagWidth/2))
  const tagBottom = top-7*labelScale
  return <div ref={wrapper} className="mv-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0} aria-label={metric === 'stock' ? tr('График количества', 'Amount over time')
      : metric === 'rate' ? tr('График скорости изменения', 'Rate over time') : tr('График движения', 'Motion graph')} aria-describedby={reference ? ringKeyId : undefined}
      aria-valuemin={0} aria-valuemax={timeInUnit(simulation.duration, timeUnit).toNumber()} aria-valuenow={presentedTime.toNumber()}
      aria-valuetext={accessibleTime} onKeyDown={keyboard}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        const target = e.target as Element
        const seriesId = target.closest('[data-series]')?.getAttribute('data-series')
        if (seriesId) onSelect(seriesId)
        const givenId = target.closest('[data-given]')?.getAttribute('data-given')
        const vertexId = target.closest('[data-graph-vertex]')?.getAttribute('data-graph-vertex')
        const given = points.find(p => p.seriesId === seriesId && p.id === (p.vertex ? vertexId : givenId))
        if (given) { onSeek(given.time); return }
        if (reference && plot.levels) {
          const box = e.currentTarget.getBoundingClientRect()
          const y = (e.clientY-box.top)*height/box.height
          const level = plot.levels.values.find(value => Math.abs(plot.y(value)-y) <= 9)
          if (level) {
            const x = (e.clientX-box.left)*width/box.width
            const near = simulation.duration.mul((x-plot.left)/(plot.right-plot.left))
            const tolerance = simulation.duration.mul(10/(plot.right-plot.left))
            const crossing = ringCrossing(knotFrames, level, near, tolerance, reference.id)
            if (crossing) { onSelect(crossing.actorId); onSeek(crossing.time); return }
          }
        }
        if (showMeasurements && seriesId) {
          const box = e.currentTarget.getBoundingClientRect()
          const x = (e.clientX-box.left)*width/box.width
          const nearest = simulation.events.filter(event => event.actorId === seriesId && Math.abs(plot.x(event.time)-x) <= 10)
            .sort((a,b) => Math.abs(plot.x(a.time)-x)-Math.abs(plot.x(b.time)-x))[0]
          if (nearest) {onSeek(nearest.time); return}
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        scrub(e)
      }}
      onPointerMove={e => {if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)}}
      onPointerUp={e => {if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)}}>
      <ChartPaper reference={reference} marks={marks} unit={unit} plot={plot} series={series} points={points} lines={lines} timeUnit={timeUnit}/>
      {stockBoundaries.map(({time,kind}) =>
        <circle key={time.toString()} data-stock-boundary={kind} cx={plot.x(time)} cy={plot.y(simulation.stateAt(time).stock!)}
          r={4.5 * labelScale} fill="var(--surface)" stroke={series[0].color} strokeWidth="2.5" pointerEvents="none"/>)}
      <g className="mv-cursor-tag" pointerEvents="none" aria-hidden="true">
        <title>{accessibleTime}</title>
        <rect x={tagX} y={tagBottom-20*labelScale} width={tagWidth} height={20*labelScale} rx={4*labelScale}/>
        <path d={`M${cursor-3.5*labelScale} ${tagBottom-1}h${7*labelScale}L${cursor} ${top}Z`}/>
        <text x={tagX+tagWidth/2} y={tagBottom-9.5*labelScale} textAnchor="middle" dominantBaseline="central">{cursorLabel}</text>
      </g>
      <line x1={cursor} x2={cursor} y1={top} y2={bottom + 2} className="mv-cursor" pointerEvents="none" />
      {showMeasurements && (metric !== 'stock' || frame.stock) && series.filter(item => !beyondEnd(item, frame.time)).map(item => <circle key={item.id} cx={cursor} cy={plot.y(valueAt(frame,metric,item))}
        r={4 * labelScale} fill={item.color} stroke="var(--surface)" strokeWidth="1.5" pointerEvents="none" />)}
    </svg>
    {reference && plot.levels && <p className="mv-ring-key" id={ringKeyId}><i aria-hidden="true" style={{borderColor:reference.color}}/>
      <span>{tr('Уровни показывают положение участника «{{0}}» через каждый полный круг длиной {{1}}.', 'The levels mark the position of “{{0}}” at each full lap of {{1}}.', reference.label, quantityReading(simulation.extent, unit, exact))}
        {' '}{tr('Выберите пересечение графика с уровнем, чтобы перейти к моменту встречи.', 'Select where the graph crosses a level to go to that meeting time.')}
        {plot.levels.stride > 1n && tr(' Расстояние между показанными уровнями — {{0}}.', ' The displayed levels are {{0}} apart.', quantityReading(simulation.extent.mul(String(plot.levels.stride)), unit, exact))}</span>
    </p>}
  </div>
}

function stockBoundaryCaption(kind: NonNullable<Simulation['stockBoundaries']>[number]['kind']) {
  if (kind === 'order-complete') return tr('Заказ готов', 'Order complete')
  return kind === 'tank-full' ? tr('Бак полон', 'Tank full') : tr('Бак пуст', 'Tank empty')
}

function WrappedReading({value, extent, unit}: {value:Rational; extent:Rational; unit?:string}) {
  const wrapped = value.mod(extent)
  if (wrapped.cmp(value) === 0) return null
  return <small className="mv-ring-reading">{tr('На круге', 'On the circuit')} {unit ? quantityReading(wrapped, unit, exact) : exact(wrapped)}</small>
}

const TimeRow = memo(function TimeRow({sample, valueAt, series, metric, onSeek, onSelect, points, current, circumference, boundary, timeUnit}:
  Omit<DataProps,'frame'|'simulation'|'stockBoundaries'> & {sample: Frame; current: boolean; circumference?:Rational; boundary?:string}) {
  return <tr data-time={sample.time.toString()} aria-current={current ? 'time' : undefined} onClick={() => onSeek(sample.time)}>
    <th scope="row"><button type="button" aria-label={tr('Перейти к моменту {{0}}', 'Go to {{0}}', sceneTimeReading(sample.time, timeUnit))}>{exact(timeInUnit(sample.time, timeUnit))}</button>
      {boundary && <small className="mv-table-given">{boundary}</small>}</th>
    {series.map(item => {
      const ended = beyondEnd(item, sample.time)
      const reading = ended ? undefined : metric === 'stock' ? sample.stock : valueAt(sample,metric,item)
      const givens = points.filter(point => point.seriesId === item.id && point.time.cmp(sample.time) === 0)
      return <td key={item.id} data-series={item.id} data-quantity={metric} title={reading?.toString()} onClick={() => onSelect(item.id)}>
        {reading ? exact(reading) : ended ? tr('Заезд завершён', 'Run complete') : givens.length ? undefined : tr('Недостаточно данных', 'Insufficient data')}
        {reading && circumference && <WrappedReading value={reading} extent={circumference}/>}
        {givens.map(point => <small className="mv-table-given" key={(point.vertex ? 'v:' : 'p:')+point.id}>{point.vertex ? tr('○ Вершина', '○ Vertex') : tr('◇ Дано', '◇ Given')} {exact(point.value)}</small>)}
      </td>
    })}
  </tr>
})

function ReadingsTable({simulation, valueAt, frame, series, metric, unit, onSeek, onSelect, points, stockBoundaries, playing, circumference, totalThrough, timeUnit}: DataProps & {totalThrough?:Rational; circumference?:Rational; unit: string; playing: boolean}) {
  const [pinned, setPinned] = useState<string[]>([])
  const boundaries = useMemo(() => new Map(
    stockBoundaries.map(({time,kind}) => [time.toString(),stockBoundaryCaption(kind)])), [stockBoundaries])
  const samples = useMemo(() => {
    const times = Array.from({length: 5}, (_, i) => simulation.duration.mul(i).div(4))
    const ends = series.flatMap(item => item.end ? [item.end.time.toString()] : [])
    const all = new Set([...times.map(t => t.toString()), ...ends, ...(totalThrough ? [totalThrough.toString()] : []), ...points.map(p => p.time.toString()), ...boundaries.keys(),
      ...pinned.filter(t => q(t).cmp(simulation.duration) <= 0)])
    return Array.from(all, t => simulation.stateAt(t)).sort((a,b) => a.time.cmp(b.time))
  }, [simulation, pinned, points, totalThrough, boundaries, series])
  const tableHasTime = samples.some(s => s.time.cmp(frame.time) === 0)
  const rows = playing || tableHasTime ? samples : [...samples, frame].sort((a,b) => a.time.cmp(b.time))
  return <>
    <ScrollableTable className="mv-table-scroll" label={tr('Измерения по времени', 'Measurements over time')}><table className="mv-table"><caption className="mv-sr">{tr('Таблица наблюдений', 'Observation table')}</caption>
      <thead><tr><th scope="col">{tr('Время, {{0}}', 'Time, {{0}}', displayUnit(timeUnit))}</th>{series.map(item => <th key={item.id} scope="col"><i style={{background:item.color}} />{item.label}, {unit}</th>)}</tr></thead>
      <tbody>{rows.map(sample => <TimeRow key={sample === frame ? 'current' : sample.time.toString()} sample={sample}
        series={series} metric={metric} valueAt={valueAt} onSeek={onSeek} onSelect={onSelect} points={points}
        circumference={circumference} current={sample.time.cmp(frame.time) === 0} boundary={boundaries.get(sample.time.toString())} timeUnit={timeUnit}/>)}</tbody>
    </table></ScrollableTable>
    <button className="mv-action" type="button" disabled={tableHasTime} onClick={() => setPinned(list => [...list, frame.time.toString()])}>{tr('Добавить строку для этого момента', 'Add a row for this time')}</button>
  </>
}

function GivenTable({points, series, frame, unit, onSeek, onSelect, timeUnit}:
  Pick<DataProps, 'points' | 'series' | 'frame' | 'onSeek' | 'onSelect' | 'timeUnit'> & {unit: string}) {
  const times = Array.from(new Map(points.map(point => [point.time.toString(), point.time])).values()).sort((a,b) => a.cmp(b))
  return <ScrollableTable className="mv-table-scroll" label={tr('Измерения по времени', 'Measurements over time')}><table className="mv-table">
    <caption className="mv-sr">{tr('Данные из условия', 'Problem givens')}</caption>
    <thead><tr><th scope="col">{tr('Время, {{0}}', 'Time, {{0}}', displayUnit(timeUnit))}</th>{series.map(item => <th key={item.id} scope="col">{item.label}, {unit}</th>)}</tr></thead>
    <tbody>{times.map(time => <tr key={time.toString()} data-time={time.toString()} aria-current={time.cmp(frame.time) === 0 ? 'time' : undefined}
      onClick={() => onSeek(time)}>
      <th scope="row"><button type="button" aria-label={tr('Перейти к моменту {{0}}', 'Go to {{0}}', sceneTimeReading(time, timeUnit))}>{exact(timeInUnit(time, timeUnit))}</button></th>
      {series.map(item => <td key={item.id} onClick={() => onSelect(item.id)}>{points.filter(p => p.seriesId === item.id && p.time.cmp(time) === 0)
        .map(p => exact(p.value)).join(', ') || '—'}</td>)}
    </tr>)}</tbody>
  </table></ScrollableTable>
}

function compareObservation({snapshot, basis, run}:ObservationComparison, {lesson, simulation, referenceActorId, stated, totalThrough, showMeasurements}:Props, velocity:VelocityUnits) {
  const at = q(snapshot.time)
  const actor = lesson.scene.actors.find(actor => actor.id === snapshot.actorId)
  if (snapshot.actorId && !actor) return {reason:tr('Участника больше нет в сцене.', 'This participant is no longer in the scene.')}
  if (snapshot.environment !== lesson.scene.environment) return {reason:tr('Теперь у сцены другое окружение.', 'The scene environment has changed.')}
  if (snapshot.workRun !== run) return {reason:tr('Исходный опыт недоступен в этом уроке.', 'The original experiment is unavailable in this lesson.')}
  if (snapshot.basis === 'trial' && basis !== 'trial') return {reason:tr('Запись сделана в пробной сцене. Для сверки откройте пробную подстановку.', 'This observation was recorded in a trial scene. Open the trial to compare it.')}
  if (snapshot.basis === 'relative' && (basis !== 'relative' || snapshot.referenceActorId !== referenceActorId) ||
      snapshot.basis === 'absolute' && basis === 'relative') return {reason:tr('Исходная система отсчёта недоступна.', 'The original frame of reference is unavailable.')}
  const end = snapshot.actorId && meetingPlanEnds(lesson,simulation).get(snapshot.actorId)
  if (at.cmp(simulation.duration) > 0 || end && at.cmp(end.time) > 0) return {reason:tr('Этот момент за пределами текущего опыта.', 'This time is outside the current experiment.')}
  const metric = snapshot.metric
  if (basis === 'inconsistent') return {reason:tr('В текущем условии есть противоречие.', 'The current givens contradict each other.')}
  if (!availableMetrics(lesson,true,velocity).includes(metric) || metric === 'leftEnd' && !isMeasuredTrain(lesson.scene.environment, actor)) {
    return {reason:tr('Для этого участника такая величина больше недоступна.', 'This quantity is no longer available for the selected participant.')}
  }
  if (basis === 'relative' && snapshot.basis === basis && showMeasurements === false)
    return {reason:tr('Для сверки включите вычисленные значения.', 'Show calculated values to compare the observation.')}
  const provenTotal = metric === 'stock' && snapshot.basis === 'absolute' && totalThrough && at.cmp(totalThrough) <= 0
  if (basis === snapshot.basis || provenTotal) {
    const frame = simulation.stateAt(at)
    const index = frame.actors.findIndex(item => item.id === snapshot.actorId)
    const value = velocity && index >= 0 && (metric === 'distance' || metric === 'rate')
      ? velocityReadings(velocity,simulation).read(frame,index,metric)
      : metric === 'stock' ? frame.stock : frame.actors[index]?.[metric]
    if (value) return {value, measured:true}
    return {reason:tr('Для этого участника такая величина больше недоступна.', 'This quantity is no longer available for the selected participant.')}
  }
  // An unresolved scene may still give this one reading explicitly.
  if (snapshot.basis === 'absolute' && metric !== 'rate' && !(velocity && metric === 'distance')) {
    const given = [...(lesson.observations ?? []), ...(stated?.points ?? [])].find(point => point.quantity.kind === metric &&
      (point.quantity.kind === 'stock' || point.quantity.actorId === snapshot.actorId) && q(point.minutes).cmp(at) === 0)
    if (given) return {value:q(given.value), measured:false}
    if (snapshot.actorId && (metric === 'position' || metric === 'distance')) {
      const segment = declaredGraphSegments(lesson,snapshot.actorId,metric)
        .find(({minutes,graph}) => at.cmp(minutes) >= 0 && at.cmp(graph.endMinutes) <= 0)
      if (segment) {
        const {minutes,graph} = segment
        const fraction = at.sub(minutes).div(q(graph.endMinutes).sub(minutes))
        return {value:q(graph.from).add(q(graph.to).sub(graph.from).mul(fraction)), measured:false}
      }
    }
  }
  return {reason:tr('По текущему условию значение не определено.', 'The current givens do not determine this value.')}
}

export default function Views(props: Props) {
  const review = props.comparison
  if (review) return <ComparisonView {...props} comparison={review}/>
  return <MeasurementView key={props.lesson.id + '/' + props.lesson.scene.environment} {...props} />
}

function ComparisonView(props:Props & {comparison:ObservationComparison}) {
  const {comparison, lesson, frame, simulation, referenceActorId, stated, mode, totalThrough} = props
  const {snapshot, stepNumber, back} = comparison
  const velocity = useMemo(() => velocitySceneUnits(lesson.scene),[lesson.scene])
  const outcome = useMemo(() => compareObservation(comparison,props,velocity),
    [comparison,lesson,simulation,referenceActorId,stated,totalThrough,velocity,props.showMeasurements])
  const unit = displayUnit(metricSourceUnit(snapshot.metric,lesson,velocity))
  const actor = lesson.scene.actors.find(actor => actor.id === snapshot.actorId)
  const target = actor?.name ?? snapshot.actorName
  const at = sceneTimeReading(snapshot.time, editableTimeUnit(props.timeUnit ?? sceneTimeUnit(lesson)))
  const changed = outcome.value && displayUnit(snapshot.unit,'en') === displayUnit(unit,'en')
    ? outcome.value.cmp(snapshot.value) !== 0 : undefined
  return <section className="mv-review" aria-label={tr('Сверка наблюдения', 'Compare observation')}>
    <header><div><h3 tabIndex={-1}>{tr('Наблюдение из шага', 'Observation from step')} {stepNumber}</h3>
      <p>{[target,metricLabel(snapshot.metric,lesson,snapshot.basis === 'relative',velocity),at].filter(Boolean).join(' · ')}</p></div>
      <button type="button" className="mv-action" onClick={back}>{tr('К шагу', 'Back to step')} {stepNumber}</button></header>
    <div className="mv-comparison-amounts">
      <div><span>{tr('Записанное значение', 'Recorded value')}</span><strong>{quantityReading(q(snapshot.value), snapshot.unit, exact)}</strong></div>
      <div><span>{outcome.measured === false ? tr('Дано в текущем условии', 'Current given value') : tr('Значение на сцене', 'Current scene value')}</span>
        {outcome.value ? <strong>{quantityReading(outcome.value, unit, exact)}</strong> : <p>{outcome.reason}</p>}</div>
    </div>
    {outcome.value && <p className="mv-review-result">{changed === undefined ? tr('Единицы измерения изменились.', 'The units have changed.') :
      changed ? tr('Значение изменилось.', 'The value has changed.') : tr('Значение совпадает.', 'The values match.')}</p>}
    {outcome.value && frame.time.cmp(snapshot.time) !== 0 && <button className="mv-action" type="button" onClick={() => props.onSeek(snapshot.time)}>{tr('Перейти к моменту наблюдения ·', 'Go to the recorded time ·')} {at}</button>}
    {outcome.value && <MeasurementView {...props} key={snapshot.actorId + '/' + snapshot.metric + '/' + mode}
      showMeasurements={outcome.measured} onRecord={undefined} onEditGraph={undefined} onPredict={undefined} onObservationsChange={undefined}/>}
  </section>
}

function MeasurementView({lesson, timeUnit = sceneTimeUnit(lesson), simulation, mode, frame, playing = false, onSeek, onStep, onRecord, onObservationsChange, onEditGraph, onPredict, showMeasurements = true, showStockBoundaries, totalThrough, stated, referenceActorId, seedMeasurements = true, comparison}: Props) {
  const heading = useViewWidth()
  const labelScale = useDisplayLabelScale()
  const compactFrame = !!referenceActorId && heading.width < 360*labelScale
  const hasStock = isAccumulation(lesson.scene.environment)
  const hasTrain = lesson.scene.actors.some(actor => isMeasuredTrain(lesson.scene.environment, actor))
  const initialMetric: Metric = lesson.scene.independentStocks ? 'position' : hasStock ? 'stock' : hasTrain && lesson.observations?.[0]?.quantity.kind === 'leftEnd' ? 'leftEnd' : 'position'
  const [selectedMetric, setMetric] = useState<Metric>(initialMetric)
  const [selectedId, setSelectedId] = useState<string>()
  const velocityUnits = useMemo(() => velocitySceneUnits(lesson.scene), [lesson.scene])
  const velocity = useMemo(() => velocityUnits && velocityReadings(velocityUnits,simulation), [velocityUnits,simulation])
  const valueAt = useMemo<SeriesValue>(() => velocity ? (sample,quantity,item) => quantity === 'distance' || quantity === 'rate'
    ? velocity.read(sample,item.index,quantity)
    : seriesValue(sample,quantity,item) : seriesValue, [velocity])
  const metrics = availableMetrics(lesson,showMeasurements && !totalThrough,velocityUnits)
  const focus = comparison?.snapshot
  const metric = focus?.metric ?? (metrics.includes(selectedMetric) ? selectedMetric : initialMetric)
  const ends = useMemo(() => showMeasurements ? meetingPlanEnds(lesson, simulation) : undefined, [lesson, simulation, showMeasurements])
  const stockBoundaries = showStockBoundaries && showMeasurements && metric === 'stock'
    ? simulation.stockBoundaries ?? noStockBoundaries : noStockBoundaries
  const series = useMemo<Series[]>(() => metric === 'stock' ? [{
    id: 'stock', label: lesson.scene.environment === 'tank' ? tr('В баке', 'In the tank') : tr('Выполнено вместе', 'Work completed together'), index: -1, color: 'var(--teal)',
  }] : lesson.scene.actors.flatMap((actor, index) => {
    if (focus && actor.id !== focus.actorId || metric === 'leftEnd' && !isMeasuredTrain(lesson.scene.environment, actor)) return []
    const label = velocityUnits && metric !== 'position'
      ? [lesson.scene.actors.length > 1 ? actor.name : '', metricLabel(metric,lesson,false,velocityUnits)].filter(Boolean).join(' · ')
      : actor.name
    return [{id: actor.id, label, color: seriesColor(actor.color), index, dash: dashStyles[index % dashStyles.length], end: ends?.get(actor.id)}]
  }), [lesson.scene.actors, lesson.scene.environment, lesson, velocityUnits, metric, focus, ends])
  const reference = metric === 'position' && showMeasurements && lesson.scene.environment === 'ring'
    ? series.find(item => item.id === referenceActorId) : undefined
  const marks = metric === 'position' || metric === 'leftEnd' ? stated?.marks ?? noMarks : noMarks
  const facts = useMemo(() => graphFacts(lesson,metric,series,simulation.duration,velocityUnits),
    [lesson,metric,series,simulation.duration,velocityUnits])
  const isolated = useMemo(() => pointsForMetric(velocityUnits && metric === 'distance' ? [] : [...(lesson.observations ?? []), ...(stated?.points ?? [])],
    metric,series,simulation.duration), [lesson.observations,stated,metric,series,simulation.duration,velocityUnits])
  const points = useMemo(() => [...facts.vertices,...isolated],[facts,isolated])
  const selected = series.find(s => s.id === selectedId) ?? series[0]
  const actorEvents = useMemo(() => simulation.events.filter(event => event.actorId === selected?.id).reverse(), [simulation,selected])
  const active = actorEvents.find(event => event.time.cmp(frame.time) <= 0 && (showMeasurements ||
    facts.lines.some(line => line.id === event.stageId && frame.time.cmp(line.end) < 0)))
  const repeatStage = selected && frame.actors.find(a => a.id === selected.id)?.repeatStageId
  const activeStage = repeatStage === undefined ? active?.stageId : repeatStage
  const stageOrdinal = activeStage ? lesson.scene.actors.find(a => a.id === selected?.id)?.stages.findIndex(s => s.id === activeStage) : undefined
  const liveScale = useMemo(() => {
    if (!selected || !showMeasurements) return readingScale(q(1))
    const span = simulation.knots.reduce((largest, time) => {
      const value = valueAt(simulation.stateAt(time), metric, selected).abs()
      return largest.cmp(value) > 0 ? largest : value
    }, q(0))
    return readingScale(span)
  }, [simulation, metric, selected, showMeasurements, valueAt])
  const currentMeasured = showMeasurements && (metric !== 'stock' || frame.stock !== undefined)
  const selectedMeasured = currentMeasured && selected && !beyondEnd(selected, frame.time)
  const sourceUnit = metricSourceUnit(metric, lesson, velocityUnits)
  const unit = displayQuantityUnit(sourceUnit)
  const isStoredQuantity = metric !== 'rate' && !(velocityUnits && metric === 'distance')
  const canPredict = mode === 'graph' && onPredict && selected && isStoredQuantity
  const chartPoints = useMemo(() => canPredict && !showMeasurements && series.length > 1 && !facts.lines.length
    ? points.filter(point => point.seriesId === selected.id) : points,
  [canPredict, showMeasurements, series.length, facts.lines.length, points, selected])
  function predict() {
    if (!onPredict || !selected || !isStoredQuantity) return
    onPredict({
      quantity: metric === 'stock' ? {kind:'stock'} : {kind:metric,actorId:selected.id},
      yAxis:{label:withAppLocale('ru', () => metricLabel(metric, lesson, false, velocityUnits)), unit:displayUnit(sourceUnit,'ru')},
      duration:lesson.scene.duration,
      statedValues:points.filter(point => point.seriesId === selected.id).map(point => point.value.toString()),
    })
  }
  const inLesson = frame.time.cmp(lesson.scene.duration) <= 0
  const seed: Omit<GivenObservation,'id'> | undefined = selected && isStoredQuantity && inLesson ? {
    quantity: metric === 'stock' ? {kind: 'stock'} : {kind: metric, actorId: selected.id},
    minutes: frame.time.toString(), value: selectedMeasured && seedMeasurements ? valueAt(frame, metric, selected).toString() : '',
  } : undefined
  function record() {
    if (!selectedMeasured || !selected || !onRecord) return
    const value = valueAt(frame, metric, selected)
    onRecord({view:mode, time: frame.time.toString(), quantity: metric, actorId: metric === 'stock' ? undefined : selected.id,
      value:value.toString(), sourceUnit, unit:displayQuantityUnit(sourceUnit, value)})
  }
  return <section className="mv-view" aria-label={mode === 'graph' ? tr('График', 'Graph') : tr('Таблица', 'Table')}>
    <div className="mv-heading" ref={heading.wrapper}><label className="mv-metric"><select aria-label={tr('Измеряемая величина', 'Measured quantity')} disabled={!!focus} value={metric} onChange={e => setMetric(e.target.value as Metric)}>
      {(focus ? [metric] : metrics).map(value => {
        const name = metricLabel(value, lesson, !!referenceActorId, velocityUnits)
        // The heading directly above already names the co-moving reference.
        const short = compactFrame && value === 'position'
        return <option key={value} value={value} aria-label={short ? name : undefined}>{short ? tr('Развёрнутая координата', 'Unwrapped position') : name}</option>
      })}</select>{mode === 'table' && <span>{unit}</span>}</label>
    {canPredict && <div className="mv-predict">
      {!showMeasurements && series.length > 1 && <label className="mv-metric">
        <select aria-label={tr('Участник для прогноза', 'Participant for prediction')} value={selected.id} onChange={e => setSelectedId(e.target.value)}>
          {series.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>}
      <button type="button" className="mv-action" onClick={predict}>{tr('Нарисовать прогноз', 'Draw a prediction')}</button>
    </div>}</div>
    {lesson.scene.environment === 'clock' && !referenceActorId && <p className="mv-context">{
      metric === 'position' ? tr('От отметки 12 по часовой стрелке, с учётом полных оборотов.', 'Clockwise from 12 o’clock, counting full turns.')
        : metric === 'distance' ? tr('Суммарный угол, пройденный стрелкой с начала отсчёта.', 'Total angle traveled by the hand since time zero.')
        : tr('По часовой стрелке — плюс.', 'Clockwise is positive.')
    }</p>}
    {!showMeasurements && !chartPoints.length && <p className="mv-empty">{tr('В условии нет значений этой величины, привязанных ко времени.', 'The problem gives no time and value pairs for this quantity.')}</p>}
    {mode === 'graph' ? <Chart valueAt={valueAt} velocity={velocity} reference={reference} distances={metric === 'distance' && !velocityUnits ? stated?.statedDistances ?? noDistances : noDistances} marks={marks} unit={unit} onStep={onStep} playing={playing} lines={facts.lines} showMeasurements={showMeasurements} simulation={simulation} frame={frame} metric={metric} series={series} onSeek={onSeek} onSelect={setSelectedId} points={chartPoints} stockBoundaries={stockBoundaries} timeUnit={timeUnit}/>
      : !showMeasurements ? <GivenTable points={points} series={series} frame={frame} unit={unit} onSeek={onSeek} onSelect={setSelectedId} timeUnit={timeUnit}/>
      : <ReadingsTable valueAt={valueAt} totalThrough={totalThrough} circumference={reference ? simulation.extent : undefined} playing={playing} simulation={simulation} frame={frame} metric={metric} series={series} unit={unit} onSeek={onSeek} onSelect={setSelectedId} points={points} stockBoundaries={stockBoundaries} timeUnit={timeUnit}/>}
    {mode === 'graph' && stockBoundaries.length > 0 &&
      <div className="ms-knots">{stockBoundaries.map(({time,kind}) => <button type="button" key={time.toString()}
        onClick={() => onSeek(time)} aria-current={frame.time.cmp(time) === 0 ? 'time' : undefined}>
        <strong>{stockBoundaryCaption(kind)}</strong><span>{sceneTimeReading(time, timeUnit)} · {quantityReading(simulation.stateAt(time).stock!, unit, exact)}</span>
      </button>)}</div>}
    {mode === 'graph' && !!ends?.size && <p className="mv-context">{[...new Set(ends.values())].sort((a,b) => a.time.cmp(b.time)).map(end => (
      end.caption + ' — ' + sceneTimeReading(end.time, timeUnit)
    )).join(' · ')}</p>}
    {mode === 'graph' && showMeasurements && !!simulation.graphBreaks?.size && <p className="mv-empty">{tr('На графике показаны отдельные циклы. Для любого выбранного момента значение рассчитывается точно.', 'The graph shows selected cycles. Readings are calculated exactly at any selected time.')}</p>}
    {chartPoints.length > 0 && mode === 'graph' && <div className="mv-key">{showMeasurements && <span>{tr('━ Модель', '━ Model')}</span>}{facts.lines.length > 0 && <span>{tr('○ Ломаная из условия', '○ Graph from the problem')}</span>}{chartPoints.some(point => !point.vertex) && <span>{tr('◇ Дано', '◇ Given')}</span>}</div>}
    {(marks.length > 0 || !!stated?.eventNotes.length) && <aside className="mv-source-facts" aria-label={tr('Отметки и события из условия', 'Landmarks and events in the problem')}>
      {marks.length > 0 && <p><strong>{tr('Отметки маршрута', 'Route landmarks')}</strong> {marks.map(mark => <span key={mark.id}>{mark.label} · {quantityReading(mark.value, unit, exact)}</span>)}</p>}
      {stated?.eventNotes.map((note,i) => <p key={i}>{note}</p>)}
    </aside>}
    {showMeasurements && !currentMeasured && <p className="mv-empty">{tr('Для этого момента нет расчёта общей работы.', 'Total work cannot be calculated at this time.')}</p>}
    {currentMeasured && <div className="mv-legend" aria-label={tr('Измерения в выбранный момент', 'Readings at the selected time')}>
      {series.map(item => {
        const ended = beyondEnd(item, frame.time)
        const value = ended ? undefined : valueAt(frame, metric, item)
        return <button type="button" key={item.id} className="mv-reading" aria-pressed={item.id === selected?.id}
          onClick={() => setSelectedId(item.id)} data-series={item.id} data-quantity={metric}
          title={playing || !value ? item.label : item.label + ' · ' + quantityReading(value, sourceUnit, exact)}>
          <svg viewBox="0 0 20 8" aria-hidden="true"><path d="M0 4h20" stroke={item.color} strokeWidth="2.8" strokeDasharray={item.dash}/></svg>
          <span>{item.label}</span>{(!playing || item.id === selected?.id) && (value ? <strong className="mv-number">
            <span style={playing ? {minInlineSize:liveScale.width + 'ch'} : undefined}>{playing
              ? liveScale.live(value) : pausedReading(value)}</span> {displayQuantityUnit(sourceUnit, value)}
          </strong> : <span>{tr('Заезд завершён', 'Run complete')}</span>)}
          {!playing && reference && value && <WrappedReading value={value} extent={simulation.extent} unit={unit}/>}
        </button>
      })}
      {onRecord && selectedMeasured && <button type="button" className="mv-action mv-record" onClick={record}>{tr('Записать наблюдение', 'Record observation')}</button>}
    </div>}
    {onEditGraph && !lesson.scene.repeatRoute && selected && (metric === 'position' || metric === 'distance' && !velocityUnits) && <div className="mv-author-graph">
      {stageOrdinal !== undefined && stageOrdinal >= 0 && <span>{selected.label} {tr('· этап', '· stage')} {stageOrdinal+1}</span>}
      <button type="button" className="mv-action" onClick={() => onEditGraph({actorId:selected.id,quantity:metric,stageId:active?.stageId})}>{tr('Задать ломаной', 'Define motion by graph')}</button>
    </div>}
    {onObservationsChange && isStoredQuantity && <ObservationEditor lesson={lesson} mode={mode} seed={seed} onChange={onObservationsChange} />}
  </section>
}
