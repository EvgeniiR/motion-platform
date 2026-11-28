import type { Glyph } from '../domain/model'
import { Figure } from './Figures'

function Athlete({ moving }: { moving: boolean }) {
  const ink = '#243c3b'
  const skin = '#ce9871'
  return <g strokeLinecap="round" strokeLinejoin="round">
    {moving ? <>
      <path d="m-2 2-4 7-5-2m8-4 8 3-2 7" fill="none" stroke={ink} strokeWidth="3.8"/>
      <path d="m-7 8-4-1m15 2-1 4" fill="none" stroke={skin} strokeWidth="2.4"/>
      <path d="m-11 5-1 2 2 2m12 4h4" fill="none" stroke={ink} strokeWidth="2.3"/>
      <path d="m-1-6-6 4-4-2" fill="none" stroke={ink} strokeWidth="3.7"/>
      <path d="m-1-6-6 4-4-2" fill="none" stroke={skin} strokeWidth="2.5"/>
    </> : <>
      <path d="m-2 2-2 11h3m2-11 3 11h3" fill="none" stroke={ink} strokeWidth="3.2"/>
      <path d="m-2-7-3 4v6" fill="none" stroke={skin} strokeWidth="2.8"/>
    </>}
    <path d="m-5 0 1-4 3-5 4 1 1 3-4 8-5-1Z" fill="currentColor" stroke={ink} strokeWidth="1.2"/>
    <path d="m-3-4 4 1-1 3-4-1Z" fill="#fff0cf"/>
    <path d="m-5 0 6 2-1 3-6-2Z" fill={ink}/>
    <path d={moving ? 'm3-6 3 5 5-3' : 'm3-6 3 4-1 5'} fill="none" stroke={ink} strokeWidth="3.7"/>
    <path d={moving ? 'm3-6 3 5 5-3' : 'm3-6 3 4-1 5'} fill="none" stroke={skin} strokeWidth="2.5"/>
    <path d="m1-12 1 4 2 1 3-2 1-2-2-2Z" fill={skin} stroke={ink} strokeWidth=".9"/>
    <path d="M.5-12q.3-4 4-3.5 3.2.4 3.3 3.3l-4.7-.4-.4 2.3-1.4-.2Z" fill={ink}/>
  </g>
}

/** Position stays on its lane. An upright profile shows the runner or cycle in
 * the map's horizontal direction; the curved arrow follows the full tangent. */
export function RingRacer({glyph, degrees, direction}: {glyph: Glyph; degrees: number; direction: number}) {
  if (glyph === 'car') return <g transform={`scale(${direction < 0 ? -1 : 1} 1)`} strokeLinecap="round" strokeLinejoin="round">
    <path d="M-8-6h4m8 0h4m-16 12h4m8 0h4" stroke="#263a39" strokeWidth="3"/>
    <rect x="-13" y="-6" width="26" height="12" rx="4" fill="currentColor" stroke="#faf4de" strokeWidth="1.4"/>
    <path d="m1-4 4 1v6l-4 1Zm-7 1 2-1v8l-2-1Z" fill="#d4e4df" stroke="#314d50" strokeWidth=".9"/>
    <path d="M10-4v2m0 4v2" stroke="#fff3bf" strokeWidth="1.6"/>
  </g>
  const left = (degrees > 90 && degrees < 270) !== (direction < 0)
  return <g transform={`rotate(${-degrees}) scale(${left ? -1 : 1} 1)`}>
    {glyph === 'cyclist' ? <g transform="translate(0 13) scale(.44)"><Figure glyph="cyclist"/></g> :
      <Athlete moving={direction !== 0}/>}
  </g>
}

export function MotionArrow({direction, radius, schematic}: {direction: number; radius: number; schematic: boolean}) {
  if (!direction) return null
  const start = schematic ? 11 : 16
  const end = start + 18
  // Circle through the actor's centre, expressed in its local tangent plane.
  const rise = (x: number) => radius - Math.sqrt(radius * radius - x * x)
  const y = rise(end)
  const d = `M${start} ${rise(start)}A${radius} ${radius} 0 0 1 ${end} ${y}m-4-6 4 6-7 2`
  return <g data-ring-direction={direction} transform={`scale(${direction} 1)`} pointerEvents="none" aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke="var(--plate-paper, #fff7e5)" strokeWidth="5.4"/>
    <path d={d} stroke="currentColor" strokeWidth="2.9"/>
  </g>
}
