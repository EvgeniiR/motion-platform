import { tr } from '../i18n/messages'
import { useId, type ReactNode } from 'react'
import type { Actor, GraphQuantity, Lesson } from '../domain/model'
import { declaredGraphSegments } from '../domain/graphMotion'
import { displayQuantityUnit } from '../domain/units'
import { q } from '../domain/rational'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { exact } from '../timeline/labels'
import { graphAxes, GraphGrid, usePlotSize, type Axes } from './GraphPaper'
import './graphAuthoring.css'

type Cursor = (axis:Axes, intervals:readonly {start:string; end:string}[], name:string) => ReactNode

export function hasGivenMotionGraph(lesson:Lesson) {
  return lesson.scene.actors.some(actor => actor.stages.some(stage => stage.graph))
}

// Supplement the regular grid with the given vertices where another tick fits.
function addVertexTicks(ticks:ReturnType<typeof q>[], values:string[], position:(value:ReturnType<typeof q>) => number, gap:number) {
  const result = [...ticks]
  for (const value of values.map(q)) {
    if (result.every(tick => Math.abs(position(value) - position(tick)) >= gap)) result.push(value)
  }
  return result.sort((a,b) => a.cmp(b))
}

function GivenMotionFigure({lesson,actor,quantity,cursor,paper}:{
  lesson:Lesson; actor:Actor; quantity:GraphQuantity; cursor?:Cursor; paper:boolean
}) {
  const {wrapper,width,height} = usePlotSize(!!cursor)
  const displayScale = useDisplayLabelScale()
  const labelScale = paper ? 1 : displayScale * (cursor ? 1.2 : 1)
  const id = useId()
  const segments = declaredGraphSegments(lesson,actor.id,quantity)
  const endpoints = segments.flatMap(({minutes,graph}) => [{minutes,value:graph.from},{minutes:graph.endMinutes,value:graph.to}])
  const vertices = [...new Map(endpoints.map(v => [v.minutes,v])).values()]
  const axis = graphAxes(vertices,width,labelScale,height)
  if (cursor) {
    axis.value.ticks = addVertexTicks(axis.value.ticks, vertices.map(v => v.value), axis.y, 21 * labelScale)
    axis.time.ticks = addVertexTicks(axis.time.ticks, vertices.map(v => v.minutes), axis.x, 54 * labelScale)
  }
  const unit = displayQuantityUnit(lesson.scene.unit)
  return <figure className="gm-figure gm-given">
    <figcaption id={id}><strong>{actor.name} · {quantity === 'position' ? tr('Координата x', 'Position x') : tr('Путь s', 'Distance s')}, {unit}</strong><span>{cursor ? tr('Время t, мин · выберите момент на графике', 'Time t, min · select a time on the graph') : tr('Время t, мин', 'Time t, min')}</span></figcaption>
    <div ref={wrapper} className="gm-plot"><svg viewBox={`0 0 ${axis.width} ${axis.height}`} aria-labelledby={id} role="img">
      <desc>{segments.map(({minutes,graph}) => tr('На участке от {{0}} до {{1}} мин значение меняется с {{2}} до {{3}} {{4}}.', 'From {{0}} to {{1}} min, the value goes from {{2}} to {{3}} {{4}}.', minutes, graph.endMinutes, graph.from, graph.to, displayQuantityUnit(unit, q(graph.to)))).join(' ')}</desc>
      <GraphGrid axis={axis} labelScale={labelScale}/>
      {segments.map(({stageId,minutes,graph}) => <path key={stageId} className="gm-line" fill="none"
        d={`M${axis.x(q(minutes))} ${axis.y(q(graph.from))} L${axis.x(q(graph.endMinutes))} ${axis.y(q(graph.to))}`}/>)}
      {vertices.map(v => <circle key={v.minutes} cx={axis.x(q(v.minutes))} cy={axis.y(q(v.value))} r={4*labelScale} fill="var(--teal)">
        <title>{v.minutes} {tr('мин ·', 'min ·')} {v.value} {displayQuantityUnit(unit, q(v.value))}</title></circle>)}
    </svg>{cursor?.(axis,segments.map(({minutes,graph}) => ({start:minutes,end:graph.endMinutes})),actor.name + ' · ' + (quantity === 'position' ? tr('Координата', 'Position') : tr('Путь', 'Distance traveled')))}</div>
    {paper && <p className="gm-vertices">{tr('Вершины', 'Vertices')} {vertices.map(({minutes,value}) =>
      tr('({{0}} мин, {{1}} {{2}})', '({{0}} min, {{1}} {{2}})', exact(q(minutes)), exact(q(value)), displayQuantityUnit(unit, q(value)))).join(', ')}.</p>}
  </figure>
}

export function GivenMotionFigures({lesson,cursor,paper = false,withFirstFigure}:{
  lesson:Lesson; cursor?:Cursor; paper?:boolean; withFirstFigure?:ReactNode
}) {
  const figures = lesson.scene.actors.flatMap(actor => [...new Set(actor.stages.flatMap(s => s.graph ? [s.graph.quantity] : []))]
    .map(quantity => <GivenMotionFigure key={JSON.stringify([actor.id,quantity])} {...{actor,lesson,quantity,cursor,paper}}/>))
  const [first, ...rest] = figures
  return withFirstFigure && first ? <>
    <div className="gm-figure-with-lead">{withFirstFigure}{first}</div>{rest}
  </> : <>{withFirstFigure}{figures}</>
}
