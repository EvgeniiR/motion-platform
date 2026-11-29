import { useId, type ReactNode } from 'react'
import type { Actor, GraphQuantity, Lesson } from '../domain/model'
import { declaredGraphSegments } from '../domain/graphMotion'
import { displayUnit } from '../domain/units'
import { q } from '../domain/rational'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { exact } from '../timeline/labels'
import { graphAxes, GraphGrid, usePlotWidth } from './GraphPaper'
import './graphAuthoring.css'

function GivenMotionFigure({lesson,actor,quantity,paper}:{
  lesson:Lesson; actor:Actor; quantity:GraphQuantity; paper:boolean
}) {
  const {wrapper,width} = usePlotWidth()
  const displayScale = useDisplayLabelScale()
  const labelScale = paper ? 1 : displayScale
  const id = useId()
  const segments = declaredGraphSegments(lesson,actor.id,quantity)
  const endpoints = segments.flatMap(({minutes,graph}) => [{minutes,value:graph.from},{minutes:graph.endMinutes,value:graph.to}])
  const vertices = [...new Map(endpoints.map(v => [v.minutes,v])).values()]
  const axis = graphAxes(vertices,width,labelScale)
  const unit = displayUnit(lesson.scene.unit)
  return <figure className="gm-figure gm-given">
    <figcaption id={id}><strong>{actor.name} · {quantity === 'position' ? 'Координата x' : 'Путь s'}, {unit}</strong><span>Время t, мин</span></figcaption>
    <div ref={wrapper} className="gm-plot"><svg viewBox={`0 0 ${axis.width} ${axis.height}`} aria-labelledby={id} role="img">
      <desc>{segments.map(({minutes,graph}) => `От ${minutes} до ${graph.endMinutes} мин: ${graph.from}–${graph.to} ${unit}.`).join(' ')}</desc>
      <GraphGrid axis={axis} labelScale={labelScale}/>
      {segments.map(({stageId,minutes,graph}) => <path key={stageId} className="gm-line" fill="none"
        d={`M${axis.x(q(minutes))} ${axis.y(q(graph.from))} L${axis.x(q(graph.endMinutes))} ${axis.y(q(graph.to))}`}/>)}
      {vertices.map(v => <circle key={v.minutes} cx={axis.x(q(v.minutes))} cy={axis.y(q(v.value))} r={4*labelScale} fill="var(--teal)">
        <title>{v.minutes} мин · {v.value} {unit}</title></circle>)}
    </svg></div>
    {paper && <p className="gm-vertices">Вершины {vertices.map(({minutes,value}) =>
      `(${exact(q(minutes))} мин, ${exact(q(value))} ${unit})`).join(', ')}.</p>}
  </figure>
}

export function GivenMotionFigures({lesson,paper = false,withFirstFigure}:{
  lesson:Lesson; paper?:boolean; withFirstFigure?:ReactNode
}) {
  const figures = lesson.scene.actors.flatMap(actor => [...new Set(actor.stages.flatMap(s => s.graph ? [s.graph.quantity] : []))]
    .map(quantity => <GivenMotionFigure key={JSON.stringify([actor.id,quantity])} {...{actor,lesson,quantity,paper}}/>))
  const [first, ...rest] = figures
  return withFirstFigure && first ? <>
    <div className="gm-figure-with-lead">{withFirstFigure}{first}</div>{rest}
  </> : <>{withFirstFigure}{figures}</>
}
