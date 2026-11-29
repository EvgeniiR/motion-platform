import { tr } from '../i18n/messages'
import { useEffect, useRef, type PointerEvent } from 'react'
import type { Rational } from '../domain/rational'
import { dragIncrement, dragPosition } from './landmarkEditing'

export interface LandmarkControls {
  selected: string
  preview?: Rational
  select: (id: string, focusInput?: boolean) => void
  change: (id: string, coordinate: Rational) => void
  commit: (id: string, coordinate: Rational) => void
  cancel: () => void
}

interface HandleProps {
  id: string; label: string; left: number; y: number; width: number; svgWidth: number
  labelScale?: number; origin: Rational; scale: Rational; min: Rational; max: Rational; editable: boolean
  controls: LandmarkControls
}

export function LandmarkHandle({id, label, left, y, width, svgWidth, labelScale = 1, origin, scale, min, max, editable, controls}: HandleProps) {
  const gesture = useRef<{pointer: number; start: number; moved: boolean; scale: Rational; step: Rational} | null>(null)
  const handle = useRef<SVGGElement>(null)
  useEffect(() => {
    const node = handle.current
    if (!editable || !node) return
    // A landmark drag owns this touch. Letting Chrome finish it as a pan can
    // suppress the next button's native click, even when that button is visible.
    function keepDragInScene(event: TouchEvent) {
      if (gesture.current?.moved && event.touches.length === 1 && event.cancelable) event.preventDefault()
    }
    node.addEventListener('touchmove', keepDragInScene, {passive:false})
    return () => node.removeEventListener('touchmove', keepDragInScene)
  }, [editable])
  function position(e: PointerEvent<SVGGElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== e.pointerId) return
    const delta = e.clientX - drag.start
    if (Math.abs(delta) >= 4) drag.moved = true
    if (drag.moved) return dragPosition(origin, delta, drag.scale, drag.step, min, max)
  }
  function reset() {
    if (gesture.current) controls.select(id)
    gesture.current = null
  }
  return <g ref={handle} className="mp-mark-handle" data-landmark-id={id} aria-label={tr('Отметка {{0}}', 'Landmark {{0}}', label)} role="button" tabIndex={0}
    aria-pressed={controls.selected === id} onClick={e => { if (e.detail === 0) controls.select(id, true) }}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return
      e.preventDefault()
      e.currentTarget.focus({preventScroll:true})
      controls.select(id)
      if (!editable) return
      const renderedWidth = e.currentTarget.ownerSVGElement?.getBoundingClientRect().width
      if (!renderedWidth) return
      const physicalScale = scale.mul(svgWidth).div(renderedWidth)
      gesture.current = {pointer: e.pointerId, start: e.clientX, moved: false, scale: physicalScale, step: dragIncrement(physicalScale)}
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={e => {
      const at = position(e)
      if (at) controls.change(id, at)
    }}
    onPointerUp={e => {
      if (gesture.current?.pointer !== e.pointerId) return
      const at = position(e)
      gesture.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      if (at) controls.commit(id, at)
    }}
    onPointerCancel={reset} onLostPointerCapture={reset}
    onKeyDown={e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        gesture.current = null
        controls.cancel()
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (editable && controls.selected === id && controls.preview && controls.preview.cmp(origin) !== 0)
          controls.commit(id, controls.preview)
        else controls.select(id, true)
      } else if (editable && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        const from = controls.selected === id ? controls.preview ?? origin : origin
        controls.change(id, from.add(dragIncrement(scale).mul(e.key === 'ArrowLeft' ? -1 : 1)))
      }
    }}>
    <rect data-mark-handle="" data-mark-coordinate={editable ? origin.toString() : undefined}
      data-units-per-pixel={editable ? scale.toString() : undefined} x={left} y={y-13*labelScale} width={width} height={48*labelScale} rx={6}
      fill="transparent" stroke="transparent" pointerEvents="all"/>
  </g>
}
