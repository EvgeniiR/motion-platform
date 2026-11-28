import type { Lesson } from '../domain/model'
import type { Frame, Simulation } from '../domain/simulation'
import { angle, racingLane, roundPoint } from './projection'
import { seriesColor } from './seriesColor'

interface Callout {
  id: string
  text: string
  tip: ReturnType<typeof roundPoint>
  side: number
  height: number
  width: number
  color: string
  actor?: boolean
  reference?: boolean
}

/** Each bank is sorted from north to south. The second pass pulls a group
 * back inside the board when several marks land near the southern edge. */
function packSide(labels: Callout[], halfHeight: number) {
  const sorted = labels.sort((a,b) => a.tip.y-b.tip.y)
  let upper = -halfHeight+5
  const positions = sorted.map(label => {
    const center = Math.max(upper + label.height/2, label.tip.y)
    upper = center + label.height/2 + 4
    return {label, center}
  })
  let lower = halfHeight-5
  for (let i=positions.length-1; i>=0; i--) {
    const item = positions[i]
    item.center = Math.min(item.center, lower-item.label.height/2)
    lower = item.center-item.label.height/2-4
  }
  return positions
}

export function WideRingLabels({lesson, frame, extent, marks, relative, schematic, width, height, labelScale}: {
  lesson: Lesson; frame: Frame; extent: Simulation['extent']
  marks: {id:string; text:string; angle:number}[]; relative:boolean; schematic:boolean
  width:number; height:number; labelScale:number
}) {
  const edge = 137
  const available = width/2 - edge - 6
  const fixed = relative ? [{id:'origin',text:'0',angle:0}] : marks
  const labels: Callout[] = fixed.map(mark => {
    const tip = roundPoint(mark.angle, 124)
    return {id:mark.id, text:mark.text, tip, side:Math.abs(tip.x)<1 ? -1 : Math.sign(tip.x),
      color:'var(--plate-axis, #607362)', height:18*labelScale,
      width:Math.min(available, (mark.text.length*7.1+10)*labelScale), reference:relative}
  })
  const participants = lesson.scene.actors
  if (participants.length <= 2) participants.forEach((actor,i) => {
    const degrees = angle(frame.actors[i].position, extent)
    const tip = roundPoint(degrees, racingLane(i, participants.length))
    // At twelve and six both riders can share an angle. Opposite sides keep
    // their two names and the separate lane glyphs identifiable at a meeting.
    const side = Math.abs(tip.x)<18 ? (i === 0 ? -1 : 1) : Math.sign(tip.x)
    labels.push({id:actor.id, actor:true, text:actor.name, tip, side,
      color:schematic ? seriesColor(actor.color) : actor.color, height:15+3*labelScale,
      width:Math.min(available, Math.max(34, actor.name.length*(5.8+1.3*labelScale)+15))})
  })
  const placed = [-1,1].flatMap(side => packSide(labels.filter(item => item.side === side), height/2))
  return <g className="mp-wide-ring-labels" aria-hidden="true" pointerEvents="none">
    {placed.map(({label,center}) => {
      const end = label.side * edge
      const tip = label.tip
      // Leave an outward-pointing shoulder at each landmark so a long leader
      // to twelve or six o'clock stays outside the measured circumference.
      const shoulder = tip.x + label.side * Math.min(22, Math.abs(end-tip.x)/2)
      return <path key={(label.actor ? 'actor-' : 'mark-')+label.id} d={`M${tip.x} ${tip.y}H${shoulder}L${end} ${center}`}
        fill="none" stroke={label.color} strokeWidth="var(--plate-guide-width, 1.3)"/>
    })}
    {placed.map(({label,center}) => {
      const left = label.side < 0 ? -edge-label.width : edge
      return <g key={(label.actor ? 'actor-' : 'mark-')+label.id} data-local-label={label.actor ? label.id : undefined}
        data-reference-origin={label.reference || undefined} className={label.actor ? undefined : 'mp-plate-mark'}
        transform={`translate(${left} ${center-label.height/2})`}>
        <title>{label.text}</title>
        <rect width={label.width} height={label.height} rx="3" fill="var(--plate-card, #fbf8e9)" stroke={label.color}/>
        <foreignObject x="2" width={label.width-4} height={label.height}>
          <span className={label.actor ? 'mp-racer-name' : 'mp-ring-mark-name'}>{label.text}</span>
        </foreignObject>
      </g>
    })}
  </g>
}
