import type { Lesson } from '../domain/model'
import { q } from '../domain/rational'
import type { Frame } from '../domain/simulation'
import { isMeasuredTrain } from '../domain/train'
import { tr } from '../i18n/messages'
import { exact } from '../timeline/labels'
import { quantityReading } from '../timeline/readings'

export function trainRearReadings(lesson: Lesson, frame: Frame, unit: string) {
  const {scene, observations} = lesson
  if (scene.environment !== 'rail' || !observations?.length) return []
  return scene.actors.flatMap((actor, lane) => {
    const state = frame.actors[lane]
    const rear = state?.leftEnd
    // The geometric left end is the rear only while this train moves forward.
    if (!isMeasuredTrain(scene.environment, actor) || state?.id !== actor.id ||
        !rear || state.rate.cmp(0) <= 0) return []
    const point = observations.find(({quantity, minutes, value}) =>
      quantity.kind === 'leftEnd' && quantity.actorId === actor.id &&
      frame.time.cmp(minutes) === 0 && rear.cmp(value) === 0)
    if (!point) return []
    const coordinate = q(point.value)
    const reading = quantityReading(coordinate, unit, exact)
    return [{id:point.id, lane, coordinate, label:tr('Хвост · {{0}}', 'Rear · {{0}}', reading)}]
  })
}

export function TrainRearReading({id, label, x, track, width, labelScale}: {
  id: string; label: string; x: number; track: number; width: number; labelScale: number
}) {
  const labelWidth = Math.min(width-8, (label.length*7.8+16)*labelScale)
  const labelHeight = 20*labelScale
  const left = Math.max(4, Math.min(width-labelWidth-4, x-labelWidth/2))
  const top = track-38*labelScale
  const radius = 4*labelScale
  const ink = 'var(--plate-accent, #116b64)'
  return <g className="mp-plate-mark" data-train-rear-reading={id} pointerEvents="none" aria-hidden="true">
    <path d={`M${x} ${top+labelHeight}V${track-radius}`} fill="none" stroke={ink} strokeDasharray="3 3"/>
    <path transform={`translate(${x} ${track})`} d={`M0 ${-radius}L${radius} 0 0 ${radius} ${-radius} 0Z`}
      fill="var(--plate-card, #fbf8ed)" stroke={ink} strokeWidth="1.8"/>
    <rect x={left} y={top} width={labelWidth} height={labelHeight} rx="4" fill="var(--plate-card, #fbf8ed)" stroke={ink}/>
    <text x={left+labelWidth/2} y={top+14*labelScale} textAnchor="middle">{label}</text>
  </g>
}
