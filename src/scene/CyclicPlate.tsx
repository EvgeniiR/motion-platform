import { quantityReading } from '../timeline/readings'
import { tr } from '../i18n/messages'
import { RingCourse } from './RingCourse';
import { LandmarkArt } from './RouteArtwork';
import type { SettingArtwork } from '../domain/sceneArtwork';
import { RingMeetingMark } from './RingMeetingMark';
import { CompactRingLabels, WideRingLabels } from './WideRingLabels';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { MotionArrow, RingRacer } from './RingRacer';
import { seriesColor } from './seriesColor';
import { ClockAngleControl, ClockArc, clockMeasurement, measuredHands } from './ClockAngle';
import { q } from '../domain/rational';
import type { StatedReadings } from './statedReadings';
import { resolveQuantity } from '../domain/units';
import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Lesson } from '../domain/model';
import type { Frame, Simulation } from '../domain/simulation';
import { angle, measure, ringPlacements, ringRadius as radius, roundPoint as point, spreadLabels, type RingDeparture } from './projection';

const clockHeight = 278;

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

const RoundBase = memo(function RoundBase({ clock, artwork, asphalt, lanes, schematic, relative, width, height, extentText, meetingText, atStart, labelScale, sideLabels }: { meetingText?:string; atStart:boolean; artwork?:SettingArtwork; asphalt:boolean; lanes:number; sideLabels:boolean; height:number; labelScale:number; clock: boolean; schematic: boolean; relative: boolean; width: number; extentText: string }) {
  const prefix = useId();
  return <g>
    {schematic || relative || asphalt || artwork === 'ice' || artwork === 'velodrome' ? <rect width={width} height={height} fill={relative ? 'var(--plate-paper, #e5ede4)' : 'var(--plate-paper, #f2f3e9)'}/> : clock ? <Desk width={width} prefix={prefix}/> : <Park sideLabels={sideLabels} width={width} height={height} prefix={prefix}/>}
    <g transform={`translate(${width/2} ${height/2})`}>
      {!schematic && <circle cx="3" cy="5" r={clock ? 115 : 120} fill="#687b61" opacity=".22"/>}
      {clock ? <>
        <circle r="115" fill={schematic ? 'var(--plate-track, #edf0e7)' : '#7a806e'} stroke="var(--plate-axis, #5e6d61)" strokeWidth="1.6"/>
        <circle r="111" fill={schematic ? 'var(--plate-card, #fafaf3)' : '#ccaf74'} stroke="var(--plate-lane, #e4d5a5)" strokeWidth="1.5"/>
        <circle r="106" fill="var(--plate-card, #f6efda)" stroke="var(--plate-axis, #7b8271)" strokeWidth="1.5"/><circle r="101" fill="none" stroke="var(--plate-lane, #b4b59c)"/>
        {Array.from({length:60},(_,i) => <path key={i} transform={`rotate(${i*6})`} d={i%5===0 ? 'M0-100v9' : 'M0-100v4'} stroke="var(--plate-axis, #526256)" strokeWidth={i%5===0 ? 'var(--plate-hour-tick-width, 2)' : 'var(--plate-minor-width, 1)'}/>)}
        {Array.from({length:12},(_,i) => {const p=point(i*30,80);return <text key={i} x={p.x} y={p.y+5.8*labelScale} className="mp-dial-number" textAnchor="middle">{i||12}</text>;})}
      </> : <>
        <RingCourse artwork={artwork} schematic={schematic} asphalt={asphalt} lanes={lanes}/>
        <text textAnchor="middle" y={meetingText ? -14 : -7 - 3*(labelScale-1)} className="mp-track-caption">{meetingText ? (atStart ? tr('Общий старт', 'Shared start') : tr('В одной точке', 'At the same point')) : tr('Длина круга', 'Lap length')}</text>
        <text textAnchor="middle" y={meetingText ? 7 : 17} className="mp-track-length" style={(meetingText ?? extentText).length>11?{fontSize:Math.max(8,170/(meetingText ?? extentText).length)}:undefined}>{meetingText ?? extentText}</text>
        {meetingText && <text textAnchor="middle" y="22" className="mp-track-caption">{tr('Круг ·', 'Lap ·')} {extentText}</text>}
        {!relative && <g data-track-start="" aria-hidden="true">
          <path d="M0-74v-4m0-34v-4" stroke="var(--plate-card, #faf6e5)" strokeWidth="5"/>
          <path d="M0-74v-4m0-34v-4" stroke="var(--plate-axis, #4d6556)" strokeWidth="2.6"/>
        </g>}
        <g data-positive-axis="" transform="translate(0 43)" fill="none" stroke="var(--plate-axis, #425a4c)" strokeWidth="1.8" strokeLinecap="round">
          <title>{tr('Координата растёт по часовой стрелке', 'Position increases clockwise')}</title>
          <path d="M22-4a40 40 0 0 1-44 0m3 7-3-7 8-.6M31-8v8m-4-4h8"/>
        </g>
      </>}
    </g>
  </g>;
});

export function CyclicPlate({ lesson, simulation, frame, givens, playing, schematic, relative = false, departures, unit, rateUnit, onSelectActor }: { givens?: StatedReadings; lesson: Lesson; simulation: Simulation; frame: Frame; playing?: boolean; schematic: boolean; relative?: boolean; width: number; unit: string; rateUnit: string; departures?: RingDeparture[]; onSelectActor?: (id: string) => void }) {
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
  const measurement = !givens && measureAngle && pair
    ? clockMeasurement(frame.actors[pair.first].position, frame.actors[pair.second].position, simulation.extent)
    : undefined;
  const marks = useMemo(() => {
    if (!relative) return lesson.scene.landmarks.map(m => {
      const value = resolveQuantity(m.at, lesson.parameters, lesson.scene.unit);
      return {id:m.id, text:m.label+' · '+(givens?.mark(m.id)?.text ?? quantityReading(value, unit, measure)), angle:angle(value,simulation.extent), reference:false, artwork:m.artwork};
    });
    const starts = (opening ? departures ?? [] : []).map(m => {
      const value = resolveQuantity(lesson.scene.actors[m.actorIndex].initial, lesson.parameters, lesson.scene.unit).mod(simulation.extent);
      return {id:'departure-'+m.id, text:m.label+' · '+(givens?.mark(m.id)?.text ?? quantityReading(value, unit, measure)), angle:angle(value,simulation.extent), reference:value.cmp(0) === 0};
    });
    return starts.some(m => m.reference) ? starts : [...starts, {id:'relative-origin',text:quantityReading(q(0), unit),angle:0,reference:true}];
  }, [lesson,simulation,unit,relative,opening,departures,givens]);
  // Long hands go beneath short hands, so both outlines survive a coincidence.
  const actors = useMemo(() => lesson.scene.actors.map((actor,i) => ({actor,i})).sort((a,b) =>
    clock ? Number(a.actor.glyph === 'hourHand') - Number(b.actor.glyph === 'hourHand') : 0),[lesson,clock]);
  const placements = clock ? [] : ringPlacements(frame.actors,simulation.extent);
  const occupied = new Map<string, number[]>();
  placements.forEach(({position}, i) => {
    const members = occupied.get(position);
    if (members) members.push(i);
    else occupied.set(position, [i]);
  });
  const shared = actors.length > 1 && occupied.size === 1 ? occupied.keys().next().value : undefined;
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
  return <>{!clock && !sideLabels && <CompactRingLabels lesson={lesson} frame={frame} givens={givens} rateUnit={rateUnit} schematic={schematic}/>}
    <div className="mp-round-viewport" ref={viewport}><svg role="img" className="mp-scene-plate" data-testid="scene-plate" aria-label={lesson.title} viewBox={`0 ${-extraTop} ${width} ${height+extraTop+extraBottom}`}>
    {(extraTop>0 || extraBottom>0) && <rect x="0" y={-extraTop} width={width} height={height+extraTop+extraBottom} fill="var(--plate-paper, #e5ede4)"/>}
    <RoundBase atStart={frame.time.cmp(0) === 0} meetingText={givens || shared === undefined ? undefined : quantityReading(q(shared), unit, measure)} artwork={lesson.scene.artwork} asphalt={!clock && (lesson.scene.artwork === 'motorCircuit' || lesson.scene.actors.some(a => a.glyph === 'car'))} lanes={actors.length} sideLabels={sideLabels} clock={clock} height={height} width={width} schematic={schematic} relative={relative} extentText={givens?.extent ?? quantityReading(simulation.extent, unit, measure)} labelScale={labelScale}/>
    <g transform={`translate(${width/2} ${height/2})`}>
      {marks.map(m => <g key={m.id} data-landmark-id={relative ? undefined : m.id} data-ring-mark={clock ? undefined : m.id} data-reference-origin={m.reference || undefined} transform={`rotate(${m.angle})`}>
        <title>{m.text}</title>
        {!schematic && 'artwork' in m && m.artwork === 'fuelStation' && <g aria-hidden="true" data-landmark-artwork={m.artwork} transform={`translate(0 -78) rotate(${-m.angle}) scale(.72)`}><LandmarkArt art={m.artwork}/></g>}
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
      {sideLabels && <WideRingLabels lesson={lesson} frame={frame} givens={givens} placements={placements.map(p =>
        schematic && occupied.get(p.position)!.length > 1 ? {...p, tip:point(p.degrees, radius)} : p)} marks={marks}
        rateUnit={rateUnit} schematic={schematic} width={width} height={height} labelScale={labelScale}/>}
      {actors.map(({actor,i}) => {
        const state = frame.actors[i];
        const placement = placements[i];
        const degrees = placement?.degrees ?? angle(state.position,simulation.extent);
        const direction = state.rate.cmp(0);
        const jointSymbol = schematic && placement && occupied.get(placement.position)!.length > 1;
        return <g key={actor.id} data-scene-actor={actor.id} transform={`rotate(${degrees})`} style={{color:schematic ? seriesColor(actor.color) : actor.color}} className={onSelectActor ? 'mp-plate-pick' : undefined} onClick={() => onSelectActor?.(actor.id)}>
          <title>{clock ? actor.name : actor.name+' · '+(direction > 0 ? tr('по часовой стрелке', 'clockwise') : direction < 0 ? tr('против часовой стрелки', 'counterclockwise') : tr('без движения', 'stationary'))}</title>
          {clock ? <>
            <path d={actor.glyph==='hourHand' ? 'M-2 11-5-16-2-38 0-47 2-38 5-16 2 11Z' : 'M-2 14-3-26-1-61 0-68 1-61 3-26 2 14Z'} fill="currentColor" stroke="var(--plate-paper, #f9efda)" strokeWidth="1"/>
            <path d={actor.glyph==='hourHand' ? 'M0-47V9' : 'M0-68V11'} stroke="transparent" strokeWidth={Math.max(19,44*labelScale/scale)}/>
          </> : placement && <>
            {!jointSymbol && <>
              <path d={`M0 ${-radius}V${-placement.visualRadius}`} stroke="var(--plate-paper, #fff9e9)" strokeWidth="5"/>
              <path d={`M0 ${-radius}V${-placement.visualRadius}`} stroke="currentColor" strokeWidth="2.5"/>
            </>}
            <g data-ring-position={placement.position} transform={`translate(0 ${-radius})`} fill="currentColor" stroke="var(--plate-paper, #fff8e5)" strokeWidth=".9">
              {occupied.get(placement.position)!.length === 1 && <ActorMark index={i} radius={3.5}/>}
            </g>
            <g data-ring-glyph={actor.id} transform={`translate(0 ${-placement.visualRadius})`}>
              <MotionArrow direction={direction} radius={placement.visualRadius} schematic={schematic}
                fromCenter={jointSymbol ? placement.visualRadius-radius : undefined}/>
              {!jointSymbol && <g data-ring-body="" transform={`scale(${placement.glyphScale})`}>{schematic ?
                <g transform={`rotate(${-degrees})`} fill="currentColor" stroke="var(--plate-paper)" strokeWidth="2">
                  <ActorMark index={i} radius={7}/>
                </g> : <RingRacer glyph={actor.glyph} vessel={actor.vessel} artwork={actor.artwork} degrees={degrees} direction={direction}/>}</g>}
              <circle r={hitRadius} fill="transparent"/>
            </g>
          </>}
        </g>;
      })}
      {[...occupied].filter(([, group]) => group.length > 1).map(([coordinate, members]) => {
        const pin = point(angle(q(coordinate), simulation.extent), radius);
        return <g key={coordinate} data-ring-meeting={coordinate} transform={`translate(${pin.x} ${pin.y})`} pointerEvents="none">
          <title>{givens ? tr('В одной точке', 'At the same point') : tr('В одной точке · {{0}}', 'At the same point · {{0}}', quantityReading(q(coordinate), unit, measure))}</title>
          {schematic ? <RingMeetingMark members={members} participants={lesson.scene.actors} onSelectActor={onSelectActor}/> : <>
            <circle r="4" fill="var(--plate-card, #fffcf0)" stroke="var(--plate-axis, #253f42)" strokeWidth="1.6"/>
            <circle r="1.5" fill="var(--plate-axis, #253f42)"/>
          </>}
        </g>;
      })}
      {clock && <><circle r="5.5" fill="var(--plate-label, #827958)" stroke="var(--plate-card, #f0deb0)" strokeWidth="1.5"/><circle r="2.2" fill="var(--plate-card, #f6df9f)"/></>}
    </g>
  </svg></div>
    {pair && !givens && <ClockAngleControl playing={playing} enabled={measureAngle} set={setMeasureAngle} sweep={measurement?.sweep}
      names={actors.length>2 ? tr('{{0}} и {{1}}', '{{0}} and {{1}}', lesson.scene.actors[pair.first].name, lesson.scene.actors[pair.second].name) : undefined}/>}
  </>;
}
