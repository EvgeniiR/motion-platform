import { useLayoutEffect, useRef, useState } from 'react'
import type { GraphVertex } from '../domain/graphMotion'
import { q, type Rational } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact } from '../timeline/labels'
import { speedProfileHourBoundaries, speedProfileMinutesPerHour } from '../solver/speedProfile'

export function coordinate(input: string) {
  try { return q(input) } catch { return undefined }
}

export function graphAxes(vertices: readonly GraphVertex[], width: number, scale: number, height?: number) {
  const times = vertices.map(p => coordinate(p.minutes)).filter(t => t !== undefined)
  const values = vertices.map(p => coordinate(p.value)).filter(y => y !== undefined)
  const time = chartScale(times), value = chartScale(values)
  const left = Math.min(width / 3, Math.max(...value.ticks.map(y => (compact(y).length * 8 + 21) * scale), 42 * scale))
  const right = width - Math.min(width / 4, Math.max(26 * scale, (compact(time.max).length * 4 + 6) * scale))
  const top = 25 * scale
  const bottom = height ? Math.max(top + 80, height - 36 * scale) : top + Math.max(145, Math.min(width * .36, 235))
  const sx = time.max.sub(time.min).div(right - left)
  const sy = value.max.sub(value.min).div(bottom - top)
  return {width, height:bottom + 36 * scale, left, right, top, bottom, time, value, sx, sy,
    x: (v:Rational) => left + v.sub(time.min).div(sx).toNumber(),
    y: (v:Rational) => bottom - v.sub(value.min).div(sy).toNumber(),
  }
}
export type Axes = ReturnType<typeof graphAxes>

export function speedProfileTicks(axis:Axes,labelScale:number) {
  const boundaries = speedProfileHourBoundaries.map(q)
  const end = boundaries.at(-1)!
  const hours = boundaries.filter(t => t.cmp(axis.time.max) <= 0)
  if (axis.x(q(speedProfileMinutesPerHour)) - axis.x(q(0)) < 30 * labelScale) {
    return hours.filter((_,i) => i % 2 === 0 || i === hours.length-1)
  }
  return [...hours,...axis.time.ticks.filter(t => t.cmp(end) > 0 && axis.x(t) - axis.x(end) >= 30 * labelScale)]
}

export function usePlotSize(measureHeight = false) {
  const wrapper = useRef<HTMLDivElement>(null)
  const [size,setSize] = useState({width:550,height:0})
  useLayoutEffect(() => {
    const element = wrapper.current
    if (!element) return
    const measure = () => {
      const rect = element.getBoundingClientRect()
      const width = Math.round(rect.width), height = measureHeight ? Math.round(rect.height) : 0
      if (width > 0) setSize(old => old.width === width && old.height === height ? old : {width,height})
    }
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [measureHeight])
  return {wrapper,...size}
}

export function GraphGrid({axis,labelScale,timeLabel=compact}:{axis:Axes;labelScale:number;timeLabel?:(value:Rational) => string}) {
  return <>
        {axis.value.ticks.map(v => <g key={v.toString()}><line x1={axis.left} x2={axis.right} y1={axis.y(v)} y2={axis.y(v)} className={v.cmp(0) === 0 ? 'gm-zero' : ''}/>
          <text textAnchor="end" dominantBaseline="middle" x={axis.left-14*labelScale} y={axis.y(v)}>{compact(v)}</text></g>)}
        {axis.time.ticks.map(t => <g key={t.toString()}><line x1={axis.x(t)} x2={axis.x(t)} y1={axis.top} y2={axis.bottom}/>
          <text textAnchor="middle" x={axis.x(t)} y={axis.bottom+22*labelScale}>{timeLabel(t)}</text></g>)}
  </>
}
