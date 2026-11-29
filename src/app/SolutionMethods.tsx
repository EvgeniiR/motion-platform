import { useDisplayLabelScale } from '../display/DisplayPreferences'
import { tr } from '../i18n/messages'
import type { Solution } from '../solver/solve'
import { separationMoment, type PiecewiseEvidence, type ProofMoment, type ProofRow, type ProofSeries, type RouteEvidence, type TrainEvidence } from '../solver/evidence'
import { q } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import { proofGraphLabels } from './proofGraphLabels'
import './solutionMethods.css'

interface Props { result: Solution; duration: string; onSeek?: (minutes: string) => void; onReplayProof?: (moment: ProofMoment) => void }
function proofReason(reason: ProofRow['reason']) {
  return {
    start:tr('Начало', 'Start'), pursuit:tr('Начало погони', 'Start of pursuit'), stage:tr('Смена этапа', 'Stage change'),
    bound:tr('Пустой или полный бак', 'Tank empty or full'), answer:tr('Ответ', 'Answer'),
  }[reason]
}
const axes = ['x₁', 'x₂']
const colors = ['var(--teal)','var(--terra)']
const n = (value: string) => exact(q(value))
type FigureProps = {evidence: PiecewiseEvidence} & Pick<Props,'duration'|'onSeek'|'onReplayProof'>

function ProofTable({evidence, duration, onSeek, onReplayProof}: FigureProps) {
  const {rows, series, unit} = evidence
  const chase = evidence.kind === 'catch'
  const amount = chase ? q(series[0].intercept).sub(evidence.series[1].intercept) : q(evidence.target).sub(series[0].intercept)
  const netChange = chase ? q(evidence.series[1].perMinute).sub(series[0].perMinute) : q(series[0].perMinute)
  const wait = q(rows[rows.length - 1].minutes).sub(evidence.segmentStart)
  return <div className="ms-table-method cp-evidence-grid">
    <div className="cp-evidence-figure"><div className="ms-table-scroll"><table aria-label={tr('Табличное решение', 'Solution table')}>
      <thead><tr><th scope="col">{tr('Время, мин', 'Time, min')}</th>{series.map((line,i) => <th scope="col" key={i}>
        {chase ? axes[i] : line.name}, {unit}</th>)}<th scope="col">{chase ? 'x₁ − x₂' : tr('Осталось до цели', 'Amount left')}, {unit}</th></tr></thead>
      <tbody>{rows.map(row => {
        const delta = chase ? q(row.values[0]).sub(row.values[1]) : q(evidence.target).sub(row.values[0])
        return <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'answer' ? 'ms-final-row' : ''}>
          <th scope="row">
            {onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0) ? <button type="button" aria-label={tr('Показать на шкале {{0}} мин', 'Go to {{0}} min on the timeline', n(row.minutes))}
              onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes,caption:proofReason(row.reason)}) : onSeek?.(row.minutes)}>{n(row.minutes)}</button> : n(row.minutes)}
            <small>{proofReason(row.reason)}</small>
          </th>
          {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}<td>{exact(delta)}</td>
        </tr>
      })}</tbody>
    </table></div>
    {chase && <div className="ms-symbols">{series.map((line,i) => <span key={i}>{axes[i]} — {line.name}</span>)}</div>}
    </div><div className="cp-evidence-reading"><p>{chase ? tr('В каждой строке вычитаем одну координату из другой. Ищем, когда разность равна нулю после {{0}} мин.', 'Subtract one position from the other in each row. Find when the difference reaches zero after {{0}} min.', n(evidence.after))
      : tr('Вычитаем имеющееся количество из цели {{0}} {{1}}. Ищем момент, когда остаток станет нулевым.',
        'Subtract the current amount from the target of {{0}} {{1}}. Find when the remaining amount reaches zero.', n(evidence.target), unit)}</p>
    <p>{chase ? tr('В момент {{0}} мин отрыв равен {{1}} {{2}}.', 'At {{0}} min, the gap is {{1}} {{2}}.', n(evidence.segmentStart), exact(amount.abs()), unit)
      : tr('В момент {{0}} мин до цели остаётся {{1}} {{2}}.', 'At {{0}} min, {{1}} {{2}} remain to reach the target.', n(evidence.segmentStart), exact(amount.abs()), unit)}
      {wait.cmp(0) > 0 && <>{' '}{chase
        ? tr('За минуту отрыв сокращается на {{0}} {{1}}.', 'The gap shrinks by {{0}} {{1}} per minute.', exact(netChange.abs()), unit)
        : tr('За минуту разность сокращается на {{0}} {{1}}.', 'The remaining amount decreases by {{0}} {{1}} per minute.', exact(netChange.abs()), unit)}
        {' '}{tr('До цели {{0}} ÷ {{1}} = {{2}} мин.', 'Time remaining: {{0}} ÷ {{1}} = {{2}} min.', exact(amount.abs()), exact(netChange.abs()), exact(wait))}</>}
    </p></div>
  </div>
}

function TrainTable({evidence, duration, onSeek, onReplayProof}: {evidence: TrainEvidence} & Pick<Props,'duration'|'onSeek'|'onReplayProof'>) {
  const labels = {entry:evidence.entryMoment.caption, stage:proofReason('stage'), exit:evidence.exitMoment.caption}
  function navigate(row: TrainEvidence['rows'][number]) {
    if (onReplayProof) {
      const moment = row.reason === 'entry' ? evidence.entryMoment : row.reason === 'exit' ? evidence.exitMoment : {minutes:row.minutes, caption:labels.stage}
      onReplayProof(moment)
    } else onSeek?.(row.minutes)
  }
  return <div className="ms-table-method cp-evidence-grid">
    <div className="ms-table-scroll"><table aria-label={tr('Прохождение поезда', 'Train passage')}>
      <thead><tr><th scope="col">{tr('Время, мин', 'Time, min')}</th><th scope="col">{tr('Левый конец, {{0}}', 'Left end, {{0}}', evidence.unit)}</th><th scope="col">{tr('Правый конец, {{0}}', 'Right end, {{0}}', evidence.unit)}</th></tr></thead>
      <tbody>{evidence.rows.map(row => <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'exit' ? 'ms-final-row' : undefined}>
        <th scope="row">{onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
          ? <button type="button" aria-label={row.reason === 'stage' ? tr('Показать смену этапа в {{0}} мин', 'Show the stage change at {{0}} min', n(row.minutes)) :
            row.reason === 'entry' ? tr('Показать начало прохода', 'Go to the start of the passage') : tr('Показать конец прохода', 'Go to the end of the passage')}
            onClick={() => navigate(row)}>{n(row.minutes)}</button> : n(row.minutes)}
          <small>{labels[row.reason]}</small></th>
        {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}
      </tr>)}</tbody>
    </table></div>
    <div className="cp-evidence-reading">{evidence.origin === 'entry' && <p>{tr('Ноль координат — на отметке въезда.', 'Positions are measured from the entry landmark.')}</p>}
    <p>{tr('Из времени выхода вычитаем время входа. Получаем {{0}} − {{1}} = {{2}} мин.',
      'Subtract the entry time from the exit time to get {{0}} − {{1}} = {{2}} min.', n(evidence.exit), n(evidence.entry), n(evidence.elapsed))}</p></div>
  </div>
}

function equation(series: ProofSeries, start: string) {
  const intercept = q(series.intercept), slope = q(series.perMinute)
  if (slope.cmp(0) === 0) return exact(intercept)
  const t = q(start).cmp(0) === 0 ? 't' : '(t − ' + n(start) + ')'
  const factor = slope.abs().cmp(1) === 0 ? t : exact(slope.abs()) + ' · ' + t
  if (intercept.cmp(0) === 0) return (slope.cmp(0) < 0 ? '−' : '') + factor
  return exact(intercept) + (slope.cmp(0) < 0 ? ' − ' : ' + ') + factor
}

function EvidencePlot({rows,series,unit,target,description,averageSpeed}: {
  rows:ProofRow[]; series:{name:string}[]; unit:string; target?:string; description:string; averageSpeed?:boolean
}) {
  const labelScale = useDisplayLabelScale()
  const last = rows[rows.length - 1]
  const first = rows[0]
  const origin = averageSpeed ? q(first.minutes) : q(0)
  const span = q(last.minutes).sub(origin)
  const values = rows.flatMap(row => row.values.map(value => q(value)))
  if (target !== undefined) values.push(q(target))
  const scale = chartScale(values)
  const left = Math.min(102, Math.max(40, ...scale.ticks.map(t => compact(t).length * 7 * labelScale + 10)))
  const right = 360 - 27 * labelScale, top = 12 * labelScale, bottom = 170 - 24 * labelScale
  const x = (t: string) => left + (span.cmp(0) === 0 ? 0 : q(t).sub(origin).div(span).toNumber()) * (right - left)
  const y = (value: string) => bottom - q(value).sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  const labels = proofGraphLabels(rows,x,y,{left,right,top,bottom},unit,labelScale)
  return <svg viewBox="0 0 360 170" role="img" aria-label={tr('Графическое решение', 'Solution graph')}>
      <desc>{description}</desc>
      {scale.ticks.map((tick,index) => <g className="ms-grid" key={tick.toString()}>
        <line className={tick.cmp(0) === 0 ? 'ms-zero' : undefined} x1={left} x2={right} y1={y(tick.toString())} y2={y(tick.toString())} />
        {(labelScale < 1.4 || scale.ticks.length <= 6 || index % 2 === 0 || index === scale.ticks.length-1) && <text x={left-6} y={y(tick.toString())} textAnchor="end" dominantBaseline="middle">{compact(tick)}</text>}
      </g>)}
      {rows.map(row => <g className="ms-grid" key={row.minutes} data-axis-knot={row.minutes}>
        <line className={row.reason === 'start' ? 'ms-zero' : undefined} x1={x(row.minutes)} x2={x(row.minutes)} y1={top} y2={bottom} />
        {labels.times.has(row.minutes) && <text x={x(row.minutes)} y={bottom+16*labelScale} textAnchor="middle">{n(row.minutes)}</text>}

      </g>)}
      {target !== undefined && <line x1={left} x2={right} y1={y(target!)} y2={y(target!)} className="ms-target"/>}
      {series.map((line,i) => <polyline key={i} fill="none" stroke={colors[i]} strokeWidth={2.8} strokeLinejoin="round"
        strokeDasharray={i ? '7 3' : undefined} aria-label={line.name}
        points={rows.map(row => x(row.minutes) + ',' + y(row.values[i])).join(' ')} />)}
      {averageSpeed && <line className="ms-target" aria-label={tr('Средняя скорость за промежуток', 'Average speed over the interval')}
        x1={x(first.minutes)} x2={x(last.minutes)} y1={y(first.values[0])} y2={y(last.values[0])}/>}
      <line x1={right} x2={right} y1={y(last.values[0])} y2={bottom} stroke="var(--chart-axis)" strokeDasharray="2 3"/>
      {rows.map(row => <g key={row.minutes} data-knot-time={row.minutes}>
        {Array.from(new Set(row.values)).map(value => <circle key={value} cx={x(row.minutes)} cy={y(value)}
          r={row.reason === 'answer' ? 4.8 : 3.4} fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.8">
          <title>{tr('{{0}} мин · {{1}} {{2}}', '{{0}} min · {{1}} {{2}}', n(row.minutes), n(value), unit)}</title>
        </circle>)}
      </g>)}
      {labels.values.map(label => <text key={label.minutes+'/'+label.value} x={label.x} y={label.y} className="ms-value-label">{label.label}</text>)}
    </svg>
}

function ProofGraph({evidence, duration, onSeek, onReplayProof}: FigureProps) {
  const {rows, series, unit} = evidence
  const last = rows[rows.length - 1]
  const answerTime = q(last.minutes)
  const chase = evidence.kind === 'catch'
  function knotCaption(row: ProofRow, i: number) {
    if (row.reason === 'answer') return chase ? tr('Встреча', 'Meeting point') : tr('Цель достигнута', 'Target reached')
    if (row.reason === 'stage' && !chase && rows[i+1]) {
      const next = rows[i+1]
      const rate = q(next.values[0]).sub(row.values[0]).div(q(next.minutes).sub(row.minutes))
      return tr('Новый темп {{0}} {{1}}/мин', 'New rate: {{0}} {{1}}/min', exact(rate), unit)
    }
    return proofReason(row.reason)
  }
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure"><div className="ms-axis-names"><span>{chase ? tr('Координата', 'Position') : series[0].name}, {unit}</span><span>{tr('Время, мин', 'Time, min')}</span></div>
    <EvidencePlot rows={rows} series={series} unit={unit} target={chase ? undefined : evidence.target}
      description={chase
        ? tr('Пересечение графиков в точке ({{0}} мин, {{1}} {{2}}).', 'The lines intersect at ({{0}} min, {{1}} {{2}}).', n(last.minutes), n(last.values[0]), unit)
        : tr('Пересечение с уровнем цели в точке ({{0}} мин, {{1}} {{2}}).', 'The line reaches the target at ({{0}} min, {{1}} {{2}}).', n(last.minutes), n(last.values[0]), unit)}/>

    <ul className="ms-lines">{series.map((line,i) => <li key={i}>
      <i style={{borderColor: colors[i], borderTopStyle: i ? 'dashed' : 'solid'}}/><span>{line.name}</span></li>)}
      {!chase && <li><i className="ms-goal-line"/><span>{tr('Цель {{0}} {{1}}', 'Target {{0}} {{1}}', n(evidence.target), unit)}</span></li>}
    </ul>
    <div className="ms-knots" aria-label={tr('Смена этапов и момент ответа', 'Stage changes and the answer time')}>{rows.map((row,i) => {
      if (row.reason === 'start') return null
      const caption = knotCaption(row,i)
      const quantities = chase && row.values[0] !== row.values[1]
        ? row.values.map((value,j) => axes[j] + ' = ' + n(value) + '\u00a0' + unit).join(', ')
        : n(row.values[0]) + '\u00a0' + unit
      const reading = tr('{{0}}\u00a0мин · {{1}}', '{{0}}\u00a0min · {{1}}', n(row.minutes), quantities)
      const content = <><strong>{caption}</strong><span>{reading}</span></>
      return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
        ? <button type="button" key={row.minutes} data-proof-knot={row.minutes}
          aria-label={row.reason === 'answer' ? tr('Перейти к ответу на шкале', 'Go to the answer on the timeline') : tr('{{0}}, {{1}}, перейти на шкалу', 'Go to {{1}} on the timeline · {{0}}', caption, reading)}
          onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes, caption}) : onSeek?.(row.minutes)}>{content}</button>
        : <div key={row.minutes} data-proof-knot={row.minutes}>{content}</div>
    })}</div>
    </div><div className="cp-evidence-reading"><p>{chase ? tr('На каждом этапе скорости постоянны, поэтому соединяем его крайние точки отрезками. После {{0}} мин ищем первое пересечение двух графиков.',
      'Speeds are constant on each stage, so join its endpoints with a straight line. Find the first intersection after {{0}} min.', n(evidence.after))
      : tr('Между отмеченными моментами темп постоянен. Проводим горизонталь на уровне цели и ищем её первое пересечение с графиком.', 'The rate is constant between the marked times. Draw a horizontal line at the target and find its first intersection with the graph.')}</p>
    <div className="ms-equations"><span>{tr('На последнем участке t измеряем в минутах', 'On the final segment, t is in minutes')}</span>
      {series.map((line,i) => <strong key={i}>{chase ? axes[i] : 'Q'} = {equation(line,evidence.segmentStart)}</strong>)}
      {!chase && <strong>Q = {n(evidence.target)}</strong>}
    </div>
    {answerTime.cmp(evidence.segmentStart) === 0 ? <p>{tr('Уже в начале этого участка точки совпадают. Берём его левую границу, t = {{0}} мин.',
      'The points already coincide at the start of this segment, so use that boundary, t = {{0}} min.', n(last.minutes))}</p>
      : <p>{chase ? tr('Приравниваем координаты на последнем участке. ', 'Set the positions equal on the final segment. ') : tr('Приравниваем выражение для количества к цели. ', 'Set the expression for the amount equal to the target. ')}
      {equation(series[0],evidence.segmentStart)} = {chase ? equation(evidence.series[1],evidence.segmentStart) : n(evidence.target)}.
      {' ' + tr('Получаем t = {{0}} мин.', 'This gives t = {{0}} min.', n(last.minutes))}</p>}
    <p>{chase
      ? tr('Точка пересечения ({{0}}; {{1}}) даёт время {{0}} мин и координату {{1}} {{2}}.',
        'The intersection ({{0}}, {{1}}) gives a time of {{0}} min and a position of {{1}} {{2}}.', n(last.minutes), n(last.values[0]), unit)
      : tr('Точка пересечения ({{0}}; {{1}}) даёт время {{0}} мин и количество {{1}} {{2}}.',
        'The intersection ({{0}}, {{1}}) gives a time of {{0}} min and an amount of {{1}} {{2}}.', n(last.minutes), n(last.values[0]), unit)}</p></div>
  </div>
}

function routeReading(quantity: RouteEvidence['quantity']) {
  return {
    landmarkOffset:tr('Вычитаем координату отметки из координаты участника. Ноль означает, что участник находится у отметки.', 'Subtract the landmark position from the participant’s position. Zero means the participant is at the landmark.'),
    averageSpeed:tr('Делим пройденный за промежуток путь на его длительность. Время остановок входит в эту длительность.', 'Divide the distance traveled during the interval by its duration, including any stops.'),
    path:tr('Складываем длины участков пути. При развороте пройденный путь продолжает расти, во время остановки остаётся прежним.', 'Add the distances traveled on each segment. The total keeps growing after a turn and stays constant during a stop.'),
    separation:tr('Берём модуль разности координат. При встрече расстояние равно нулю. На участке после разворота расстояние может снова увеличиться или уменьшиться.', 'Take the absolute difference of the two positions. Separation is zero at a meeting point. After a turn, separation may increase or decrease.'),
  }[quantity]
}

function RouteFigure({method,evidence,duration,onReplayProof,onSeek}: {method:'table'|'graph'; evidence:RouteEvidence} & Pick<Props,'duration'|'onReplayProof'|'onSeek'>) {
  const {rows,unit,name,target} = evidence
  const last = rows[rows.length-1]
  const reading = tr('{{0}} мин · {{1}} {{2}}', '{{0}} min · {{1}} {{2}}', n(last.minutes), n(last.value), unit)
  const knots: ProofRow[] = rows.map((row,i) => ({minutes:row.minutes,values:[row.value], reason:i === rows.length-1 ? 'answer' : i === 0 ? 'start' : 'stage'}))
  function rowMoment(row: RouteEvidence['rows'][number]) {
    return evidence.participants ? separationMoment(q(row.minutes), row.caption, evidence.participants, q(row.value))
      : {minutes:row.minutes, caption:row.caption}
  }
  function point(row:RouteEvidence['rows'][number]) {
    return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
      ? <button type="button" aria-label={tr('Показать на сцене · {{0}} мин · {{1}}', 'Show on scene · {{0}} min · {{1}}', n(row.minutes), row.caption)}
        onClick={() => onReplayProof ? onReplayProof(rowMoment(row)) : onSeek?.(row.minutes)}>{n(row.minutes)}</button>
      : n(row.minutes)
  }
  return <div className={'cp-evidence-grid ' + (method === 'graph' ? 'ms-graph-method' : 'ms-table-method')}>
    {method === 'table' ? <div className="ms-table-scroll"><table aria-label={tr('Табличное решение', 'Solution table')}>
      <thead><tr><th scope="col">{tr('Время, мин', 'Time, min')}</th><th scope="col">{name}, {unit}</th></tr></thead>
      <tbody>{rows.map((row,i) => <tr key={row.minutes} data-time={row.minutes} className={i === rows.length-1 ? 'ms-final-row' : undefined}>
        <th scope="row">{point(row)}<small>{row.caption}</small></th><td>{n(row.value)}</td></tr>)}</tbody></table></div> :
      <div className="cp-evidence-figure"><div className="ms-axis-names"><span>{name}, {unit}</span><span>{tr('Время, мин', 'Time, min')}</span></div>
        <EvidencePlot rows={knots} series={[{name}]} unit={unit} target={target} averageSpeed={evidence.quantity === 'averageSpeed'} description={last.caption + ': ' + reading}/>
        {target !== undefined && <ul className="ms-lines"><li><i className="ms-goal-line"/>{tr('Уровень {{0}} {{1}}', 'Level {{0}} {{1}}', n(target), unit)}</li></ul>}
        <div className="ms-knots">{rows.map(row => {
          const content = <><strong>{row.caption}</strong><span>{tr('{{0}} мин · {{1}} {{2}}', '{{0}} min · {{1}} {{2}}', n(row.minutes), n(row.value), unit)}</span></>
          return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0) ?
            <button type="button" key={row.minutes} data-proof-knot={row.minutes}
              aria-label={tr('Показать на сцене · {{0}} мин · {{1}}', 'Show on scene · {{0}} min · {{1}}', n(row.minutes), row.caption)}
              onClick={() => onReplayProof ? onReplayProof(rowMoment(row)) : onSeek?.(row.minutes)}>{content}</button> :
            <div key={row.minutes}>{content}</div>
        })}</div>
      </div>}
    <div className="cp-evidence-reading"><p>{routeReading(evidence.quantity)}</p>
      {method === 'graph' && <p>{evidence.quantity === 'landmarkOffset'
        ? tr('Прибытие видно там, где линия подходит к нулю. Горизонтальный участок на нуле означает стоянку у отметки. Считаем каждое прибытие один раз.', 'An arrival occurs where the line reaches zero. A horizontal segment at zero means the participant stops at the landmark. Count each arrival once.')
        : evidence.quantity === 'averageSpeed' ? tr('Пунктир соединяет первую и последнюю точки. Его наклон равен средней скорости за промежуток в {{0}}/мин.',
          'The dashed line joins the first and last points. Its slope is the average speed over the interval in {{0}}/min.', unit)
        : target !== undefined ? tr('Ищем точки на уровне {{0}} {{1}} после указанного в вопросе момента и считаем их по порядку.',
          'Find the points at {{0}} {{1}} after the time stated in the question and count them in order.', n(target), unit)
        : tr('На каждом отрезке величина меняется равномерно. От заданного времени поднимаемся до графика и читаем значение по вертикальной оси.', 'The quantity changes at a constant rate along each segment. At the given time, trace up to the line and read the value from the vertical axis.')}</p>}
      <p>{last.caption} · {reading}.</p></div>
  </div>
}

export function VerifiedFigure({method, result, duration, onSeek, onReplayProof}: Props & {method: 'table' | 'graph'}) {
  const evidence = result.status === 'solved' ? result.evidence : undefined
  if (!evidence) return null
  const marked = result.steps.flatMap(step => step.moment?.markId ? [step.moment] : [])
  const props = {duration, onSeek, onReplayProof:onReplayProof && ((cue:ProofMoment) => {
    const event = marked.find(moment => moment.minutes === cue.minutes && moment.caption === cue.caption)
    onReplayProof(event && !cue.markId ? {...cue, markId:event.markId} : cue)
  })}
  if (evidence.kind === 'trainPassage') return <TrainTable evidence={evidence} {...props}/>
  if (evidence.kind === 'route') return <RouteFigure method={method} evidence={evidence} {...props}/>
  return method === 'table' ? <ProofTable evidence={evidence} {...props}/> : <ProofGraph evidence={evidence} {...props}/>
}
