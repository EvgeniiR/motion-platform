import { tr } from '../i18n/messages'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { GraphVertex } from '../domain/graphMotion'
import { displayQuantityUnit } from '../domain/units'
import { q } from '../domain/rational'
import { dragIncrement, dragPosition } from '../scene/landmarkEditing'
import { coordinate, graphAxes, GraphGrid, usePlotSize, type Axes } from './GraphPaper'

export function VertexPlot({vertices, selected, quantity, unit, velocity, lockStartValue, lockEndValue, select, change, focusRow}: {
  vertices: readonly GraphVertex[]; selected:number; quantity:'position'|'distance'; unit:string; velocity:boolean; lockStartValue:boolean; lockEndValue:boolean
  select:(index:number) => void; change:(index:number, edit:Partial<GraphVertex>) => void; focusRow:(index:number) => void
}) {
  const {wrapper,width} = usePlotSize()
  const labelScale = useDisplayLabelScale()
  const diagram = useId()
  const gesture = useRef<{pointer:number, index:number, x:number, y:number, start:GraphVertex, axes:Axes, moved:boolean} | undefined>(undefined)
  useEffect(() => {
    const node = wrapper.current
    if (!node) return
    // Chrome must finish a handle drag without consuming the next button's tap.
    function ownDrag(event:TouchEvent) {
      if (gesture.current?.moved && event.cancelable && event.touches.length === 1) event.preventDefault()
    }
    node.addEventListener('touchmove',ownDrag,{passive:false})
    return () => node.removeEventListener('touchmove',ownDrag)
  }, [wrapper])
  const [frozen,setFrozen] = useState<Axes>()
  const axis = frozen ?? graphAxes(vertices, width, labelScale)
  const points = vertices.map(vertex => {
    const t = coordinate(vertex.minutes), v = coordinate(vertex.value)
    return t && v ? {x:axis.x(t),y:axis.y(v)} : undefined
  })
  const line = points.map((p,i) => p ? (points[i-1] ? 'L' : 'M') + p.x + ' ' + p.y : '').join(' ')
  const canMoveTime = (index:number) => index > 0 && index < vertices.length - 1
  const canMoveValue = (index:number) => (index > 0 || !lockStartValue) && (index < vertices.length-1 || !lockEndValue)

  function move(event:PointerEvent<HTMLButtonElement>) {
    const g = gesture.current
    if (!g || g.pointer !== event.pointerId) return
    if (Math.hypot(event.clientX-g.x,event.clientY-g.y) >= 4) g.moved = true
    if (!g.moved) return
    const patch:Partial<GraphVertex> = {}
    if (canMoveTime(g.index)) {
      const minutes = dragPosition(q(g.start.minutes), event.clientX - g.x, g.axes.sx, dragIncrement(g.axes.sx), g.axes.time.min, g.axes.time.max)
      const prev = coordinate(vertices[g.index-1].minutes), next = coordinate(vertices[g.index+1].minutes)
      if (prev && next && minutes.cmp(prev) > 0 && minutes.cmp(next) < 0) patch.minutes = minutes.toString()
    }
    if (canMoveValue(g.index)) {
      let value = dragPosition(q(g.start.value), g.y - event.clientY, g.axes.sy, dragIncrement(g.axes.sy), g.axes.value.min, g.axes.value.max)
      if (quantity === 'distance') {
        const prev = coordinate(vertices[g.index-1]?.value ?? '0'), next = coordinate(vertices[g.index+1]?.value ?? '')
        if (prev && value.cmp(prev) < 0) value = prev
        if (next && value.cmp(next) > 0) value = next
      }
      patch.value = value.toString()
    }
    change(g.index,patch)
  }
  function end(cancel:boolean) {
    const g = gesture.current
    if (g && cancel) change(g.index,g.start)
    gesture.current = undefined
    setFrozen(undefined)
  }
  function key(event:KeyboardEvent<HTMLButtonElement>, i:number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      focusRow(i)
      return
    }
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
    if (horizontal ? !canMoveTime(i) : !canMoveValue(i)) return
    const field = horizontal ? 'minutes' : 'value'
    const unitStep = dragIncrement(horizontal ? axis.sx : axis.sy)
    const value = q(vertices[i][field]).add(unitStep.mul(event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1))
    const lower = coordinate(vertices[i-1]?.[field] ?? '0'), upper = coordinate(vertices[i+1]?.[field] ?? '')
    if (horizontal && ((lower && value.cmp(lower) <= 0) || (upper && value.cmp(upper) >= 0))) return
    if (!horizontal && quantity === 'distance' && ((lower && value.cmp(lower) < 0) || (upper && value.cmp(upper) > 0))) return
    change(i,{[field]:value.toString()})
  }
  return <figure className="gm-figure">
    <figcaption id={diagram}>{quantity === 'position'
      ? velocity ? tr('Скорость v', 'Velocity v') : tr('Координата x', 'Position x')
      : velocity ? tr('Суммарное изменение скорости', 'Total variation in velocity') : tr('Путь s', 'Distance s')}, {unit} <span>{tr('Время t, мин', 'Time t, min')}</span></figcaption>
    <div ref={wrapper} className="gm-plot">
      {!points.some(Boolean) && <p className="gm-interval-note">{tr('Введите координаты вершин, чтобы построить график.', 'Enter the vertex coordinates to plot the graph.')}</p>}
      {points.some(Boolean) && <svg viewBox={`0 0 ${axis.width} ${axis.height}`} aria-labelledby={diagram} role="img">
        <GraphGrid axis={axis} labelScale={labelScale}/>
        <path className="gm-line" fill="none" d={line}/>
      </svg>}
      {points.map((point,i) => point && <button key={vertices[i].stageId ?? i} type="button" className="gm-handle"
        style={{left:point.x/axis.width*100+'%',top:point.y/axis.height*100+'%'}}
        aria-label={tr('Вершина {{0}}, {{1}} мин, {{2}} {{3}}', 'Vertex {{0}}, {{1}} min, {{2}} {{3}}', i+1, vertices[i].minutes, vertices[i].value, displayQuantityUnit(unit, coordinate(vertices[i].value)))}
        aria-pressed={selected === i} onFocus={() => select(i)} onClick={() => select(i)}
        onKeyDown={e => key(e,i)}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          e.preventDefault()
          e.currentTarget.focus({preventScroll:true})
          select(i)
          gesture.current = {pointer:e.pointerId,index:i,x:e.clientX,y:e.clientY,start:vertices[i],axes:axis,moved:false}
          setFrozen(axis)
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={move} onPointerUp={e => {
          if (gesture.current?.pointer !== e.pointerId) return
          move(e)
          end(false)
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        }}
        onPointerCancel={() => end(true)} onLostPointerCapture={() => {if (gesture.current) end(true)}}><span>{i+1}</span></button>)}
    </div>
  </figure>
}
