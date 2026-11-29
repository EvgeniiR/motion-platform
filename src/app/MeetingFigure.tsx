import { useLayoutEffect, useRef, useState } from 'react'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { q, type Rational } from '../domain/rational'
import { tr } from '../i18n/messages'
import type { PiecewiseEvidence, ProofMoment, ProofRow, ProofSeries } from '../solver/evidence'
import { constructionInterval } from './proofGraphLabels'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import { Icon } from './ui'
import { proofPositionLabel } from './proofPositionLabel'
import './meetingFigure.css'

type Meeting = Extract<PiecewiseEvidence, {kind:'meeting'|'catch'}>
const n = (value:string) => exact(q(value))

interface Leg {start:string; value:string; end:string; rate:Rational}

function meetingLegs(evidence:Meeting, actor:number, merge:boolean) {
  const {rows,series,segmentStart} = evidence
  const legs:Leg[] = []
  for (let i=1; i<rows.length; i++) {
    const previous = rows[i-1], next = rows[i]
    const rate = q(previous.minutes).cmp(segmentStart) >= 0 ? q(series[actor].perMinute)
      : q(next.values[actor]).sub(previous.values[actor]).div(q(next.minutes).sub(previous.minutes))
    const last = legs.at(-1)
    if (merge && last && last.rate.cmp(rate) === 0) last.end = next.minutes
    else legs.push({start:previous.minutes,value:previous.values[actor],end:next.minutes,rate})
  }
  return legs
}

function legPoint(rows:ProofRow[], leg:Leg, beforeMeeting:boolean) {
  const start = q(leg.start), end = q(leg.end)
  // Before the meeting, use a point obtainable from the rate without using the answer.
  const known = beforeMeeting && rows.find(row => q(row.minutes).cmp(start)>0 && q(row.minutes).cmp(end)<0)
  const time = known ? q(known.minutes) : beforeMeeting ? start.add(constructionInterval(end.sub(start))) : end
  return {time, position:q(leg.value).add(leg.rate.mul(time.sub(start)))}
}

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
  const yTitle = proofPositionLabel(evidence)
  const construction = series.flatMap((actor,i) => {
    const leg = meetingLegs(evidence,i,true).at(-1)
    if (!leg || leg.rate.cmp(0) === 0) return []
    const point = legPoint(rows,leg,true)
    return rows.some(row => point.time.cmp(row.minutes) === 0) ? [] : [{...point,rising:leg.rate.cmp(0)>0,actor:actor.name,i}]
  })
  const occupied = rows.flatMap(row => row.values.map(value => {
    const px = x(q(row.minutes)), py = y(q(value))
    return {left:px-5,right:px+5,top:py-5,bottom:py+5}
  }))
  for (const point of construction) {
    const px = x(point.time), py = y(point.position)
    occupied.push({left:px-5,right:px+5,top:py-5,bottom:py+5})
  }
  const support = construction.map(point => {
    const px = x(point.time), py = y(point.position)
    const label = tr('({{0}}; {{1}})', '({{0}}, {{1}})',exact(point.time),exact(point.position))
    const labelSize = fontSize * .63 * label.length
    const above = py-fontSize-5, below = py+5
    // Start on the side of the dot where its line will not pass through the label.
    const options = [
      {left:px+8, top:point.rising ? below : above}, {left:px-labelSize-8, top:point.rising ? above : below},
      {left:px+8, top:point.rising ? above : below}, {left:px-labelSize-8, top:point.rising ? below : above},
    ]
    const box = options.map(option => ({...option,right:option.left+labelSize,bottom:option.top+fontSize}))
      .find(box => box.left >= left && box.right <= right && box.top >= top && box.bottom <= bottom &&
        occupied.every(other => box.right<other.left || box.left>other.right || box.bottom<other.top || box.top>other.bottom))
    if (box) occupied.push(box)
    return {...point,px,py,label,box}
  })
  return <div className="mf-plot">
    <div className="mf-axis-name">{yTitle}</div>
    <svg ref={container} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={tr('Графическое решение', 'Solution graph')} style={{fontSize}}>
      <desc>{yTitle}. {tr('По горизонтали — время в минутах. Линии пересекаются при t = {{0}} мин и x = {{1}} {{2}}.', 'The horizontal axis shows time in minutes. The lines meet at t = {{0}} min, x = {{1}} {{2}}.',n(answer.minutes),n(answer.values[0]),evidence.unit)}</desc>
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
      {support.map(point => <g key={point.i} className={'mf-support mf-support-'+point.i}
        data-construction-point={point.time.toString()+','+point.position.toString()}>
        <title>{point.actor} · {point.label}</title>
        <circle cx={point.px} cy={point.py} r={4}/>
        {point.box && <text x={point.box.left} y={point.box.bottom-2}>{point.label}</text>}
      </g>)}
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
export function MeetingConstruction({evidence, graph}: {evidence:Meeting; graph:boolean}) {
  const {rows,series,unit,rateUnit,period} = evidence
  return <section className="mf-construction"><h3>{graph ? tr('Построение графиков', 'Draw the two lines') : tr('Как заполнить таблицу', 'Fill in the positions')}</h3>
    {evidence.stageReasons?.map((reason,i) => <p key={i}>{reason}</p>)}
    {series.map((line,actor) => {
      const legs = meetingLegs(evidence,actor,graph)
      return <div key={actor} className="mf-construction-line"><h4>{line.name} · x({n(rows[0].minutes)}) = {n(rows[0].values[actor])} {unit}</h4>
        {legs.map((leg,i) => {
          if (leg.rate.cmp(0) === 0) return <p key={leg.start}>{i === legs.length-1
            ? tr('С {{0}} мин до встречи координата остаётся равной {{1}} {{2}}.', 'From {{0}} min until the meeting the position stays at {{1}} {{2}}.',n(leg.start),n(leg.value),unit)
            : tr('С {{0}} до {{1}} мин координата остаётся равной {{2}} {{3}}.', 'From {{0}} to {{1}} min the position stays at {{2}} {{3}}.',n(leg.start),n(leg.end),n(leg.value),unit)}{' '}{graph && (i === legs.length-1
              ? tr('Проведите горизонталь от начала стоянки до пересечения с линией движения второго участника.', 'Draw the horizontal line from the start of the stop until it meets the other traveller’s line.')
              : tr('Соедините эти моменты горизонтальным отрезком.', 'Join the two times with a horizontal segment.'))}</p>
          const speed = leg.rate.mul(period).abs()
          const water = q(leg.end).cmp(evidence.segmentStart)>0 && line.water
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
          const finalLeg = i === legs.length-1
          const {time:nextTime,position:nextValue} = legPoint(rows,leg,graph && finalLeg)
          const elapsed = nextTime.sub(leg.start).div(period)
          const sign = leg.rate.cmp(0)>0 ? '+' : '−'
          if (!graph && finalLeg) return <p key={leg.start}>{slope}{' '}
            {tr('От {{0}} {{1}} координата {{2}} на {{3}} {{1}} за минуту.', 'Starting at {{0}} {{1}}, the position {{2}} by {{3}} {{1}} per minute.',n(leg.value),unit,leg.rate.cmp(0)>0 ? tr('увеличивается','increases') : tr('уменьшается','decreases'),exact(leg.rate.abs()))}</p>
          return <p key={leg.start}>{slope}{' '}
            {period === 60 && tr('{{0}} мин = {{1}} ч. ', '{{0}} min = {{1}} h. ',exact(nextTime.sub(leg.start)),exact(elapsed))}
            {tr('При t = {{0}} мин получаем x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.', 'At t = {{0}} min, x = {{1}} {{2}} {{3}} × {{4}} = {{5}} {{6}}.',exact(nextTime),n(leg.value),sign,exact(speed),exact(elapsed),exact(nextValue),unit)}{' '}
            {graph && (finalLeg
              ? tr('Проведите прямую из ({{0}}; {{1}}) через эту точку и продолжите её до пересечения с другой линией на последнем участке.', 'Draw a line from ({{0}}, {{1}}) through this point and extend it to the intersection with the other line on the final leg.',n(leg.start),n(leg.value))
              : tr('Соедините эту точку с ({{0}}; {{1}}).', 'Join this point to ({{0}}, {{1}}).',n(leg.start),n(leg.value)))}</p>
        })}
      </div>
    })}
  </section>
}

export function MeetingIntersection({evidence}: {evidence:Meeting}) {
  const {series,unit} = evidence
  const gap = q(series[0].intercept).sub(series[1].intercept).abs()
  const firstRate = q(series[0].perMinute), secondRate = q(series[1].perMinute)
  const closing = secondRate.sub(firstRate).abs()
  if (!closing.cmp(0) || !gap.cmp(0)) return null
  const [fast,slow] = [firstRate.abs(),secondRate.abs()].sort((a,b) => b.cmp(a))
  const expression = slow.cmp(0) === 0 ? exact(fast) : exact(fast) + (firstRate.cmp(0) === secondRate.cmp(0) ? ' − ' : ' + ') + exact(slow) + ' = ' + exact(closing)
  const divisor = exact(closing).includes('/') ? '('+exact(closing)+')' : exact(closing)
  const wait = gap.div(closing), start = q(evidence.segmentStart)
  const place = q(series[0].intercept).add(firstRate.mul(wait))
  return <>
    <p>{tr('В {{0}} мин между ними {{1}} {{2}}. За минуту расстояние уменьшается на {{3}} {{2}}. До встречи пройдёт {{1}} ÷ {{4}} = {{5}} мин.', 'At {{0}} min they are {{1}} {{2}} apart. The separation decreases by {{3}} {{2}} per minute. They meet after another {{1}} ÷ {{4}} = {{5}} min.',exact(start),exact(gap),unit,expression,divisor,exact(wait))}{' '}
      {start.cmp(0) !== 0 && tr('От начала отсчёта это {{0}} + {{1}} = {{2}} мин.', 'Measured from the start, this is {{0}} + {{1}} = {{2}} min.',exact(start),exact(wait),exact(start.add(wait)))}</p>
    {evidence.kind === 'catch' && <p>{tr('Координата встречи по движению первого участника:', 'Use the first traveller’s motion to find the meeting position:')}{' '}
      {n(series[0].intercept)} {firstRate.cmp(0)<0 ? '−' : '+'} {exact(firstRate.abs())} × {exact(wait)} = {exact(place)} {unit}.</p>}
  </>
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
    <div className="cp-evidence-reading mf-explanation"><MeetingConstruction evidence={evidence} graph/><h3>{label}</h3>
      <div className="mf-coordinates"><strong>t = {n(answer.minutes)} {tr('мин','min')}</strong><strong>x = {n(answer.values[0])} {unit}</strong></div>
      <p>{findPosition ? tr('Вопрос о месте встречи. От точки пересечения идём влево до шкалы координат и читаем отметку {{0}} {{1}}.', 'To find where they meet, trace left from the intersection to the position axis and read {{0}} {{1}}.',n(answer.values[0]),unit) : tr('В точке пересечения участники находятся в одном месте. {{0}} По вертикальной оси читаем координату встречи.', 'At the intersection, both participants are at the same place. {{0}} Read their meeting position on the vertical axis.',originCaption)}</p>
      <MeetingIntersection evidence={evidence}/>
      {rows[0].values[0] === rows[0].values[1] && q(after).cmp(0) === 0 && <p>{tr('При t = 0 участники уже в одной точке. Ищем пересечение при t > 0.', 'At t = 0 they are already at the same point. Look for an intersection at t > 0.')}</p>}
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
