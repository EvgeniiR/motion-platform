import type { ActorArtwork, SettingArtwork } from '../domain/sceneArtwork'
import type { WorkActivity } from '../domain/simulation'
import { Figure } from './Figures'

const ink = '#465e58'
const cream = '#f4e7c6'

export function WaterEquipment({art}: {art:'pump'|'filter'}) {
  return <g data-figure={art} stroke={ink} strokeWidth="1.45" strokeLinejoin="round">
    {art === 'pump' ? <>
      <path d="M-21 5h42v4h-42ZM-10 5V-1m20 6V-1" fill="#a3977f"/>
      <rect x="-16" y="-13" width="31" height="16" rx="4" fill="currentColor"/>
      <path d="M-10-10V0m5-10V0m5-10V0m5-10V0M14-8h8v7h-8" fill="none" stroke={cream}/>
      <circle cx="-13" cy="-5" r="5.2" fill="#b7c7ab"/>
      <path d="m-16-5 3-3 3 3-3 3Z" fill="#759288"/>
    </> : <>
      <path d="M-16-6h6m20 0h8M-4-16v-5h8v5" fill="none" strokeWidth="3"/>
      <rect x="-10" y="-16" width="20" height="25" rx="7" fill="currentColor"/>
      <rect x="-6" y="-12" width="12" height="16" rx="3" fill="#d4ded0"/>
      <path d="M-5-8h10M-5-4h10m-10 4h10" stroke="#87976f" strokeDasharray="2 2"/>
    </>}
  </g>
}

export function TankSetting({art,x,top,width,bottom,level}: {art?:SettingArtwork;x:number;top:number;width:number;bottom:number;level:number}) {
  if (art !== 'pool' && art !== 'pond' && art !== 'aquarium' && art !== 'cistern' && art !== 'canister' && art !== 'greenhouse') return null
  return <g data-scene-artwork={art} aria-hidden="true" transform={`translate(${x} ${top})`}>
    {art === 'pool' && <>
      <path d={`M-10-5H${width+10}m-4 6v${bottom-top-2}H-5v-${bottom-top-2}`} fill="none" stroke="#b2cac5" strokeWidth="4.3"/>
      <path d="M11 25V-17q0-8 7-8 6 0 6 8v40M11 15h13M11 23h13" fill="none" stroke="#76928c" strokeWidth="2.1"/>
    </>}
    {art === 'pond' && <g fill="#b5a78c" stroke="#807d68" strokeWidth="1.2">
      <path d="M-14 9l2-9 7-6 10 1 3 8-5 8Zm12 0 7-10 7-2 8 7-2 7Z"/>
      <path d={`M${width-18} 7l9-9 10-2 8 6-2 8h-24Z`} />
      <path d={`M${width-13} 2l-4-14m8 14 3-18m3 17 8-14`} fill="none" stroke="#739273" strokeWidth="2"/>
    </g>}
    {art === 'aquarium' && <>
      <path d={`M-4 0H${width+4}m-4 0v${bottom-top}H0V0`} fill="none" stroke="#647b73" strokeWidth="2.3"/>
      <path d={`M${width*.3} -8h${width*.4}l5 8H${width*.3-5}Z`} fill="#d4d7bb" stroke="#7c8e80" strokeWidth="1.2"/>
      <path d={`M0 ${bottom-top}q${width*.2} -16 ${width*.45} -1t${width*.55} -4v6Z`} fill="#c3b38b"/>
      {level > .2 && <g transform={`translate(${width*.73} ${bottom-top-12})`}>
        <path d="M0 5q10-7 7-23m-6 24q-8-5-9-16m10 14q11-4 15-12" fill="none" stroke="#6d9579" strokeWidth="2.6"/>
      </g>}
      {level > .43 && <g transform={`translate(${width*.46} ${bottom-top-31})`} fill="#dcad73" stroke="#806d53">
        <path d="M-13 0-19-6v12l6-5q11 11 20-1-10-11-20 0Z"/><circle cx="3" r="1" fill={ink}/>
      </g>}
    </>}
    {art === 'cistern' && <>
      <path d={`M0-3q${width/2} -26 ${width} 0M-6 20v${bottom-top-32}m${width+12} 0V20`} fill="none" stroke="#8c9e8d" strokeWidth="2.6"/>
      <path d={`M0 ${bottom-top+3}q${width/2} 12 ${width} 0`} fill="none" stroke="#798d7f" strokeWidth="2"/>
    </>}
    {art === 'canister' && <>
      <path d={`M${width*.42} -3v-12h${width*.16}v12m-4 0v-8h${width*.16-8}v8`} fill="none" stroke="#81968a" strokeWidth="2.5"/>
      <path d={`M10 17l${Math.max(6,width*.09)} 12-12 12 12 12-12 12 12 12-12 12`} fill="none" stroke="#9baea0" strokeWidth="2"/>
    </>}
    {art === 'greenhouse' && <path d={`M-15 0v-11m-13 18v-16m-1 7q-5-6-7-4 0 4 7 8m12-9q4-7 8-4-3 5-8 5`} fill="none" stroke="#728d68" strokeWidth="2.2"/>}
  </g>
}

export function WorkMachine({art,active}: {art:'printer'|'packingLine'|'testBench';active:boolean}) {
  return <g data-figure={art} stroke={ink} strokeWidth="1.4" strokeLinejoin="round">
    <path d="M-43-5h86v4h-86Z" fill="#ab9b7b"/>
    {art === 'printer' ? <>
      <path d="M-37-26h74v21h-74Z" fill="currentColor"/>
      <path d="M-33-36h66l4 10h-74Z" fill="#afbfb0"/>
      <path d="M-17-30h35l-5-17h-24Z" fill={cream}/>
      <path d="M-8-43h17m-18 4H9" stroke="#a6a385"/>
      <path d="M-24-20h47v7h-47Z" fill="#4c6158"/>
      {active && <path d="M-20-16h40l-4 16h-31Z" fill="#f8e9c5"/>}
      <circle cx="29" cy="-20" r="2.3" fill={active ? '#e4cb81' : '#b1c6b9'}/>
    </> : art === 'packingLine' ? <>
      <rect x="-41" y="-20" width="82" height="13" rx="6" fill="currentColor"/>
      <path d="M-36-12h72" stroke={cream} strokeDasharray="3 4" strokeWidth="2"/>
      <path d="M-23-19v-19h24v19Zm12-19v8m18 11v-12h19v12Z" fill="#c4a373"/>
      {active && <path d="M-32-26h-10m5-4 5 4-5 4" stroke="#916842" fill="none"/>}
    </> : <>
      <path d="M-36-25h36v20h-36Zm41 5h29v15H5Z" fill="currentColor"/>
      <path d="M-31-21h26v11h-26Z" fill="#c4d8c2"/>
      <path d={active ? 'M-28-15h4l2-4 4 7 3-4h7' : 'M-28-15h20'} stroke="#637f69" fill="none"/>
      <path d="M11-15h17m-17 4h12m8 4q9 4 9-5v-8H30" fill="none" stroke="#d8c4a1"/>
    </>}
  </g>
}

export function WorkProps({art,setting}: {art?:ActorArtwork;setting?:SettingArtwork}) {
  const item = art === 'bearJam' || art === 'studentJam' ? 'jam' : art === 'bear' || art === 'studentCookies' ? 'cookies' :
    art === 'cardWork' ? 'cards' : art === 'ribbonWork' ? 'ribbon' : setting
  return <g data-work-props={item} strokeLinejoin="round" strokeLinecap="round">
    {item === 'jam' ? <>
      <path d="M15-40h13v4l3 3v12H12v-12l3-3Z" fill="#ac674f" stroke={ink} strokeWidth="1.3"/>
      <path d="M14-40h15m-13 14h10" stroke={cream} strokeWidth="2"/>
    </> : item === 'cookies' ? <g fill="#d0a269" stroke="#8b6d51">
      <ellipse cx="25" cy="-24" rx="13" ry="3.8" fill="#c5bca3"/>
      <circle cx="19" cy="-28" r="5"/><circle cx="28" cy="-27" r="5"/><circle cx="25" cy="-32" r="5"/>
      <path d="M19-28h.5m8 1h.5m-3-5h.5" strokeWidth="2"/>
    </g> : item === 'ribbon' ? <>
      <circle cx="22" cy="-31" r="7" fill="#d09867" stroke={ink}/><circle cx="22" cy="-31" r="3.1" fill={cream}/>
      <path d="M22-24h11l5-3" fill="none" stroke="#b57757" strokeWidth="3"/>
      <path d="M28-25v2m4-2v2" stroke={cream}/>
    </> : item === 'garden' || item === 'greenhouse' ? <>
      <path d="M-2-28h34l-5 8H3Z" fill="#957a5e" stroke={ink}/>
      <path d="M7-27v-8m0 6q-7-7-10-4m19 6v-12m0 8q6-8 10-5m1 9v-9m0 4q6-7 10-3" fill="none" stroke="#758f63" strokeWidth="2.6"/>
    </> : item === 'study' || item === 'printing' || item === 'archive' || item === 'cards' ? <>
      <path d="M-3-29h32v7H-3ZM4-36h21v7H4Z" fill={cream} stroke="#8f8062" strokeWidth="1.25"/>
      <path d="M7-33h15M0-25h26" stroke="#a5997a" strokeWidth="1.25"/>
    </> : item === 'paint' || item === 'fence' ? <>
      <path d="M9-37l3-4 3 4v15H9Zm7 0 3-4 3 4v15h-6Zm7 0 3-4 3 4v15h-6Z" fill="#c1a67f" stroke="#968268"/>
      <path d="M8-32h22m-22 7h22" stroke="#7d8c78" strokeWidth="2"/>
    </> : item === 'laboratory' ? <>
      <path d="M1-24v-12h7v12m4 0v-17h7v17m5 0v-11h7v11" fill="#a9c5b8" stroke={ink}/>
      <path d="M0-36h9m2-5h9m3 6h9" stroke="#bc7e59" strokeWidth="2.3"/>
    </> : item === 'exhibit' ? <>
      <path d="M5-23v-19h25v19Zm4-4h17v-11H9Z" fill="#cbaa76" fillRule="evenodd" stroke="#877455" strokeWidth="1.3"/>
    </> : item === 'tiling' ? <>
      <path d="m-3-23 7-10h30l-7 10Z" fill="#bcb8a0" stroke="#838b79"/>
      <path d="M7-23l7-10m3 10 7-10M1-28h30" stroke="#ebe6cc" strokeWidth="1.4"/>
    </> : <>
      <path d="M-2-25v-6H9v6m5 0v-10h12v10" fill="#d7b87d" stroke="#897c5e"/>
      <path d="M-3-26h13m4-6h12" stroke="#edcea1"/>
    </>}
  </g>
}

export function WorkPerson({art,active,activity,contextual}: {art?:ActorArtwork;active:boolean;activity:WorkActivity;contextual:boolean}) {
  if (art === 'bear' || art === 'bearJam') return <g data-figure={art} stroke={ink} strokeWidth="1.4" strokeLinejoin="round">
    <path d="M-9 0v-19q-4-14 5-16 12-5 15 9l3 17v9Z" fill="#9b714f"/>
    <circle cx="-3" cy="-43" r="4" fill="#aa7f59"/><circle cx="9" cy="-43" r="4" fill="#aa7f59"/>
    <ellipse cx="4" cy="-37" rx="10" ry="9" fill="#ac8057"/>
    <ellipse cx="10" cy="-35" rx="6" ry="4" fill="#d0a97b"/><circle cx="14" cy="-36" r="1.7" fill={ink}/><circle cx="7" cy="-39" r="1" fill={ink}/>
    <path d="M3-27l7 5 9-4" stroke="#bc8f66" strokeWidth="4" fill="none"/>
  </g>
  if (art === 'student' || art === 'studentJam' || art === 'studentCookies' || art === 'gardener' || art === 'cardWork' || art === 'ribbonWork') {
    return <g data-figure={art} transform="translate(0 1) scale(.94)">
      <Figure glyph="worker"/>
      {art === 'gardener' && <path d="m16-26 5-10m-2 4h8l-4 5h-5" fill="#a3946d" stroke={ink} strokeWidth="1.5"/>}
      {art === 'student' && active && <path d="m15-24 6 5" stroke="#a68154" strokeWidth="1.85"/>}
    </g>
  }
  if (active) return <>
    <Figure glyph="worker"/>
    {activity === 'adding' && !contextual && <g strokeLinejoin="round">
      <path d="m17-27 6-9" stroke="#755d47" strokeWidth="2.5"/>
      <path d="m19-37 3-3 8 6-3 3Z" fill="#5b6c6a" stroke="#334643"/>
    </g>}
  </>
  return null
}
