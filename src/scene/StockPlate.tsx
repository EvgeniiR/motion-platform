import { tr } from '../i18n/messages'
import { chartScale } from '../timeline/chart';
import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { seriesColor } from './seriesColor';
import { memo, useId, useMemo } from 'react';
import type { Lesson } from '../domain/model';
import { fillExperimentCapacity } from '../domain/fillExperiments';
import { displayUnit, resolveQuantity } from '../domain/units';
import { q, type Rational } from '../domain/rational';
import type { Frame, Simulation, WorkActivity } from '../domain/simulation';
import { Figure } from './Figures';
import { quantityReading, workContributionReading } from '../timeline/readings';
import type { StatedReadings } from './statedReadings';
import { measure } from './projection';

type Props = { givens?: StatedReadings; playing?: boolean; lesson: Lesson; simulation: Simulation; frame: Frame; width: number; schematic: boolean; unit: string; onSelectActor?: (id: string) => void };

const Room = memo(function Room({width,height,schematic,tank}: {width:number;height:number;schematic:boolean;tank:boolean}) {
  const id = useId();
  if (schematic) return <rect width={width} height={height} fill="var(--plate-paper, #f2f3ea)"/>;
  return <g aria-hidden="true">
    <defs>
      <pattern id={id+'tiles'} patternUnits="userSpaceOnUse" width="46" height="24"><rect width="46" height="24" fill="#d8dfcf"/><path d="M0 0h46M0 12h46M14 0v12m22 0v12" stroke="#c9d1c0" strokeWidth="1"/></pattern>
      <pattern id={id+'slats'} patternUnits="userSpaceOnUse" width="65" height="21"><rect width="65" height="21" fill="#ddd4b9"/><path d="M0 20h65m-61-8q19 2 35-1" fill="none" stroke="#cec3a7"/></pattern>
      <g id={id+'window'}><rect width="81" height="62" fill="#8a9e91" stroke="#e8e7d1" strokeWidth="4"/><rect x="4" y="4" width="73" height="54" fill="#bed4ce"/><path d="m4 56 50-52h13L16 58Zm44 2 29-32v13L62 58Z" fill="#d8e4d5"/><path d="M40 2v57M4 29h73" stroke="#929e8f" strokeWidth="3"/><path d="M-4 62h90" stroke="#929780" strokeWidth="4"/></g>
      <g id={id+'lamp'}><path d="M0-30v35" stroke="#76897b" strokeWidth="1.8"/><path d="M-3 4h6l3 9 12 8h-36l12-8Z" fill="#7d9587" stroke="#657d72"/><path d="M-16 21h32" stroke="#eee2b4" strokeWidth="2.3"/></g>
    </defs>
    <rect width={width} height={height} fill={`url(#${id+(tank?'tiles':'slats')})`}/>
    <rect y={height-38} width={width} height="38" fill={tank ? '#c0c7b7' : '#c4b898'}/>
    <path d={`M0 ${height-38}H${width}M0 ${height-34}H${width}`} stroke="#a3ab96"/>
    <use href={'#'+id+'window'} transform={`translate(${width*.08-30} 17) scale(.82)`}/>
    <use href={'#'+id+'window'} transform={`translate(${width*.85} 17) scale(.82)`}/>
    <use href={'#'+id+'lamp'} transform={`translate(${width*.38} 3)`}/>
    <use href={'#'+id+'lamp'} transform={`translate(${width*.68} -7)`}/>
    {!tank && <g transform={`translate(${width/2-39} 45)`}><rect width="78" height="28" fill="#bdb899" stroke="#a2a185"/><g stroke="#727b6d" fill="none" strokeLinecap="round"><path d="m11 7 1 14m-5-14q4 4 8-1m8 15 4-13m-3-2 7 2m9 13 1-12m-3-4 7 1m11 16 3-13m-5-4 7 1" strokeWidth="2.4"/></g></g>}
  </g>;
});

function Tank({lesson, simulation, frame, givens, playing, width, unit, schematic, onSelectActor, vesselIndex}: Props & {vesselIndex?: number}) {
  const id = useId();
  const labelScale = useDisplayLabelScale();
  const height = 274+30*(labelScale-1);
  const vessel = vesselIndex === undefined ? undefined : lesson.scene.actors[vesselIndex];
  const measuredCapacity = vessel && fillExperimentCapacity(vessel);
  const capacity = useMemo(() => measuredCapacity === undefined ? simulation.extent :
    resolveQuantity(measuredCapacity, lesson.parameters, lesson.scene.unit), [measuredCapacity, simulation.extent, lesson.parameters, lesson.scene.unit]);
  const amount = vesselIndex === undefined ? frame.stock ?? q(0) : frame.actors[vesselIndex].position;
  const indices = vesselIndex === undefined ? lesson.scene.actors.map((_, i) => i) : [vesselIndex];
  const statedVolume = vessel ? givens?.actor(vessel.id, frame.time)?.position : givens?.stock(frame.time);
  const top = 85;
  const bottom = 223;
  const x = width < 440 ? 28 : width*.15;
  const w = width - 2*x-43*labelScale;
  const overflow = vessel ? undefined : frame.tankFlow?.overflow;
  const dryWithoutSupply = frame.tankFlow?.dry && !frame.actors.some(actor => actor.rate.cmp(0) > 0);
  const regularTicks = (vessel ? givens?.capacityGiven(vessel.id) : givens?.extentGiven) === false;
  const ticks = useMemo(() => regularTicks
    ? chartScale([capacity]).ticks.filter(value => value.cmp(capacity) <= 0)
    : [0,1,2,3,4].map(quarter => capacity.mul(quarter).div(4)), [regularTicks, capacity]);
  const level = Math.max(0,Math.min(1,amount.div(capacity).toNumber()));
  const y = bottom - level * (bottom-top);
  return <svg className="mp-scene-plate" data-testid="scene-plate" role="img" aria-label={lesson.title} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <Room width={width} height={height} schematic={schematic} tank/>
    <defs>{schematic
      ? <pattern id={id+'water'} width="22" height="12" patternUnits="userSpaceOnUse">
          <rect width="22" height="12" fill="var(--plate-water)"/>
          <path d="M4 7h8" stroke="var(--plate-waterline)" strokeOpacity=".46" strokeWidth="1.6"/>
        </pattern>
      : <linearGradient id={id+'water'} x2="0" y2="1"><stop stopColor="#83c5db"/><stop offset="1" stopColor="#40869e"/></linearGradient>}
    </defs>
    <path d={`M${x-3} ${bottom+6}h${w+6}l8 6h${-w-11}Z`} fill="var(--plate-track, #a3ac98)"/>
    <rect x={x} y={top} width={w} height={bottom-top}
      fill={schematic ? 'var(--plate-card)' : '#fffef4'} fillOpacity={schematic ? 1 : .38}/>
    {level > 0 && <g data-tank-water="">
      <rect x={x} y={y} width={w} height={bottom-y} fill={`url(#${id}water)`}/>
      <path className="mp-waterline" d={`M${x} ${y}h${w}`} stroke="var(--plate-waterline, #276e8b)" strokeWidth={schematic ? 3 : 2}/>
      {!schematic && bottom-y > 9 && <path d={`M${x+w*.08} ${y+5}q8 2 16 0t16 0m${w*.2} 0q8 2 16 0t16 0`}
        fill="none" stroke="#e3f6f7" strokeWidth="1.7"/>}
    </g>}
    {!schematic && <path d={`M${x+7} ${top+6}v${bottom-top-17}m${w-14} -90v65`}
      fill="none" stroke="#fffdf7" strokeOpacity=".7" strokeWidth="2"/>}
    <path d={`M${x} ${top-4}v${bottom-top+4}h${w}V${top-4}`} stroke="var(--plate-axis, #596b64)" strokeWidth="5" fill="none"/>
    <path d={`M${x-4} ${top-4}h8m${w-8} 0h8`} stroke="var(--plate-axis, #596b64)" strokeWidth="3.2"/>
    {overflow && overflow.cmp(0) > 0 && <g data-overflow={overflow.toString()} transform={`translate(${x} ${top})`} aria-label={tr('Перелив через край', 'Overflow')}>
      {schematic ? <path d="M12 -1H-3q-11 0-11 12v29m-5-7 5 8 5-8" fill="none"
        stroke="var(--plate-waterline, #246e70)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/> : <>
        <path d="M18 -1C6 -1 -2 -5 -8 -1S-15 9 -16 21l-1 21 4 15 1-28 3 10 1-20C-6 6 -4 2 9 2Z"
          fill="var(--plate-water, #5baba6)" stroke="var(--plate-waterline, #397a7b)" strokeWidth="1.2"/>
        <path d="M1 -1q-11-1-13 16l-2 15" fill="none" stroke="#e7f4e8" strokeWidth="1.5"/>
        <path d="M-15 61q-5 8-1 9t1-9m5-17q-4 5-1 6t1-6" fill="var(--plate-waterline, #3d8482)"/>
      </>}
    </g>}
    <g className="mp-plate-axis">{ticks.map(value => {
      const ay = bottom-value.div(capacity).toNumber()*(bottom-top);
      return <g key={value.toString()}><path d={`M${x+w+1} ${ay}h7`} stroke="var(--plate-axis, #536c5d)" strokeWidth="var(--plate-axis-width, 1)"/><text x={x+w+12} y={ay+4*labelScale}>{measure(value)}</text></g>;
    })}<text x={x+w+12} y={top-13*labelScale}>{unit}</text></g>
    {indices.map((i, slot) => {
      const actor = lesson.scene.actors[i];
      const px = x + w*(slot+.5)/indices.length;
      const state = frame.actors[i];
      const direction = state.rate.cmp(0);
      const outlet = actor.glyph==='outlet';
      const pipe = outlet ? `M${px-15} ${bottom-10}h15v-128q0-6 5-6h9v-7` : `M${px-14} ${top-38}h10q5 0 5 6v29`;
      return <g key={actor.id} data-scene-actor={actor.id} style={{color:schematic ? seriesColor(actor.color) : actor.color}} onClick={() => onSelectActor?.(actor.id)} className={onSelectActor?'mp-plate-pick':undefined}>
        <path d={pipe} fill="none" stroke="var(--plate-waterline, #647d70)" strokeWidth="7" strokeLinejoin="round"/>
        <path d={pipe} fill="none" stroke="var(--plate-pipe, #b2c3b1)" strokeWidth="3" strokeLinejoin="round"/>
        <g transform={`translate(${px} ${top-24})`}><circle r="7.3" fill="var(--plate-card, #e7e7cd)" stroke="currentColor" strokeWidth="2.8"/><path d={direction ? 'M-6 0H6M0-6V6' : 'm-5-5 10 10m-10 0 10-10'} stroke="currentColor" strokeWidth="2.2"/><circle r="2" fill="currentColor"/></g>
        {direction !== 0 && !(direction < 0 && dryWithoutSupply) && <g data-flow-direction={direction}
          transform={`translate(${px+8} ${top+13}) scale(1 ${direction>0?1:-1})`} fill="none" stroke="currentColor" strokeWidth="2">
          {schematic && <rect className="mp-flow-arrow-field" x="-7" y="-11" width="14" height="21" rx="4" fill="var(--plate-card)" stroke="none"/>}
          <path d="M0-8V6m-4-4 4 5 4-5"/>
        </g>}
        <rect x={px-15*labelScale} y={top-45} width={30*labelScale} height={50+11*(labelScale-1)} fill="transparent"/>
      </g>;
    })}
    {!playing && <text x={x+w/2} y={bottom+30*labelScale} textAnchor="middle" className="mp-plate-readout">{givens ? statedVolume : quantityReading(amount,unit)}</text>}
  </svg>;
}

function activityLabel(activity: WorkActivity) {
  return {
    waiting:tr('Ждёт начала', 'Waiting to start'), paused:tr('Не работает', 'Idle'),
    adding:tr('Работает', 'Working'), removing:tr('Объём работы уменьшается', 'Work completed is decreasing'), complete:tr('Работа завершена', 'Work finished'),
  }[activity];
}

function Workbench({activity}: {activity:WorkActivity}) {
  const working = activity === 'adding' || activity === 'removing';
  return <>
    <ellipse cx="0" cy="3" rx="49" ry="4" fill="#9fa38a" opacity=".65"/>
    {working ? <g transform="translate(-23 0) scale(1.18)">
      <Figure glyph="worker"/>
      {activity === 'adding' && <g strokeLinejoin="round">
        <path d="m17-27 6-9" stroke="#755d47" strokeWidth="2.5"/>
        <path d="m19-37 3-3 8 6-3 3Z" fill="#5b6c6a" stroke="#334643"/>
      </g>}
    </g> : <g transform="translate(-32)" strokeLinecap="round" strokeLinejoin="round">
      <path d="M-9-18h20v3H-9Zm2 3h3v16h-3Zm13 0h3v16H6Z" fill="#8c785c" stroke="#665f4c"/>
      <path d="m-4-23 14 3 4 18 6 1m-24-20 8 3L3-2h5" fill="none" stroke="#364b48" strokeWidth="4.4"/>
      <path d="M-9-21q-2-10 0-18l6-4 5 3 3 17-4 4Z" fill="currentColor" stroke="#344947" strokeWidth="1.3"/>
      <path d="m1-37 2 10 9 4" fill="none" stroke="#c68860" strokeWidth="3.7"/>
      <circle cx="-2" cy="-47" r="5.4" fill="#c68860"/>
      <path d="M-8-47q0-9 9-7l3 5 3 1Z" fill="#d7a24f" stroke="#856f48"/>
    </g>}
    <path d="M-11-23h49v5h-49Zm4 5h4v19h-4Zm36 0h4v19h-4Z" fill="#968466" stroke="#6f705c" strokeWidth="1.3"/>
    <path d="M-2-25v-6H9v6m5 0v-10h12v10" fill="#d7b87d" stroke="#897c5e"/><path d="M-3-26h13m4-6h12" stroke="#edcea1"/>
    {activity === 'removing' && <path d="M24-41H3m6-5-6 5 6 5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>}
  </>;
}

function Workshop({lesson,simulation,frame,givens,playing,width,schematic,unit,onSelectActor}:Props) {
  const labelScale = useDisplayLabelScale();
  const cols = Math.max(1, Math.min(lesson.scene.actors.length, Math.floor(width/(135*labelScale))));
  const cell = (width-26)/cols;
  const rows = Math.max(1,Math.ceil(lesson.scene.actors.length/cols));
  const band = 52+18*(labelScale-1);
  const rowHeight = 128+32*(labelScale-1);
  const independent = lesson.scene.independentStocks;
  const height = (independent ? 76 : 115) + rows*rowHeight+18*(labelScale-1);
  const amount = frame.stock ?? q(0);
  const singleJob = simulation.extent.cmp(1) === 0 && displayUnit(lesson.scene.unit, 'en') === 'job';
  const progress = (value: Rational) => singleJob ? tr('{{0}} из 1', '{{0}} of 1', value.toString()) : quantityReading(value,unit);
  const contribution = (value: Rational) => lesson.scene.finiteWork && !singleJob
    ? workContributionReading(value,unit) : progress(value);
  const full = Math.min(1, Math.max(0,amount.div(simulation.extent).toNumber()));
  return <svg className="mp-scene-plate" data-testid="scene-plate" role="img" aria-label={lesson.title} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <Room width={width} height={height} schematic={schematic} tank={false}/>
    {lesson.scene.actors.map((actor,i) => {
      const px = 13+cell*(i%cols+.5);
      const py = 117+rowHeight*Math.floor(i/cols);
      const state = frame.actors[i];
      const activity = state.workActivity!;
      const amountText = !playing && (givens ? givens.actor(actor.id,frame.time)?.position : contribution(state.position));
      return <g key={actor.id} data-work-activity={activity} data-scene-actor={actor.id} transform={`translate(${px} ${py})`} style={{color:schematic ? seriesColor(actor.color) : actor.color}} onClick={() => onSelectActor?.(actor.id)} className={onSelectActor?'mp-plate-pick':undefined}>
        {!schematic ? <Workbench activity={activity}/> : <g fill="currentColor" transform="translate(0 -22)">
          <ActorMark index={i} radius={11}/>
          <path d={activity === 'adding' ? 'M-5 0H5M0-5V5' : activity === 'removing' ? 'M-5 0H5' : 'M-3-4v8m6-8v8'}
            fill="none" stroke="var(--plate-card)" strokeWidth="2.6"/>
        </g>}
        <foreignObject x={-cell/2+2} y={schematic ? -5 : 8} width={cell-4} height={45*labelScale}>
          <div className="mp-work-caption">
            <strong>{actor.name}</strong>
            <span>{activityLabel(activity)}{amountText && ' · '+amountText}</span>
          </div>
        </foreignObject>
        {independent && <g data-work-progress={actor.id} transform={`translate(${-cell*.39} ${55*labelScale})`}>
          <rect width={cell*.78} height="6" rx="3" fill="var(--plate-card, #f8f4e3)" stroke="var(--plate-axis, #9b9e86)"/>
          <rect width={cell*.78*Math.max(0, Math.min(1,state.position.div(simulation.extent).toNumber()))} height="6" rx="3" fill="currentColor"/>
        </g>}
        <rect x="-46" y="-57" width="92" height="85" fill="transparent"/>
      </g>;
    })}
    {!independent && <g>
    <rect x="17" y={height-band} width={width-34} height={band-13} rx="5" fill="var(--plate-card, #f8f4e3)" stroke="var(--plate-axis, #b6b69c)"/>
    <text className="mp-plate-mark" x="29" y={height-35}>{frame.orderComplete && !givens ? tr('Заказ готов', 'Order complete') : tr('Выполнено', 'Work completed')}</text>
    {!playing && <text className="mp-plate-readout" x={width-29} y={height-35} textAnchor="end">{givens ? givens.stock(frame.time) : progress(amount)}</text>}
    <rect x="29" y={height-27} width={width-58} height="5" stroke={schematic ? 'var(--plate-axis)' : 'none'} strokeWidth="1.5" fill="var(--plate-card, #d8decc)"/><rect x="29" y={height-27} width={(width-58)*full} height="5" fill="var(--plate-accent, #418b7c)"/>
    </g>}
  </svg>;
}

export function StockPlate(props: Props) {
  if (props.lesson.scene.environment === 'tank' && props.lesson.scene.independentStocks) {
    const columns = Math.min(props.lesson.scene.actors.length, Math.max(1, Math.floor(props.width / 265)));
    return <div className="mp-fill-experiments" role="group" aria-label={tr('Наполнение отдельных ёмкостей', 'Filling separate tanks')}
      style={{display:'grid', gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))',gap:8}}>
      {props.lesson.scene.actors.map((actor, index) => <section key={actor.id} aria-label={actor.name}>
        <h3>{actor.name}</h3>
        <Tank {...props} width={(props.width - 8*(columns-1))/columns} vesselIndex={index}/>
      </section>)}
    </div>;
  }
  return props.lesson.scene.environment === 'tank' ? <Tank {...props}/> : <Workshop {...props}/>;
}
