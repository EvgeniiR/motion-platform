import type { ActorArtwork } from '../domain/sceneArtwork'

const ink = '#344947'
const glass = '#c9dedb'
const cream = '#fff1ce'
const skin = '#c68860'

function Tyres({xs, radius = 6.8, y = -7}: {xs: number[]; radius?: number; y?: number}) {
  return <g fill={ink}>{xs.map(x => <g key={x}><circle cx={x} cy={y} r={radius}/><circle cx={x} cy={y} r={radius*.45} fill="#d6d6bd"/></g>)}</g>
}

function PassengerVehicle({art}: {art:'van'|'minibus'|'bus'|'suv'|'libraryBus'}) {
  const big = art === 'bus' || art === 'libraryBus'
  const left = big ? -40 : -31
  const right = big ? 40 : 31
  const roof = big ? -35 : -32
  return <>
    <path d={art === 'suv' ? 'M-33-8v-13l8-2 7-11H9l11 13 10 3 4 6v4Z' :
      `M${left} -8V${roof+4}q0-4 5-4H${right-16}q6 0 10 8l6 11v8Z`}
      fill="currentColor" stroke={ink} strokeWidth="1.5"/>
    {big ? <>
      <path d="M-35-29h48v12h-48Zm53 0h9l9 12H18Z" fill={glass} stroke={ink} strokeWidth="1.15"/>
      <path d="M-23-29v12m12-12v12m12-12v12m17 0v9" fill="none" stroke={ink} strokeWidth="1.6"/>
      {art === 'libraryBus' && <>
        <path d="M-35-30h46v15h-46Z" fill="#f0e5c5" stroke={ink}/>
        <path d="M-28-19v-7h4v7m3 0v-9h4v9m3 0 1-7 4 1-1 6m3 0v-8h5v8m3 0 2-6 4 1-1 5M-30-19H8" fill="none" stroke="#9b674c" strokeWidth="1.55"/>
      </>}
    </> : <>
      <path d={art === 'suv' ? 'M-24-22l8-9h10v9Zm22-9H7l9 9H-2Z' : 'M4-27h13l8 12H4Z'} fill={glass} stroke={ink}/>
      {art === 'minibus' && <path d="M-26-27H0v12h-26Zm12 0v12" fill={glass} stroke={ink}/>}
      {art === 'van' && <path d="M-27-28H0v17h-27Zm16 0v17m-5-8h3" fill="none" stroke={ink} strokeWidth="1.15"/>}
      {art === 'suv' && <path d="M-24-35h26M-31-7h64" fill="none" stroke={ink} strokeWidth="2.7"/>}
    </>}
    <path d={`M${left+3} -13h5M${right-6} -13h5`} stroke={cream} strokeWidth="2.8"/>
    <Tyres xs={big ? [-25,24] : [-19,20]} radius={art === 'suv' ? 8.5 : undefined}/>
  </>
}

function Rider({art}: {art:'scooter'|'motorcycle'|'snowmobile'}) {
  return <>
    {art === 'scooter' ? <>
      <Tyres xs={[-16,17]} radius={4.8} y={-5}/>
      <path d="M-16-5H5q7 0 12-1l-5-27h5" stroke={ink} strokeWidth="2.6" fill="none"/>
      <path d="M-13-7h19" stroke="currentColor" strokeWidth="3.6"/>
      <path d="M-5-29l5 11-2 8h7m-9-19-5 10 1 9" fill="none" stroke={ink} strokeWidth="3.9"/>
      <path d="M-9-30l2-16 9-1 2 6-4 11Z" fill="currentColor" stroke={ink}/>
      <path d="m0-44 5 8 8 3" fill="none" stroke={skin} strokeWidth="3.4"/>
      <circle cx="0" cy="-51" r="5.3" fill={skin}/><path d="M-6-50q0-11 10-8l4 6H1l-3 2Z" fill="currentColor" stroke={ink}/>
    </> : <>
      {art === 'motorcycle' ? <>
        <Tyres xs={[-21,21]} radius={9.1} y={-9.5}/>
        <path d="m-23-11 13-11 13-2 9 4 9 11m-40-2h23l12-18h4" fill="none" stroke={ink} strokeWidth="2.8"/>
        <path d="M-24-16l5-6 13 1 7-5 9-1 5 6-13 6-6 4h-12Z" fill="currentColor" stroke={ink} strokeWidth="1.35"/>
        <path d="M-6-14H6m-3-3 2 5m-9 2h13" stroke="#d9d5bb" strokeWidth="2.1"/>
      </> : <>
        <path d="M-27-2q-6-1-5-7 1-5 7-5H6q7 0 7 5T7-2Z" fill={ink}/>
        <path d="M-26-8H7" stroke="#a6b2a1" strokeWidth="2.5" strokeDasharray="3 3"/>
        <path d="m8-15 11 12m-6 0h21l5-4" fill="none" stroke={ink} strokeWidth="2.7"/>
        <path d="M-27-12l4-6 16 2 9-5 8-2 8 6 8 1-4 5Z" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
        <path d="M13-23l1-8 8 11Z" fill={glass} stroke={ink}/>
        <path d="M16-17h7" stroke={cream} strokeWidth="2.1"/>
      </>}
      <path d="m-7-23 10 4-4 8h6" fill="none" stroke={ink} strokeWidth="4.2"/>
      <path d="M-11-24q3-10 11-15l7 4 1 4-11 9Z" fill="currentColor" stroke={ink} strokeWidth="1.2"/>
      <path d="m4-34 4 7 7-1" fill="none" stroke={ink} strokeWidth="3.3"/>
      <path d="M1-43q4-7 9-4 5 2 3 8l-5 2-5-2Z" fill="currentColor" stroke={ink} strokeWidth="1.1"/>
      <path d="M7-43h7l-2 3H8Z" fill={glass} stroke={ink} strokeWidth=".8"/>
    </>}
  </>
}

function FootTraveller({art}: {art:'walker'|'hiker'|'iceSkater'|'rollerSkater'}) {
  const skating = art === 'iceSkater' || art === 'rollerSkater'
  return <>
    <path d={skating ? 'm-4-22-6 11-13 4m23-16 11 8 4 10' : 'm-3-23-6 12-7 8m16-20 7 12 8 8'}
      fill="none" stroke={ink} strokeWidth="4.8"/>
    <path d={skating ? 'M-25-7h8m31 2h9' : 'M-17-2h6m24 0h6'} stroke={ink} strokeWidth="3.1"/>
    {art === 'iceSkater' && <path d="M-24-6v3h9m28-1v3h11" fill="none" stroke="#a4b8ba" strokeWidth="2"/>}
    {art === 'rollerSkater' && <g fill="#bc835f" stroke={ink}>{[-24,-20,-16,15,19,23].map(x => <circle key={x} cx={x} cy={x<0 ? -4 : -2} r="1.4"/>)}</g>}
    <path d={skating ? 'M-8-22l5-13 8-5 6 6L0-21Z' : 'M-6-22l2-16 6-2 5 4-4 14Z'} fill="currentColor" stroke={ink} strokeWidth="1.2"/>
    {art === 'hiker' && <path d="M-12-35q0-7 7-6l1 14-7 1Z" fill="#ac8053" stroke={ink} strokeWidth="1.2"/>}
    <path d={skating ? 'm-3-31-7 8-5-2m21-9 6 7 7-4' : 'm-3-34-5 9-7 4m19-13 3 8 7-2'} fill="none" stroke={skin} strokeWidth="3.4"/>
    <circle cx="6" cy="-44" r="5.3" fill={skin}/><path d="M0-44q0-7 7-7 4 1 6 6H8l-3 1Z" fill={skating ? 'currentColor' : ink}/>
    {art === 'hiker' && <path d="M15-29l3 27" stroke="#866747" strokeWidth="1.8"/>}
  </>
}

function Watercraft({art}: {art:'kayak'|'rowboat'|'yacht'|'cargoShip'|'passengerShip'}) {
  if (art === 'cargoShip') return <>
    <path d="M-39-11h66l12-6-3 10-10 7h-59l-5-5Z" fill="currentColor" stroke={ink} strokeWidth="1.55"/>
    <path d="M-35-6h62l8-5" stroke={cream} strokeWidth="1.8" fill="none"/>
    <path d="M-33-12v-15h13l5 15Zm1-15v-7h7v7" fill="#eee3c7" stroke={ink} strokeWidth="1.15"/>
    <path d="M-30-23h6m-6 5h8" stroke="#6b999a" strokeWidth="2.4"/>
    <path d="M-13-12v-6H2v6m3 0v-6h16v6M-11-18v-5h11v5m7 0v-5h11v5" fill="#bc855a" stroke={ink} strokeWidth="1.15"/>
    <path d="M24-12v-15h7l-2 4h-5" fill="#e0a66e" stroke={ink} strokeWidth="1.1"/>
  </>
  if (art === 'passengerShip') return <>
    <path d="M-39-11h58l20-9-4 11-12 9h-56l-5-5Z" fill="currentColor" stroke={ink} strokeWidth="1.6"/>
    <path d="M-34-6h57l11-7" stroke={cream} strokeWidth="1.8" fill="none"/>
    <path d="M-30-12v-9h45l7 9Zm7-9v-8H7l7 8Zm5-8 1-7h6l2 7" fill="#f1e4c6" stroke={ink} strokeWidth="1.1"/>
    <path d="M-27-17h4m4 0h4m4 0h4m4 0h4m4 0h4m4 0h3M-20-25h4m4 0h4m4 0h4m4 0h4" stroke="#638992" strokeWidth="2.5"/>
  </>
  if (art === 'yacht') return <>
    <path d="M-32-9h53l13-8-5 12-5 4h-48q-5-1-8-8Z" fill="currentColor" stroke={ink} strokeWidth="1.45"/>
    <path d="M-27-6h47l9-5M-6-12v-39" fill="none" stroke={ink} strokeWidth="1.6"/>
    <path d="M-8-48v32h-21Zm4 6 25 26H-4Z" fill={cream} stroke="#8a866a" strokeWidth="1.15"/>
    <path d="M-9-18h-17l4-6h13m6-1h15l6 7H-3Z" fill="currentColor" opacity=".62"/>
    <path d="M-6-49h11l-4 4h-7" fill="#c68b60" stroke={ink} strokeWidth=".8"/>
  </>
  return <>
    <path d={art === 'kayak' ? 'M-33-6h47l18-4q-3 8-22 9h-29q-9 0-14-5Z' : 'M-29-11l11 3h35l14-4Q26 0 13 0h-29q-9-2-13-11Z'} fill="currentColor" stroke={ink} strokeWidth="1.4"/>
    <path d="M-24-5h41l7-2" stroke={cream} strokeWidth="1.5" fill="none"/>
    <circle cx={art === 'kayak' ? 1 : -1} cy="-22" r="4" fill={skin}/>
    <path d="M-4-23q0-6 7-5l4 4-4 1Z" fill="currentColor" stroke={ink}/>
    <path d="M-6-9l3-9 6-1 5 9Z" fill="currentColor" stroke={ink}/>
    <path d={art === 'kayak' ? 'M-12-27 15-4' : 'M-5-16 17-1'} stroke="#885f41" strokeWidth="1.8"/>
    <path d={art === 'kayak' ? 'm-17-31 8 3-1 3-7-2Zm28 24 9 5-1 3-9-3Z' : 'm13-5 8 3 2 3-5 1-6-4Z'} fill="#daba83" stroke="#775b46"/>
  </>
}

export function TravellerArtwork({art}: {art: ActorArtwork}) {
  switch (art) {
    case 'van': case 'minibus': case 'bus': case 'suv': case 'libraryBus': return <PassengerVehicle art={art}/>
    case 'scooter': case 'motorcycle': case 'snowmobile': return <Rider art={art}/>
    case 'walker': case 'hiker': case 'iceSkater': case 'rollerSkater': return <FootTraveller art={art}/>
    case 'kayak': case 'rowboat': case 'yacht': case 'cargoShip': case 'passengerShip': return <Watercraft art={art}/>
    case 'pontoon': return <>
      <rect x="-37" y="-10" width="73" height="9" rx="4" fill="currentColor" stroke={ink} strokeWidth="1.75"/>
      <path d="M-35-10h69m-62 0v-10h47v10m-33-10v10m15-10v10m14-10v10" stroke={ink} strokeWidth="1.55" fill="none"/>
      <path d="M18-10v-15h9l5 6v9Z" fill="#d7d9bc" stroke={ink}/>
      <path d="M22-22h4l2 4h-6Z" fill={glass}/>
    </>
    case 'driftFloat': case 'driftBuoy': case 'driftBeacon': case 'taggedFloat': return <>
      <ellipse cy="-6" rx={art === 'driftBuoy' ? 9 : 13} ry="6.3" fill="currentColor" stroke={ink} strokeWidth="1.45"/>
      <path d="M-9-6H9" stroke={cream} strokeWidth="2"/>
      {art === 'driftBuoy' && <path d="M-4-11v-9h8v9" fill="#b9845d" stroke={ink} strokeWidth="1.5"/>}
      {art === 'driftBeacon' && <><path d="M-3-11v-14h6v14" fill={cream} stroke={ink}/><circle cy="-25" r="4" fill="#e5b663" stroke={ink}/><path d="M-10-25h3m14 0h3M0-35v3" stroke={cream} strokeWidth="1.8"/></>}
      {art === 'taggedFloat' && <><path d="M0-12v-15" stroke={ink} strokeWidth="1.85"/><path d="M-4-22q4-5 8 0m-11-3q7-7 14 0" fill="none" stroke="#728e7a" strokeWidth="1.35"/></>}
    </>
    case 'raceCar': return <>
      <path d="M-35-9v-8l13 1 8-7h22l10 9 13 2 4 3v3h-70Z" fill="currentColor" stroke={ink} strokeWidth="1.5"/>
      <path d="M-15-16l5-5H6l6 5Z" fill={glass} stroke={ink}/>
      <path d="M-35-20h12m-7 0v6M-11-12h25" stroke={cream} strokeWidth="2.2"/>
      <Tyres xs={[-21,21]}/>
    </>
    case 'snowGroomer': return <>
      <path d="M-32-3q-5-2-5-7 0-6 7-6h44q7 0 7 6t-6 7Z" fill={ink}/>
      <path d="M-31-10h44" stroke="#a6b2a1" strokeWidth="3.4" strokeDasharray="3 3"/>
      <path d="M-31-16v-8l12-2 7-11h23l8 13v8Z" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
      <path d="m-10-33-5 9h25l-3-9Z" fill={glass} stroke={ink}/>
      <path d="m16-13 16 3 1-11 5 2v13L24-7M-35-6h-10v4h11" fill="#ad8b60" stroke={ink} strokeWidth="1.5"/>
      <path d="M-7-39h7" stroke={cream} strokeWidth="2.3"/>
    </>
    case 'inspectionCart': return <>
      <path d="M-26-10h50v5h-50Zm6-1v-15H3l11 15" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
      <path d="M-18-23H0l8 10h-26Z" fill={glass} stroke={ink}/>
      <path d="M13-16h10v5H13m-44 9h63" stroke={ink} fill="none" strokeWidth="1.7"/>
      <Tyres xs={[-17,15]} radius={4.9} y={-5}/>
    </>
    case 'airplane': return <>
      <path d="M-36-11l4-1-4-13h6l12 12h42q10 0 14 6-5 7-16 7h-51q-4-1-7-11Z" fill={cream} stroke={ink} strokeWidth="1.5"/>
      <path d="M-33-9h67l-5 4h-60Z" fill="currentColor"/>
      <path d="M-11-7 4-25h9L7-7Z" fill="currentColor" stroke={ink} strokeWidth="1.1"/>
      <path d="M21-12h6l4 4h-10Z" fill={glass} stroke={ink}/>
      <path d="M35-14v14" stroke={ink} strokeWidth="1" opacity=".55"/>
    </>
    case 'snail': return <>
      <path d="M-25-3q1-4 9-5l14-5 12 2 6-4 4-7q5-2 7 3l-1 11-7 6h-40Z" fill="currentColor" stroke={ink} strokeWidth="1.5"/>
      <path d="m19-21-2-6m7 6 4-6" stroke={ink} strokeWidth="1.45"/>
      <circle cx="17" cy="-27" r="1.35" fill={ink}/><circle cx="28" cy="-27" r="1.35" fill={ink}/>
      <circle cx="-6" cy="-14" r="12.5" fill="#be865e" stroke={ink} strokeWidth="1.45"/>
      <path d="M3-12q0-10-9-10-8 1-8 8t7 7q5 0 5-5 0-3-4-3" stroke="#f3d6a5" strokeWidth="1.9" fill="none"/>
    </>
    case 'grasshopper': return <>
      <path d="M-26-11q12-13 31-10l8-4 8 3 3 7-7 4H-6Z" fill="currentColor" stroke={ink} strokeWidth="1.45"/>
      <path d="m-23-12 25-6 6 2m9-7 5-6 7-3m-9 12 8-4 5-1M8-12l3 6H6m11-6 3 8h7" fill="none" stroke={ink} strokeWidth="1.6"/>
      <path d="M-5-12l-10-10-5 2 11 11-10 6h-8" fill="none" stroke={ink} strokeWidth="2.7"/>
      <circle cx="18" cy="-20" r="2.1" fill={cream} stroke={ink}/>
    </>
    default: return null
  }
}
