import type { LandmarkArtwork, SettingArtwork } from '../domain/sceneArtwork'
import type { Lesson } from '../domain/model'
import type { Frame } from '../domain/simulation'
import type { Rational } from '../domain/rational'
import { resolveQuantity } from '../domain/units'
import { measure } from './projection'
import { Figure } from './Figures'

const ink = '#56675a'

export function Pine({snow = false}: {snow?: boolean}) {
  return <g strokeLinejoin="round">
    <path d="M0 2v-21" stroke="#77624f" strokeWidth="3"/>
    <path d="M-12-5l7-11h-4l7-11h-3L0-38l6 11H3l7 11H6l7 11Z" fill="#688478" stroke="#516d5e" strokeWidth="1.1"/>
    {snow && <path d="m-11-7 8-5 7 1 7 4-3-5-8-3-6 2Zm4-11 5-4h5l5 4-3-4-5-3-5 3Zm3-11 4-4 4 4-4-8Z" fill="#f1f2e6"/>}
  </g>
}

export function RouteSetting({artwork,width,horizon,floor}: {artwork?:SettingArtwork;width:number;horizon:number;floor:number}) {
  if (artwork === 'sea') return <g aria-hidden="true" data-scene-artwork="sea">
    <rect width={width} height={horizon} fill="#c6d9d8"/>
    <path d={`M0 ${horizon-6}H${width}v6H0Z`} fill="#a6c7bd"/>
    {[.14,.56,.85].map((fraction,i) => <path key={fraction} transform={`translate(${width*fraction} ${36+i%2*24})`}
      d="M-33 4q5-7 13-6 4-10 16-7 7-7 18-2 8 1 13 9 10-1 15 6Z" fill="#ecede0" opacity=".85"/>)}
    <path d={`M0 ${horizon}q${width*.08} -14 ${width*.16} 0m${width*.68} 0q${width*.08} -14 ${width*.16} 0`} fill="#8da68c" stroke="#e1e3c9" strokeWidth="2"/>
  </g>
  if (artwork === 'seam') return <g data-scene-artwork="seam" aria-hidden="true">
    <path d={`M0 ${horizon-3}H${width}V${floor}H0Z`} fill="#a9b0a3" stroke="#788b80" strokeWidth="1.3"/>
    <path d={`M0 ${horizon+24}H${width}`} stroke="#f6e0a5" strokeWidth="3.4"/>
    <path d={`M0 ${horizon+24}H${width}`} stroke="#8c7957" strokeWidth="1.2" strokeDasharray="2 3"/>
    <path d={`M0 ${horizon+6}H${width}M0 ${floor-4}H${width}`} stroke="#c8d1be" strokeWidth="1.7"/>
  </g>
  if (artwork !== 'snow'  && artwork !== 'trail' && artwork !== 'hillside') return null
  const snow = artwork === 'snow'
  return <g aria-hidden="true" data-scene-artwork={artwork}>
    {snow && <>
      <rect width={width} height={horizon} fill="#cbdade" opacity=".52"/>
      <path d={`M0 ${horizon}q${width*.15} -53 ${width*.28} -13q${width*.2} 16 ${width*.4} -33q${width*.17} 15 ${width*.32} 42V${horizon+3}H0Z`} fill="#e9eee7"/>
    </>}
    {artwork === 'hillside' && <><path d={`M0 ${horizon}L${width*.19} ${horizon-17} ${width*.49} ${horizon-79} ${width*.74} ${horizon-18} ${width} ${horizon}Z`}
      fill="#91a18a" stroke="#728873" strokeWidth="1.8"/>
      <path d={`M${width*.19} ${horizon-18}L${width*.49} ${horizon-79} ${width*.74} ${horizon-18}`} fill="none" stroke="#ece7ca" strokeWidth="2.1"/>
      {[.31,.61].map((fraction,i) => <path key={fraction} transform={`translate(${width*fraction} ${horizon-45}) rotate(${i ? 24 : -24})`}
        d="M-8 0H8m-4-4 4 4-4 4" fill="none" stroke="#f3edcf" strokeWidth="1.85"/>)}
    </>}
    {Array.from({length:Math.min(18, Math.ceil(width/41))}, (_,i) => <g key={i}
      transform={`translate(${i*width/Math.min(18, Math.ceil(width/41))+13} ${horizon+1}) scale(${.7+.19*(i%3)})`}>
      <Pine snow={snow}/>
    </g>)}
    <rect y={horizon+2} width={width} height={floor-horizon-3} fill={snow ? '#e6eae4' : '#c4b79c'}/>
    <path d={`M0 ${horizon+4}H${width}m${-width} ${floor-horizon-10}H${width}`} stroke={snow ? '#f6f5ec' : '#ded4b3'} strokeWidth="3"/>
    <path d={`M0 ${horizon+13}H${width}m${-width} ${floor-horizon-26}H${width}`} stroke={snow ? '#abbdbf' : '#b0a285'} strokeWidth="1.15" strokeDasharray={snow ? '8 5' : '2 7'}/>
  </g>
}

export function LandmarkArt({art}: {art:LandmarkArtwork}) {
  switch (art) {
    case 'pole': return <>
      <path d="M0 1v-29" stroke="#777359" strokeWidth="3.8"/>
      <path d="M-2-29h4m-4 7h4" stroke="#e7e0bd" strokeWidth="2"/>
    </>
    case 'signal': return <>
      <path d="M0 2v-31m-5 30h10" fill="none" stroke="#667268" strokeWidth="2.8"/>
      <rect x="-5" y="-33" width="10" height="16" rx="3" fill="#425450"/>
      <circle cy="-29" r="2" fill="#d98d68"/><circle cy="-22" r="2" fill="#d6c190"/>
    </>
    case 'camp': return <>
      <path d="M-6 0 12-25l19 25Z" fill="#b28a5d" stroke={ink}/>
      <path d="M12-25 4 0h18ZM12-25l19 25h12L30-22Z" fill="#d5b983" stroke={ink}/>
      <path d="M0 2h43" stroke="#989272" strokeWidth="1.7"/>
    </>
    case 'island': return <>
      <path d="M-7 3q7-6 21-5 10-6 24-3L47 1q-5 6-22 6H-3Z" fill="#9eac84" stroke="#d7cfaa" strokeWidth="1.5"/>
      <g transform="translate(23 -3) scale(.58)"><Pine/></g><g transform="translate(34 -4) scale(.37)"><Pine/></g>
    </>
    case 'buoy': return <>
      <path d="M-9 7h18m-14 3h9" stroke="#eceddb" strokeWidth="1.2"/>
      <path d="M-7 3l2-6H5l2 6Z" fill="#bd704e" stroke={ink}/>
      <path d="M-2-3v-8h4v8" fill="#e5cba0" stroke={ink}/>
      <circle cy="-12" r="2.5" fill="#c47954" stroke={ink}/>
    </>
    case 'lighthouse': return <>
      <path d="M-5 1h21l-4-27H0Z" fill="#ecd9b2" stroke={ink} strokeWidth="1.2"/>
      <path d="M-2-12h16l-1-6H-1Z" fill="#b77359"/>
      <path d="M-2-26v-7h16v7Z" fill="#b9cfcc" stroke={ink}/>
      <path d="M-4-33 6-41l10 8ZM4 1v-7h4v7" fill="#ac7459" stroke={ink}/>
    </>
    case 'mill': return <>
      <path d="M-7 0v-21h32V0Z" fill="#ccb58b" stroke={ink}/>
      <path d="M-10-20 5-34l23 14Z" fill="#a47754" stroke={ink}/>
      <circle cx="28" cy="-7" r="9" fill="#c29c6f" stroke="#6d614b" strokeWidth="1.8"/>
      <path d="m28-15v16m-8-8h16m-13-6 10 12m0-12L23-1" stroke="#756447" strokeWidth="1.3"/>
    </>
    case 'ferry': return <>
      <path d="M-6-7h39l4-5-2 8-7 5H0Z" fill="#7b9991" stroke={ink} strokeWidth="1.4"/>
      <path d="M0-8v-8h24v8m-19-8v-7h12v7" fill="#e6d7b1" stroke={ink}/>
      <path d="M4-13h4m4 0h4m4 0h3" stroke="#83a5ac" strokeWidth="2.5"/>
    </>
    case 'house': case 'warehouse': return <>
      <path d="M-6 1v-18h37V1Z" fill="#d9bc91" stroke={ink}/>
      <path d="M-9-17 2-28h18l14 11Z" fill="#a97659" stroke={ink}/>
      {art === 'warehouse' ? <path d="M1 1v-15h24V1m-24-5h24m-24-5h24" fill="#a5a48b" stroke={ink}/>
        : <path d="M-1-12h8v7h-8Zm16 13v-13h7V1" fill="#819e98" stroke={ink}/>}
    </>
    case 'lookout': return <>
      <path d="M-9-18h32v6H-9ZM-6-12V1m26-13V1M2-12l18 13m0-13L2 1" fill="#c5a275" stroke="#6a715c" strokeWidth="1.8"/>
      <path d="M-8-18v-9h30v9m-20-9v9m10-9v9m-16 27 6-12m-2 5h5" fill="none" stroke="#7d7155" strokeWidth="1.6"/>
    </>
    case 'fuelStation': return <>
      <path d="M-6 0v-21h13V0Zm2-18h9v6h-9Z" fill="#d2bd85" stroke="#3f5450" strokeWidth="1.45"/>
      <path d="M7-15q8-2 7 6v4q0 4-4 2l-2-3M-9 1h19" fill="none" stroke="#435c55" strokeWidth="1.85"/>
      <path d="M-3-18h7v5h-7Z" fill="#b3c9c2"/>
    </>
    case 'viaduct': case 'tunnel': case 'gallery': case 'platform': case 'measurementZone': case 'woods':
      return art === 'woods' ? <g transform="scale(.72)"><Pine/></g> : <>
        <path d="M0 2v-17" stroke="#7f836c" strokeWidth="2.35"/>
        <path d="M-4-16h8v5h-8Z" fill="#d3bd87" stroke={ink}/>
      </>
    default: return null
  }
}

export function RailStructure({art, from, to, y}: {art:LandmarkArtwork;from:number;to:number;y:number}) {
  const width = Math.max(1,to-from)
  const sections = Math.max(1,Math.min(14,Math.floor(width/24)))
  return <g transform={`translate(${from} ${y})`} data-rail-artwork={art} aria-hidden="true">
    {art === 'woods' ? Array.from({length:sections+1}, (_,i) => <g key={i} transform={`translate(${width*i/sections} -7) scale(${.81+i%3*.105})`}><Pine/></g>) :
    art === 'tunnel' ? <>
      <path d={`M0 0v-16q0-8 12-12h${Math.max(0,width-24)}q12 4 12 12V0Z`} fill="#869084" stroke="#697568" strokeWidth="1.4" transform={width < 24 ? `scale(${width/24} 1)` : undefined}/>
      <path d={`M0-4q0-9 10-13h${Math.max(0,width-20)}q10 4 10 13Z`} fill="#58655e" transform={width < 20 ? `scale(${width/20} 1)` : undefined}/>
      {width >= 28 && [0,width].map((edge,index) => <g key={edge} transform={`translate(${edge} 0) scale(${index === 0 ? 1 : -1} 1)`}>
        <path d="M0 0v-14a12 12 0 0 1 24 0v14h-5v-14a7 7 0 0 0-14 0V0Z" fill="#b0ac90" stroke="#697568" strokeWidth="1.25"/>
        <path d="M3-17l4 2m4-7 1 5m7-3-3 4m7 0-4 2" fill="none" stroke="#7a8069" strokeWidth="1.3"/>
      </g>)}
    </> : art === 'gallery' ? <>
      <path d={`M0 2v-20h${width}V2Z`} fill="#bbc0a7" stroke="#7d8879"/>
      {Array.from({length:sections}, (_,i) => <rect key={i} x={i*width/sections+width/sections*.13} y="-15" width={width/sections*.74} height="15" fill="#778b83"/>)}
      <path d={`M0 -20h${width}`} stroke="#768570" strokeWidth="3.2"/>
    </> : art === 'platform' ? <>
      <path d={`M0 0v-8h${width}v8Z`} fill="#b1a68a" stroke="#787d6d" strokeWidth="1.2"/>
      <path d={`M0 -8h${width}`} stroke="#e3d6a7" strokeWidth="2" strokeDasharray="5 3"/>
    </> : art === 'viaduct' ? <>
      <path d={`M0 0h${width}v5H0Z`} fill="#a99e84" stroke="#778274"/>
      {Array.from({length:sections}, (_,i) => <path key={i} d={`M${width*i/sections} 12v-3q${width/(2*sections)} -11 ${width/sections} 0v3`} fill="none" stroke="#978e78" strokeWidth="2.8"/>)}
    </> : <path d={`M0 -11h${width}M0 -16v20m${width} -20v20`} fill="none" stroke="#9b8664" strokeWidth="1.85" strokeDasharray="3 3"/>}
  </g>
}

export function TreePlate({lesson, frame, width, ticks, unit, onSelectActor}: {
  lesson:Lesson; frame:Frame; width:number; ticks:readonly Rational[]; unit:string; onSelectActor?: (id:string)=>void;
}) {
  const height = 334
  const actor = lesson.scene.actors[0]
  const state = frame.actors[0]
  const range = resolveQuantity(lesson.scene.extent, lesson.parameters, lesson.scene.unit)
  const y = (coordinate:Rational) => 290 - coordinate.div(range).toNumber()*221
  const treeX = width*.53
  return <svg className="mp-scene-plate" data-testid="scene-plate" role="img" aria-label={lesson.title} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <g data-scene-artwork="tree" aria-hidden="true">
      <rect width={width} height={height} fill="#e2e7d3"/>
      <path d={`M0 299q${width*.25} -24 ${width*.49} -12t${width*.51} 6v41H0Z`} fill="#acba8e"/>
      <g transform={`translate(${treeX} 291)`}>
        <path d="M-47 7q25-9 29-32l4-142-21-29 9-6 16 13 5-32h16l3 46 24-33 9 8-28 52 4 132q3 16 23 24Z" fill="#a68560" stroke="#79674f" strokeWidth="2"/>
        <path d="M-22 3q13-20 13-56v-94m19 5 2 97q1 28 14 47M-6-180l-21-13" stroke="#bda078" strokeWidth="2.3" fill="none"/>
        <path d="M-56-182q-19-9-12-27 3-11 17-12-2-16 16-24 14-6 24 0 11-14 32-10 17 3 19 18 24-5 33 13 7 16-5 26 4 18-14 23-13 4-29-2-9 12-27 11-13 0-22-10-20 7-32-6Z" fill="#779474" stroke="#5d7c61" strokeWidth="2"/>
        <path d="M-61-207q14-10 22-3 10-17 26-10m15-25q18-1 25 14m5 14q18-8 31 4m-84 31q14-9 26-5" stroke="#9aac85" fill="none" strokeWidth="3" strokeLinecap="round"/>
      </g>
    </g>
    <g className="mp-plate-axis">
      <path d="M35 291V55l-5 7m5-7 5 7" stroke={ink} fill="none" strokeWidth="1.7"/><text x="29" y="46">{unit}</text>
      {ticks.filter(tick => tick.cmp(0) >= 0 && tick.cmp(range) <= 0).map(tick => <g key={tick.toString()} transform={`translate(35 ${y(tick)})`}>
        <path d={`M-4 0h8m0 0h${Math.max(0,treeX-40)}`} stroke={ink} strokeOpacity=".55" fill="none" strokeDasharray="2 3"/>
        <text x="-8" textAnchor="end" dominantBaseline="middle">{measure(tick)}</text>
      </g>)}
    </g>
    <g data-landmark-id={lesson.scene.landmarks[0].id} className="mp-plate-mark" transform={`translate(${Math.min(width-86,treeX+45)} 64)`}>
      <rect width="80" height="22" rx="4" fill="var(--plate-card, #f9f7e9)" stroke="#7c8e79"/>
      <text x="40" y="15" textAnchor="middle">{lesson.scene.landmarks[0].label}</text>
    </g>
    <g data-scene-actor={actor.id} style={{color:actor.color}} onClick={() => onSelectActor?.(actor.id)} className={onSelectActor ? 'mp-plate-pick' : undefined}>
      <path d={`M35 ${y(state.position)}H${treeX-4}`} stroke="currentColor" strokeDasharray="4 3" strokeWidth="1.8"/>
      <circle cx="35" cy={y(state.position)} r="3.5" fill="currentColor"/>
      <g transform={`translate(${treeX-11} ${y(state.position)}) rotate(${state.rate.cmp(0) < 0 ? 90 : -90}) scale(.83)`}><Figure glyph={actor.glyph} artwork="snail"/></g>
    </g>
  </svg>
}
