import { useState } from 'react'
import type { Solution } from '../solver/solve'
import type { MethodEvidence, ProofRow, ProofSeries } from '../solver/evidence'
import { q } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import './solutionMethods.css'

interface Props { result: Solution; duration: string; onSeek?: (minutes: string) => void }
type Method = 'steps' | 'table' | 'graph'
const methods: {id: Method; label: string}[] = [
  {id: 'steps', label: 'По действиям'}, {id: 'table', label: 'Таблица'}, {id: 'graph', label: 'График'},
]
const reasons: Record<ProofRow['reason'], string> = {
  start: 'Начало', pursuit: 'Начало погони', stage: 'Смена этапа', bound: 'Граница бака', answer: 'Ответ',
}
const axes = ['x₁', 'x₂']
const colors = ['#116b64','#a34b31']
const n = (value: string) => exact(q(value))
type FigureProps = {evidence: MethodEvidence} & Pick<Props,'duration'|'onSeek'>

function ProofTable({evidence, duration, onSeek}: FigureProps) {
  const {rows, series, unit} = evidence
  const chase = evidence.kind === 'catch'
  const amount = chase ? q(series[0].intercept).sub(evidence.series[1].intercept) : q(evidence.target).sub(series[0].intercept)
  const netChange = chase ? q(evidence.series[1].perMinute).sub(series[0].perMinute) : q(series[0].perMinute)
  const wait = q(rows[rows.length - 1].minutes).sub(evidence.segmentStart)
  return <div className="ms-table-method">
    <div className="ms-table-scroll"><table aria-label="Табличное решение">
      <thead><tr><th scope="col">Время, мин</th>{series.map((line,i) => <th scope="col" key={i}>
        {chase ? axes[i] : line.name}, {unit}</th>)}<th scope="col">{chase ? 'x₁ − x₂' : 'До цели'}, {unit}</th></tr></thead>
      <tbody>{rows.map(row => {
        const delta = chase ? q(row.values[0]).sub(row.values[1]) : q(evidence.target).sub(row.values[0])
        return <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'answer' ? 'ms-final-row' : ''}>
          <th scope="row">
            {onSeek && q(row.minutes).cmp(duration) <= 0 ? <button type="button" aria-label={'Показать на шкале ' + n(row.minutes) + ' мин'}
              onClick={() => onSeek(row.minutes)}>{n(row.minutes)}</button> : n(row.minutes)}
            <small>{reasons[row.reason]}</small>
          </th>
          {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}<td>{exact(delta)}</td>
        </tr>
      })}</tbody>
    </table></div>
    {chase && <div className="ms-symbols">{series.map((line,i) => <span key={i}>{axes[i]} — {line.name}</span>)}</div>}
    <p>{chase ? 'Вычитаем координаты в каждой строке. Встречу ищем после ' + n(evidence.after) + ' мин.'
      : 'Вычитаем имеющееся количество из цели ' + n(evidence.target) + ' ' + unit + '. Ищем момент, когда остаток станет нулевым.'}</p>
    <p>{'В момент ' + n(evidence.segmentStart) + ' мин ' + (chase ? 'отрыв равен ' : 'до цели остаётся ') + exact(amount.abs()) + ' ' + unit + '. '}
      {wait.cmp(0) > 0 && <>{chase ? 'За минуту отрыв сокращается на ' : 'За минуту разность сокращается на '}{exact(netChange.abs())} {unit}.
        {' До цели ' + exact(amount.abs()) + ' ÷ ' + exact(netChange.abs()) + ' = ' + exact(wait) + ' мин.'}</>}
    </p>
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

function ProofGraph({evidence, duration, onSeek}: FigureProps) {
  const {rows, series, unit} = evidence
  const last = rows[rows.length - 1]
  const answerTime = q(last.minutes)
  const chase = evidence.kind === 'catch'
  const amount = q(last.values[0])
  const values = rows.flatMap(row => row.values.map(value => q(value)))
  if (!chase) values.push(q(evidence.target))
  const scale = chartScale(values)
  const left = Math.min(102, Math.max(40, ...scale.ticks.map(t => compact(t).length * 7 + 10)))
  const right = 333, top = 12, bottom = 146
  const x = (t: string) => left + q(t).div(answerTime).toNumber() * (right - left)
  const y = (value: string) => bottom - q(value).sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  const times = [q(0),answerTime.div(2),answerTime]
  return <div className="ms-graph-method">
    <div className="ms-axis-names"><span>{chase ? 'Координата' : series[0].name}, {unit}</span><span>Время, мин</span></div>
    <svg viewBox="0 0 360 170" role="img" aria-label="Графическое решение">
      <desc>{(chase ? 'Пересечение графиков' : 'Пересечение с уровнем цели') + ' в точке (' + n(last.minutes) + ' мин, ' + exact(amount) + ' ' + unit + ').'}</desc>
      {scale.ticks.map(tick => <g className="ms-grid" key={tick.toString()}>
        <line x1={left} x2={right} y1={y(tick.toString())} y2={y(tick.toString())} />
        <text x={left-6} y={y(tick.toString())} textAnchor="end" dominantBaseline="middle">{compact(tick)}</text>
      </g>)}
      {times.map(tick => <g className="ms-grid" key={tick.toString()}>
        <line x1={x(tick.toString())} x2={x(tick.toString())} y1={top} y2={bottom} />
        <text x={x(tick.toString())} y={bottom+16} textAnchor="middle">{compact(tick)}</text>
      </g>)}
      {!chase && <line x1={left} x2={right} y1={y(evidence.target)} y2={y(evidence.target)} className="ms-target"/>}
      {series.map((line,i) => <polyline key={i} fill="none" stroke={colors[i]} strokeWidth={2.8} strokeLinejoin="round"
        strokeDasharray={i ? '7 3' : undefined} aria-label={line.name}
        points={rows.map(row => x(row.minutes) + ',' + y(row.values[i])).join(' ')} />)}
      <line x1={right} x2={right} y1={y(last.values[0])} y2={bottom} stroke="#536861" strokeDasharray="2 3"/>
      <circle cx={right} cy={y(last.values[0])} r="5" fill="#fff" stroke="#253f37" strokeWidth="2.4" />
    </svg>
    <ul className="ms-lines">{series.map((line,i) => <li key={i}>
      <i style={{borderColor: colors[i], borderTopStyle: i ? 'dashed' : 'solid'}}/><span>{line.name}</span></li>)}
      {!chase && <li><i className="ms-goal-line"/><span>Цель {n(evidence.target)} {unit}</span></li>}
    </ul>
    <p>{chase ? 'На каждом этапе скорости постоянны, поэтому соединяем его крайние точки отрезками. После ' + n(evidence.after) + ' мин ищем первое пересечение двух графиков.'
      : 'Между отмеченными моментами темп постоянен. Проводим горизонталь на уровне цели и ищем её первое пересечение с графиком.'}</p>
    <div className="ms-equations"><span>На последнем участке, t в минутах</span>
      {series.map((line,i) => <strong key={i}>{chase ? axes[i] : 'Q'} = {equation(line,evidence.segmentStart)}</strong>)}
      {!chase && <strong>Q = {n(evidence.target)}</strong>}
    </div>
    {answerTime.cmp(evidence.segmentStart) === 0 ? <p>Уже в начале этого участка точки совпадают. Берём его левую границу, t = {n(last.minutes)} мин.</p>
      : <p>{chase ? 'Приравниваем координаты на последнем участке. ' : 'Приравниваем выражение для количества к цели. '}
      {equation(series[0],evidence.segmentStart)} = {chase ? equation(evidence.series[1],evidence.segmentStart) : n(evidence.target)}.
      {' Получаем t = ' + n(last.minutes) + ' мин.'}</p>}
    <p>{'Точка пересечения (' + n(last.minutes) + '; ' + n(last.values[0]) + ') даёт время ' + n(last.minutes) + ' мин и ' +
      (chase ? 'координату ' : 'количество ') + n(last.values[0]) + ' ' + unit + '.'}</p>
    {onSeek && answerTime.cmp(duration) <= 0 && <button type="button" className="ms-seek" onClick={() => onSeek(last.minutes)}>Перейти к ответу на шкале</button>}
  </div>
}

export function SolutionMethods({result, duration, onSeek}: Props) {
  const [method, setMethod] = useState<Method>('steps')
  const evidence = result.status === 'solved' ? result.evidence : undefined
  return <section className="ms-methods" aria-label="Способы решения">
    {evidence && <div className="ms-switch" role="group" aria-label="Способ решения">
      {methods.map(item => <button type="button" key={item.id} aria-pressed={method === item.id} onClick={() => setMethod(item.id)}>{item.label}</button>)}
    </div>}
    {!evidence || method === 'steps' ? <ol>{result.steps.map((step,i) => <li key={i}><b>{step.title}</b><p>{step.body}</p></li>)}</ol>
      : method === 'table' ? <ProofTable evidence={evidence} duration={duration} onSeek={onSeek} />
        : <ProofGraph evidence={evidence} duration={duration} onSeek={onSeek} />}
  </section>
}
