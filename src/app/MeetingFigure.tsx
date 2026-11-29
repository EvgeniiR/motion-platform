import { useLayoutEffect, useRef, useState } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import type { PiecewiseEvidence, ProofMoment, ProofSeries } from '../solver/evidence'
import { chartScale, decimalMagnitude } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import { Icon } from './ui'
import './meetingFigure.css'

type Meeting = Extract<PiecewiseEvidence, {kind:'meeting'|'catch'}>
const n = (value:string) => exact(q(value))

function MeetingPlot({evidence}: {evidence:Meeting}) {
  const container = useRef<SVGSVGElement>(null)
  const [width,setWidth] = useState(480)
  const labelScale = useDisplayLabelScale()
  useLayoutEffect(() => {
    const element = container.current
    if (!element) return
    const measure = () => setWidth(Math.max(1,element.getBoundingClientRect().width))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const {rows,series,continuation} = evidence
  const answer = rows[rows.length-1]
  const points = continuation ? [...rows,continuation] : rows
  const end = q(points[points.length-1].minutes)
  const time = q(answer.minutes), position = q(answer.values[0])
  const height = Math.max(220,Math.min(335,width*.55))
  const fontSize = Math.min(18,Math.max(13,width/36)) * labelScale
  const scale = chartScale(points.flatMap(point => point.values.map(value => q(value))), 6)
  const labelWidth = (label:string) => fontSize * (.65 * label.length + .3)
  const axisLabel = (value:Rational) => labelWidth(exact(value)) < width*.27 ? exact(value) : '≈'+compact(value)
  const positionLabels = [...scale.ticks.map(compact),axisLabel(position)]
  const left = Math.min(width*.33,Math.max(...positionLabels.map(labelWidth)) + 9)
  const right = width - Math.min(width*.18,Math.max(labelWidth(axisLabel(time))/2 + 3,18))
  const top = fontSize, bottom = height - fontSize * 1.7
  const x = (value:Rational) => left + value.div(end).toNumber()*(right-left)
  const y = (value:Rational) => bottom - value.sub(scale.min).div(scale.max.sub(scale.min)).toNumber()*(bottom-top)
  const cx = x(time), cy = y(position)
  const ticks = chartScale([end],5).ticks.filter(tick => tick.cmp(end)<=0)
  // Keep the exact meeting time and stage boundaries legible even on a narrow board or phone.
  const timeTicks:Rational[] = []
  for (const tick of [time, q(0), ...rows.filter(row => row.reason === 'stage').map(row => q(row.minutes)), ...ticks, end]) {
    if (timeTicks.every(other => Math.abs(x(other)-x(tick)) > (labelWidth(axisLabel(other))+labelWidth(axisLabel(tick)))/2+6)) timeTicks.push(tick)
  }
  const xTitle = tr('Время t, мин', 'Time t, min')
  const yTitle = tr('Координата x, {{0}}', 'Position x, {{0}}', evidence.unit)
  return <div className="mf-plot">
    <div className="mf-axis-name">{yTitle}</div>
    <svg ref={container} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={tr('Графическое решение', 'Solution graph')} style={{fontSize}}>
      <desc>{tr('По горизонтали — время в минутах, по вертикали — координата в {{0}}. Линии пересекаются при t = {{1}} мин и x = {{2}} {{0}}.', 'The horizontal axis shows time in minutes and the vertical axis shows position in {{0}}. The lines meet at t = {{1}} min, x = {{2}} {{0}}.', evidence.unit,n(answer.minutes),n(answer.values[0]))}</desc>
      {scale.ticks.map(tick => <g className="mf-tick" key={tick.toString()}>
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)}/>
        {Math.abs(y(tick)-cy)>fontSize*1.2 && <text textAnchor="end" x={left-7} y={y(tick)} dy=".34em">{compact(tick)}</text>}
      </g>)}
      {timeTicks.map(tick => <g className="mf-tick" data-axis-knot={tick.toString()} key={tick.toString()}>
        <line x1={x(tick)} x2={x(tick)} y1={top} y2={bottom}/>
        {tick.cmp(time) !== 0 && <text textAnchor="middle" x={x(tick)} y={bottom+fontSize*1.2}>{axisLabel(tick)}</text>}
      </g>)}
      <path className="mf-axes" d={`M${left} ${top}V${bottom}H${right}`}/>
      <path className="mf-projections" d={`M${left} ${cy}H${cx}V${bottom}`}/>
      {series.map((actor,i) => <polyline key={i} className={'mf-line mf-line-'+i} aria-label={actor.name}
        points={points.map(point => `${x(q(point.minutes))},${y(q(point.values[i]))}`).join(' ')}/>)}
      {rows.filter(row => row.reason !== 'answer').map(row => <g key={row.minutes} data-knot-time={row.minutes}>
        {Array.from(new Set(row.values)).map(value => <circle key={value} className="mf-knot" cx={x(q(row.minutes))} cy={y(q(value))} r={row.reason === 'meeting' ? 4.5 : 2.9}/>)}</g>)}
      <g className="mf-reading" data-knot-time={answer.minutes} data-position={answer.values[0]}>
        <circle cx={cx} cy={cy} r={6}/><circle cx={cx} cy={cy} r={2}/>
        <text textAnchor="middle" x={cx} y={bottom+fontSize*1.2}>{axisLabel(time)}</text>
        <text textAnchor="end" x={left-7} y={cy} dy=".34em">{axisLabel(position)}</text>
      </g>
    </svg>
    <div className="mf-axis-name mf-axis-time">{xTitle}</div>
  </div>
}

/** Changes of slope and exact starting coordinates determine the lines before their intersection is read. */
function Construction({evidence}: {evidence:Meeting}) {
  const {rows,series,unit,rateUnit,period} = evidence
  return <section className="mf-construction"><h3>{tr('Построение графиков', 'Draw the two lines')}</h3>
    {series.map((line,actor) => {
      const legs:{start:string; value:string; end:string; rate:Rational}[] = []
      for (let i=1; i<rows.length; i++) {
        const previous = rows[i-1], next = rows[i]
        const rate = q(previous.minutes).cmp(evidence.segmentStart) >= 0 ? q(line.perMinute)
          : q(next.values[actor]).sub(previous.values[actor]).div(q(next.minutes).sub(previous.minutes))
        const last = legs.at(-1)
        if (last && last.rate.cmp(rate) === 0) last.end = next.minutes
        else legs.push({start:previous.minutes,value:previous.values[actor],end:next.minutes,rate})
      }
      return <div key={actor} className="mf-construction-line"><h4>{line.name} · x({n(rows[0].minutes)}) = {n(rows[0].values[actor])} {unit}</h4>
        {legs.map((leg,i) => {
          if (leg.rate.cmp(0) === 0) return <p key={leg.start}>{tr('С {{0}} до {{1}} мин — стоянка. Проведите горизонталь на отметке {{2}} {{3}}.', 'From {{0}} to {{1}} min the position stays fixed. Draw a horizontal line at {{2}} {{3}}.',n(leg.start),n(leg.end),n(leg.value),unit)}</p>
          const speed = leg.rate.mul(period).abs()
          const water = i === legs.length-1 && line.water
          const still = water && q(water.stillRate), current = water && q(water.current)
          let slope: string
          if (still && current && current.cmp(0) !== 0) {
            if (still.cmp(0) === 0) slope = tr('Скорость течения — {{0}} {{1}}.', 'The current carries it at {{0}} {{1}}.',exact(speed),rateUnit)
            else {
              const add = still.cmp(0) === current.cmp(0)
              const speeds = [still.abs(),current.abs()].sort((a,b) => b.cmp(a)).map(exact)
              const expression = speeds.join(add ? ' + ' : ' − ')+' = '+exact(speed)+' '+rateUnit
              slope = tr('Скорость относительно берега равна {{0}}.', 'Its speed relative to the bank is {{0}}.',expression)
            }
          } else slope = tr('Скорость равна {{0}} {{1}}.', 'The speed is {{0}} {{1}}.',exact(speed),rateUnit)
          const knownBend = rows.find(row => q(row.minutes).cmp(leg.start)>0 && q(row.minutes).cmp(leg.end)<0)
          // Select a convenient elapsed time. The point itself follows from the starting position and slope.
          const length = q(leg.end).sub(leg.start)
          const step = [20,10,5,1].find(minutes => length.cmp(minutes)>0) ?? decimalMagnitude(length).power.div(2)
          const nextTime = knownBend ? q(knownBend.minutes) : q(leg.start).add(step)
          const nextValue = q(leg.value).add(leg.rate.mul(nextTime.sub(leg.start)))
          return <p key={leg.start}>{slope}{' '}{tr('При t = {{0}} мин отметьте x = {{1}} {{2}}. Проведите прямую через эту точку и точку ({{3}}; {{4}}).',
            'At t = {{0}} min, mark x = {{1}} {{2}}. Draw the line through that point and ({{3}}, {{4}}).',
            exact(nextTime),exact(nextValue),unit,n(leg.start),n(leg.value))}</p>
        })}
      </div>
    })}
  </section>
}

function equation(series: ProofSeries, start: string) {
  const intercept = q(series.intercept), slope = q(series.perMinute)
  if (slope.cmp(0) === 0) return exact(intercept)
  const t = q(start).cmp(0) === 0 ? 't' : '(t − ' + n(start) + ')'
  const factor = slope.abs().cmp(1) === 0 ? t : exact(slope.abs()) + ' · ' + t
  if (intercept.cmp(0) === 0) return (slope.cmp(0) < 0 ? '−' : '') + factor
  return exact(intercept) + (slope.cmp(0) < 0 ? ' − ' : ' + ') + factor
}

export function MeetingFigure({evidence,moment,replay,maxReplayTime}: {evidence:Meeting; moment?:ProofMoment; maxReplayTime?:string; replay?:(moment:ProofMoment)=>void}) {
  const {rows,series,unit,after} = evidence
  const ordinal = evidence.kind === 'meeting' ? evidence.ordinal : 1
  const movingAtStart = series.filter((_,i) => rows.length > 1 && rows[0].values[i] !== rows[1].values[i])
  const originCaption = movingAtStart.length === 1
    ? tr('{{0}} отправляется при t = 0. По горизонтальной оси читаем время с этого момента.', '{{0}} sets off at t = 0. Read the time since that departure on the horizontal axis.',movingAtStart[0].subject ?? movingAtStart[0].name)
    : tr('По горизонтальной оси читаем время от начала отсчёта.', 'Read the time since the start on the horizontal axis.')
  const findPosition = evidence.kind === 'catch' && evidence.answerQuantity === 'position'
  const answer = rows[rows.length-1]
  const canReplay = (minutes:string) => replay && (!maxReplayTime || q(minutes).cmp(maxReplayTime)<=0)
  const label = ordinal === 1 ? tr('Встреча', 'Meeting point') : tr('Встреча № {{0}}', 'Meeting {{0}}',ordinal)
  return <div className="cp-evidence-grid mf-method">
    <div className="cp-evidence-figure">
      <ul className="mf-legend">{series.map((line,i) => <li key={i}><i className={'mf-swatch mf-swatch-'+i}/>{line.name}</li>)}</ul>
      <MeetingPlot evidence={evidence}/>
    </div>
    <div className="cp-evidence-reading mf-explanation"><Construction evidence={evidence}/><h3>{label}</h3>
      <div className="mf-coordinates"><strong>t = {n(answer.minutes)} {tr('мин','min')}</strong><strong>x = {n(answer.values[0])} {unit}</strong></div>
      <p>{findPosition ? tr('Вопрос о месте встречи. От точки пересечения идём влево до шкалы координат и читаем отметку {{0}} {{1}}.', 'To find where they meet, trace left from the intersection to the position axis and read {{0}} {{1}}.',n(answer.values[0]),unit) : tr('В точке пересечения участники находятся в одном месте. {{0}} По вертикальной оси читаем координату встречи.', 'At the intersection, both participants are at the same place. {{0}} Read their meeting position on the vertical axis.',originCaption)}</p>
      {rows[0].values[0] === rows[0].values[1] && q(after).cmp(0) === 0 && <p>{tr('Общий старт не считается встречей. Берём пересечение после старта.', 'Exclude the shared start and use the intersection after departure.')}</p>}
      {(ordinal>1 || q(after).cmp(0)>0) && <p>{tr('Считаем встречи слева направо, начиная строго после {{0}} мин.', 'Count the meetings from left to right, starting strictly after {{0}} min.',n(after))}</p>}
      {replay && canReplay(answer.minutes) && <button type="button" className="cp-replay mf-replay" data-proof-knot={answer.minutes} onClick={() => replay(moment ?? {minutes:answer.minutes,caption:label})}><Icon name="compass" size={18}/>{tr('Показать встречу на сцене', 'Show the meeting in the scene')}</button>}
      {evidence.kind === 'catch' && <details className="mf-details"><summary>{tr('Уравнения и точки графика', 'Equations and points on the graph')}</summary>
        <p>{tr('На последнем участке t измеряется в минутах.', 'On the final segment, t is measured in minutes.')}</p>
        <div className="ms-equations">{series.map((line,i) => <strong key={i}>{line.name} · x = {equation(line,evidence.segmentStart)}</strong>)}</div>
        {rows.slice(1,-1).map(row => {
          const caption = row.reason === 'pursuit' ? tr('Начало погони', 'Start of pursuit') : tr('Смена этапа', 'Stage change')
          const text = tr('{{0}} мин', '{{0}} min',n(row.minutes))+' · '+row.values.map((value,i) => series[i].name+' '+n(value)+' '+unit).join(', ')
          return replay && canReplay(row.minutes)
            ? <button type="button" key={row.minutes} className="cp-replay" data-proof-knot={row.minutes} onClick={() => replay({minutes:row.minutes,caption})}>{text}</button>
            : <p key={row.minutes}>{text}</p>
        })}
      </details>}
    </div>
  </div>
}
