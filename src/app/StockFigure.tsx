import { q } from '../domain/rational'
import { displayQuantityUnit, displayUnit, unitConversion } from '../domain/units'
import { tr } from '../i18n/messages'
import type { PiecewiseEvidence, ProofMoment, ProofRow } from '../solver/evidence'
import type { Step } from '../solver/solve'
import { rateNumber, rateUnitInProse, timeAtRate } from '../solver/notation'
import { exact } from '../timeline/labels'
import { EvidencePlot } from './EvidencePlot'
import { ModelTableView } from './ModelTableView'

interface Props {
  evidence: Extract<PiecewiseEvidence, {kind:'stock'}>
  steps: Step[]
  method: 'table' | 'graph'
  duration: string
  onReplayProof?: (moment: ProofMoment) => void
  onSeek?: (minutes: string) => void
}

export function StockFigure({evidence, steps, method, duration, onReplayProof, onSeek}: Props) {
  const {rows, series:[line], target, unit, trialCaption} = evidence
  const period = unitConversion(evidence.timeUnit ?? 'min', 'min')!
  const timeUnit = displayUnit(evidence.timeUnit ?? 'min')
  const elapsed = (minutes: string) => exact(q(minutes).div(period))
  const distance = (value: string) => q(target).sub(value).abs()
  const last = rows[rows.length-1]
  const plotRows = rows.map(row => ({...row, minutes:q(row.minutes).div(period).toString()}))
  const start = q(evidence.segmentStart).div(period)
  const gap = distance(line.intercept)
  const rate = q(line.perMinute).mul(period).abs()
  const wait = q(last.minutes).div(period).sub(start)
  const phase = (row: ProofRow) => {
    if (row.caption) return row.caption
    if (row.reason === 'answer') return tr('Цель достигнута', 'Target reached')
    if (row.reason === 'bound') return q(row.values[0]).cmp(0) === 0 ? tr('Ёмкость пуста', 'Container empty') : tr('Ёмкость полна', 'Container full')
    return row.reason === 'start' ? tr('Начало', 'Start') : tr('Смена этапа', 'Stage change')
  }
  function point(row: ProofRow, graph: boolean) {
    const caption = phase(row)
    const reading = elapsed(row.minutes) + ' ' + timeUnit + ' · ' + exact(q(row.values[0])) + ' ' + displayQuantityUnit(unit,q(row.values[0]))
    const text = graph ? <><strong>{caption}</strong><span>{reading}</span></> : elapsed(row.minutes)
    if (!onReplayProof && (!onSeek || q(row.minutes).cmp(duration) > 0)) return <span key={row.minutes}>{text}</span>
    return <button type="button" key={row.minutes} data-proof-knot={graph ? row.minutes : undefined}
      aria-label={graph && row.reason === 'answer' ? tr('Перейти к ответу на шкале', 'Go to the answer on the timeline') :
        tr('Показать на шкале {{0}} · {{1}}', 'Show on the timeline · {{0}} · {{1}}', reading, caption)}
      onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes,caption}) : onSeek?.(row.minutes)}>{text}</button>
  }
  const targetText = exact(q(target)) + ' ' + displayQuantityUnit(unit,q(target))
  const answerTime = elapsed(last.minutes) + ' ' + timeUnit
  const linkedTimeUnit = trialCaption && evidence.timeUnit === 'h' && evidence.answerUnit === 'h' ? 'min' : evidence.answerUnit
  const conversion = linkedTimeUnit && linkedTimeUnit !== evidence.timeUnit
    ? answerTime+' = '+exact(q(last.minutes).mul(unitConversion('min', linkedTimeUnit)!))+' '+displayUnit(linkedTimeUnit)+'.' : undefined
  const description = tr('Уровень {{0}} впервые достигнут через {{1}}.', 'The amount first reaches {{0}} at {{1}}.', targetText, answerTime)
  // Include rate derivations when they precede the final division, including inferred and pair rates.
  const finish = steps.findIndex(s => s.moment?.minutes === last.minutes)
  const setup = steps.slice(0, finish >= 0 ? finish : -1)
  const rising = q(target).cmp(line.intercept) >= 0
  const remainingLabel = evidence.water ? (rising ? tr('Осталось долить','Water still to add') : tr('Осталось слить','Water still to drain'))
    : rising ? tr('Осталось выполнить','Work remaining') : tr('Осталось убрать','Amount still to remove')
  const stepTime = gap.cmp(rate.mul(2)) >= 0 ? q(1) : gap.div(rate.mul(2))
  const delta = q(line.perMinute).mul(period).mul(stepTime)
  plotRows.splice(-1,0,{minutes:start.add(stepTime).toString(),values:[q(line.intercept).add(delta).toString()],reason:'stage'})
  const rateUnit = evidence.rateUnit ?? unit + '/' + (evidence.timeUnit ?? 'min')
  const gapLabel = exact(gap)+' '+displayQuantityUnit(unit,gap)
  const action = evidence.water ? (rising ? tr('долить','added') : tr('слить','drained')) : (rising ? tr('выполнить','completed') : tr('убрать','removed'))
  return <div className="wc-proof">
    {setup.length > 0 && <ol>{setup.map((s,i) => <li key={i}><strong>{s.title}</strong><p>{s.body}</p>
      {s.model && <ModelTableView model={s.model}/>}</li>)}</ol>}
    {trialCaption && <p><strong>{trialCaption}</strong>. {tr('Время отсчитываем от начала этого опыта.', 'Measure elapsed time from the start of this trial.')}</p>}
    {method === 'graph' ? <p>{trialCaption ? tr('Нанесём начальную точку ({{0}}; {{1}}). За {{5}} {{6}} количество увеличивается на {{2}}. Через точку ({{3}}; {{4}}) проводим прямую до горизонтали {{7}}.',
      'Plot the starting point ({{0}}, {{1}}). In {{5}} {{6}} the amount increases by {{2}}. Draw the line through ({{3}}, {{4}}) to the horizontal level {{7}}.',
      exact(start),exact(q(line.intercept)),exact(delta),exact(start.add(stepTime)),exact(q(line.intercept).add(delta)),exact(stepTime),timeUnit,exact(q(target))) : tr('Отметим время и количество в начале каждого этапа. На последнем этапе начнём в точке ({{0}}; {{1}}). За {{5}} {{6}} количество меняется на {{2}}, значит, прямая проходит также через ({{3}}; {{4}}). Проведём её до горизонтали {{7}} и прочитаем время пересечения.',
      'Plot the time and amount at the start of each stage. The last line starts at ({{0}}, {{1}}). In {{5}} {{6}} the change is {{2}}, so the same straight line passes through ({{3}}, {{4}}). Draw it to the horizontal line at {{7}} and read the time where they meet.',
      exact(start),exact(q(line.intercept)),exact(delta),exact(start.add(stepTime)),exact(q(line.intercept).add(delta)),exact(stepTime),timeUnit,exact(q(target)))}</p>
      : <p>{trialCaption ? tr('Запишем начальное количество и момент достижения цели.', 'Record the starting amount and the time when the target is reached.') : tr('В начале этапа запишем время и количество. В столбце «{{0}}» запишем, сколько ещё нужно до цели.', 'For each stage, enter the time and amount at its start. In the “{{0}}” column, enter the amount still needed to reach the target.',remainingLabel)}</p>}
    <div className={'cp-evidence-grid ' + (method === 'graph' ? 'ms-graph-method' : 'ms-table-method')}>
    {method === 'table' ? <div className="ms-table-scroll"><table aria-label={tr('Табличное решение', 'Solution table')}>
      <thead><tr><th scope="col">{tr('Время', 'Time')}, {timeUnit}</th><th scope="col">{line.name}, {unit}</th>
        <th scope="col">{remainingLabel}, {unit}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'answer' ? 'ms-final-row' : undefined}>
        <th scope="row">{point(row,false)}<small>{phase(row)}</small></th>
        <td>{exact(q(row.values[0]))}</td><td>{exact(distance(row.values[0]))}</td></tr>)}</tbody>
    </table></div> : <div className="cp-evidence-figure">
      <div className="ms-axis-names"><span>{line.name}, {unit}</span><span>{tr('Время', 'Time')}, {timeUnit}</span></div>
      <EvidencePlot rows={plotRows} series={[line]} unit={unit} timeUnit={timeUnit} target={target} description={description}/>
      <ul className="ms-lines"><li><i className="ms-goal-line"/>{tr('Цель {{0}}', 'Target {{0}}',targetText)}</li></ul>
      <div className="ms-knots">{rows.slice(1).map(row => point(row,true))}</div>
    </div>}
    <div className="cp-evidence-reading">
      <p>{trialCaption
        ? tr('В начале совместного опыта нужно {{0}} {{1}}.', 'At the start of the joint trial, {{1}} still needs to be {{0}}.', action,gapLabel)
        : tr('Осталось {{0}} {{1}}', '{{2}}: {{1}}',action,gapLabel,remainingLabel).replace(/\.?$/,'.')}{' '}
        {tr('При темпе {{0}} {{1}} понадобится {{2}} = {{3}} {{4}}.', 'At a rate of {{0}} {{1}}, this takes {{2}} = {{3}} {{4}}.',
          rateNumber(rateUnit,rate),rateUnitInProse(rateUnit,rate),timeAtRate(gap,rate,rateUnit),exact(wait),timeUnit)}
        {start.cmp(0) > 0 && ' ' + tr('От начала прошло {{0}} + {{1}} = {{2}}.', 'The elapsed time from the start is {{0}} + {{1}} = {{2}}.',exact(start),exact(wait),answerTime)}
        {conversion && ' '+conversion}</p>
    </div>
  </div></div>
}
