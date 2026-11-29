import type { ActorArtwork } from '../domain/sceneArtwork'
import type { Glyph, VesselStyle } from '../domain/model'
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
export function RingRacer({glyph, vessel, artwork, degrees, direction}: {glyph: Glyph; artwork?: ActorArtwork; vessel?: VesselStyle; degrees: number; direction: number}) {
  if (glyph === 'car') return <g data-figure="car" data-artwork={artwork} transform={`scale(${direction < 0 ? -1 : 1} 1)`} strokeLinecap="round" strokeLinejoin="round">
    <path d="M-9-6.5h5m8 0h5m-18 13h5m8 0h5" stroke="#172b32" strokeWidth="3.6"/>
    <path d="M-14-4q0-2 3-2.5l14-.4q7 0 11 3.6v6.6Q10 7 3 7l-14-.5q-3-.5-3-2.5Z" fill="currentColor" stroke="#fff9e9" strokeWidth="1.4"/>
    <path d="m1-5 4 1.3.6 7.4L1 5l.8-4.8ZM-7-4l2-1v10l-2-1Z" fill="#cfe6ea" stroke="#1d3c44" strokeWidth=".9"/>
    <path d="M10-4.2l2 1M10 4.2l2-1" stroke="#fff5c3" strokeWidth="1.7"/>
    <path d="M-10-3.3v6.6" stroke="#e1ded2" strokeWidth="1.2"/>
    {artwork === 'raceCar' && <path d="M-13-8V8M4-6V6" stroke="#fff1cf" strokeWidth="2.1"/>}
  </g>
  const left = (degrees > 90 && degrees < 270) !== (direction < 0)
  return <g transform={`rotate(${-degrees}) scale(${left ? -1 : 1} 1)`}>
    {glyph === 'runner' && !artwork ? <g data-figure="runner"><Athlete moving={direction !== 0}/></g> :
      <g transform={`translate(0 ${glyph === 'cyclist' || artwork ? 12 : 7}) scale(.44)`}><Figure glyph={glyph} vessel={vessel} artwork={artwork}/></g>}
  </g>
}

export function MotionArrow({direction, radius, schematic, fromCenter}: {direction: number; radius: number; schematic: boolean; fromCenter?: number}) {
  if (!direction) return null
  const start = schematic ? 11 : 16
  const end = start + 18
  // Circle through the actor's centre, expressed in its local tangent plane.
  const rise = (x: number) => radius - Math.sqrt(radius * radius - x * x)
  const y = rise(end)
  const tail = fromCenter === undefined ? `M${start} ${rise(start)}`
    : `M0 ${fromCenter}Q${start/2} ${rise(start)} ${start} ${rise(start)}`
  const d = `${tail}A${radius} ${radius} 0 0 1 ${end} ${y}m-4-6 4 6-7 2`
  return <g data-ring-direction={direction} transform={`scale(${direction} 1)`} pointerEvents="none" aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke="var(--plate-paper, #fff7e5)" strokeWidth="5.4"/>
    <path d={d} stroke="currentColor" strokeWidth="2.9"/>
  </g>
}
