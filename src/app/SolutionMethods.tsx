import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { Solution } from '../solver/solve'
import { separationMoment, type PiecewiseEvidence, type ProofMoment, type ProofRow, type ProofSeries, type RouteEvidence, type TrainEvidence } from '../solver/evidence'
import { q } from '../domain/rational'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'
import { proofGraphLabels } from './proofGraphLabels'
import './solutionMethods.css'

interface Props { result: Solution; duration: string; onSeek?: (minutes: string) => void; onReplayProof?: (moment: ProofMoment) => void }
const reasons: Record<ProofRow['reason'], string> = {
  start: 'Начало', pursuit: 'Начало погони', stage: 'Смена этапа', bound: 'Граница бака', answer: 'Ответ',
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
    <div className="cp-evidence-figure"><div className="ms-table-scroll"><table aria-label="Табличное решение">
      <thead><tr><th scope="col">Время, мин</th>{series.map((line,i) => <th scope="col" key={i}>
        {chase ? axes[i] : line.name}, {unit}</th>)}<th scope="col">{chase ? 'x₁ − x₂' : 'До цели'}, {unit}</th></tr></thead>
      <tbody>{rows.map(row => {
        const delta = chase ? q(row.values[0]).sub(row.values[1]) : q(evidence.target).sub(row.values[0])
        return <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'answer' ? 'ms-final-row' : ''}>
          <th scope="row">
            {onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0) ? <button type="button" aria-label={'Показать на шкале ' + n(row.minutes) + ' мин'}
              onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes,caption:reasons[row.reason]}) : onSeek?.(row.minutes)}>{n(row.minutes)}</button> : n(row.minutes)}
            <small>{reasons[row.reason]}</small>
          </th>
          {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}<td>{exact(delta)}</td>
        </tr>
      })}</tbody>
    </table></div>
    {chase && <div className="ms-symbols">{series.map((line,i) => <span key={i}>{axes[i]} — {line.name}</span>)}</div>}
    </div><div className="cp-evidence-reading"><p>{chase ? 'Вычитаем координаты в каждой строке. Встречу ищем после ' + n(evidence.after) + ' мин.'
      : 'Вычитаем имеющееся количество из цели ' + n(evidence.target) + ' ' + unit + '. Ищем момент, когда остаток станет нулевым.'}</p>
    <p>{'В момент ' + n(evidence.segmentStart) + ' мин ' + (chase ? 'отрыв равен ' : 'до цели остаётся ') + exact(amount.abs()) + ' ' + unit + '. '}
      {wait.cmp(0) > 0 && <>{chase ? 'За минуту отрыв сокращается на ' : 'За минуту разность сокращается на '}{exact(netChange.abs())} {unit}.
        {' До цели ' + exact(amount.abs()) + ' ÷ ' + exact(netChange.abs()) + ' = ' + exact(wait) + ' мин.'}</>}
    </p></div>
  </div>
}

function TrainTable({evidence, duration, onSeek, onReplayProof}: {evidence: TrainEvidence} & Pick<Props,'duration'|'onSeek'|'onReplayProof'>) {
  const labels = {entry:evidence.entryMoment.caption, stage:'Смена этапа', exit:evidence.exitMoment.caption}
  function navigate(row: TrainEvidence['rows'][number]) {
    if (onReplayProof) {
      const moment = row.reason === 'entry' ? evidence.entryMoment : row.reason === 'exit' ? evidence.exitMoment : {minutes:row.minutes, caption:'Смена этапа'}
      onReplayProof(moment)
    } else onSeek?.(row.minutes)
  }
  return <div className="ms-table-method cp-evidence-grid">
    <div className="ms-table-scroll"><table aria-label="Прохождение поезда">
      <thead><tr><th scope="col">Время, мин</th><th scope="col">Левый конец, {evidence.unit}</th><th scope="col">Правый конец, {evidence.unit}</th></tr></thead>
      <tbody>{evidence.rows.map(row => <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'exit' ? 'ms-final-row' : undefined}>
        <th scope="row">{onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
          ? <button type="button" aria-label={row.reason === 'stage' ? 'Показать смену этапа в ' + n(row.minutes) + ' мин' :
            row.reason === 'entry' ? 'Показать вход на шкале' : 'Показать выход на шкале'}
            onClick={() => navigate(row)}>{n(row.minutes)}</button> : n(row.minutes)}
          <small>{labels[row.reason]}</small></th>
        {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}
      </tr>)}</tbody>
    </table></div>
    <div className="cp-evidence-reading">{evidence.origin === 'entry' && <p>Координаты отсчитаны от отметки входа.</p>}
    <p>Длительность прохождения равна разности моментов выхода и входа: {n(evidence.exit)} − {n(evidence.entry)} = {n(evidence.elapsed)} мин.</p></div>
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
  return <svg viewBox="0 0 360 170" role="img" aria-label="Графическое решение">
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
      {averageSpeed && <line className="ms-target" aria-label="Средняя скорость за промежуток"
        x1={x(first.minutes)} x2={x(last.minutes)} y1={y(first.values[0])} y2={y(last.values[0])}/>}
      <line x1={right} x2={right} y1={y(last.values[0])} y2={bottom} stroke="var(--chart-axis)" strokeDasharray="2 3"/>
      {rows.map(row => <g key={row.minutes} data-knot-time={row.minutes}>
        {Array.from(new Set(row.values)).map(value => <circle key={value} cx={x(row.minutes)} cy={y(value)}
          r={row.reason === 'answer' ? 4.8 : 3.4} fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.8">
          <title>{n(row.minutes) + ' мин · ' + n(value) + ' ' + unit}</title>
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
    if (row.reason === 'answer') return chase ? 'Встреча' : 'Цель достигнута'
    if (row.reason === 'stage' && !chase && rows[i+1]) {
      const next = rows[i+1]
      const rate = q(next.values[0]).sub(row.values[0]).div(q(next.minutes).sub(row.minutes))
      return 'Новый темп ' + exact(rate) + ' ' + unit + '/мин'
    }
    return reasons[row.reason]
  }
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure"><div className="ms-axis-names"><span>{chase ? 'Координата' : series[0].name}, {unit}</span><span>Время, мин</span></div>
    <EvidencePlot rows={rows} series={series} unit={unit} target={chase ? undefined : evidence.target}
      description={(chase ? 'Пересечение графиков' : 'Пересечение с уровнем цели') + ' в точке (' + n(last.minutes) + ' мин, ' + n(last.values[0]) + ' ' + unit + ').'}/>

    <ul className="ms-lines">{series.map((line,i) => <li key={i}>
      <i style={{borderColor: colors[i], borderTopStyle: i ? 'dashed' : 'solid'}}/><span>{line.name}</span></li>)}
      {!chase && <li><i className="ms-goal-line"/><span>Цель {n(evidence.target)} {unit}</span></li>}
    </ul>
    <div className="ms-knots" aria-label="Точки смены этапов и ответа">{rows.map((row,i) => {
      if (row.reason === 'start') return null
      const caption = knotCaption(row,i)
      const quantities = chase && row.values[0] !== row.values[1]
        ? row.values.map((value,j) => axes[j] + ' = ' + n(value) + '\u00a0' + unit).join(', ')
        : n(row.values[0]) + '\u00a0' + unit
      const reading = n(row.minutes) + '\u00a0мин · ' + quantities
      const content = <><strong>{caption}</strong><span>{reading}</span></>
      return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
        ? <button type="button" key={row.minutes} data-proof-knot={row.minutes}
          aria-label={row.reason === 'answer' ? 'Перейти к ответу на шкале' : caption + ', ' + reading + ', перейти на шкалу'}
          onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes, caption}) : onSeek?.(row.minutes)}>{content}</button>
        : <div key={row.minutes} data-proof-knot={row.minutes}>{content}</div>
    })}</div>
    </div><div className="cp-evidence-reading"><p>{chase ? 'На каждом этапе скорости постоянны, поэтому соединяем его крайние точки отрезками. После ' + n(evidence.after) + ' мин ищем первое пересечение двух графиков.'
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
      (chase ? 'координату ' : 'количество ') + n(last.values[0]) + ' ' + unit + '.'}</p></div>
  </div>
}

const routeReading: Record<RouteEvidence['quantity'],string> = {
  landmarkOffset:'Вычитаем координату отметки из координаты участника. Ноль означает, что участник находится у отметки.',
  averageSpeed:'Делим пройденный за промежуток путь на его длительность. Время остановок входит в эту длительность.',
  path:'Складываем длины участков пути. При развороте пройденный путь продолжает расти, во время остановки остаётся прежним.',
  separation:'Берём модуль разности координат. При встрече расстояние равно нулю. На участке после разворота расстояние может снова увеличиться или уменьшиться.',
}

function RouteFigure({method,evidence,duration,onReplayProof,onSeek}: {method:'table'|'graph'; evidence:RouteEvidence} & Pick<Props,'duration'|'onReplayProof'|'onSeek'>) {
  const {rows,unit,name,target} = evidence
  const last = rows[rows.length-1]
  const reading = n(last.minutes) + ' мин · ' + n(last.value) + ' ' + unit
  const knots: ProofRow[] = rows.map((row,i) => ({minutes:row.minutes,values:[row.value], reason:i === rows.length-1 ? 'answer' : i === 0 ? 'start' : 'stage'}))
  function rowMoment(row: RouteEvidence['rows'][number]) {
    return evidence.participants ? separationMoment(q(row.minutes), row.caption, evidence.participants, q(row.value))
      : {minutes:row.minutes, caption:row.caption}
  }
  function point(row:RouteEvidence['rows'][number]) {
    return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
      ? <button type="button" aria-label={'Показать на сцене · ' + n(row.minutes) + ' мин · ' + row.caption}
        onClick={() => onReplayProof ? onReplayProof(rowMoment(row)) : onSeek?.(row.minutes)}>{n(row.minutes)}</button>
      : n(row.minutes)
  }
  return <div className={'cp-evidence-grid ' + (method === 'graph' ? 'ms-graph-method' : 'ms-table-method')}>
    {method === 'table' ? <div className="ms-table-scroll"><table aria-label="Табличное решение">
      <thead><tr><th scope="col">Время, мин</th><th scope="col">{name}, {unit}</th></tr></thead>
      <tbody>{rows.map((row,i) => <tr key={row.minutes} data-time={row.minutes} className={i === rows.length-1 ? 'ms-final-row' : undefined}>
        <th scope="row">{point(row)}<small>{row.caption}</small></th><td>{n(row.value)}</td></tr>)}</tbody></table></div> :
      <div className="cp-evidence-figure"><div className="ms-axis-names"><span>{name}, {unit}</span><span>Время, мин</span></div>
        <EvidencePlot rows={knots} series={[{name}]} unit={unit} target={target} averageSpeed={evidence.quantity === 'averageSpeed'} description={last.caption + ': ' + reading}/>
        {target !== undefined && <ul className="ms-lines"><li><i className="ms-goal-line"/>Уровень {n(target)} {unit}</li></ul>}
        <div className="ms-knots">{rows.map(row => {
          const content = <><strong>{row.caption}</strong><span>{n(row.minutes)} мин · {n(row.value)} {unit}</span></>
          return onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0) ?
            <button type="button" key={row.minutes} data-proof-knot={row.minutes}
              aria-label={'Показать на сцене · ' + n(row.minutes) + ' мин · ' + row.caption}
              onClick={() => onReplayProof ? onReplayProof(rowMoment(row)) : onSeek?.(row.minutes)}>{content}</button> :
            <div key={row.minutes}>{content}</div>
        })}</div>
      </div>}
    <div className="cp-evidence-reading"><p>{routeReading[evidence.quantity]}</p>
      {method === 'graph' && <p>{evidence.quantity === 'landmarkOffset'
        ? 'Прибытие видно там, где линия подходит к нулю. Горизонтальный участок на нуле означает стоянку у отметки. Считаем каждое прибытие один раз.'
        : evidence.quantity === 'averageSpeed' ? 'Пунктир соединяет первую и последнюю точки. Его наклон равен средней скорости за промежуток в ' + unit + '/мин.'
        : target !== undefined ? 'Ищем точки на уровне ' + n(target) + ' ' + unit + ' после указанного в вопросе момента и считаем их по порядку.'
        : 'Между соседними точками величина меняется равномерно. Значение в заданный момент читаем по вертикальной оси.'}</p>}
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
