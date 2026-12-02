import type { ReactNode } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { q, Rational, type RationalInput } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { graphAxes, GraphGrid, usePlotSize, type Axes } from '../graphAuthoring/GraphPaper'
import { tr } from '../i18n/messages'
import { proofPositionLabel } from './proofPositionLabel'
import type { GraphSpeedEvidence, ProofMoment, TrainEvidence } from '../solver/evidence'
import { chartScale } from '../timeline/chart'
import { ProofText } from './ProofText'
import { compact, exact, sceneTimeReading, timeInUnit, type SceneTimeUnit } from '../timeline/labels'
import './specialGraphMethods.css'

interface ReplayProps {
  duration: string
  onSeek?: (minutes:string) => void
  onReplayProof?: (moment:ProofMoment) => void
}

type Point = {minutes:string; value:string}
const number = (value:RationalInput) => exact(q(value))
const operand = (value:RationalInput) => q(value).cmp(0) < 0 ? '(' + number(value) + ')' : number(value)
const minute = () => tr('мин', 'min')

// A short leg late in a lesson, or far from coordinate zero, still needs a readable slope.
function plotRange(full:ReturnType<typeof chartScale>, values:Rational[]) {
  const low = values.reduce((a,b) => a.cmp(b) < 0 ? a : b)
  const high = values.reduce((a,b) => a.cmp(b) > 0 ? a : b)
  const span = high.sub(low)
  if (span.cmp(0) === 0 || span.mul(2).cmp(full.max.sub(full.min)) >= 0) return full
  const step = chartScale([span]).ticks[1]
  const origin = step.mul(new Rational(low.div(step).floor()))
  const steps = Number(-high.sub(origin).div(step).mul(-1).floor())
  const ticks = Array.from({length:steps+1}, (_, index) => origin.add(step.mul(index)))
  return {min:origin,max:ticks[ticks.length-1],ticks}
}

function readingTicks(ticks:Rational[], readings:Rational[], pixel:(n:Rational) => number, gap:number, timeUnit:SceneTimeUnit = 'min') {
  const kept:Rational[] = []
  const shortReadings = readings.filter(n => {
    const value = timeInUnit(n, timeUnit)
    return compact(value) === exact(value)
  })
  for (const value of [...shortReadings, ...ticks]) {
    if (kept.every(tick => Math.abs(pixel(value) - pixel(tick)) > gap)) kept.push(value)
  }
  return kept.sort((a,b) => a.cmp(b))
}

export function ProofGraphPaper({points, readings, ordinate, description, draw, timeUnit = 'min', label}: {
  points:Point[]; readings:Point[]; ordinate:string; description:string; draw:(axis:Axes) => ReactNode; timeUnit?:SceneTimeUnit; label?:string
}) {
  const scale = useDisplayLabelScale()
  const {wrapper,width} = usePlotSize()
  const axis = graphAxes(points,width,scale)
  axis.time = plotRange(axis.time,points.map(p => q(p.minutes)))
  axis.value = plotRange(axis.value,points.map(p => q(p.value)))
  axis.x = t => axis.left + t.sub(axis.time.min).div(axis.time.max.sub(axis.time.min)).toNumber() * (axis.right-axis.left)
  axis.y = v => axis.bottom - v.sub(axis.value.min).div(axis.value.max.sub(axis.value.min)).toNumber() * (axis.bottom-axis.top)
  axis.time.ticks = readingTicks(axis.time.ticks,readings.map(p => q(p.minutes)),axis.x,44*scale,timeUnit)
  axis.value.ticks = readingTicks(axis.value.ticks,readings.map(p => q(p.value)),axis.y,20*scale)
  return <div ref={wrapper} className="special-plot">
    <div className="ms-axis-names"><span>{ordinate}</span><span>{tr('Время t, {{0}}', 'Time t, {{0}}', displayUnit(timeUnit))}</span></div>
    <svg viewBox={`0 0 ${axis.width} ${axis.height}`} role="img" aria-label={label ?? tr('Графическое решение', 'Solution graph')}>
      <desc>{description}</desc>
      <g className="special-grid"><GraphGrid axis={axis} labelScale={scale} timeLabel={time => compact(timeInUnit(time, timeUnit))}/></g>
      {draw(axis)}
    </svg>
  </div>
}

function PointMark({axis, point, letter, lower = false}: {axis:Axes; point:Point; letter:string; lower?:boolean}) {
  const x = axis.x(q(point.minutes)), y = axis.y(q(point.value))
  const towardsLeft = x > (axis.left + axis.right)/2
  return <g className="special-point" data-coordinate={point.minutes + ',' + point.value}>
    <line x1={x} x2={x} y1={y} y2={axis.bottom}/>
    <circle cx={x} cy={y} r={5}/>
    <text textAnchor={towardsLeft ? 'end' : 'start'} x={x+(towardsLeft ? -8 : 8)}
      y={y+(lower && y+22 < axis.bottom ? 20 : -8)}>{letter}</text>
  </g>
}

function Reading({point, letter, unit, moment, caption=moment.caption, duration, onReplayProof, onSeek, timeUnit = 'min'}: ReplayProps & {
  point:Point; letter:string; unit:string; moment:ProofMoment; caption?:string; timeUnit?:SceneTimeUnit
}) {
  const label = tr('{{0}} · {{1}}\u00a0{{2}} · {{3}}\u00a0{{4}}', '{{0}} · {{1}}\u00a0{{2}} · {{3}}\u00a0{{4}}',
    letter, exact(timeInUnit(q(point.minutes), timeUnit)), displayUnit(timeUnit), number(point.value), unit)
  const content = <><strong>{caption}</strong><span>{label}</span></>
  if (onReplayProof || (onSeek && q(point.minutes).cmp(duration) <= 0))
    return <button type="button" data-proof-knot={point.minutes}
      aria-label={tr('Перейти к моменту · {{0}} · {{1}}', 'Go to this time · {{0}} · {{1}}', caption, label)}
      onClick={() => onReplayProof ? onReplayProof(moment) : onSeek?.(point.minutes)}>{content}</button>
  return <div>{content}</div>
}

export function GraphSlopeFigure({evidence, ...replay}: ReplayProps & {evidence:GraphSpeedEvidence}) {
  const {from,to,quantity,unit,rateUnit,period,name} = evidence
  const position = quantity === 'position'
  const symbol = position ? 'x' : 's'
  const delta = q(to.value).sub(from.value), dt = q(to.minutes).sub(from.minutes)
  const slope = delta.div(dt)
  const perMinute = unit + '/' + minute()
  const first = tr('Начало участка', 'Start of the segment'), last = tr('Конец участка', 'End of the segment')
  const changes = tr('От A до B проходит {{0}} − {{1}} = {{2}} мин.', 'From A to B, {{0}} − {{1}} = {{2}} min elapse.',
    number(to.minutes), operand(from.minutes), number(dt))
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure">
      <ProofGraphPaper points={[from,to]} readings={[from,to]} ordinate={(position ? tr('Координата x', 'Position x') : tr('Путь s', 'Distance s')) + ', ' + unit}
        description={tr('Заданный участок {{0}} от A ({{1}}; {{2}}) до B ({{3}}; {{4}}).',
          'The given segment for {{0}} runs from A ({{1}}, {{2}}) to B ({{3}}, {{4}}).',name,number(from.minutes),number(from.value),number(to.minutes),number(to.value))}
        draw={axis => {
          const x1 = axis.x(q(from.minutes)), y1 = axis.y(q(from.value))
          const x2 = axis.x(q(to.minutes)), y2 = axis.y(q(to.value))
          return <>
            <path className="special-triangle" d={`M ${x1} ${y1} H ${x2} V ${y2} Z`}/>
            <line className="special-line" x1={x1} x2={x2} y1={y1} y2={y2}/>
            <PointMark axis={axis} point={from} letter="A" lower/>
            <PointMark axis={axis} point={to} letter="B"/>
          </>
        }}/>
      <div className="ms-knots">
        <Reading {...replay} point={from} letter="A" unit={unit} moment={{minutes:from.minutes,caption:first}}/>
        <Reading {...replay} point={to} letter="B" unit={unit} moment={{minutes:to.minutes,caption:last}}/>
      </div>
    </div>
    <div className="cp-evidence-reading">
      <p>{changes} {position ? tr('За это время координата меняется на', 'The change in position is') : tr('За это время пройден путь', 'The distance travelled during this time is')}
        {' '}{number(to.value)} − {operand(from.value)} = {number(delta)} {unit}.</p>
      <p>{tr('Наклон отрезка AB равен', 'The slope of AB is')} Δ{symbol}/Δt = {number(delta)} ÷ {number(dt)} = {number(slope)} {perMinute}.
        {' '}{slope.cmp(0) === 0 ? tr('Участок горизонтальный, участник стоит.', 'The segment is horizontal, so the participant is stationary.')
          : position && (slope.cmp(0) < 0 ? tr('Координата убывает. Для скорости берём модуль наклона.', 'Position decreases. Take the magnitude of the slope to find the speed.')
            : (position ? tr('Координата возрастает, поэтому скорость равна наклону.', 'Position increases, so the speed equals the slope.')
              : tr('Скорость равна наклону графика пути.', 'The speed equals the slope of the distance graph.')))}</p>
      {period === 60 && <p><ProofText text={tr('В часе 60 минут, поэтому скорость равна {{0}} × 60 = {{1}} {{2}}.',
        'There are 60 minutes in an hour, so the speed is {{0}} × 60 = {{1}} {{2}}.', number(slope.abs()), number(evidence.speed), rateUnit)}/></p>}
      {period === 1 && slope.cmp(0) < 0 && <p><ProofText text={tr('Скорость равна |{{0}}| = {{1}} {{2}}.',
        'The speed is |{{0}}| = {{1}} {{2}}.', number(slope), number(evidence.speed), rateUnit)}/></p>}
    </div>
  </div>
}

function crossingCalculation(evidence:TrainEvidence, point:Point, leftEnd:boolean) {
  // Use the line arriving at the crossing. A train can stop or turn at that very instant.
  const segment = evidence.segments.filter(s => q(s.minutes).cmp(point.minutes) < 0).at(-1) ?? evidence.segments[0]
  const initial = leftEnd ? q(segment.right).sub(evidence.length) : q(segment.right)
  const rate = q(segment.perMinute).div(60), start = q(segment.minutes)
  const arrival = sceneTimeReading(point.minutes,'s')
  if (start.cmp(point.minutes) === 0 || rate.cmp(0) === 0) return 't = ' + arrival
  const speed = number(rate)
  const divisor = rate.cmp(0) < 0 || speed.includes('/') ? '(' + speed + ')' : speed
  const delta = '(' + number(point.value) + ' − ' + operand(initial) + ') ÷ ' + divisor
  return 't = ' + (start.cmp(0) === 0 ? '' : number(timeInUnit(start,'s')) + ' + ') + delta + ' = ' + arrival
}

export function trainContactCaptions(evidence:TrainEvidence) {
  const leftFirst = evidence.direction === -1
  return {
    entry:leftFirst
      ? tr('Передний (левый) конец у отметки «{{0}}»', 'Front (left) end at “{{0}}”',evidence.entryName)
      : tr('Передний (правый) конец у отметки «{{0}}»', 'Front (right) end at “{{0}}”',evidence.entryName),
    exit:leftFirst
      ? tr('Задний (правый) конец минует отметку «{{0}}»', 'Rear (right) end clears “{{0}}”',evidence.exitName)
      : tr('Задний (левый) конец минует отметку «{{0}}»', 'Rear (left) end clears “{{0}}”',evidence.exitName),
  }
}

export function TrainPassageReading({evidence,graph=false}: {evidence:TrainEvidence; graph?:boolean}) {
  const {segments,length,unit,entryName,exitName} = evidence
  const leftFirst = evidence.direction === -1
  const entry = {minutes:evidence.entry,value:evidence.entryLevel}, exit = {minutes:evidence.exit,value:evidence.exitLevel}
  const elapsed = q(exit.minutes).sub(entry.minutes)
  const initial = q(segments[0].right)
  return <div className="cp-evidence-reading">
    {evidence.origin === 'entry' && <p>{tr('Начало координат — у отметки въезда.', 'Measure positions from the entry landmark.')}</p>}
    <p>{tr('В начале правый конец поезда находится на отметке {{0}} {{1}}, левый — на длину поезда левее: {{0}} − {{2}} = {{3}} {{1}}.', 'The right end starts at {{0}} {{1}}. The left end is one train length to its left: {{0}} − {{2}} = {{3}} {{1}}.',number(initial),unit,number(length),number(initial.sub(length)))}</p>
    {segments.map((s,i) => {
      const next = segments[i+1], rate = q(s.perMinute).div(60)
      const direction = rate.cmp(0)>0 ? tr('вправо','to the right') : tr('влево','to the left')
      const start = tr('С {{0}}', 'From {{0}}',sceneTimeReading(s.minutes,'s'))
      return <p key={s.minutes}>{rate.cmp(0) === 0
        ? tr('{{0}} поезд стоит, координаты обоих концов постоянны.', '{{0}} the train is stationary. Both ends keep their positions.',start)
        : tr('{{0}} поезд движется {{1}} со скоростью {{2}}.', '{{0}} the train moves {{1}} at {{2}}.',start,direction,s.speedReading ?? (number(rate.abs())+' '+unit+'/'+displayUnit('s')))}{' '}
        {next && rate.cmp(0) !== 0 && tr('К {{0}} правый конец дойдёт до отметки {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}, а левый — до {{5}} − {{7}} = {{8}} {{6}}.', 'At {{0}} the right end reaches {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}, and the left end reaches {{5}} − {{7}} = {{8}} {{6}}.',sceneTimeReading(next.minutes,'s'),number(s.right),rate.cmp(0)>0 ? '+' : '−',number(rate.abs()),number(timeInUnit(q(next.minutes).sub(s.minutes),'s')),number(next.right),unit,number(length),number(q(next.right).sub(length)))}</p>
    })}
    {graph && <p>{tr('Откладываем по горизонтали время, по вертикали — координату. За каждую секунду обе координаты меняются одинаково, поэтому на каждом этапе отрезки параллельны. При изменении скорости меняется их наклон.', 'Plot time horizontally and position vertically. Both positions change by the same amount each second, so the lines are parallel in each phase. A change in speed changes both slopes.')}</p>}
    <p>{graph && <strong>A. </strong>}{leftFirst ? tr('Левый конец доходит до отметки', 'The left end reaches') : tr('Правый конец доходит до отметки', 'The right end reaches')} {tr('«{{0}}»', '“{{0}}”',entryName)} ({number(entry.value)} {unit}).
      {' '}{crossingCalculation(evidence,entry,leftFirst)}.</p>
    <p>{graph && <strong>B. </strong>}{leftFirst ? tr('Правый конец доходит до отметки', 'The right end reaches') : tr('Левый конец доходит до отметки', 'The left end reaches')} {tr('«{{0}}»', '“{{0}}”',exitName)} ({number(exit.value)} {unit}).
      {' '}{tr('Теперь последний вагон прошёл отметку.', 'The last carriage has now cleared the landmark.')} {crossingCalculation(evidence,exit,!leftFirst)}.</p>
    <p>{tr('Время прохождения равно', 'The passage time is')} {number(timeInUnit(q(exit.minutes),'s'))} − {number(timeInUnit(q(entry.minutes),'s'))} = {sceneTimeReading(elapsed,'s')}.</p>
  </div>
}

export function TrainPassageGraph({evidence, ...replay}: ReplayProps & {evidence:TrainEvidence}) {
  const {segments,length,entryLevel,exitLevel,entryName,exitName,entryMoment,exitMoment,unit} = evidence
  const entry = {minutes:evidence.entry,value:entryLevel}, exit = {minutes:evidence.exit,value:exitLevel}
  const last = segments[segments.length-1]
  const right = [...segments.map(s => ({minutes:s.minutes,value:s.right})), {
    minutes:exit.minutes, value:q(last.right).add(q(exit.minutes).sub(last.minutes).mul(last.perMinute)).toString(),
  }]
  const left = right.map(p => ({minutes:p.minutes,value:q(p.value).sub(length).toString()}))
  const captions = trainContactCaptions(evidence)
  const oneMark = entryMoment.markId === exitMoment.markId
  const leftFirst = evidence.direction === -1
  const leftLabel = tr('Левый конец', 'Left end'), rightLabel = tr('Правый конец', 'Right end')
  const levels = oneMark ? [{name:entryName, value:entryLevel}] : [{name:entryName,value:entryLevel},{name:exitName,value:exitLevel}]
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure">
      <ProofGraphPaper points={[...left,...right,entry,exit]} readings={[entry,exit]} ordinate={proofPositionLabel(evidence)} timeUnit="s"
        description={tr('A — первый конец у отметки «{{0}}», B — последний конец у отметки «{{1}}».',
          'At A the leading end reaches “{{0}}”. At B the trailing end clears “{{1}}”.',entryName,exitName)}
        draw={axis => <>
          {levels.map(level => <line key={level.name + level.value} className="special-level" data-level={level.value}
            x1={axis.left} x2={axis.right} y1={axis.y(q(level.value))} y2={axis.y(q(level.value))}/>)}
          {[left,right].map((points,i) => <polyline key={i} className={'special-line' + (i ? ' special-right' : '')}
            aria-label={i ? rightLabel : leftLabel} points={points.map(p => axis.x(q(p.minutes))+','+axis.y(q(p.value))).join(' ')}/>)}
          {segments.slice(1).map(s => <g key={s.minutes} data-stage-time={s.minutes}>
            <title>{tr('Смена скорости при t = {{0}}', 'Speed changes at t = {{0}}', sceneTimeReading(s.minutes, 's'))}</title>
            {[q(s.right), q(s.right).sub(length)].map((value,i) => <circle key={i} cx={axis.x(q(s.minutes))}
              cy={axis.y(value)} r={3.4} className={i ? 'special-left-knot' : 'special-right-knot'}/>)}
          </g>)}
          <PointMark axis={axis} point={entry} letter="A" lower={leftFirst}/>
          <PointMark axis={axis} point={exit} letter="B"/>
        </>}/>
      <ul className="ms-lines special-legend">
        <li><i className="special-left-key"/>{leftLabel}</li><li><i className="special-right-key"/>{rightLabel}</li>
        {levels.map(level => <li key={level.name + level.value}><i className="special-level-key"/>{level.name} · {number(level.value)} {unit}</li>)}
      </ul>
      <div className="ms-knots">
        <Reading {...replay} point={entry} letter="A" unit={unit} moment={entryMoment} caption={captions.entry} timeUnit="s"/>
        <Reading {...replay} point={exit} letter="B" unit={unit} moment={exitMoment} caption={captions.exit} timeUnit="s"/>
      </div>
    </div>
    <TrainPassageReading evidence={evidence} graph/>
  </div>
}
