import type { ReactNode } from 'react'
import { resolveQuantity } from '../domain/units'
import { tr } from '../i18n/messages'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import {
  comparisonTrials, inverseTrials, measuredTrials, separateFills, tankPhases,
  type SeparateFills, type TankDifference, type TankPhase, type TankTrials,
} from './tankTeachingFacts'
import './tankTeachingDiagram.css'

function TankFigure({title,kind,children}: {title:string;kind:string;children:ReactNode}) {
  return <figure className="problem-schematic teaching-diagram tank-teaching" data-schematic="tank" data-tank-diagram={kind}>
    <figcaption>{title}</figcaption>
    {children}
  </figure>
}

function TankOutline() {
  return <svg className="tank-teaching__vessel" viewBox="0 0 42 31" aria-hidden="true"><path d="M5 4v22h32V4"/></svg>
}

function TankSchedule({lesson,premises,phases}: TeachingDiagramProps & {phases:TankPhase[]}) {
  const {scene} = lesson
  const extentRef = {kind:'scene',field:'extent'} as const
  const capacityId = typeof scene.extent === 'object' && 'param' in scene.extent ? scene.extent.param : undefined
  const capacityParameter = lesson.parameters.find(parameter => parameter.id === capacityId)
  const isDeclaredCapacity = (premises.automatic && premises.has(extentRef)) ||
    premises.catalogId && capacityParameter && /\bcapacity\b|вместимость/iu.test(capacityParameter.label)
  const capacity = isDeclaredCapacity && premises.quantity(scene.extent,scene.unit,extentRef)
  const initial = premises.quantity(scene.initialStock ?? '0',scene.unit,{kind:'scene',field:'initialStock'})
  const stock = initial ? resolveQuantity(scene.initialStock ?? '0',lesson.parameters,scene.unit) : undefined
  const maximum = capacity ? resolveQuantity(scene.extent,lesson.parameters,scene.unit) : undefined
  const level = stock && maximum && maximum.cmp(0) > 0 && stock.cmp(0) >= 0 && stock.cmp(maximum) <= 0
    ? stock.div(maximum).toNumber() : undefined
  const initialFlows = phases[0].flows
  return <TankFigure title={tr('Изменение подачи и слива','Inflow and drain schedule')} kind="schedule">
    <div className="tank-teaching__overview">
      <svg className="tank-teaching__plumbing" viewBox="0 0 88 48" aria-hidden="true">
        {level !== undefined && level > 0 && <>
          <rect className="tank-teaching__water" x="26" y={40 - 24*level} width="36" height={24*level}/>
          <path className="tank-teaching__level" d={`M26 ${40 - 24*level}h36`}/>
        </>}
        <path d="M26 16v24h36V16"/>
        {initialFlows.some(flow => flow.direction > 0) && <path d="M4 8h30v18m-4-4 4 4 4-4"/>}
        {initialFlows.some(flow => flow.direction < 0) && <>
          <path d="M55 40v4h28"/>
          {stock?.cmp(0) === 1 && <path d="M79 40l4 4-4 4"/>}
        </>}
      </svg>
      <div>
        {initial && <span>{tr('Начальный объём {{0}}', 'Initial volume {{0}}', initial)}</span>}
        {capacity && <span>{tr('Вместимость {{0}}', 'Capacity {{0}}', capacity)}</span>}
      </div>
    </div>
    <ol className="tank-teaching__phases" aria-label={tr('Моменты переключения', 'Valve switch times')}>
      {phases.map(({time,flows},i) => {
        const closed = phases[i-1]?.flows.filter(flow => !flows.some(active => active.actorId === flow.actorId)) ?? []
        return <li data-tank-phase={i} key={time ?? 'initial'}>
          <strong>{time ? tr('С {{0}} от начала','From {{0}} after the start',time) : tr('0 мин · начало','0 min · start')}</strong>
          {flows.length ? <ul>{flows.map(({actorId,name,rate,direction}) => <li data-flow={direction} key={actorId}>
            <span className="tank-teaching__sign" aria-hidden="true">{direction > 0 ? '+' : '−'}</span>
            <span>{name}<small>{direction > 0 ? tr('Приток','Inflow') : tr('Отток','Outflow')} {rate}</small></span>
          </li>)}</ul> : <span>{tr('Трубы закрыты','Pipes closed')}</span>}
          {closed.map(flow => <small key={flow.actorId} data-tank-closed={flow.actorId}>
            {closed.length === 1 && flow.direction < 0 ? tr('Слив закрыт','Drain closed')
              : closed.length === 1 ? tr('Подача перекрыта','Inlet closed') : tr('Закрыто · {{0}}','Closed · {{0}}',flow.name)}
          </small>)}
        </li>
      })}
    </ol>
  </TankFigure>
}

function FillComparison({runs,sharedCapacity,timeGap,rateGap}: SeparateFills) {
  const comparison = (gap:TankDifference,kind:'time'|'rate') => {
    const [more,less] = [runs[gap.more].label,runs[gap.less].label]
    return <div className="tank-teaching__difference" data-tank-gap={kind}>
      <span>{more}</span><strong>{tr('на {{0}} больше','{{0}} more',gap.difference)}</strong>
      <span>{tr('чем {{0}}','than {{0}}',less)}</span>
    </div>
  }
  return <TankFigure title={tr('Два отдельных опыта · без масштаба','Two separate trials · not to scale')} kind="separate-fills">
    {sharedCapacity && <p className="tank-teaching__volumes">{sharedCapacity.kind === 'equal-vessels'
      ? tr('Вместимость каждой {{0}}','Capacity of each tank {{0}}',sharedCapacity.amount)
      : tr('Вместимость одного и того же бака {{0}}','Capacity of the same tank {{0}}',sharedCapacity.amount)}</p>}
    <div className="tank-teaching__runs">
      {runs.map(({label,amount},i) => <div className="tank-teaching__run" key={i} data-tank-run={i + 1}>
        <TankOutline/>
        <div><strong>{label}</strong>{!sharedCapacity && <span>{tr('Объём опыта {{0}}','Trial volume {{0}}',amount)}</span>}</div>
      </div>)}
    </div>
    {rateGap && <div className="tank-teaching__comparison">
      <span>{tr('Расход','Flow rate')}</span>{comparison(rateGap,'rate')}
    </div>}
    {timeGap && <div className="tank-teaching__comparison">
      <span>{tr('Время','Time')}</span>{comparison(timeGap,'time')}
    </div>}
  </TankFigure>
}

function Trials({actors,rows,volume,combinedVolume,difference,filtering}: TankTrials & {filtering:boolean}) {
  const pairs = actors.length === 3 && rows.some(row => row.active.length === 2)
  const title = filtering ? tr('Опыты с фильтрами','Filtration trials')
    : pairs ? tr('Испытания пар', 'Pair trials') : tr('Отдельно и вместе','Solo and joint trials')
  const timeLabel = (time:string) => time === '?' ? <span aria-label={tr('Не указано','Not stated')}>?</span> : time
  return <TankFigure title={title} kind={pairs ? 'pair-trials' : filtering ? 'filter-trials' : 'trials'}>
    {volume && <div className="tank-teaching__volumes">
      <span>{filtering ? tr('Полная очистка {{0}}','Complete cleaning {{0}}',volume)
        : combinedVolume ? tr('В каждой пробе {{0}}','Volume per sample {{0}}',volume) : tr('В каждом опыте {{0}}','Amount per trial {{0}}',volume)}</span>
      {combinedVolume && <span>{tr('Общий опыт {{0}}','Joint trial {{0}}',combinedVolume)}</span>}
    </div>}
    <table className="tank-teaching__trials">
      <thead><tr>{actors.map(actor => <th scope="col" key={actor.id}>{actor.name}</th>)}
        <th scope="col">{tr('Время','Time')}</th></tr></thead>
      <tbody>{rows.map(({active,time}) => <tr key={active.join(',')} data-tank-trial={active.map(i => i + 1).join('+')}>
        {actors.map((actor,i) => <td key={actor.id}>
          <span role="img" className="tank-teaching__matrix-mark"
            aria-label={active.includes(i) ? tr('Работает', 'Active') : tr('Не работает', 'Inactive')}>
            {active.includes(i) ? '●' : '–'}
          </span>
        </td>)}
        <td>{active.length === actors.length && <small>{tr('Вместе','Together')}</small>} {timeLabel(time)}</td>
      </tr>)}</tbody>
    </table>
    <p className="tank-teaching__legend">{tr('● работает · – не работает','● active · – off')}</p>
    {difference && <p className="tank-teaching__gap">
      {tr('По отдельности {{0}} работает на {{1}} дольше, чем {{2}}.',
        'Working alone, {{0}} takes {{1}} longer than {{2}}.',
        actors[difference.more].name, difference.difference, actors[difference.less].name)}
    </p>}
  </TankFigure>
}

export function TankTeachingDiagram(props: TeachingDiagramProps) {
  if (props.lesson.scene.environment !== 'tank' || (!props.premises.automatic && !props.premises.catalogId)) return null
  const fills = separateFills(props)
  if (fills) return <FillComparison {...fills}/>
  const trials = comparisonTrials(props) ?? inverseTrials(props) ?? measuredTrials(props)
  if (trials) return <Trials {...trials} filtering={props.premises.catalogId === 'exercise-tank-filters'}/>
  const phases = tankPhases(props)
  if (phases && phases.some(phase => phase.flows.length)) return <TankSchedule {...props} phases={phases}/>
  return null
}
