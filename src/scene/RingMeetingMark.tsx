import type { Lesson } from '../domain/model'
import { ActorMark } from './ActorMark'
import { seriesColor } from './seriesColor'

export function RingMeetingMark({members, participants, onSelectActor}: {
  members: number[]
  participants: Lesson['scene']['actors']
  onSelectActor?: (id: string) => void
}) {
  // Two concentric legend shapes make a single target. For larger groups
  // one shared badge holds their symbols without burying the inner layers.
  const pair = members.length === 2
  const width = members.length * 9 + 3
  return <>
    {!pair && <rect x={-width/2} y="-7" width={width} height="14" rx="6"
      fill="var(--plate-card)" stroke="var(--plate-axis)"/>}
    {[...members].reverse().map((index, layer) => {
      const actor = participants[index]
      const x = pair ? 0 : (layer - (members.length-1)/2) * 9
      const radius = pair ? (layer === 0 ? 11 : 4.3) : 3.5
      return <g key={actor.id} data-joint-actor={actor.id} transform={`translate(${x} 0)`}
        fill={seriesColor(actor.color)} stroke="var(--plate-paper)" strokeWidth={pair ? 1.6 : 1}
        pointerEvents={onSelectActor ? 'visiblePainted' : 'none'} onClick={() => onSelectActor?.(actor.id)}>
        <title>{actor.name}</title>
        <ActorMark index={index} radius={radius}/>
      </g>
    })}
  </>
}
