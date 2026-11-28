import { useLayoutEffect, useRef, useState } from 'react'
import type { GraphVertex } from '../domain/graphMotion'
import { q, type Rational } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact } from '../timeline/labels'

export function coordinate(input: string) {
  try { return q(input) } catch { return undefined }
}

export function graphAxes(vertices: readonly GraphVertex[], width: number, scale: number) {
  const times = vertices.map(p => coordinate(p.minutes)).filter(t => t !== undefined)
  const values = vertices.map(p => coordinate(p.value)).filter(y => y !== undefined)
  const time = chartScale(times), value = chartScale(values)
  const left = Math.min(width / 3, Math.max(...value.ticks.map(y => (compact(y).length * 8 + 21) * scale), 42 * scale))
  const right = width - Math.min(width / 4, Math.max(26 * scale, (compact(time.max).length * 4 + 6) * scale))
  const top = 25 * scale, bottom = top + Math.max(145, Math.min(width * .36, 235))
  const sx = time.max.sub(time.min).div(right - left)
  const sy = value.max.sub(value.min).div(bottom - top)
  return {width, height:bottom + 36 * scale, left, right, top, bottom, time, value, sx, sy,
    x: (v:Rational) => left + v.sub(time.min).div(sx).toNumber(),
    y: (v:Rational) => bottom - v.sub(value.min).div(sy).toNumber(),
  }
}
export type Axes = ReturnType<typeof graphAxes>

export function usePlotWidth() {
  const wrapper = useRef<HTMLDivElement>(null)
  const [width,setWidth] = useState(550)
  useLayoutEffect(() => {
    const element = wrapper.current
    if (!element) return
    const measure = () => { const w = Math.round(element.getBoundingClientRect().width); if (w > 0) setWidth(w) }
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [])
  return {wrapper,width}
}

export function GraphGrid({axis,labelScale}:{axis:Axes;labelScale:number}) {
  return <>
        {axis.value.ticks.map(v => <g key={v.toString()}><line x1={axis.left} x2={axis.right} y1={axis.y(v)} y2={axis.y(v)} className={v.cmp(0) === 0 ? 'gm-zero' : ''}/>
          <text textAnchor="end" dominantBaseline="middle" x={axis.left-14*labelScale} y={axis.y(v)}>{compact(v)}</text></g>)}
        {axis.time.ticks.map(t => <g key={t.toString()}><line x1={axis.x(t)} x2={axis.x(t)} y1={axis.top} y2={axis.bottom}/>
          <text textAnchor="middle" x={axis.x(t)} y={axis.bottom+22*labelScale}>{compact(t)}</text></g>)}
  </>
}
