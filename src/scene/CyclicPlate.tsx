import { RingCourse } from './RingCourse';
import { WideRingLabels } from './WideRingLabels';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { MotionArrow, RingRacer } from './RingRacer';
import { seriesColor } from './seriesColor';
import { ClockAngleControl, ClockArc, clockMeasurement, measuredHands } from './ClockAngle';
import { q } from '../domain/rational';
import { resolveQuantity } from '../domain/units';
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Lesson } from '../domain/model';
import type { Frame, Simulation } from '../domain/simulation';
import { angle, measure, racingLane, ringRadius as radius, roundPoint as point, spreadLabels, type RingDeparture } from './projection';

const clockHeight = 278;

// The infield fits two direct labels around its central circumference reading.
function RacerLabels({lesson, frame, extent, schematic, labelScale}: {schematic:boolean; lesson:Lesson; frame:Frame; extent:Simulation['extent']; labelScale:number}) {
  const participants = lesson.scene.actors;
  const labelHeight = 15 + 3*labelScale;
  if (participants.length === 0 || participants.length > 2) return null;
  const labels = participants.map((actor,i) => {
    const lane = racingLane(i, participants.length);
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

const RoundBase = memo(function RoundBase({ clock, asphalt, lanes, schematic, relative, width, height, extentText, meetingText, labelScale, sideLabels }: { meetingText?:string; asphalt:boolean; lanes:number; sideLabels:boolean; height:number; labelScale:number; clock: boolean; schematic: boolean; relative: boolean; width: number; extentText: string }) {
  const prefix = useId();
  return <g>
    {schematic || relative || asphalt ? <rect width={width} height={height} fill={relative ? 'var(--plate-paper, #e5ede4)' : 'var(--plate-paper, #f2f3e9)'}/> : clock ? <Desk width={width} prefix={prefix}/> : <Park sideLabels={sideLabels} width={width} height={height} prefix={prefix}/>}
    <g transform={`translate(${width/2} ${height/2})`}>
      {!schematic && <circle cx="3" cy="5" r={clock ? 115 : 120} fill="#687b61" opacity=".22"/>}
      {clock ? <>
        <circle r="115" fill={schematic ? 'var(--plate-track, #edf0e7)' : '#7a806e'} stroke="var(--plate-axis, #5e6d61)" strokeWidth="1.6"/>
        <circle r="111" fill={schematic ? 'var(--plate-card, #fafaf3)' : '#ccaf74'} stroke="var(--plate-lane, #e4d5a5)" strokeWidth="1.5"/>
        <circle r="106" fill="var(--plate-card, #f6efda)" stroke="var(--plate-axis, #7b8271)" strokeWidth="1.5"/><circle r="101" fill="none" stroke="var(--plate-lane, #b4b59c)"/>
        {Array.from({length:60},(_,i) => <path key={i} transform={`rotate(${i*6})`} d={i%5===0 ? 'M0-100v9' : 'M0-100v4'} stroke="var(--plate-axis, #526256)" strokeWidth={i%5===0 ? 'var(--plate-hour-tick-width, 2)' : 'var(--plate-minor-width, 1)'}/>)}
        {Array.from({length:12},(_,i) => {const p=point(i*30,80);return <text key={i} x={p.x} y={p.y+5.8*labelScale} className="mp-dial-number" textAnchor="middle">{i||12}</text>;})}
      </> : <>
        <RingCourse schematic={schematic} asphalt={asphalt} lanes={lanes}/>
        <text textAnchor="middle" y={meetingText ? -14 : -7 - 3*(labelScale-1)} className="mp-track-caption">{meetingText ? 'В одной точке' : 'Длина круга'}</text>
        <text textAnchor="middle" y={meetingText ? 7 : 17} className="mp-track-length" style={(meetingText ?? extentText).length>11?{fontSize:Math.max(8,170/(meetingText ?? extentText).length)}:undefined}>{meetingText ?? extentText}</text>
        {meetingText && <text textAnchor="middle" y="22" className="mp-track-caption">Круг · {extentText}</text>}
        {!relative && <g data-track-start="" aria-hidden="true">
          <path d="M0-73v-44" stroke="var(--plate-card, #faf6e5)" strokeWidth="5"/>
          <path d="M0-73v-44" stroke="var(--plate-label, #4d6556)" strokeWidth="3.6" strokeDasharray="3 3"/>
          <path d="M0-114v-10h15v7H0" fill="var(--plate-card, #faf6e5)" stroke="var(--plate-label, #4d6556)" strokeWidth="1"/>
          <path d="M0-124h4v3.5H0Zm4 3.5h4v3.5H4Zm4-3.5h4v3.5H8Zm4 3.5h3v3.5h-3Z" fill="var(--plate-label, #4d6556)"/>
        </g>}
        <g data-positive-axis="" fill="none" stroke="var(--plate-axis, #425a4c)" strokeWidth="1.8" strokeLinecap="round">
          <title>Положительное направление координаты — по часовой стрелке</title>
          <path d="M37-124v8m-4-4h8M46-118q12 4 23 12m-9-1 9 1-3-8"/>
        </g>
      </>}
    </g>
  </g>;
});

export function CyclicPlate({ lesson, simulation, frame, playing, schematic, relative = false, departures, unit, rateUnit, onSelectActor }: { lesson: Lesson; simulation: Simulation; frame: Frame; playing?: boolean; schematic: boolean; relative?: boolean; width: number; unit: string; rateUnit: string; departures?: RingDeparture[]; onSelectActor?: (id: string) => void }) {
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
  const opening = relative && frame.time.cmp(0) === 0;
  const fixedCount = relative ? 1 + (opening ? departures?.length ?? 0 : 0) : lesson.scene.landmarks.length;
  const actorLabels = lesson.scene.actors.length <= 2 ? lesson.scene.actors.length : 0;
  const sideLabels = !clock && size.width >= 700 && size.width / size.height >= 2.2
    && fixedCount * (markHeight+4) + actorLabels * (34*labelScale+4) <= 260;
  const cy = sideLabels ? 135 : clock ? clockHeight/2 : 117 + 11 + markHeight + 4;
  const height = cy * 2;
  const width = Math.max(264, size.width * height / size.height);
  const [measureAngle, setMeasureAngle] = useState(false);
  const pair = useMemo(() => measuredHands(lesson), [lesson]);
  const measurement = measureAngle && pair
    ? clockMeasurement(frame.actors[pair.first].position, frame.actors[pair.second].position, simulation.extent)
    : undefined;
  const marks = useMemo(() => {
    if (!relative) return lesson.scene.landmarks.map(m => {
      const value = resolveQuantity(m.at, lesson.parameters, lesson.scene.unit);
      return {id:m.id, text:m.label+' · '+measure(value)+' '+unit, angle:angle(value,simulation.extent), reference:false};
    });
    const starts = (opening ? departures ?? [] : []).map(m => {
      const value = resolveQuantity(lesson.scene.actors[m.actorIndex].initial, lesson.parameters, lesson.scene.unit).mod(simulation.extent);
      return {id:'departure-'+m.id, text:m.label+' · '+measure(value)+' '+unit, angle:angle(value,simulation.extent), reference:value.cmp(0) === 0};
    });
    return starts.some(m => m.reference) ? starts : [...starts, {id:'relative-origin',text:'0 '+unit,angle:0,reference:true}];
  }, [lesson,simulation,unit,relative,opening,departures]);
  // Long hands go beneath short hands, so both outlines survive a coincidence.
  const actors = useMemo(() => lesson.scene.actors.map((actor,i) => ({actor,i})).sort((a,b) =>
    clock ? Number(a.actor.glyph === 'hourHand') - Number(b.actor.glyph === 'hourHand') : 0),[lesson,clock]);
  const occupied = new Map<string, number>();
  if (!clock) for (const actor of frame.actors) {
    const coordinate = actor.position.mod(simulation.extent).toString();
    occupied.set(coordinate, (occupied.get(coordinate) ?? 0) + 1);
  }
  const shared = frame.time.cmp(0) > 0 && actors.length > 1 && occupied.size === 1 ? occupied.keys().next().value : undefined;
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
    <RoundBase meetingText={shared === undefined ? undefined : measure(q(shared))+' '+unit} asphalt={!clock && lesson.scene.actors.some(a => a.glyph === 'car')} lanes={actors.length} sideLabels={sideLabels} clock={clock} height={height} width={width} schematic={schematic} relative={relative} extentText={measure(simulation.extent)+' '+unit} labelScale={labelScale}/>
    <g transform={`translate(${width/2} ${height/2})`}>
      {marks.map(m => <g key={m.id} data-landmark-id={relative ? undefined : m.id} data-ring-mark={clock ? undefined : m.id} data-reference-origin={m.reference || undefined} transform={`rotate(${m.angle})`}>
        <title>{m.text}</title>
        <path d={clock ? 'M0-115v-9' : `M0 ${-radius}V-124`} stroke="var(--plate-card, #fff9e9)" strokeWidth="4.5"/>
        <path d={clock ? 'M0-115v-9' : `M0 ${-radius}V-124`} stroke="var(--plate-axis, #324947)" strokeWidth="1.8"/>
      </g>)}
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
        rateUnit={rateUnit} schematic={schematic} width={width} height={height} labelScale={labelScale}/>}
      {!clock && !sideLabels && <RacerLabels schematic={schematic} lesson={lesson} frame={frame} extent={simulation.extent} labelScale={labelScale}/>}
      {actors.map(({actor,i}) => {
        const state = frame.actors[i];
        const degrees = angle(state.position,simulation.extent);
        const direction = state.rate.cmp(0);
        const r = racingLane(i, actors.length);
        return <g key={actor.id} data-scene-actor={actor.id} transform={`rotate(${degrees})`} style={{color:schematic ? seriesColor(actor.color) : actor.color}} className={onSelectActor ? 'mp-plate-pick' : undefined} onClick={() => onSelectActor?.(actor.id)}>
          <title>{clock ? actor.name : actor.name+' · '+(direction > 0 ? 'по часовой стрелке' : direction < 0 ? 'против часовой стрелки' : 'без движения')}</title>
          {clock ? <>
            <path d={actor.glyph==='hourHand' ? 'M-2 11-5-16-2-38 0-47 2-38 5-16 2 11Z' : 'M-2 14-3-26-1-61 0-68 1-61 3-26 2 14Z'} fill="currentColor" stroke="var(--plate-paper, #f9efda)" strokeWidth="1"/>
            <path d={actor.glyph==='hourHand' ? 'M0-47V9' : 'M0-68V11'} stroke="transparent" strokeWidth={Math.max(19,44*labelScale/scale)}/>
          </> : <>
            <path d={`M0 ${-radius}V${-r}`} stroke="var(--plate-paper, #fff9e9)" strokeWidth="5"/>
            <path d={`M0 ${-radius}V${-r}`} stroke="currentColor" strokeWidth="2.5"/>
            <g data-ring-position={state.position.mod(simulation.extent).toString()} transform={`translate(0 ${-radius})`} fill="currentColor" stroke="var(--plate-paper, #fff8e5)" strokeWidth=".9">
              {i%3===0 ? <circle r="3.5"/> : i%3===1 ? <path d="m0-4.5 4.5 4.5L0 4.5-4.5 0Z"/> : <rect x="-3.5" y="-3.5" width="7" height="7"/>}
            </g>
            <g transform={`translate(0 ${-r})`}>
              <g transform={actors.length > 3 ? `scale(${Math.max(.43, 3/actors.length)})` : undefined}>
                <MotionArrow direction={direction} radius={r} schematic={schematic}/>
                {schematic ? <g transform={`rotate(${-degrees})`} fill="currentColor" stroke="var(--plate-paper)" strokeWidth="2">
                  <ActorMark index={i} radius={7}/>
                </g> : <RingRacer glyph={actor.glyph} vessel={actor.vessel} degrees={degrees} direction={direction}/>}
              </g>
              <circle r={hitRadius} fill="transparent"/>
            </g>
          </>}
        </g>;
      })}
      {[...occupied].filter(([, count]) => count > 1).map(([coordinate]) => {
        const pin = point(angle(q(coordinate), simulation.extent), radius);
        return <g key={coordinate} data-ring-meeting={coordinate} transform={`translate(${pin.x} ${pin.y})`} pointerEvents="none">
          <title>{`В одной точке · ${measure(q(coordinate))} ${unit}`}</title>
          <circle r="5.5" fill="var(--plate-card, #fffcf0)" stroke="var(--plate-axis, #253f42)" strokeWidth="2"/>
          <circle r="2" fill="var(--plate-axis, #253f42)"/>
        </g>;
      })}
      {clock && <><circle r="5.5" fill="var(--plate-label, #827958)" stroke="var(--plate-card, #f0deb0)" strokeWidth="1.5"/><circle r="2.2" fill="var(--plate-card, #f6df9f)"/></>}
    </g>
  </svg></div>
    {pair && <ClockAngleControl playing={playing} enabled={measureAngle} set={setMeasureAngle} sweep={measurement?.sweep}
      names={actors.length>2 ? lesson.scene.actors[pair.first].name+' и '+lesson.scene.actors[pair.second].name : undefined}/>}
  </>;
}
