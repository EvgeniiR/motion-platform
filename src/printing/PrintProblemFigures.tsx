import { type ReactNode } from 'react'
import { type LinkedStatement } from '../content/statementNodes'
import { declaredGraphSegments } from '../domain/graphMotion'
import { type Actor, type GraphQuantity, type Lesson } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, unitConversion } from '../domain/units'
import { graphAxes } from '../graphAuthoring/GraphPaper'
import { tr } from '../i18n/messages'
import { speedProfileHourBoundaries } from '../solver/speedProfile'
import { decimalMagnitude } from '../timeline/chart'
import { exact } from '../timeline/labels'
import { ProblemSchematic } from './ProblemSchematic'
import { automaticCatalogVariantSource } from './automaticCatalogVariantSource'
import './paperProblem.css'

interface Tick {
  value: Rational
  label: string
}

function paperTicks(
  regular: readonly Rational[], vertices: readonly Rational[],
  position: (value: Rational) => number, horizontal: boolean, zero: boolean,
) {
  const ticks: Tick[] = []
  const add = (value: Rational, label: string) => {
    if (label.length > 9) return
    const fits = ticks.every(tick => {
      const clearance = horizontal ? (label.length + tick.label.length) * 4.5 + 5 : 18
      return Math.abs(position(value) - position(tick.value)) >= clearance
    })
    if (fits) ticks.push({ value, label })
  }
  // Keep the coordinate origin readable even beside another declared value.
  if (zero) add(q(0), '0')
  for (const value of vertices) add(value, exact(value))
  for (const value of regular) {
    const label = exact(value)
    if (label.length <= 9) add(value, label)
    else {
      const { power, exponent } = decimalMagnitude(value)
      add(value, exact(value.div(power)) + '×10^' + exponent)
    }
  }
  return ticks.sort((a, b) => a.value.cmp(b.value))
}

function hasExactTick(ticks: readonly Tick[], value: Rational) {
  return ticks.some(tick => tick.value.cmp(value) === 0 && tick.label === exact(value))
}

function PaperMotionGraph({ lesson, actor, quantity }: { lesson: Lesson; actor: Actor; quantity: GraphQuantity }) {
  const segments = declaredGraphSegments(lesson, actor.id, quantity)
  if (!segments.length) return null
  const endpoints = segments.flatMap(({ minutes, graph }) => [
    { minutes, value: graph.from }, { minutes: graph.endMinutes, value: graph.to },
  ])
  const points = [...new Map(endpoints.map(point => [point.minutes + ':' + point.value, point])).values()]
  const question = lesson.question
  const selected = question.kind === 'graphSpeed' && question.actorId === actor.id
    ? segments.find(segment => segment.stageId === question.stageId) : undefined
  const priority = selected ? [
    { minutes: selected.minutes, value: selected.graph.from },
    { minutes: selected.graph.endMinutes, value: selected.graph.to },
  ] : []
  // Give the slope-reading exercise enough height for nearby exact ordinates.
  const axis = graphAxes(points, 350, 1, selected && !lesson.scene.landmarks.length ? 205 : 155)
  const ticksFrom = [...priority, ...points]
  const profileHours = question.kind === 'speedProfile' && question.actorId === actor.id && quantity === 'position'
    ? speedProfileHourBoundaries.map(q) : []
  const times = paperTicks(axis.time.ticks, [...profileHours, ...ticksFrom.map(point => q(point.minutes))], axis.x, true, axis.time.min.cmp(0) <= 0)
  const straddlesZero = axis.value.min.cmp(0) < 0 && axis.value.max.cmp(0) > 0
  const values = paperTicks(axis.value.ticks, ticksFrom.map(point => q(point.value)), axis.y, false, straddlesZero)
  const leftOverhang = Math.max(0, ...values.map(tick => tick.label.length * 8.6 + 9 - axis.left),
    ...times.map(tick => tick.label.length * 4.3 + 2 - axis.x(tick.value)))
  const rightOverhang = Math.max(0, ...times.map(tick => axis.x(tick.value) + tick.label.length * 4.3 + 2 - axis.width))
  const width = axis.width + leftOverhang + rightOverhang
  const speedAxis = quantity === 'position' && !!unitConversion(lesson.scene.unit, 'km/h')
  const label = speedAxis ? tr('Скорость v', 'Speed v') : quantity === 'position' ? tr('Координата x', 'Position x') : tr('Путь s', 'Distance s')
  const symbol = speedAxis ? 'v' : quantity === 'position' ? 'x' : 's'
  const unit = displayQuantityUnit(lesson.scene.unit)
  const timeLabel = tr('Время t, мин', 'Time t, min')
  const caption = actor.name + ' · ' + label + ', ' + unit
  const needsVertices = points.some(({ minutes, value }) => !hasExactTick(times, q(minutes)) || !hasExactTick(values, q(value)))
  const vertices = tr('Вершины (t, {{0}} / {{1}}, {{2}})', 'Vertices (t, {{0}} / {{1}}, {{2}})',
    displayQuantityUnit('min'), symbol, unit) + ' ' +
    points.map(({ minutes, value }) => '(' + exact(q(minutes)) + '; ' + exact(q(value)) + ')').join(', ')

  return <figure className="paper-graph">
    <figcaption>{caption}</figcaption>
    <svg className="paper-graph-plot" viewBox={`${-leftOverhang} 0 ${width} ${axis.height}`}
      width={width} height={axis.height} role="img" aria-label={caption + ' / ' + timeLabel}
      aria-description={needsVertices ? undefined : vertices}>
      {values.map(({ value, label }) => <g key={value.toString()}>
        <line className={value.cmp(0) === 0 ? 'paper-graph-zero' : undefined}
          x1={axis.left} x2={axis.right} y1={axis.y(value)} y2={axis.y(value)}/>
        <text x={axis.left - 8} y={axis.y(value)} textAnchor="end" dominantBaseline="middle">{label}</text>
      </g>)}
      {times.map(({ value, label }) => <g key={value.toString()}>
        <line className={value.cmp(0) === 0 ? 'paper-graph-zero' : undefined}
          x1={axis.x(value)} x2={axis.x(value)} y1={axis.top} y2={axis.bottom}/>
        <text x={axis.x(value)} y={axis.bottom + 20} textAnchor="middle">{label}</text>
      </g>)}
      <path className="paper-graph-axes" d={`M${axis.left} ${axis.top}V${axis.bottom}H${axis.right}`}/>
      {segments.map(({ minutes, graph, stageId }) => <line key={stageId} className="paper-graph-segment"
        x1={axis.x(q(minutes))} y1={axis.y(q(graph.from))}
        x2={axis.x(q(graph.endMinutes))} y2={axis.y(q(graph.to))}/>)}
      {points.map(({ minutes, value }) => <circle key={minutes + ':' + value}
        cx={axis.x(q(minutes))} cy={axis.y(q(value))} r="3.1"/>)}
    </svg>
    <p className="paper-graph-axis">{timeLabel}</p>
    {needsVertices && <p className="paper-graph-vertices">{vertices}</p>}
  </figure>
}

export function PrintProblemFigures({ lesson, statement, drawing, lead, verifiedStatement, verifiedCatalogId, automaticCondition }: {
  lesson: Lesson; statement: string; drawing: boolean; lead?: ReactNode
  verifiedStatement?: LinkedStatement; verifiedCatalogId?: string; automaticCondition?: boolean
}) {
  const catalogId = verifiedCatalogId ?? (drawing && automaticCondition && !verifiedStatement
    ? automaticCatalogVariantSource(lesson,statement) : undefined)
  const graphs = lesson.scene.actors.flatMap(actor =>
    [...new Set(actor.stages.flatMap(stage => stage.graph ? [stage.graph.quantity] : []))]
      .map(quantity => <PaperMotionGraph key={JSON.stringify([actor.id, quantity])} {...{ lesson, actor, quantity }}/>),
  )
  const [first, ...rest] = graphs
  return <>
    {first && lead ? <div className="paper-graph-with-lead">{lead}{first}</div> : <>{lead}{first}</>}
    {rest}
    {drawing && <ProblemSchematic {...{ lesson, statement, verifiedStatement }} verifiedCatalogId={catalogId}/>}
  </>
}
