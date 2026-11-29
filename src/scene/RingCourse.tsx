import { useId } from 'react'
import type { SettingArtwork } from '../domain/sceneArtwork'
import { ringHalfWidth, ringRadius } from './projection'

export function RingCourse({artwork, schematic, asphalt, lanes}: {artwork?: SettingArtwork; schematic: boolean; asphalt: boolean; lanes: number}) {
  const turf = useId()
  const outer = ringRadius + ringHalfWidth
  const inner = ringRadius - ringHalfWidth
  const count = Math.max(2, lanes)
  const ice = artwork === 'ice';
  const velodrome = artwork === 'velodrome';
  const pond = artwork === 'pondTrack';
  return <g data-ring-surface={schematic ? 'schematic' : ice ? 'ice' : velodrome ? 'velodrome' : asphalt ? 'asphalt' : 'athletics'}>
    <circle r={outer} fill={schematic ? 'var(--plate-track)' : ice ? '#c8e0de' : velodrome ? '#bf9869' : asphalt ? '#49545a' : '#ae6853'}
      stroke={schematic ? 'var(--plate-axis)' : ice ? '#789fa1' : velodrome ? '#81684e' : asphalt ? '#27393e' : '#975741'} strokeWidth="1.8"/>
    <defs><pattern id={turf} width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
      <rect width="22" height="22" fill={ice ? '#e4eae2' : pond ? '#abc9bc' : asphalt ? '#cad6bc' : '#aec398'}/>
      <rect width="11" height="22" fill={ice ? '#dce5df' : pond ? '#a1bfb4' : asphalt ? '#c4d1b6' : '#a9be93'}/>
    </pattern></defs>
    <circle r={inner} fill={schematic ? 'var(--plate-card)' : `url(#${turf})`}
      stroke={schematic ? 'var(--plate-lane)' : '#f2edda'} strokeWidth="1.6"/>
    {!schematic && ice && <path d="M-52-26h25m-34 7h26m69 46h21m-14 7h19" stroke="#8bb0b2" fill="none" strokeWidth="1.3"/>}
    {!schematic && pond && <path d="M-59-24q6 6 13 0m57-1q10-6 22 0m-65 53q8 5 18 0m39-5h20" stroke="#f0eade" fill="none" strokeWidth="1.4"/>}
    {schematic ? <circle className="mp-ring-course" r={ringRadius} fill="none" stroke="var(--plate-axis)" strokeWidth="2.5"/> :
      <>
        <circle r={outer-1} fill="none" stroke="#f4f0dd" strokeWidth="1.6"/>
        {Array.from({length:count-1}, (_,i) => <circle key={i} r={inner+(i+1)*(outer-inner)/count}
          fill="none" stroke={ice ? "#83acad" : "#f8f3de"} strokeWidth={asphalt ? 1.6 : 1.3} strokeDasharray={asphalt ? '8 7' : undefined}/>)}
        {asphalt && [inner-2,outer+2].map(r => <g key={r} fill="none" strokeWidth="3.4">
          <circle r={r} pathLength="100" stroke="#eef0e8" strokeDasharray="13 12" transform="rotate(-22)"/>
          {Array.from({length:4},(_,i) => <circle key={i} r={r} pathLength="100" transform={`rotate(${-22+i*90})`}
            stroke="#ba5142" strokeDasharray="1.3 1.3 1.3 1.3 1.3 1.3 1.3 1.3 1.3 88.3"/>)}
        </g>)}
      </>}
  </g>
}
