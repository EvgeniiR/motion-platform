import { memo } from 'react';
import type { Glyph } from '../domain/model';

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

export function TrainBody({ width }: { width: number }) {
  // The art and its end faces occupy exactly the projected length, at every zoom.
  const cars = Math.max(1, Math.min(32, Math.ceil(width / 68)));
  const gap = cars === 1 ? 0 : Math.min(2, width / cars * .08);
  const car = (width - gap * (cars - 1)) / cars;
  return <g>
    {Array.from({ length: cars }, (_, i) => <svg key={i} x={i*(car+gap)} y="-24" width={car} height="24" viewBox="0 0 58 24" preserveAspectRatio="none">
      <path d={i === cars-1 ? 'M1 17V5q0-3 4-3h41q4 0 6 5l5 7v5H1Z' : 'M1 19V5q0-3 4-3h48q4 0 4 3v14Z'} fill="currentColor" stroke={ink} strokeWidth="1.4" />
      <path d="M3 15h51" stroke={cream} strokeWidth="2"/>
      <path d="M5 5h6v6H5Zm9 0h7v6h-7Zm10 0h7v6h-7Zm10 0h7v6h-7Zm10 0h3l4 6h-7Z" fill="#d0e1de" stroke="#48616a" strokeWidth=".7"/>
      <path d="M7 19h43" stroke={ink} strokeWidth="3" />
      <g fill={ink}><circle cx="9" cy="20" r="3"/><circle cx="17" cy="20" r="3"/><circle cx="41" cy="20" r="3"/><circle cx="49" cy="20" r="3"/></g>
    </svg>)}
  </g>;
}

function Boat({ raft, wake }: { raft: boolean; wake: boolean }) {
  if (raft) return <>
    <path d="M-24-7 13-11l12 6-35 6Z" fill="#ab855d" stroke="#615642" strokeWidth="1.5" />
    <path d="m-23-6 36-4m-32 7 36-5m-30 8 36-5" stroke="#e2bf84" strokeWidth="1.8" />
    <path d="m-15-8 12 7m11-9 12 6" stroke={ink} strokeWidth="2"/>
    <path d="M0-6v-20l12 5-12 3" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
  </>;
  return <>
    <path d="M-27-10h47l10-4q-4 13-14 14h-33q-5-2-10-10Z" fill="currentColor" stroke={ink} strokeWidth="1.4"/>
    <path d="m-24-8 42-1 9-3" stroke={cream} strokeWidth="2.7" fill="none"/>
    <path d="m-12-12 4-14h16l8 14Z" fill="#f2e4c7" stroke={ink} strokeWidth="1.5"/>
    <path d="m-7-23-2 8h7v-8Zm8 0v8h10l-5-8Z" fill="#8faeb4"/>
    <path d="M-11-26H9m-12 0v-5m20 20v-5h7" fill="none" stroke={ink} strokeWidth="1.5"/>
    {wake && <path d="M-29 1q-8 3-17 1m7 4q-9 1-14-1" fill="none" stroke="#f3f4de" strokeWidth="1.7"/>}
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

export const Figure = memo(function Figure({ glyph, touring = false, wake = false }: { glyph: Glyph; touring?: boolean; wake?: boolean }) {
  let body;
  switch (glyph) {
    case 'cyclist': body = <Cyclist touring={touring}/>; break;
    case 'car': body = <Car/>; break;
    case 'train': body = <g transform="translate(-30)"><TrainBody width={60}/></g>; break;
    case 'boat': case 'raft': body = <Boat raft={glyph === 'raft'} wake={wake}/>; break;
    case 'worker': case 'runner': body = <Runner worker={glyph === 'worker'}/>; break;
    default: body = <path d="m0-23 9 12-9 11-9-11Z" fill="currentColor" stroke={ink}/>;
  }
  return <g strokeLinecap="round" strokeLinejoin="round">{body}</g>;
});
