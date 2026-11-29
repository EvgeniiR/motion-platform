import { memo } from 'react';
import type { ActorArtwork } from '../domain/sceneArtwork';
import { TravellerArtwork } from './TravellerArtwork';
import type { Glyph, LandmarkAppearance, VesselStyle } from '../domain/model';

const ink = '#344947';
const skin = '#c68860';
const cream = '#fff1ce';

function Wheel({ x }: { x: number }) {
  return <g transform={`translate(${x} -11)`} fill="none">
    <circle r="10" fill="#ebe9d8" fillOpacity=".22" stroke={ink} strokeWidth="2.6" />
    <circle r="8.4" stroke="#d9ddc9" strokeWidth="1.1" />
    <path d="M-8 0H8M0-8V8m-5.7-13.7L5.7 5.7m-11.4 0L5.7-5.7" stroke="#7b8a7e" strokeWidth=".85" />
  </g>;
}

function Cyclist({ touring }: { touring: boolean }) {
  return <>
    <Wheel x={-17} /><Wheel x={17} />
    <path d="m-17-11 11-16 8 16h-19m19 0 10-18-18 3m18-3 5 18" fill="none" stroke="currentColor" strokeWidth="2.6" />
    <path d="m-6-27-1-4m-4 0h8m15 2-2-4h4l1 2" fill="none" stroke={ink} strokeWidth="2.2" />
    <circle cx="2" cy="-11" r="2.8" fill={ink} />
    {touring ? <>
      <path d="m-8-31 11 1 2 14 4 1" fill="none" stroke="#68766a" strokeWidth="4.1"/>
      <path d="m-8-30 7 7-6 10 5 1" fill="none" stroke={skin} strokeWidth="4.5"/>
      <path d="m-8-30 7 7" fill="none" stroke={ink} strokeWidth="6"/>
      <path d="m-7-13 5 1 2-1" fill="none" stroke={ink} strokeWidth="3"/>
      <path d="m-11-31 1-12 6-9 7 3-3 10-4 10Z" fill="currentColor" stroke={ink} strokeWidth="1"/>
      <path d="m-8-46 4-5 2 2-4 11-6-1Z" fill="#4c6259" stroke={ink} strokeWidth="1"/>
      <path d="m-1-46 5 8 10 5" fill="none" stroke={skin} strokeWidth="3.5"/>
      <path d="M-3-55q-1-6 5-7 5 0 6 5l-1 4-3 2-4-1Z" fill={skin}/>
      <path d="M-4-55q0-7 7-8 5 0 7 6l-5 1-4-1-3 2Z" fill="currentColor" stroke={ink} strokeWidth="1"/>
      <path d="m-1-60 4-1" stroke={cream} strokeWidth="1.2"/>
    </> : <>
    <path d="m-7-34 11 5 2 13 3 1" fill="none" stroke="#5f7169" strokeWidth="4.1" />
    <path d="m-7-34 3 10-5 8 4 1" fill="none" stroke={skin} strokeWidth="4.7" />
    <path d="m-7-34 3 10" fill="none" stroke={ink} strokeWidth="6.4" />
    <path d="m-9-16 4 1 2-1" fill="none" stroke={ink} strokeWidth="3.1" />
    <path d="m-11-34 5-10 9-5 6 7-12 10Z" fill="currentColor" stroke={ink} strokeWidth="1" />
    <path d="m-7-39 10-8 3 2-11 8Z" fill={cream} opacity=".85" />
    <path d="m5-43 3 8 7 2" fill="none" stroke={skin} strokeWidth="3.5" />
    <path d="m8-51 1 5-3 2-3-4Z" fill={skin} />
    <path d="M2-52q-1-6 5-7 6 0 7 5l-1 4-2 2-4-1-3-1Z" fill={skin} />
    <path d="M1-53q0-8 8-8 5 0 8 6l-6 1-4-1-3 2Z" fill="currentColor" stroke={ink} strokeWidth="1" />
    <path d="m5-58 4-1m-3 6 4 4 2-3" fill="none" stroke={ink} strokeWidth="1" />
    </>}
  </>;
}

function Car() {
  return <>
    <path d="m-30-8 1-10 9-2 8-10h15q6 1 14 12l11 3q3 1 3 9h-59Z" fill="currentColor" stroke={ink} strokeWidth="1.3" />
    <path d="m-17-19 7-9h8v9Zm19-9h2q6 1 12 10l-14-1Z" fill="#cddee0" stroke={ink} />
    <path d="m-26-15 6-1m38 1h9" stroke={cream} strokeWidth="2.5" />
    <path d="M-29-6h58m-30-10v7" stroke={ink} strokeWidth="1.7" />
    {[-18,18].map(x => <g key={x}><circle cx={x} cy="-7" r="6.7" fill={ink}/><circle cx={x} cy="-7" r="3" fill="#d6d6bd"/></g>)}
  </>;
}

export function TrainBody({ width, artwork }: { width: number; artwork?: ActorArtwork }) {
  // The art and its end faces occupy exactly the projected length, at every zoom.
  const freight = artwork === 'freightTrain' || artwork === 'containerTrain';
  const minimumCars = width >= 28 && (freight || artwork === 'mailTrain') ? 2 : 1;
  const cars = Math.max(minimumCars, Math.min(32, Math.ceil(width / 68)));
  const gap = cars === 1 ? 0 : Math.min(2, width / cars * .08);
  const car = (width - gap * (cars - 1)) / cars;
  return <g data-figure={artwork ?? 'train'}>
    {Array.from({ length: cars }, (_, i) => <svg key={i} x={i*(car+gap)} y="-24" width={car} height="24" viewBox="0 0 58 24" preserveAspectRatio="none">
      {freight && i !== cars-1 ? <>
        <path d="M1 18h56v3H1Z" fill={ink}/>
        {artwork === 'containerTrain' ? <>
          <path d="M2 4h27v14H2Z" fill="currentColor" stroke={ink}/>
          <path d="M29 4h26v14H29Z" fill="#b37a5d" stroke={ink}/>
          <path d="M7 7v8m5-8v8m5-8v8m5-8v8m12-8v8m5-8v8m5-8v8m5-8v8" stroke={cream} strokeWidth=".85"/>
        </> : <>
          <path d="M2 6h54l-4 12H6Z" fill="currentColor" stroke={ink}/>
          <path d="M4 6h50m-42 1 2 9m9-9 1 9m10-9-1 9m10-9-2 9" fill="none" stroke={cream} strokeWidth="1.05"/>
        </>}
      </> : <>
      <path d={artwork === 'expressTrain' && i === cars-1 ? 'M1 19V4q0-2 4-2h35q6 0 9 4l8 10v3Z' : i === cars-1 ? 'M1 17V5q0-3 4-3h41q4 0 6 5l5 7v5H1Z' : 'M1 19V5q0-3 4-3h48q4 0 4 3v14Z'} fill="currentColor" stroke={ink} strokeWidth="1.4" />
      <path d="M3 15h51" stroke={cream} strokeWidth="2"/>
      {artwork === 'mailTrain' && i !== cars-1 ? <path d="M15 6h28v9H15Zm0 0 14 5 14-5" fill={cream} stroke={ink} strokeWidth="1.25"/> : <path d="M5 5h6v6H5Zm9 0h7v6h-7Zm10 0h7v6h-7Zm10 0h7v6h-7Zm10 0h3l4 6h-7Z" fill="#d0e1de" stroke="#48616a" strokeWidth=".7"/>}
      </>}
      <path d="M7 19h43" stroke={ink} strokeWidth="3" />
      <g fill={ink}><circle cx="9" cy="20" r="3"/><circle cx="17" cy="20" r="3"/><circle cx="41" cy="20" r="3"/><circle cx="49" cy="20" r="3"/></g>
    </svg>)}
  </g>;
}

function FreightBarge() {
  return <>
    <path d="M-39-10h68l10-4-5 11-9 3h-57l-6-4Z" fill="currentColor" stroke={ink} strokeWidth="1.6"/>
    <path d="M-36-7h60l10-3" stroke={cream} strokeWidth="1.8" fill="none"/>
    <path d="M-34-11v-10h12l4 10Z" fill="#f2e4c7" stroke={ink} strokeWidth="1.4"/>
    <path d="M-35-21h14m-10 3h4v4h-4Zm6 0h2l2 4h-4Z" fill="#83a5ac" stroke={ink} strokeWidth="1"/>
    <path d="m-15-11 3-8H4l3 8Zm23 0 2-8h14l4 8Z" fill="#bb8057" stroke={ink} strokeWidth="1.2"/>
    <path d="M-10-17H2m10 0h11" stroke="#e4b786" strokeWidth="1.8"/>
  </>;
}

function Ship() {
  return <>
    <path d="M-37-13h52l23-7-5 12q-3 6-14 8h-45l-8-5Z" fill="currentColor" stroke={ink} strokeWidth="1.5"/>
    <path d="M-32-8H17l17-5" fill="none" stroke={cream} strokeWidth="2"/>
    <path d="M-28-14v-8h42l4 8Zm7-9v-7H4l8 7Z" fill="#f4e8cc" stroke={ink} strokeWidth="1.25"/>
    <path d="M-18-30v-8h7l2 8Z" fill="#b5694e" stroke={ink} strokeWidth="1.3"/>
    <path d="M-18-37h6" stroke={ink} strokeWidth="2.6"/>
    <path d="M-18-26h4m4 0h4m4 0h5m-27 8h4m4 0h4m4 0h4m4 0h4m4 0h4" stroke="#587b83" strokeWidth="2.7"/>
    <path d="M25-17v-12l6 2-6 2" fill="#c88358" stroke={ink} strokeWidth="1"/>
  </>;
}

function Boat({ raft, wake, vessel }: { raft: boolean; wake: boolean; vessel?: VesselStyle }) {
  if (raft) return <>
    <path d="M-24-7 13-11l12 6-35 6Z" fill="#ab855d" stroke="#615642" strokeWidth="1.5" />
    <path d="m-23-6 36-4m-32 7 36-5m-30 8 36-5" stroke="#e2bf84" strokeWidth="1.8" />
    <path d="m-15-8 12 7m11-9 12 6" stroke={ink} strokeWidth="2"/>
    <path d="M0-6v-20l12 5-12 3" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
  </>;
  return <>
    {vessel === 'barge' ? <FreightBarge/> : vessel === 'ship' ? <Ship/> : <>
      <path d="M-27-10h47l10-4q-4 13-14 14h-33q-5-2-10-10Z" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
      <path d="m-24-8 42-1 9-3" stroke={cream} strokeWidth="2.7" fill="none"/>
      <path d="m-12-12 4-14h16l8 14Z" fill="#f2e4c7" stroke={ink} strokeWidth="1.5"/>
      <path d="m-7-23-2 8h7v-8Zm8 0v8h10l-5-8Z" fill="#8faeb4"/>
      <path d="M-11-26H9m-12 0v-5m20 20v-5h7" fill="none" stroke={ink} strokeWidth="1.5"/>
    </>}
    {wake && <path transform={vessel ? 'translate(-11)' : undefined} d="M-29 1q-8 3-17 1m7 4q-9 1-14-1" fill="none" stroke="#f3f4de" strokeWidth="1.7"/>}
  </>;
}

function Runner({ worker }: { worker: boolean }) {
  return <>
    <path d={worker ? 'm-3-23-3 11 1 10m6-20 2 11 4 9' : 'm-3-23-5 11-11-3m19-9 10 10-5 12'} fill="none" stroke={ink} strokeWidth="5" />
    <path d={worker ? 'm-7-1 6-1m6 1h6' : 'm-20-15 3 5m19 9 5 1'} stroke="#735d4e" strokeWidth="3"/>
    <path d="m-6-22 2-14 7-3 4 4-5 14Z" fill="currentColor" stroke={ink} strokeWidth="1.2"/>
    <path d={worker ? 'm5-34 4 9 8-2' : 'm5-34 8 7 5-6m-20-1-7 7-7-3'} fill="none" stroke={skin} strokeWidth="3.5"/>
    <circle cx="4" cy="-43" r="5" fill={skin}/><path d="M-1-43q-1-10 10-5l1 4-6-2-2 3Z" fill={worker ? '#d7a24f' : ink}/>
  </>;
}

export const Figure = memo(function Figure({ glyph, vessel, artwork, touring = false, wake = false }: { glyph: Glyph; vessel?: VesselStyle; artwork?: ActorArtwork; touring?: boolean; wake?: boolean }) {
  if (artwork && glyph !== 'train' && artwork !== 'bicycleRacer' && artwork !== 'barge' && artwork !== 'car') {
    return <g data-figure={artwork} strokeLinecap="round" strokeLinejoin="round">
      <TravellerArtwork art={artwork}/>
      {wake && artwork !== 'airplane' && <path d="M-35 1q-6 3-15 1m7 4q-8 1-12-1" fill="none" stroke="#f3f4de" strokeWidth="1.7"/>}
    </g>;
  }
  let body;
  switch (artwork === 'bicycleRacer' ? 'cyclist' : artwork === 'car' ? 'car' : glyph) {
    case 'cyclist': body = <Cyclist touring={!artwork && touring}/>; break;
    case 'car': body = <Car/>; break;
    case 'train': body = <g transform="translate(-30)"><TrainBody width={60} artwork={artwork}/></g>; break;
    case 'boat': case 'raft': body = <Boat raft={glyph === 'raft'} wake={wake} vessel={artwork === 'barge' ? 'barge' : vessel}/>; break;
    case 'worker': case 'runner': body = <Runner worker={glyph === 'worker'}/>; break;
    default: body = <path d="m0-23 9 12-9 11-9-11Z" fill="currentColor" stroke={ink}/>;
  }
  return <g data-figure={glyph === 'train' ? undefined : artwork ?? vessel ?? glyph} strokeLinecap="round" strokeLinejoin="round">{body}</g>;
});

export function LandmarkFigure({ appearance, x, bank, direction, width }: {
  appearance: LandmarkAppearance; x: number; bank: number; direction: number; width: number;
}) {
  const reach = {pier: 42, station: 63, sign: 13}[appearance];
  const room = direction > 0 ? width-x : x;
  const scale = Math.min(1, (room-2)/reach);
  return <g data-landmark-appearance={appearance} transform={`translate(${x} ${bank}) scale(${direction*scale} ${scale})`}
    aria-hidden="true" pointerEvents="none" strokeLinejoin="round" strokeLinecap="round">
    {appearance === 'pier' ? <>
      <path d="M-4 5 24 5 40-2H12Z" fill="#a3b2a1" opacity=".5"/>
      <path d="M0 0v8m15-9v7m18-10v6" stroke="#6c6352" strokeWidth="3.2"/>
      <path d="m-5-3 23-7h17l6 3-23 8H-5Z" fill="#c9a476" stroke="#73634c" strokeWidth="1.25"/>
      <path d="M-4-1h22l21-7M5-5l12 4m-2-7 12 4" fill="none" stroke="#876d50" strokeWidth="1.3"/>
      <path d="M0 0v-12m33 4v-8" stroke="#675746" strokeWidth="3"/>
      <path d="M-2-12h4m29-4h4" stroke="#ebd7a6" strokeWidth="2"/>
      <path d="M1-10q15 6 31-4" fill="none" stroke="#7d7157" strokeWidth="1.35"/>
    </> : appearance === 'station' ? <>
      <path d="M0-1h18v3H0Z" fill="#b0ab92" stroke="#807f6b"/>
      <g transform="translate(15)">
        <path d="M-9-1v-18h30v18Z" fill="#e0c49b" stroke="#8b795e" strokeWidth="1.15"/>
        <path d="m-13-19 7-9h21l11 9Z" fill="#a87155" stroke="#705e50" strokeWidth="1.3"/>
        <path d="M-12-18h37" stroke="#665e50" strokeWidth="2"/>
        <path d="M-3-1v-12h6v12m6-13h7v7H9Z" fill="#738f87" stroke="#f0dbb4" strokeWidth="1.1"/>
        <path d="M37-12v11m-12-10 9-1" stroke="#677767" strokeWidth="1.9"/>
        <path d="m21-13 17-2 8 4H21Z" fill="#748674" stroke="#606f5e"/>
        <path d="M-13-1h60v3h-60Z" fill="#b0ab92" stroke="#807f6b" strokeWidth="1"/>
      </g>
      <path d="M0 1v-11" stroke="#635d4b" strokeWidth="3"/>
      <path d="M-2-10h4" stroke="#e3c998" strokeWidth="2"/>
    </> : <>
      <path d="M0 1v-25" stroke="#686f5c" strokeWidth="3"/>
      <path d="M-8-25H6l6 5-6 5H-8Z" fill="#e6cb87" stroke="#696850" strokeWidth="1.5"/>
      <path d="M-4-20h10" stroke="#8d774d" strokeWidth="1.4"/>
    </>}
  </g>;
}
