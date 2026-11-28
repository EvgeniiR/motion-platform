import { WideRingLabels } from './WideRingLabels';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { seriesColor } from './seriesColor';
import { ClockAngleControl, ClockArc, clockMeasurement, measuredHands } from './ClockAngle';
import { resolveQuantity } from '../domain/units';
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Glyph, type Lesson } from '../domain/model';
import type { Frame, Simulation } from '../domain/simulation';
import { angle, measure, roundPoint as point, spreadLabels } from './projection';

const clockHeight = 278;
const radius = 94;

function RacingFigure({ glyph }: { glyph: Glyph }) {
  if (glyph === 'car') return <g strokeLinecap="round" strokeLinejoin="round">
    <path d="M-8-5.5h14q4 0 5 3v5q-1 3-5 3H-8q-3-1-3-4v-3q0-3 3-4Z" fill="currentColor" stroke="#fbf6db" strokeWidth="1.4"/>
    <path d="m1-4 4 1v6l-4 1Zm-6 1 2-1v8l-2-1Z" fill="#c9ddd7" stroke="#3e5d58" strokeWidth=".9"/>
    <path d="M8-3h1m-1 6h1" stroke="#fff2c2" strokeWidth="1.6"/>
    <path d="M-8-3v1m0 4v1" stroke="#d89b71" strokeWidth="1.4"/>
  </g>;
  if (glyph === 'cyclist') return <g strokeLinecap="round">
    <path d="M-10 0h20" stroke="#344a40" strokeWidth="2.5"/>
    <path d="m-4-4 4 3 7-3m-11 8 4-3 7 3" fill="none" stroke="#9b7960" strokeWidth="2"/>
    <ellipse rx="5.1" ry="3.8" fill="currentColor" stroke="#f4edd3"/><circle cx="4" r="2.5" fill="currentColor" stroke="#edf1d5"/>
  </g>;
  return <>
    <path d="m-7-3 3 1 4-4 4 3 4-1m-16 7 5-3 3 4 5-1" fill="none" stroke="#394c42" strokeWidth="2.4" strokeLinecap="round"/>
    <ellipse rx="4.8" ry="5.5" fill="currentColor" stroke="#f7ebcf" strokeWidth="1.25"/><circle cx="2.6" r="2.5" fill="#d8aa7f"/>
  </>;
}

// The infield fits two direct labels around its central circumference reading.
function RacerLabels({lesson, frame, extent, schematic, labelScale}: {schematic:boolean; lesson:Lesson; frame:Frame; extent:Simulation['extent']; labelScale:number}) {
  const participants = lesson.scene.actors;
  const labelHeight = 15 + 3*labelScale;
  if (participants.length === 0 || participants.length > 2) return null;
  const labels = participants.map((actor,i) => {
    const lane = participants.length === 1 ? radius : [82,107][i];
    const pin = point(angle(frame.actors[i].position,extent),lane);
    const width = Math.min(126, Math.max(34, actor.name.length * (5.8 + 1.3*labelScale) + 15));
    return {actor, pin, width, north: pin.y <= 0};
  });
  const together = labels.length === 2 && labels[0].north === labels[1].north;
  const callouts = labels.map((label,i) => {
    const {pin,north} = label;
    const x = 0;
    const shelf = together ? [31 + 8*(labelScale-1), 53 + 9*(labelScale-1)][i] : 43;
    const width = label.width;
    const y = (north ? -1 : 1) * shelf;
    const side = together ? (i===0 ? -1 : 1) : (pin.x<0 ? -1 : 1);
    const edge = x+side*width/2;
    return {...label,x,y,width, leader:`M${pin.x} ${pin.y}L${edge+side*4} ${y}H${edge}`};
  });
  return <g className="mp-racer-labels" aria-hidden="true" pointerEvents="none">
    {callouts.map(({actor,leader}) => <path key={actor.id} d={leader} stroke={schematic ? seriesColor(actor.color) : actor.color} fill="none" strokeWidth="var(--plate-guide-width, 1.4)"/>)}
    {callouts.map(({actor,width,x,y}) => <g key={actor.id} data-local-label={actor.id} transform={`translate(${x} ${y})`}>
      <rect x={-width/2} y={-labelHeight/2} width={width} height={labelHeight} rx="3" fill="var(--plate-card, #fbf8e9)" stroke={schematic ? seriesColor(actor.color) : actor.color}/>
      <foreignObject x={-width/2+2} y={-labelHeight/2} width={width-4} height={labelHeight}>
        <span className="mp-racer-name">{actor.name}</span>
      </foreignObject>
    </g>)}
  </g>;
}

function Park({ width, height, prefix, sideLabels }: { sideLabels:boolean; width: number; height: number; prefix: string }) {
  // Props sit on the same bounded field as the track. Omit them when the
  // available margin cannot hold a complete group outside the racing lanes.
  const field = Math.min(595, width - 16);
  const side = Math.min(234, (field/2 + 118)/2);
  return <g aria-hidden="true" data-park="">
    <defs>
      <g id={prefix+'grove'}>
        <ellipse cx="3" cy="5" rx="12" ry="9" fill="#758f76" opacity=".22"/>
        <path d="M-11 1q-3-8 4-11 5-6 12-1 8 0 8 9 3 8-6 11-9 4-14-3Z" fill="#829c7f"/>
        <path d="M-10-1q-1-7 5-8 6-5 11 1 1 6-6 9-6 4-10-2Z" fill="#99af8d"/>
      </g>
      <g id={prefix+'terrace'} strokeLinejoin="round">
        <rect x="-22" y="-6" width="45" height="15" rx="2.5" fill="#8c997f" opacity=".3"/>
        <rect x="-23" y="-9" width="45" height="15" rx="2" fill="#dacbac" stroke="#9c977e"/>
        <path d="M-19-5h37m-37 4h37m-37 4h37" stroke="#a39576" strokeWidth="1.3"/>
      </g>
    </defs>
    <rect width={width} height={height} fill="#edefe6"/>
    <g transform={`translate(${width/2} ${height/2})`}>
      <rect x={-field/2} y="-131" width={field} height="262" rx="29" fill="#cbd6be" stroke="#bac8b2"/>
      {!sideLabels && field >= 360 && [-1,1].map(sign => <g key={sign} transform={`translate(${sign*side} 0)`}>
        <use href={'#'+prefix+'grove'} transform={`translate(${sign*3} ${sign*76})`}/>
        <use href={'#'+prefix+'grove'} transform={`translate(${-sign*10} ${sign*90}) scale(.7)`}/>
        <use href={'#'+prefix+'terrace'} transform={`translate(0 ${-sign*38}) rotate(${sign*76})`}/>
        <use href={'#'+prefix+'terrace'} transform={`translate(${sign*2} ${sign*12}) rotate(${sign*98})`}/>
      </g>)}
    </g>
  </g>;
}

function Desk({ width, prefix }: { width: number; prefix: string }) {
  return <g aria-hidden="true">
    <defs>
      <pattern id={prefix+'wood'} patternUnits="userSpaceOnUse" width="167" height="45" patternTransform="rotate(-8)">
        <rect width="167" height="45" fill="#dad1b6"/><path d="M0 4q35 4 77 1t90-2m-167 24q57 2 81-3t86-1m-167 9q53 1 76-2" fill="none" stroke="#c3b69b" strokeWidth=".8"/><path d="M0 43h167" stroke="#bbae94"/>
      </pattern>
      <pattern id={prefix+'grid'} patternUnits="userSpaceOnUse" width="9" height="9"><path d="M9 0H0v9" fill="none" stroke="#b6c9bb" strokeWidth=".7"/></pattern>
    </defs>
    <rect width={width} height={clockHeight} fill={`url(#${prefix}wood)`}/>
    <g transform={`translate(${width*.02-100} 61) rotate(-14)`}><rect x="3" y="5" width="158" height="200" rx="2" fill="#9c947e" opacity=".35"/><rect width="158" height="200" fill="#f3ecd6"/><rect x="7" y="7" width="145" height="188" fill={`url(#${prefix}grid)`}/><g transform="translate(90 70)" stroke="#9aab98" strokeWidth="1.3" fill="none"><circle r="32"/><path d="M-40 0h80M0-40v80m-30-64 58 49m-28-24 29-14"/><path d="M16 0a16 16 0 0 0 -3-7"/></g></g>
    <g transform={`translate(${width-55} 235) rotate(-48)`}><rect x="-28" y="-4" width="150" height="8" rx="2" fill="#c5a565" stroke="#85785f"/><path d="m-28-4-14 4 14 4Z" fill="#dec294"/><path d="m-37-1-5 1 5 1Z" fill="#4c5a52"/><path d="M-26-1h147" stroke="#e2c283" strokeWidth="2"/></g>
  </g>;
}

const RoundBase = memo(function RoundBase({ clock, schematic, relative, width, height, extentText, labelScale, sideLabels }: { sideLabels:boolean; height:number; labelScale:number; clock: boolean; schematic: boolean; relative: boolean; width: number; extentText: string }) {
  const prefix = useId();
  return <g>
    {schematic || relative ? <rect width={width} height={height} fill={relative ? 'var(--plate-paper, #e5ede4)' : 'var(--plate-paper, #f2f3e9)'}/> : clock ? <Desk width={width} prefix={prefix}/> : <Park sideLabels={sideLabels} width={width} height={height} prefix={prefix}/>}
    <g transform={`translate(${width/2} ${height/2})`}>
      {!schematic && <circle cx="3" cy="5" r={clock ? 115 : 120} fill="#687b61" opacity=".22"/>}
      {clock ? <>
        <circle r="115" fill={schematic ? 'var(--plate-track, #edf0e7)' : '#7a806e'} stroke="var(--plate-axis, #5e6d61)" strokeWidth="1.6"/>
        <circle r="111" fill={schematic ? 'var(--plate-card, #fafaf3)' : '#ccaf74'} stroke="var(--plate-lane, #e4d5a5)" strokeWidth="1.5"/>
        <circle r="106" fill="var(--plate-card, #f6efda)" stroke="var(--plate-axis, #7b8271)" strokeWidth="1.5"/><circle r="101" fill="none" stroke="var(--plate-lane, #b4b59c)"/>
        {Array.from({length:60},(_,i) => <path key={i} transform={`rotate(${i*6})`} d={i%5===0 ? 'M0-100v9' : 'M0-100v4'} stroke="var(--plate-axis, #526256)" strokeWidth={i%5===0 ? 'var(--plate-hour-tick-width, 2)' : 'var(--plate-minor-width, 1)'}/>)}
        {Array.from({length:12},(_,i) => {const p=point(i*30,80);return <text key={i} x={p.x} y={p.y+5.8*labelScale} className="mp-dial-number" textAnchor="middle">{i||12}</text>;})}
      </> : <>
        <circle r="117" fill={schematic ? 'var(--plate-track, #e0e8da)' : '#bc8b6e'} stroke={schematic ? 'var(--plate-axis, #869687)' : '#ae8266'} strokeWidth="2"/>
        <circle r="76" fill={schematic ? 'var(--plate-card, #f5f5ea)' : '#b6c99c'}/>
        {schematic ? <>
          <circle r="78" fill="none" stroke="var(--plate-lane)" strokeWidth="1.5"/>
          <circle className="mp-ring-course" r={radius} fill="none" stroke="var(--plate-axis)" strokeWidth="2.5"/>
        </> : [78,86,94,102,110,116].map(r => <circle key={r} r={r} fill="none" stroke="#f5e6ca" strokeWidth={r===94 ? 1.9 : .85}/>)}
        {!schematic && <circle r="70" fill="none" stroke="#a4b989"/>}
        <text textAnchor="middle" y={-7 - 3*(labelScale-1)} className="mp-track-caption">Длина круга</text>
        <text textAnchor="middle" y="17" className="mp-track-length" style={extentText.length>11?{fontSize:Math.max(8,170/extentText.length)}:undefined}>{extentText}</text>
        {!relative && <g data-track-start="" aria-hidden="true"><path d="M0-80v-30" stroke="var(--plate-card, #faf6e5)" strokeWidth="5"/><path d="M0-80v-30" stroke="var(--plate-label, #4d6556)" strokeWidth="3.6" strokeDasharray="3 3"/></g>}
        {relative && !sideLabels && <g className="mp-plate-mark" data-reference-origin="true">
          <path d="M0-117v-6" stroke="var(--plate-axis, #526f60)" strokeWidth="var(--plate-guide-width, 1.5)"/>
          <text textAnchor="middle" y="-125">0</text>
        </g>}
        <path d="M42-111q11 4 20 10m-8-1 8 1-3-7" fill="none" stroke="var(--plate-axis, #576e5e)" strokeWidth="1.8"/>
      </>}
    </g>
  </g>;
});

export function CyclicPlate({ lesson, simulation, frame, playing, schematic, relative = false, unit, onSelectActor }: { lesson: Lesson; simulation: Simulation; frame: Frame; playing?: boolean; schematic: boolean; relative?: boolean; width: number; unit: string; onSelectActor?: (id: string) => void }) {
  const clock = lesson.scene.environment === 'clock';
  const labelScale = useDisplayLabelScale();
  const markHeight = 18*labelScale;
  const markRow = 20*labelScale;
  const viewport = useRef<HTMLDivElement>(null);
  const [size,setSize] = useState({width:560,height:400});
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const measureBox = () => {
      const next = {width:node.clientWidth, height:node.clientHeight};
      if (next.width && next.height) setSize(old => next.width===old.width && next.height===old.height ? old : next);
    };
    measureBox();
    const observer = new ResizeObserver(measureBox);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // The screen sets the usable rectangle. The same scale applies to both axes.
  const fixedCount = relative ? 1 : lesson.scene.landmarks.length;
  const actorLabels = lesson.scene.actors.length <= 2 ? lesson.scene.actors.length : 0;
  const sideLabels = !clock && size.width >= 700 && size.width / size.height >= 2.2
    && (fixedCount+actorLabels) * (markHeight+4) <= 260;
  const cy = sideLabels ? 135 : clock ? clockHeight/2 : 117 + 11 + markHeight + 4;
  const height = cy * 2;
  const width = Math.max(264, size.width * height / size.height);
  const [measureAngle, setMeasureAngle] = useState(false);
  const pair = useMemo(() => measuredHands(lesson), [lesson]);
  const measurement = measureAngle && pair
    ? clockMeasurement(frame.actors[pair.first].position, frame.actors[pair.second].position, simulation.extent)
    : undefined;
  const marks = useMemo(() => relative ? [] : lesson.scene.landmarks.map(m => {
    const value = resolveQuantity(m.at, lesson.parameters, lesson.scene.unit);
    return { id:m.id, text:m.label+' · '+measure(value)+' '+unit, angle:angle(value,simulation.extent) };
  }), [lesson,simulation,unit,relative]);
  // Long hands go beneath short hands, so both outlines survive a coincidence.
  const actors = useMemo(() => lesson.scene.actors.map((actor,i) => ({actor,i})).sort((a,b) =>
    clock ? Number(a.actor.glyph === 'hourHand') - Number(b.actor.glyph === 'hourHand') : 0),[lesson,clock]);
  const cx = width/2;
  // Independently pack the north and south label banks. Opposite marks share
  // an x coordinate but never need to take a row away from one another.
  const markLabels = useMemo(() => {
    if (sideLabels) return [];
    const labels = marks.map(m => {
      const tip = point(m.angle,124);
      const maxLength = Math.min(width < 450 ? 16 : 26, Math.floor((width-16)/(7.1*labelScale)));
      const name = m.text.length > maxLength ? m.text.slice(0,maxLength-1)+'…' : m.text;
      return { ...m, tip, name, x: cx+tip.x, width: (name.length*7.1+10)*labelScale };
    });
    return [true,false].flatMap(north => spreadLabels(labels.filter(m => (m.tip.y<=0)===north),width));
  },[marks,cx,width,labelScale,sideLabels]);
  const northRows = Math.max(0,...markLabels.filter(m=>m.tip.y<=0).map(m=>m.row));
  const southRows = Math.max(0,...markLabels.filter(m=>m.tip.y>0).map(m=>m.row));
  const extraTop=northRows*markRow;
  const extraBottom=southRows*markRow;
  const scale = Math.min(size.width / width, size.height / (height+extraTop+extraBottom));
  const hitRadius = Math.max(14,22*labelScale / scale);
  return <><div className="mp-round-viewport" ref={viewport}><svg role="img" className="mp-scene-plate" data-testid="scene-plate" aria-label={lesson.title} viewBox={`0 ${-extraTop} ${width} ${height+extraTop+extraBottom}`}>
    {(extraTop>0 || extraBottom>0) && <rect x="0" y={-extraTop} width={width} height={height+extraTop+extraBottom} fill="var(--plate-paper, #e5ede4)"/>}
    <RoundBase sideLabels={sideLabels} clock={clock} height={height} width={width} schematic={schematic} relative={relative} extentText={measure(simulation.extent)+' '+unit} labelScale={labelScale}/>
    <g transform={`translate(${width/2} ${height/2})`}>
      {sideLabels && relative && <path d="M0 -117v-7" stroke="var(--plate-axis, #526f60)" strokeWidth="1.5"/>}
      {marks.map(m => <g key={m.id} data-landmark-id={m.id}><title>{m.text}</title><path transform={`rotate(${m.angle})`} d="M0-115v-9" stroke="var(--plate-axis, #4f665c)" strokeWidth="2.2"/></g>)}
      {markLabels.map(m => {
        const upper = m.tip.y <= 0;
        const y = upper ? -cy+4-m.row*markRow : cy-markHeight-4+m.row*markRow;
        return <g key={m.id} className="mp-plate-mark">
          <path d={`M${m.tip.x} ${m.tip.y}L${m.x-cx} ${y+(upper?markHeight-1:0)}`} stroke="var(--plate-axis, #607362)" strokeWidth="var(--plate-guide-width, 1.1)" fill="none"/>
          <rect x={m.left-cx} y={y} width={m.width} height={markHeight} rx="3" fill="var(--plate-card, #f7f4e5)" stroke="var(--plate-axis, #8e9e87)"/>
          <text textAnchor="middle" x={m.left-cx+m.width/2} y={y+13*labelScale}>{m.name}</text>
        </g>;
      })}
      {measurement && <ClockArc {...measurement}/>}
      {sideLabels && <WideRingLabels lesson={lesson} frame={frame} extent={simulation.extent} marks={marks}
        relative={relative} schematic={schematic} width={width} height={height} labelScale={labelScale}/>}
      {!clock && !sideLabels && <RacerLabels schematic={schematic} lesson={lesson} frame={frame} extent={simulation.extent} labelScale={labelScale}/>}
      {actors.map(({actor,i}) => {
        const state = frame.actors[i];
        const degrees = angle(state.position,simulation.extent);
        const r = actors.length <= 1 ? radius : 82 + (i/(actors.length-1))*25;
        return <g key={actor.id} data-scene-actor={actor.id} transform={`rotate(${degrees})`} style={{color:schematic ? seriesColor(actor.color) : actor.color}} className={onSelectActor ? 'mp-plate-pick' : undefined} onClick={() => onSelectActor?.(actor.id)}>
          <title>{actor.name}</title>
          {clock ? <>
            <path d={actor.glyph==='hourHand' ? 'M-2 11-5-16-2-38 0-47 2-38 5-16 2 11Z' : 'M-2 14-3-26-1-61 0-68 1-61 3-26 2 14Z'} fill="currentColor" stroke="var(--plate-paper, #f9efda)" strokeWidth="1"/>
            <path d={actor.glyph==='hourHand' ? 'M0-47V9' : 'M0-68V11'} stroke="transparent" strokeWidth={Math.max(19,44*labelScale/scale)}/>
          </> : <>
            <path d={`M0 ${-radius}V${-r}`} stroke="currentColor" strokeWidth="2"/>
            <g transform={`translate(0 ${-radius})`} fill="currentColor" stroke="var(--plate-paper, #fff8e5)" strokeWidth=".9">
              {i%3===0 ? <circle r="3.5"/> : i%3===1 ? <path d="m0-4.5 4.5 4.5L0 4.5-4.5 0Z"/> : <rect x="-3.5" y="-3.5" width="7" height="7"/>}
            </g>
            <g transform={`translate(0 ${-r}) scale(${state.rate.cmp(0)<0?-1:1} 1)`}>
              {schematic ? <g transform={`rotate(${state.rate.cmp(0)<0 ? degrees : -degrees})`} fill="currentColor" stroke="var(--plate-paper)" strokeWidth="2"><ActorMark index={i} radius={7}/></g> : <g transform={actors.length > 3 ? `scale(${Math.max(.43, 3/actors.length)})` : undefined}><RacingFigure glyph={actor.glyph}/></g>}
              <circle r={hitRadius} fill="transparent"/>
            </g>
          </>}
        </g>;
      })}
      {clock && <><circle r="5.5" fill="var(--plate-label, #827958)" stroke="var(--plate-card, #f0deb0)" strokeWidth="1.5"/><circle r="2.2" fill="var(--plate-card, #f6df9f)"/></>}
    </g>
  </svg></div>
    {pair && <ClockAngleControl playing={playing} enabled={measureAngle} set={setMeasureAngle} sweep={measurement?.sweep}
      names={actors.length>2 ? lesson.scene.actors[pair.first].name+' и '+lesson.scene.actors[pair.second].name : undefined}/>}
  </>;
}
