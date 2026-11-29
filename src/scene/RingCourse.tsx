import { useId } from 'react'
import { ringHalfWidth, ringRadius } from './projection'

export function RingCourse({schematic, asphalt, lanes}: {schematic: boolean; asphalt: boolean; lanes: number}) {
  const turf = useId()
  const outer = ringRadius + ringHalfWidth
  const inner = ringRadius - ringHalfWidth
  const count = Math.max(2, lanes)
  return <g data-ring-surface={schematic ? 'schematic' : asphalt ? 'asphalt' : 'athletics'}>
    <circle r={outer} fill={schematic ? 'var(--plate-track)' : asphalt ? '#49545a' : '#ae6853'}
      stroke={schematic ? 'var(--plate-axis)' : asphalt ? '#27393e' : '#975741'} strokeWidth="1.8"/>
    <defs><pattern id={turf} width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
      <rect width="22" height="22" fill={asphalt ? '#cad6bc' : '#aec398'}/>
      <rect width="11" height="22" fill={asphalt ? '#c4d1b6' : '#a9be93'}/>
    </pattern></defs>
    <circle r={inner} fill={schematic ? 'var(--plate-card)' : `url(#${turf})`}
      stroke={schematic ? 'var(--plate-lane)' : '#f2edda'} strokeWidth="1.6"/>
    {schematic ? <circle className="mp-ring-course" r={ringRadius} fill="none" stroke="var(--plate-axis)" strokeWidth="2.5"/> :
      <>
        <circle r={outer-1} fill="none" stroke="#f4f0dd" strokeWidth="1.6"/>
        {Array.from({length:count-1}, (_,i) => <circle key={i} r={inner+(i+1)*(outer-inner)/count}
          fill="none" stroke="#f8f3de" strokeWidth={asphalt ? 1.6 : 1.3} strokeDasharray={asphalt ? '8 7' : undefined}/>)}
        {asphalt && [inner-2,outer+2].map(r => <g key={r} fill="none" strokeWidth="3.4">
          <circle r={r} pathLength="100" stroke="#eef0e8" strokeDasharray="13 12" transform="rotate(-22)"/>
          {Array.from({length:4},(_,i) => <circle key={i} r={r} pathLength="100" transform={`rotate(${-22+i*90})`}
            stroke="#ba5142" strokeDasharray="1.3 1.3 1.3 1.3 1.3 1.3 1.3 1.3 1.3 88.3"/>)}
        </g>)}
      </>}
  </g>
}
