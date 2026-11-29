import { tr } from '../i18n/messages'
import { chartScale } from '../timeline/chart';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { seriesColor } from './seriesColor';
import type { ProofMoment } from '../solver/evidence';
import { isMeasuredTrain } from '../domain/train';
import { resolveQuantity } from '../domain/units';
import { quantityReading } from '../timeline/readings';
import { memo, useId, useMemo } from 'react';
import { vesselStyle, type Actor, type Environment, type Lesson } from '../domain/model';
import type { Rational } from '../domain/rational';
import { waterMotion } from './waterMotion';
import type { Frame, Simulation } from '../domain/simulation';
import { LandmarkHandle, type LandmarkControls } from './LandmarkHandle';
import { landmarkSource } from './landmarkEditing';
import { Figure, LandmarkFigure, TrainBody } from './Figures';
import { LandmarkArt, RailStructure, RouteSetting, TreePlate } from './RouteArtwork';
import { trainRearReadings, TrainRearReading } from './TrainRearReading';
import { actorArtworkAt, actorStageAt } from './actorArtworkAt';
import { participantCaption } from './participantCaption';
import type { ActorArtwork, LandmarkArtwork, SettingArtwork } from '../domain/sceneArtwork';
import { coordinate, faceLandmarks, fitLandmarkCaption, measure, routeBounds, scaleTicks, spreadLabels, travellerLabelLeft } from './projection';
import foothills from './art/foothills.svg';

import type { StatedReadings } from './statedReadings';

export type LinearPlateProps = { relative?: boolean; playing?: boolean; givens?: StatedReadings; lesson: Lesson; simulation: Simulation; frame: Frame; schematic: boolean; width: number; unit: string; proofMoment?: ProofMoment; onSelectActor?: (id: string) => void };
type GroundProps = { artwork?: SettingArtwork; environment: Environment; width: number; horizon: number; floor: number; schematic: boolean; lanes: number[]; bridge?: readonly [number,number] };

const Ground = memo(function Ground({ artwork, environment, width, horizon, floor, schematic, lanes, bridge }: GroundProps) {
  const id = useId();
  if (schematic) return <g aria-hidden="true">
    <rect width={width} height={floor} fill="var(--plate-paper, #f3f4eb)"/>
    {lanes.map(y => <path key={y} d={`M0 ${y}h${width}`} stroke="var(--plate-lane, #ced6c7)" strokeWidth="1.8" strokeDasharray="7 6"/>)}
    {bridge && <path className="mp-bridge-span" d={`M${bridge[0]} ${floor-7}v5H${bridge[1]}v-5`}
      fill="none" stroke="var(--plate-axis)" strokeWidth="2.5"/>}
  </g>;
  const water = environment === 'river' || environment === 'lake';
  return <g aria-hidden="true">
    <defs>
      <linearGradient id={id+'ground'} x2="0" y2="1"><stop stopColor={water ? '#96bbb3' : '#b3b09e'}/><stop offset=".12" stopColor={water ? '#a5c9c0' : '#ceccba'}/><stop offset="1" stopColor={water ? '#78a7a2' : '#e1dcca'}/></linearGradient>
      <pattern id={id+'sleepers'} width="18" height="13" patternUnits="userSpaceOnUse"><path d="m4-2-5 17m18-17-5 17" stroke="#857f69" strokeWidth="3.2"/></pattern>
      <g id={id+'reeds'} strokeLinecap="round"><path d="m0 0-4-12m6 13 1-18m0 15 6-12m-8 13-7-7" fill="none" stroke="#7b8b62" strokeWidth="1.5"/><path d="m-4-12-1-3m8-2 1-3" stroke="#857454" strokeWidth="2.6"/></g>
      <pattern id={id+'ripples'} width="139" height="25" patternUnits="userSpaceOnUse"><g fill="none" strokeLinecap="round"><path d="M3 6q13 1 23-1m43 10 20-1m27 8h13" stroke="#def0d9" strokeWidth="1.3"/><path d="m25 20 12-1m71-12h15" stroke="#759b93"/></g></pattern>
    </defs>
    <image href={foothills} width={width} height={horizon} preserveAspectRatio="xMidYMax slice"/>
    <rect y={horizon-1} width={width} height={floor-horizon+1} fill={`url(#${id}ground)`}/>
    {water ? <>
      <path d={`M0 ${horizon} q${width*.2} -3 ${width*.36} 1 t${width*.34} -1 t${width*.3} 1`} fill="none" stroke="#dee0b5" strokeWidth="4"/>
      <rect y={horizon+5} width={width} height={floor-horizon-5} fill={`url(#${id}ripples)`} opacity=".75"/>
      {environment === 'lake' ? <>
        <path d={`M0 ${horizon-12}q${width*.08} 1 ${width*.16} 15l${-width*.08} 3L0 ${horizon+4}Z`} fill="#88a081"/>
        <path d={`M0 ${horizon+5}q${width*.09} 3 ${width*.16} -2m${width*.45} 14q${width*.06} 1 ${width*.12} -1`} fill="none" stroke="#e4ecce" strokeWidth="2.1"/>
        <use href={'#'+id+'reeds'} transform={`translate(${width*.07} ${horizon+5})`}/>
        <use href={'#'+id+'reeds'} transform={`translate(${width*.09} ${horizon+4}) scale(.68)`}/>
      </> : <path d={`M0 ${floor-13}q${width*.11} 8 ${width*.23} 3t${width*.22} 0m${width*.18} -10q${width*.13} -7 ${width*.23} -2`} fill="none" stroke="#d5e7cf" strokeWidth="1.5"/>}
    </> : environment === 'rail' ? <>
      <rect y={horizon-2} width={width} height="4" fill="#adaf86"/>
      {bridge && <RailBridge left={bridge[0]} right={bridge[1]} track={lanes.at(-1) ?? horizon+24} floor={floor}/>}
      {lanes.map(y => <g key={y}><rect y={y-5} width={width} height="11" fill={`url(#${id}sleepers)`}/><path d={`M0 ${y-4}h${width}M0 ${y+4}h${width}`} stroke="#74776e" strokeWidth="2"/><path d={`M0 ${y-5}h${width}M0 ${y+3}h${width}`} stroke="#e3e1c9"/></g>)}
    </> : <>
      <path d={`M0 ${horizon}h${width}`} stroke="#b6b685" strokeWidth="7"/>
      {Array.from({length:Math.ceil(width/89)}, (_,i) => <g key={i} transform={`translate(${i*89+26} ${horizon-2})`}><path d="m0 0 1-9 3-1v10Z" fill="#ede9cf" stroke="#a4a78b" strokeWidth=".7"/><path d="m1-6 3-.6" stroke="#626f60" strokeWidth="1.7"/></g>)}
      {lanes.slice(1).map((y,i) => <path key={y} d={`M0 ${(y+lanes[i])/2-6}h${width}`} stroke="#f3ead4" strokeWidth="2.3" strokeDasharray="30 25"/>)}
      <path d={`M0 ${horizon+7}H${width}M0 ${floor-6}H${width}`} stroke="#eae5d1" strokeWidth="1.4"/>
    </>}
    <RouteSetting {...{artwork,width,horizon,floor}}/>
    <path d={`M0 ${floor-1}h${width}`} stroke={water ? '#718f81' : '#959c85'} strokeWidth="2"/>
  </g>;
});

function RailBridge({ left, right, track, floor }: { left: number; right: number; track: number; floor: number }) {
  const width = right-left;
  const spans = Math.max(1, Math.min(40,Math.round(width/30)));
  const step = width/spans;
  const girder = track+8;
  return <g data-testid="rail-bridge" data-left={left} data-right={right}>
    <path d={`M${left} ${girder}h${width}v${floor-girder}H${left}Z`} fill="#b4c7ad"/>
    <path d={`M${left} ${floor-10}q${width*.20} -6 ${width*.5} -3t${width*.5} -1v14H${left}Z`} fill="#8eafa5"/>
    <path d={`M${left+width*.13} ${floor-8}h${width*.16}m${width*.25} -1h${width*.14}`} stroke="#cddaca" strokeWidth="1.3" fill="none"/>
    {Array.from({length:spans},(_,i) => <path key={i} d={`M${left+i*step} ${girder}l${step/2} 11 ${step/2} -11`} fill="none" stroke="#698579" strokeWidth="2.2"/>)}
    <path d={`M${left} ${girder}h${width}m${-width} 12h${width}`} stroke="#5b786c" strokeWidth="3"/>
    <path d={`M${left-4} ${girder+1}v${floor-girder-1}m${width+8} ${-floor+girder+1}v${floor-girder-1}`} stroke="#a6a58c" strokeWidth="8"/>
    {Array.from({length:Math.floor(spans/4)},(_,i) => {
      const pier = left+4*(i+1)*step;
      return pier < right-3 && <path key={i} d={`M${pier} ${girder+14}v${floor-girder-14}`} stroke="#979e84" strokeWidth="4.5"/>;
    })}
  </g>;
}

const Ordinate = memo(function Ordinate({ ticks, x, y, width, unit, labelScale }: { labelScale: number; ticks: Rational[]; x: (v: Rational) => number; y: number; width: number; unit: string }) {
  return <g className="mp-plate-axis">
    <path d={`M12 ${y}H${width-12}`} stroke="var(--plate-axis, #8a9688)" strokeWidth="var(--plate-axis-width, 1)" />
    {ticks.map((n, i) => <g key={n.toString()} transform={`translate(${x(n)} ${y})`}>
      <path d="M0 0v7" stroke="var(--plate-axis, #728477)" strokeWidth="var(--plate-axis-width, 1.5)"/>
      {i < ticks.length-1 && <path d={`M${(x(ticks[i+1])-x(n))/2} 0v4`} stroke="var(--plate-lane, #acb4a5)" strokeWidth="var(--plate-minor-width, 1)"/>}
      <text y={23*labelScale} textAnchor="middle">{measure(n)}</text>
    </g>)}
    <text x={width-7} y={y+23*labelScale} textAnchor="end">{unit}</text>
  </g>;
});

function Traveller({ actor, artwork, stopped, at, state, current, lane, axis, index, length, schematic, width, pick, labelScale, guides, symbolicHeading }: { symbolicHeading?: number; artwork?: ActorArtwork; stopped?: boolean; guides: readonly number[]; labelScale: number; actor: Actor; at: number; state: Frame['actors'][number]; current?: Rational; lane: number; axis: number; index: number; length?: number; schematic: boolean; width: number; pick?: (id: string) => void }) {
  const vessel = vesselStyle(actor);
  const hasLength = length !== undefined;
  const symbolic = symbolicHeading !== undefined;
  const span = length ?? 0;
  const air = artwork === 'airplane';
  const motion = !air && state.waterMotion && current ? waterMotion(state, current) : undefined;
  const heading = motion?.course ?? state.rate.cmp(0);
  const tieSide = at < width / 2 ? 1 : -1;
  const limit = Math.max(1,Math.min(width < 400 ? 24 : 32, Math.floor((width-24)/(7.6*labelScale))));
  const caption = participantCaption(actor);
  const name = caption.length > limit ? caption.slice(0,limit-1)+'…' : caption;
  const stopCaption = stopped ? tr('Остановка', 'Stopped') : undefined;
  const status = motion?.caption ?? stopCaption;
  const labelWidth = Math.min(width-12, (Math.max(name.length, status?.length ?? 0)*7.6+14)*labelScale);
  const hullGap = state.waterMotion === 'moored' ? 55 : 38;
  const labelGap = !schematic && (vessel || state.waterMotion || artwork) ? hullGap : 29;
  const hitRadius = (vessel || artwork) && !schematic ? 36 : 24;
  const measuredTrain = hasLength && actor.glyph === 'train';
  const endGap = measuredTrain ? 6 : undefined;
  const symbolWidth = 32;
  const rightEdge = symbolicHeading === -1 ? at+symbolWidth : at;
  const labelX = travellerLabelLeft(rightEdge, symbolic ? symbolWidth : span, labelGap, labelWidth, width, guides, endGap) - at;
  return <g style={{color:schematic ? seriesColor(actor.color) : actor.color}} data-scene-actor={actor.id}>
    <g transform={`translate(${at})`} fill="currentColor">
      <path d={`M0 ${lane}V${axis}${hasLength ? `M${-span} ${lane}V${axis}` : ''}`} stroke="currentColor" strokeWidth="var(--plate-guide-width, 1)" strokeOpacity="var(--plate-guide-opacity, .8)" strokeDasharray="2 3" fill="none"/>
      <g transform={`translate(0 ${axis})`} fill={index % 2 ? 'var(--plate-paper, #fbf8ec)' : 'currentColor'} stroke="currentColor" strokeWidth="1.8"><ActorMark index={index} radius={4*labelScale}/></g>
      {hasLength && <g transform={`translate(${-span} ${axis})`}><circle r={schematic ? 4*labelScale : 3} strokeWidth={schematic ? 2 : 1} stroke="currentColor" fill="var(--plate-paper, #fbf8ec)"/></g>}
    </g>
    <g transform={`translate(${at} ${lane})`} onClick={() => pick?.(actor.id)} className={pick ? 'mp-plate-pick' : undefined}>
      {!air && state.waterMotion === 'moored' && <g data-mooring="" transform={`scale(${tieSide} 1) translate(${vessel && !schematic ? 15 : 0})`} fill="none" strokeLinecap="round">
        <path d="M14 -5Q26 2 34 -9" stroke="var(--plate-label, #634d39)" strokeWidth="1.7"/>
        <path d="M34 -12v15" stroke="var(--plate-axis, #79614c)" strokeWidth="4"/>
      </g>}
      {symbolic ? <g data-train-length-hidden="" data-train-heading={symbolicHeading}>
        <title>{tr('Длина поезда неизвестна', 'Train length is unknown')}</title>
        <path transform={`scale(${symbolicHeading} 1)`} d="M-32 -3H0M-7 -9L0 -3L-7 3"
          fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 3"/>
        <text x={-symbolicHeading*18} y="-8" textAnchor="middle" fontSize="13" fontWeight="700">?</text>
      </g> : hasLength ? <>
        {actor.glyph === 'boat' && !schematic ? <g transform={`translate(${-span/2}) scale(${span/78*(heading === -1 ? -1 : 1)} .72)`}>
          <Figure glyph="boat" vessel={vessel ?? 'barge'} artwork={artwork}/>
        </g> : measuredTrain && !schematic ? <g data-train-heading={heading} transform={heading < 0 ? 'scale(-1 1)' : `translate(${-span})`}><TrainBody width={span} artwork={artwork}/></g> : <path d={`M${-span} 0H0`} stroke="currentColor" strokeWidth={schematic ? 7 : 6}/>}
        {measuredTrain && schematic && heading !== 0 && <path data-train-heading={heading}
          transform={`translate(${heading < 0 ? -span : 0}) scale(${heading} 1)`}
          d="M-8 -6L0 0L-8 6" fill="none" stroke="currentColor" strokeWidth="2.5"/>}
        <path d={`M${-span} -4v9M0 -4v9`} stroke="currentColor" strokeWidth={schematic ? 3 : 2}/>
      </> : schematic ? <g fill="currentColor" stroke="var(--plate-paper, #fff9e8)" strokeWidth="1.5"><ActorMark radius={7*labelScale} index={index}/></g> : <>
        <ellipse cy="1" rx="23" ry="2.3" fill="#53634e" opacity=".18"/>
        <g transform={`${air ? 'translate(0 -85) ' : ''}scale(${heading === -1 ? -.87 : .87} .87)`}>
          <Figure glyph={actor.glyph} vessel={vessel} artwork={artwork} touring={index%2===0} wake={state.waterMotion === 'afloat' && !!heading}/>
          {air && <rect x="-36" y="-28" width="72" height="29" fill="transparent"/>}
        </g>
        {air && <path d="M0-85V0" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" fill="none"/>}
      </>}
      {motion && motion.shore !== 0 && <g data-shore-direction={motion.shore}
        transform={`translate(0 ${schematic ? 12*labelScale : 8}) scale(${motion.shore} 1)`}
        fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
        <title>{tr('Движение относительно берега', 'Motion relative to the shore')}</title>
        <path d="M-11 0h22m-5-4 5 4-5 4" stroke="var(--plate-paper, #fffaf0)" strokeWidth="5.2"/>
        <path d="M-11 0h22m-5-4 5 4-5 4" stroke="currentColor" strokeWidth="2.6"/>
      </g>}
      <g className="mp-plate-traveller-label" transform={`translate(${labelX} ${(status ? -31 : -20)*labelScale})`}>
        <rect width={labelWidth} height={(status ? 33 : 20)*labelScale} rx="4" fill="var(--plate-card, #f9f7e9)" fillOpacity="var(--plate-label-opacity, .93)" stroke="var(--plate-axis, #aeb9a8)" strokeWidth=".8"/>
        <text x={7*labelScale} y={14*labelScale}>{name}</text>
        {motion && <text data-water-motion={state.waterMotion} x={7*labelScale} y={27*labelScale}
          style={{fontSize:10.5*labelScale, fontWeight:650}}>{motion.caption}</text>}
        {stopCaption && <text data-route-stop="" x={7*labelScale} y={27*labelScale}
          style={{fontSize:10.5*labelScale, fontWeight:700}}>{stopCaption}</text>}
        {motion && <title>{tr('Курс относительно воды и движение относительно берега', 'Heading through the water and motion relative to the shore')}</title>}
      </g>
      <rect x={symbolic ? (symbolicHeading < 0 ? -8 : -symbolWidth-8) : hasLength ? -span-10 : -hitRadius*labelScale} y={-40*labelScale} width={symbolic ? symbolWidth+16 : hasLength ? span+20 : 2*hitRadius*labelScale} height={48*labelScale} fill="transparent"/>
    </g>
  </g>;
}

function vesselClearance(lesson: Lesson, frame: Frame) {
  if (lesson.scene.actors.length !== 2 || !lesson.scene.actors.every(actor => actor.glyph === 'boat' && actor.length)) return;
  const [first, second] = frame.actors;
  const [back, front] = first.position.cmp(second.position) <= 0 ? [first, second] : [second, first];
  if (!front.leftEnd || front.leftEnd.cmp(back.position) < 0) return;
  return {a:back.position, b:front.leftEnd, distance:front.leftEnd.sub(back.position)};
}

function proofGap(frame: Frame, cue?: ProofMoment) {
  const pair = cue?.separation;
  if (!pair || frame.time.cmp(cue.minutes) !== 0) return;
  const a = frame.actors.find(actor => actor.id === pair.firstId)?.position;
  const b = frame.actors.find(actor => actor.id === pair.secondId)?.position;
  if (!a || !b) return;
  const distance = a.sub(b).abs();
  if (distance.cmp(0) === 0 || distance.cmp(pair.distance) !== 0) return;
  return {a,b,distance};
}

function railMarkName(id: string, label: string, art?: LandmarkArtwork) {
  if (!railStructure(art) || !/^(П(?:ервый)|Второй) участок · (начало|конец)$|^(First|Second) section · (start|end)$/iu.test(label)) return undefined;
  const ordinal = id.startsWith('first-') ? '1' : id.startsWith('second-') ? '2' : undefined;
  if (!ordinal) return undefined;
  return id.endsWith('-entry') ? tr('Начало {{0}}', 'Start {{0}}', ordinal) : tr('Конец {{0}}', 'End {{0}}', ordinal);
}

function railStructure(art?: LandmarkArtwork): art is LandmarkArtwork {
  return art === 'viaduct' || art === 'tunnel' || art === 'gallery' || art === 'platform' || art === 'measurementZone' || art === 'woods';
}

export function LinearPlate({ lesson, simulation, frame, width, schematic, unit, givens, playing, relative, onSelectActor, controls, proofMoment, authoredLesson = lesson }: LinearPlateProps & {controls?: LandmarkControls; authoredLesson?: Lesson}) {
  const editing = !!controls;
  const labelScale = useDisplayLabelScale();
  const markHeight = 21*labelScale;
  const glyphWidth = 7.8*labelScale;
  const layout = useMemo(() => {
    const {left, right} = routeBounds(lesson, simulation);
    const margin = width < 460 ? 35 : 48;
    const x = (v: Rational) => coordinate(v,left,right,margin,width-margin-12);
    const marks = spreadLabels(lesson.scene.landmarks.filter(mark => editing || !givens?.calculatedMarks.has(mark.id)).map(mark => {
      const at = resolveQuantity(mark.at, lesson.parameters, lesson.scene.unit);
      const original = editing && authoredLesson.scene.landmarks.find(item => item.id === mark.id);
      const source = original ? landmarkSource(authoredLesson, original) : undefined;
      const stated = givens?.mark(mark.id);
      const hidden = source && !source.editable && source.reason === 'unknown';
      const reading = givens ? stated?.compact : hidden ? undefined : quantityReading(at, unit, measure);
      const detail = stated?.text ?? reading;
      const text = detail ? mark.label + ' · ' + detail : mark.label;
      const inset = (source?.editable ? 32 : 16)*labelScale;
      const maxWidth = Math.min(238*labelScale, width-12);
      const compactLabel = railMarkName(mark.id, mark.label, mark.artwork) ?? mark.label;
      const display = fitLandmarkCaption(compactLabel, reading, Math.max(1, Math.floor((maxWidth-inset)/glyphWidth)));
      return { id: mark.id, inset, label:mark.label, compactLabel, at, origin:at, editable:source?.editable ?? false, role:mark.role, appearance:mark.role ? undefined : mark.artwork ?? mark.appearance, baseAppearance:mark.role ? undefined : mark.appearance, x:x(at), text, display, width:Math.min(maxWidth, Math.max(48,display.length*glyphWidth+inset)) };
    }),width);
    const rows = marks.reduce((n,m) => Math.max(n,m.row+1),0);
    const rowHeight = (editing ? 50 : 24)*labelScale;
    const currentHeader = schematic && lesson.scene.environment === 'river' ? 29*labelScale : 0;
    const markTop = (schematic ? (editing ? 15 : 7) : 81) + currentHeader;
    const horizon = currentHeader + (schematic ? (editing ? 62 : 54) : 143) + Math.max(0, rows-1)*rowHeight + (markHeight-21);
    // A helmet and both wheels must remain separate even at a shared coordinate.
    const laneSpacing = !schematic && lesson.scene.actors.some(actor => actor.glyph === 'cyclist' || actor.artwork === 'bicycleRacer' || actor.artwork === 'scooter' || actor.artwork === 'yacht') ? 62 : 43;
    const shoreClearance = !schematic && lesson.scene.actors.some(actor => vesselStyle(actor) || actor.artwork === 'yacht') ? 48 : 24;
    const lanes = lesson.scene.actors.map((_,i) => horizon+shoreClearance+i*laneSpacing);
    const start = marks.find(m => m.role==='bridgeStart');
    const end = marks.find(m => m.role==='bridgeEnd');
    const bridge = start && end ? [start.x,end.x] as const : undefined;
    const floor = (lanes.at(-1) ?? horizon+20)+(bridge && !schematic ? 39 : (lesson.scene.environment === 'river' || lesson.scene.environment === 'lake') ? 17*labelScale : 14);
    const axis = floor + 9;
    const span = right.sub(left);
    const actors = lesson.scene.actors.map(actor => {
      const symbolic = !!givens && isMeasuredTrain(lesson.scene.environment,actor) && !givens.trainLength(actor.id);
      const length = symbolic || actor.length === undefined ? undefined
        : resolveQuantity(actor.length, lesson.parameters, lesson.scene.unit).div(span).toNumber() * (width - margin*2 - 12);
      const headings = symbolic ? simulation.knots.flatMap(time => {
        const heading = simulation.stateAt(time).actors.find(state => state.id === actor.id)?.rate.cmp(0);
        return heading ? [{time,heading}] : [];
      }).reverse() : undefined;
      return {actor, length, headings};
    });
    const symbolicTrain = actors.some(actor => actor.headings !== undefined);
    const axisPixels = (width-margin*2-12)/labelScale;
    // Bounds fit every actor, including an inferred train tail. In the stated
    // view use ordinary grid multiples that fit on the drawn axis, including its margins.
    const ticks = givens ? chartScale([left,right], Math.max(2,Math.min(12,Math.floor(axisPixels/69)))).ticks.filter(value => {
      const halfLabel = measure(value).length*3.8*labelScale;
      return x(value)-halfLabel >= 5 && x(value)+halfLabel <= width-16*labelScale;
    }) : scaleTicks(left,right,axisPixels);
    return {x,marks,horizon,lanes,floor,axis,actors,symbolicTrain,bridge,left,right,rowHeight,markTop,scale:span.div(width-margin*2-12),ticks};
  }, [lesson,authoredLesson,givens,simulation,width,schematic,unit,editing,labelScale,glyphWidth,markHeight]);
  const {x,marks,horizon,lanes,floor,axis,actors,symbolicTrain,ticks} = layout;
  const hullGap = !editing && (!givens || frame.time.cmp(0) === 0 && givens.openingClearance) ? vesselClearance(lesson, frame) : undefined;
  const clearance = !givens || hullGap && givens.openingClearance?.cmp(hullGap.distance) === 0 ? hullGap : undefined;
  const gap = (!givens && !playing && !editing ? proofGap(frame,proofMoment) : undefined) ?? clearance;
  const bracketY = axis + 33*labelScale;
  const height = axis + (gap ? 61 : 34)*labelScale;
  const gapLabel = gap && (gap === clearance ? tr('Между корпусами · ', 'Distance between hulls · ') : '') + quantityReading(gap.distance, unit);
  const labelInset = Math.min(width/2, (gapLabel?.length ?? 0)*5.8*labelScale + 6);
  const gapLabelX = gap && Math.max(labelInset,Math.min(width-labelInset,(x(gap.a)+x(gap.b))/2));
  const current = relative ? undefined : frame.current;
  // Keep the projection fixed during a drag. The selected guide and its illustration follow the preview together.
  const displayed = controls?.preview ? marks.map(m => {
    if (m.id !== controls.selected || !m.editable) return m;
    const preview = controls.preview!;
    const bounded = preview.cmp(layout.left) < 0 ? layout.left : preview.cmp(layout.right) > 0 ? layout.right : preview;
    const pos = x(bounded);
    const reading = quantityReading(preview, unit, measure);
    const text = m.label + ' · ' + reading;
    const box = Math.min(width-12, Math.max(48,text.length*glyphWidth+m.inset));
    const display = fitLandmarkCaption(m.compactLabel, reading, Math.max(1, Math.floor((box-m.inset)/glyphWidth)));
    return {...m, at:preview, x:pos, left:Math.max(3,Math.min(width-box-3,pos-box/2)), width:box, text, display};
  }) : marks;
  const landmarkArt = useMemo(() => {
    if (schematic) return null;
    const illustrated = displayed.flatMap(mark => mark.appearance ? [{
      id:mark.id, at:mark.at, x:mark.x, appearance:mark.appearance, baseAppearance:mark.baseAppearance,
    }] : []);
    const base = illustrated.flatMap(mark => {
      const appearance = mark.baseAppearance === 'pier' ? 'pier' : mark.appearance;
      return appearance === 'pier' || appearance === 'station' || appearance === 'sign' ? [{...mark, appearance}] : [];
    });
    return <>
      {faceLandmarks(base, simulation.extent).map(({id, appearance, direction, x}) =>
        <LandmarkFigure key={id} appearance={appearance} x={x} bank={horizon} direction={direction} width={width}/>)}
      {illustrated.map(({id,appearance,baseAppearance,x}) => <g key={id} data-landmark-artwork={appearance}
        transform={`translate(${x} ${horizon - (baseAppearance === 'pier' && appearance !== 'pier' ? 18 : 0)}) scale(${x > width-50 ? -1 : 1} 1)`} aria-hidden="true" pointerEvents="none">
        <LandmarkArt art={appearance}/>
      </g>)}
    </>;
  }, [displayed, simulation.extent, horizon, width, schematic]);
  const guides = useMemo(() => displayed.map(mark => mark.x), [displayed]);
  const railArtwork = !schematic && lesson.scene.environment === 'rail' ? lesson.scene.landmarks.flatMap(mark => {
    const {artwork: art} = mark;
    if (!mark.id.endsWith('-entry') || !railStructure(art)) return [];
    const exitId = `${mark.id.slice(0,-6)}-exit`;
    if (!lesson.scene.landmarks.some(mark => mark.id === exitId && mark.artwork === art)) return [];
    const entry = displayed.find(item => item.id === mark.id);
    const exit = displayed.find(item => item.id === exitId);
    return [{id:mark.id, art, entry, exit}];
  }) : [];
  const railContext = railArtwork.find(({entry,exit}) => !entry || !exit);
  const travelled = lesson.scene.artwork === 'sharedDestination' && lesson.scene.actors.length === 1 && !schematic && !editing
    ? authoredLesson.parameters.find(parameter => parameter.given && parameter.id === (lesson.scene.actors[0].id === 'actor-1' ? 'd' : 'e'))
    : undefined;
  const destination = travelled && x(resolveQuantity({param:travelled.id},authoredLesson.parameters,lesson.scene.unit));
  const symbolicCaption = symbolicTrain ? tr('Неизвестные длины поездов показаны условно', 'Unknown train lengths are shown schematically') : undefined;
  if (!schematic && !relative && !editing && lesson.scene.artwork === 'tree' &&
    lesson.scene.actors.length === 1 && lesson.scene.actors[0].artwork === 'snail' && lesson.scene.landmarks.length === 1) {
    return <TreePlate {...{lesson,frame,width,ticks,unit,onSelectActor}}/>;
  }
  // The two separate routes to a common finish explicitly state an en-route stop.
  // A zero rate before departure or in a terminal stage is a different state.
  const stopped = !editing && lesson.scene.artwork === 'sharedDestination' && frame.time.cmp(0) > 0
    ? actors.find(({actor}, i) => {
      if (actor.stages.length < 3 || frame.actors[i].rate.cmp(0) !== 0) return false;
      const stage = actorStageAt(actor, simulation.events, frame.time);
      return stage && stage !== actor.stages[0] && stage !== actor.stages.at(-1);
    })?.actor
    : undefined;
  const stopDescription = stopped && tr('{{0}} · остановка', '{{0}} · stopped', participantCaption(stopped));
  const rearReadings = editing || relative ? [] : trainRearReadings(lesson, frame, unit);
  const caption = [lesson.title, stopDescription, symbolicCaption, ...rearReadings.map(({label}) => label),
    gapLabel && tr('расстояние между участниками {{0}}', 'distance between participants {{0}}', gapLabel)].filter(Boolean).join(' · ');
  return <svg className="mp-scene-plate" data-testid="scene-plate" role={editing ? 'group' : 'img'} aria-label={caption} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <Ground artwork={lesson.scene.artwork} environment={lesson.scene.environment} width={width} horizon={horizon} floor={floor} schematic={schematic} lanes={lanes} bridge={layout.bridge}/>
    {railArtwork.map(({id,art,entry,exit}) => entry && exit && exit.x > entry.x &&
      <RailStructure key={id} art={art} from={entry.x} to={exit.x} y={lanes[0] ?? horizon+20}/>
    )}
    {railContext && <g className="mp-plate-mark" role="img" aria-label={tr('Сооружение вне координатной шкалы','Structure shown off the coordinate scale')}>
      <rect x={width/2-65} y="10" width="130" height="61" rx="5" fill="var(--plate-card, #fcf7e8)" stroke="#a0a78e"/>
      <RailStructure art={railContext.art} from={width/2-42} to={width/2+42} y={43}/>
      <text x={width/2} y="64" textAnchor="middle" style={{fontSize:11}}>{tr('Без масштаба','Not to scale')}</text>
    </g>}
    {landmarkArt}
    {destination !== undefined && <g data-shared-destination="" className="mp-plate-mark" transform={`translate(${destination} ${horizon})`}>
      <path d={`M0 0v${axis-horizon}`} fill="none" stroke="var(--plate-axis, #52685b)" strokeDasharray="3 4"/>
      <g transform={`scale(${destination > width/2 ? -1 : 1} 1)`}><LandmarkArt art="house"/></g>
      <text x={destination > width/2 ? -4 : 4} y="-35" textAnchor={destination > width/2 ? 'end' : 'start'}>{tr('Общий финиш','Shared destination')}</text>
    </g>}
    {symbolicCaption ? <g className="mp-plate-axis">
      <text x={width/2} y={axis+23*labelScale} textAnchor="middle">{symbolicCaption}</text>
    </g> : <Ordinate ticks={ticks} x={x} y={axis} width={width} unit={unit} labelScale={labelScale}/>}
    {displayed.map(mark => {
      const y = layout.markTop + mark.row * layout.rowHeight;
      const proofMark = !!proofMoment && proofMoment.markId === mark.id;
      const active = controls?.selected === mark.id || proofMark;
      const labelX = Math.max(mark.left+4,Math.min(mark.left+mark.width-4,mark.x));
      return <g key={mark.id} data-landmark-id={editing ? undefined : mark.id} data-proof-landmark={proofMark ? mark.id : undefined} className="mp-plate-mark">
        <path d={`M${labelX} ${y+markHeight}L${mark.x} ${y+markHeight+5}V${axis-1}`} fill="none" stroke={proofMark ? 'var(--plate-proof, #a9502f)' : 'var(--plate-axis, #52685b)'} strokeWidth={proofMark ? 2.5 : 'var(--plate-guide-width, 1)'} strokeDasharray={proofMark ? '5 2' : '3 4'} strokeOpacity={proofMark ? 1 : 'var(--plate-guide-opacity, .52)'}/>
        {!schematic && <path d={`M${mark.x} ${y+markHeight+3}V${horizon - (mark.appearance === 'sign' ? 26 : mark.appearance ? 12 : 0)}`} stroke="#7a7b62" strokeWidth="2.4"/>}
        <rect x={mark.left} y={y} width={mark.width} height={markHeight} rx="4" fill={proofMark ? 'var(--plate-proof-bg, #ffead7)' : active ? 'var(--plate-accent, #116b64)' : 'var(--plate-card, #fbf8ed)'} fillOpacity="var(--plate-label-opacity, .96)"
          stroke={proofMark ? 'var(--plate-proof, #a9502f)' : active ? 'var(--plate-accent, #116b64)' : 'var(--plate-axis, #93a69b)'} strokeWidth={active ? 2 : 1}/>
        {editing && mark.editable && <path data-drag-grip="" aria-hidden="true" transform={`translate(${mark.left+6} ${y+markHeight/2})`}
          d="M0 0h13M4-4 0 0l4 4m5-8 4 4-4 4" fill="none" stroke={proofMark ? 'var(--plate-proof, #a9502f)' : active ? 'var(--plate-on-accent, #fff)' : 'var(--plate-accent, #116b64)'} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"/>}
        <text x={mark.left+mark.width/2+(editing && mark.editable ? 8 : 0)} y={y+14.5*labelScale} textAnchor="middle"
          style={proofMark ? {fill:'var(--plate-proof-ink, #803a22)'} : active ? {fill:'var(--plate-on-accent, #fff)'} : undefined}>{mark.display}</text><title>{mark.text}</title>
      </g>;
    })}
    {lesson.scene.environment === 'river' && current && <g className="mp-plate-mark" data-current={current.toString()}
      transform={`translate(8 5) scale(${labelScale})`}>
      <rect width="119" height="23" rx="5" fill="var(--plate-card, #eef6f2)" stroke="var(--plate-axis, #7a958f)"/>
      <path d="M7 10q3-3 6 0t6 0m-12 5q3-3 6 0t6 0" fill="none" stroke="var(--plate-waterline, #427e84)" strokeWidth="1.7"/>
      <text x="69" y="16" textAnchor="middle" style={{fontSize:12}}>{current.cmp(0) > 0 ? tr('Течение →', 'Current →') : current.cmp(0) < 0 ? tr('← Течение', '← Current') : tr('Без течения', 'No current')}</text>
    </g>}
    {actors.map(({actor,length,headings},i) => {
      const state = frame.actors[i];
      const symbolicHeading = headings && (state.rate.cmp(0) ||
        headings.find(entry => entry.time.cmp(frame.time) <= 0)?.heading || headings.at(-1)?.heading || 1);
      const nose = symbolicHeading === -1 ? state.leftEnd ?? state.position : state.position;
      return <Traveller key={actor.id} actor={actor} artwork={actorArtworkAt(actor, simulation.events, frame.time)} stopped={stopped?.id === actor.id} at={x(nose)} symbolicHeading={symbolicHeading} state={state} current={relative ? undefined : state.current ?? current} lane={lanes[i]} axis={axis} index={i} length={length} width={width} schematic={schematic} pick={onSelectActor} labelScale={labelScale} guides={guides}/>;
    })}
    {gap && <g className="mp-route-gap" data-proof-distance={gap === clearance ? undefined : gap.distance.toString()} data-vessel-clearance={clearance?.distance.toString()}>
      <path d={`M${x(gap.a)} ${bracketY-5*labelScale}V${bracketY}H${x(gap.b)}V${bracketY-5*labelScale}`}
        fill="none" stroke="var(--plate-proof, #a9502f)" strokeWidth={2.2*labelScale}/>
      <text x={gapLabelX} y={bracketY+20*labelScale} textAnchor="middle"
        style={{fill:'var(--plate-proof-ink, #803a22)'}} fontSize={17*labelScale} fontWeight="700">{gapLabel}</text>
    </g>}
    {rearReadings.map(({id,lane,coordinate,label}) =>
      <TrainRearReading key={id} id={id} label={label} x={x(coordinate)} track={lanes[lane]} width={width} labelScale={labelScale}/>)}
    {controls && displayed.map(mark => <LandmarkHandle key={mark.id} id={mark.id} label={mark.label}
      left={mark.left} y={layout.markTop + mark.row*layout.rowHeight} width={mark.width} svgWidth={width} labelScale={labelScale}
      origin={mark.origin} scale={layout.scale} min={layout.left} max={layout.right} editable={mark.editable} controls={controls}/>)}
  </svg>;
}
