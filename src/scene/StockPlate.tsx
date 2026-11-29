import { useDisplayLabelScale } from '../display/DisplayPreferences';
import { ActorMark } from './ActorMark';
import { seriesColor } from './seriesColor';
import { memo, useId } from 'react';
import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import type { Frame, Simulation } from '../domain/simulation';
import { Figure } from './Figures';
import { pausedReading } from '../timeline/readings';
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

function Tank({lesson, simulation, frame, givens, playing, width, unit, schematic, onSelectActor}: Props) {
  const id = useId();
  const labelScale = useDisplayLabelScale();
  const height = 274+30*(labelScale-1);
  const amount = frame.stock ?? q(0);
  const top = 85;
  const bottom = 223;
  const x = width < 440 ? 28 : width*.15;
  const w = width - 2*x-43*labelScale;
  const overflow = frame.tankFlow?.overflow;
  const dryWithoutSupply = frame.tankFlow?.dry && !frame.actors.some(actor => actor.rate.cmp(0) > 0);
  const level = Math.max(0,Math.min(1,amount.div(simulation.extent).toNumber()));
  const y = bottom - level * (bottom-top);
  return <svg className="mp-scene-plate" data-testid="scene-plate" role="img" aria-label={lesson.title} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <Room width={width} height={height} schematic={schematic} tank/>
    <defs>{schematic
      ? <pattern id={id+'water'} width="22" height="12" patternUnits="userSpaceOnUse">
          <rect width="22" height="12" fill="var(--plate-water)"/>
          <path d="M4 7h8" stroke="var(--plate-waterline)" strokeOpacity=".46" strokeWidth="1.6"/>
        </pattern>
      : <linearGradient id={id+'water'} x2="0" y2="1"><stop stopColor="#8bc3b7"/><stop offset="1" stopColor="#51958e"/></linearGradient>}
    </defs>
    <path d={`M${x-3} ${bottom+6}h${w+6}l8 6h${-w-11}Z`} fill="var(--plate-track, #a3ac98)"/>
    <rect x={x} y={top} width={w} height={bottom-top} fill={schematic ? 'var(--plate-card, #f5f7ee)' : '#d3e4d9'} fillOpacity="var(--plate-label-opacity, .9)"/>
    <rect x={x} y={y} width={w} height={bottom-y} fill={`url(#${id}water)`}/>
    {level > 0 && <path className="mp-waterline" d={`M${x} ${y}h${w}`} stroke="var(--plate-waterline, #3d857e)" strokeWidth={schematic ? 3 : 2}/>}
    {!schematic && <g fill="none" stroke="#eff1d9" opacity=".55" strokeWidth="2"><path d={`M${x+8} ${top+7}v${bottom-top-19}m5-49v20m${w-25} -74v77`}/></g>}
    <path d={`M${x} ${top-4}v${bottom-top+4}h${w}V${top-4}`} stroke="var(--plate-waterline, #627c6e)" strokeWidth="5" fill="none"/>
    <path d={`M${x-3} ${top}h${w+6}`} stroke="var(--plate-axis, #839b88)" strokeWidth="2"/>
    {overflow && overflow.cmp(0) > 0 && <g data-overflow={overflow.toString()} transform={`translate(${x} ${top})`} aria-label="Перелив через край">
      {schematic ? <path d="M12 -1H-3q-11 0-11 12v29m-5-7 5 8 5-8" fill="none"
        stroke="var(--plate-waterline, #246e70)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/> : <>
        <path d="M18 -1C6 -1 -2 -5 -8 -1S-15 9 -16 21l-1 21 4 15 1-28 3 10 1-20C-6 6 -4 2 9 2Z"
          fill="var(--plate-water, #5baba6)" stroke="var(--plate-waterline, #397a7b)" strokeWidth="1.2"/>
        <path d="M1 -1q-11-1-13 16l-2 15" fill="none" stroke="#e7f4e8" strokeWidth="1.5"/>
        <path d="M-15 61q-5 8-1 9t1-9m5-17q-4 5-1 6t1-6" fill="var(--plate-waterline, #3d8482)"/>
      </>}
    </g>}
    <g className="mp-plate-axis">{[0,.25,.5,.75,1].map(f => {
      const ay = bottom-f*(bottom-top);
      return <g key={f}><path d={`M${x+w+1} ${ay}h7`} stroke="var(--plate-axis, #536c5d)" strokeWidth="var(--plate-axis-width, 1)"/><text x={x+w+12} y={ay+4*labelScale}>{measure(simulation.extent.mul(f))}</text></g>;
    })}<text x={x+w+12} y={top-13*labelScale}>{unit}</text></g>
    {lesson.scene.actors.map((actor,i) => {
      const px = x + w*(i+.5)/(lesson.scene.actors.length||1);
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
    {!playing && <text x={x+w/2} y={bottom+30*labelScale} textAnchor="middle" className="mp-plate-readout">{givens ? givens.stock(frame.time) : pausedReading(amount)+' '+unit}</text>}
  </svg>;
}

function Workshop({lesson,simulation,frame,givens,playing,width,schematic,unit,onSelectActor}:Props) {
  const labelScale = useDisplayLabelScale();
  const cols = Math.max(1, Math.min(lesson.scene.actors.length, Math.floor(width/(135*labelScale))));
  const cell = (width-26)/cols;
  const rows = Math.max(1,Math.ceil(lesson.scene.actors.length/cols));
  const band = 52+18*(labelScale-1);
  const height = 115 + rows*115+18*(labelScale-1);
  const amount = frame.stock ?? q(0);
  const full = Math.min(1, Math.max(0,amount.div(simulation.extent).toNumber()));
  return <svg className="mp-scene-plate" data-testid="scene-plate" role="img" aria-label={lesson.title} viewBox={`0 0 ${width} ${height}`} style={{height}}>
    <Room width={width} height={height} schematic={schematic} tank={false}/>
    {lesson.scene.actors.map((actor,i) => {
      const px = 13+cell*(i%cols+.5);
      const py = 122+115*Math.floor(i/cols);
      const state = frame.actors[i];
      return <g key={actor.id} data-scene-actor={actor.id} transform={`translate(${px} ${py})`} style={{color:schematic ? seriesColor(actor.color) : actor.color}} onClick={() => onSelectActor?.(actor.id)} className={onSelectActor?'mp-plate-pick':undefined}>
        {!schematic ? <>
          <ellipse cx="0" cy="3" rx="48" ry="4" fill="#9fa38a" opacity=".65"/>
          <g transform="translate(-23 0) scale(1.18)"><Figure glyph="worker"/></g>
          <path d="M-11-23h49v5h-49Zm4 5h4v19h-4Zm36 0h4v19h-4Z" fill="#968466" stroke="#6f705c" strokeWidth="1.3"/>
          <path d="M-2-25v-6H9v6m5 0v-10h12v10" fill="#d7b87d" stroke="#897c5e"/><path d="M-3-26h13m4-6h12" stroke="#edcea1"/>
        </> : <g fill="currentColor" transform="translate(0 -22)"><ActorMark index={i} radius={10}/></g>}
        {schematic && <foreignObject x={-cell/2+2} y="-5" width={cell-4} height={18*labelScale}>
          <span className="mp-racer-name">{actor.name}</span>
        </foreignObject>}
        {!playing && <text className="mp-plate-mark" textAnchor="middle" y={24*labelScale}>{givens ? givens.actor(actor.id,frame.time)?.position : pausedReading(state.position)+' '+unit}</text>}
        <rect x="-46" y="-57" width="92" height="85" fill="transparent"/>
      </g>;
    })}
    <rect x="17" y={height-band} width={width-34} height={band-13} rx="5" fill="var(--plate-card, #f8f4e3)" stroke="var(--plate-axis, #b6b69c)"/>
    <text className="mp-plate-mark" x="29" y={height-35}>Выполнено</text>
    {!playing && <text className="mp-plate-readout" x={width-29} y={height-35} textAnchor="end">{givens ? givens.stock(frame.time) : pausedReading(amount)+' '+unit}</text>}
    <rect x="29" y={height-27} width={width-58} height="5" stroke={schematic ? 'var(--plate-axis)' : 'none'} strokeWidth="1.5" fill="var(--plate-card, #d8decc)"/><rect x="29" y={height-27} width={(width-58)*full} height="5" fill="var(--plate-accent, #418b7c)"/>
  </svg>;
}

export function StockPlate(props: Props) {
  return props.lesson.scene.environment === 'tank' ? <Tank {...props}/> : <Workshop {...props}/>;
}
