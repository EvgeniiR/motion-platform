import { tr } from '../i18n/messages'
import type { Lesson } from '../domain/model'
import type { Frame } from '../domain/simulation'
import type { StatedReadings } from './statedReadings'
import { ringPlacements, roundPoint } from './projection'
import { pausedReading } from '../timeline/readings'
import { seriesColor } from './seriesColor'

interface Callout {
  id: string
  text: string
  tip: ReturnType<typeof roundPoint>
  side: number
  height: number
  width: number
  color: string
  rate?: string
  actor?: boolean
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

function rateLabel(rate: Frame['actors'][number]['rate'], unit: string) {
  return (rate.cmp(0) > 0 ? '+' : '') + pausedReading(rate) + ' ' + unit
}

export function CompactRingLabels({lesson, frame, givens, rateUnit, schematic}: {
  lesson: Lesson; frame: Frame; givens?: StatedReadings; rateUnit:string; schematic:boolean
}) {
  if (!lesson.scene.actors.length || lesson.scene.actors.length > 2) return null
  return <div className="mp-ring-roster" aria-label={tr('Участники на трассе', 'Participants on the track')}>
    {lesson.scene.actors.map((actor,i) => <div key={actor.id} data-local-label={actor.id}>
      <i className={'mp-scene-marker mp-marker-'+i%3}
        style={{backgroundColor:schematic ? seriesColor(actor.color) : actor.color}} aria-hidden="true"/>
      <span className="mp-racer-name">{actor.name}</span>
      <strong>{givens ? givens.actor(actor.id, frame.time)?.commandedRate ?? '—' : rateLabel(frame.actors[i].rate, rateUnit)}</strong>
    </div>)}
  </div>
}

export function WideRingLabels({lesson, frame, givens, placements, marks, rateUnit, schematic, width, height, labelScale}: {
  lesson: Lesson; frame: Frame; givens?: StatedReadings; placements: ReturnType<typeof ringPlacements>
  marks: {id:string; text:string; angle:number; reference:boolean}[]; rateUnit:string; schematic:boolean
  width:number; height:number; labelScale:number
}) {
  const edge = 137
  const available = width/2 - edge - 6
  const labels: Callout[] = marks.map(mark => {
    const tip = roundPoint(mark.angle, 124)
    return {id:mark.id, text:mark.text, tip, side:Math.abs(tip.x)<1 ? -1 : Math.sign(tip.x),
      color:'var(--plate-axis, #607362)', height:18*labelScale,
      width:Math.min(available, (mark.text.length*7.1+10)*labelScale)}
  })
  const participants = lesson.scene.actors
  if (participants.length <= 2) participants.forEach((actor,i) => {
    const {tip} = placements[i]
    // At twelve and six both riders can share an angle. Opposite sides keep
    // their two names and the separate lane glyphs identifiable at a meeting.
    const side = Math.abs(tip.x)<18 ? (i === 0 ? -1 : 1) : Math.sign(tip.x)
    const rate = givens ? givens.actor(actor.id, frame.time)?.commandedRate ?? '—' : rateLabel(frame.actors[i].rate, rateUnit)
    labels.push({id:actor.id, actor:true, text:actor.name, rate, tip, side,
      color:schematic ? seriesColor(actor.color) : actor.color, height:34*labelScale,
      width:Math.min(available, Math.max(66, Math.max(actor.name.length, rate.length)*7.7*labelScale+19))})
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
        className={label.actor ? undefined : 'mp-plate-mark'}
        transform={`translate(${left} ${center-label.height/2})`}>
        <title>{label.text}</title>
        <rect width={label.width} height={label.height} rx={label.actor ? 5 : 3} fill="var(--plate-card, #fffdf4)" stroke={label.color}/>
        {label.actor && <path d={`M4 5v${label.height-10}`} stroke={label.color} strokeWidth="2.8" strokeLinecap="round"/>}
        <foreignObject x={label.actor ? 10 : 2} width={label.width-(label.actor ? 13 : 4)} height={label.height}>
          {label.actor ? <div className="mp-ring-person"><span className="mp-racer-name">{label.text}</span><span>{label.rate}</span></div> :
            <span className="mp-ring-mark-name">{label.text}</span>}
        </foreignObject>
      </g>
    })}
  </g>
}
