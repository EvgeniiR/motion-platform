import type { ReactElement } from 'react'
import { withAppLocale } from '../i18n/locale'
import { tr } from '../i18n/messages'
import type { TeachingDiagramProps } from './teachingDiagramTypes'
import { workTeachingModel, type JointWork, type WorkTeachingModel } from './workTeachingModel'
import './workTeachingDiagram.css'

type Trials = Extract<WorkTeachingModel, {kind:'trials'}>
type Durations = Extract<WorkTeachingModel, {kind:'durations'}>
type Phases = Extract<WorkTeachingModel, {kind:'phases'}>
type EqualOutput = Extract<WorkTeachingModel, {kind:'equal-output'}>

function TrialRoster({actors,runs,unitsLabel,rateLabel,activeLabel,idleLabel}: Trials) {
  return <table className={'work-teaching__trials' + (rateLabel ? ' work-teaching__trials--rates' : '')}>
    <thead><tr>
      {actors.map((name,i) => <th key={i} scope="col">{name}</th>)}
      <th scope="col">{unitsLabel}</th>
      {rateLabel && <th scope="col">{rateLabel}</th>}
    </tr></thead>
    <tbody>{runs.map(({active,time},i) => <tr key={i} className={active.length === actors.length ? 'work-teaching__joint' : undefined}>
      {actors.map((_,actor) => {
        const works = active.includes(actor)
        return <td key={actor} aria-label={works ? activeLabel : idleLabel}>
          <span className={works ? 'work-teaching__working' : 'work-teaching__idle'} aria-hidden="true"/>
        </td>
      })}
      <td>{time ?? '?'}</td>
      {rateLabel && <td><span className="work-teaching__trials-rate"/></td>}
    </tr>)}</tbody>
  </table>
}

function DurationComparison({runs,gap,longer,together,commonStart,language}: Durations & Pick<TeachingDiagramProps,'language'>) {
  const {start,axis,finish,interval} = withAppLocale(language,() => ({
    start:commonStart ? tr('Общий старт','Common start') : tr('От начала каждой работы','From each start'),
    axis:tr('Время →','Time →'),
    finish:tr('Готово','Finish'),
    interval:tr('Разница времён','Time difference'),
  }))
  return <>
    <div className="work-teaching__duration">
      <div className="work-teaching__duration-row">
        <span className="work-teaching__duration-axis"><span>{start}</span><span>{axis}</span></span>
      </div>
      {runs.map(({label,detail,time},i) => <div className="work-teaching__duration-row" key={i}>
        <span className="work-teaching__label">{label}{detail && <small>{detail}</small>}</span>
        <span className="work-teaching__duration-track">
          <span className={'work-teaching__bar' + (longer === undefined || longer === i ? ' work-teaching__bar--full' : '')}>
            {time && <span>{time}</span>}<span className="work-teaching__duration-finish">{finish}</span>
          </span>
        </span>
      </div>)}
      {gap && longer !== undefined && <div className="work-teaching__duration-row">
        <span className="work-teaching__duration-track">
          <span className="work-teaching__duration-interval" aria-label={interval + ' ' + gap}>{gap}</span>
        </span>
      </div>}
    </div>
    {longer === undefined && gap && <p className="work-teaching__note">{interval + ' · ' + gap}</p>}
    {together && <div className="work-teaching__matching work-teaching__matching--joint">
      <span className="work-teaching__matching-time">{together.timeLabel}</span>
      {runs.map(({label},i) => <div key={i} className="work-teaching__matching-row">
        <span className="work-teaching__label">{label}</span>
      </div>)}
      <JointResult total={together.total}/>
    </div>}
  </>
}

function PhaseTimeline({start,change,finish,runs,conditional}: Phases) {
  return <div className={'work-teaching__timeline' + (!change ? ' work-teaching__timeline--single' : '')}>
    <div className="work-teaching__timeline-axis">
      <span>{start}</span><span>{change}</span><span>{finish}</span>
    </div>
    {runs.map(({label,before,after},i) => <div className="work-teaching__phase-row" key={i}>
      <span className="work-teaching__label">{label}</span>
      {change && <span className={'work-teaching__phase' + (before ? '' : ' work-teaching__phase--idle')}>{before}</span>}
      <span className={'work-teaching__phase work-teaching__phase--finish' + (conditional ? ' work-teaching__phase--conditional' : '')}>
        {after}
      </span>
    </div>)}
  </div>
}

function JointResult({total}: Pick<JointWork,'total'>) {
  return <div className="work-teaching__matching-result">
    <span className="work-teaching__matching-merge" aria-hidden="true"><span>?</span><span>?</span></span>
    <span>{total.label}{total.amount && <strong>{total.amount}</strong>}</span>
  </div>
}

function EqualOutputTable({runs,jointTime,contributionLabel,total,language}: EqualOutput & Pick<TeachingDiagramProps,'language'>) {
  const {worker,timing,multiplier,sum,unknown} = withAppLocale(language,() => ({
    worker:tr('Кто','Worker'),
    timing:tr('Проба → вдвоём','Trial → together'),
    multiplier:tr('Множитель','Multiplier'),
    sum:tr('Сумма вкладов','Combined output'),
    unknown:tr('неизвестно','unknown'),
  }))
  return <table className="work-teaching__scaling">
    <thead><tr>
      <th scope="col">{worker}</th>
      <th scope="col">{timing}</th>
      <th scope="col">{multiplier}</th>
      <th scope="col">{contributionLabel}</th>
    </tr></thead>
    <tbody>{runs.map(({label,time},i) => <tr key={i}>
      <th scope="row">{label}</th>
      <td className="work-teaching__scaling-time">{time} → {jointTime}</td>
      <td className="work-teaching__scaling-factor" aria-label={unknown}>
        × <span className="work-teaching__scaling-blank"/> →
      </td>
      <td aria-label={unknown}><span className="work-teaching__scaling-blank"/></td>
    </tr>)}</tbody>
    <tfoot><tr><th scope="row" colSpan={3}>{sum}</th><td><strong>{total}</strong></td></tr></tfoot>
  </table>
}

function SwapAssignments({stages}: Extract<WorkTeachingModel,{kind:'task-swap'}>) {
  return <div className="work-teaching__swap">
    {stages.map(({label,assignments}) => <table key={label}>
      <caption>{label}</caption>
      <tbody>{assignments.map(({actor,task}) => <tr key={actor}><th scope="row">{actor}</th><td>{task}</td></tr>)}</tbody>
    </table>)}
  </div>
}

export function WorkTeachingDiagram(props: TeachingDiagramProps): ReactElement | null {
  const diagram = withAppLocale(props.language, () => workTeachingModel(props))
  if (!diagram) return null
  const timeline = diagram.kind === 'durations' || diagram.kind === 'phases'
  const scale = props.language === 'ru' ? 'без масштаба' : 'not to scale'
  return <figure className="problem-schematic teaching-diagram work-teaching" data-schematic="work" data-work-diagram={diagram.kind}>
    <figcaption>{diagram.title}{timeline && <small>{scale}</small>}</figcaption>
    {diagram.kind === 'trials' && <TrialRoster {...diagram}/>}
    {diagram.kind === 'durations' && <DurationComparison {...diagram} language={props.language}/>}
    {diagram.kind === 'phases' && <PhaseTimeline {...diagram}/>}
    {diagram.kind === 'equal-output' && <EqualOutputTable {...diagram} language={props.language}/>}
    {diagram.kind === 'task-swap' && <SwapAssignments {...diagram}/>}
    {diagram.notes?.map((line,i) => <p className="work-teaching__note" key={i}>{line}</p>)}
  </figure>
}
