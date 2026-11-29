import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import { appLocale } from '../i18n/locale'
import { workRunLabel } from '../content/workComparisonText'
import { minutesPerPeriod, workRuns, type Lesson, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { ProofMoment } from '../solver/evidence'
import type { ComparisonAnalysis } from '../solver/workComparison'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'

const colors = {first:'var(--teal)',second:'var(--terra)',together:'var(--ink)'}
const dashes = {first:undefined,second:'9 5',together:'2 4'}
interface RunRow {run:WorkRun; name:string; minutes:Rational; elapsed:Rational; rate:Rational}
interface PlotProps {rows:RunRow[]; initial:Rational; target:Rational; amountUnit:string; timeUnit:string}

function RunPlot({rows, initial, target, amountUnit, timeUnit}: PlotProps) {
  const labels = useDisplayLabelScale()
  const scale = chartScale([initial,target])
  const maxTime = rows.reduce((max,row) => max.cmp(row.elapsed) < 0 ? row.elapsed : max, rows[0].elapsed)
  const targetText = exact(target) + ' ' + amountUnit
  const longTarget = targetText.length * 7 * labels > 110
  const guideText = longTarget ? tr('Цель', 'Target') : targetText
  const left = Math.max(guideText.length * 7 * labels + 10, Math.min(104, Math.max(36, ...scale.ticks.map(t => compact(t).length * 7 * labels + 10))))
  const right = 400 - 28 * labels, top = 12 * labels, bottom = 180 - 25 * labels
  const x = (t: Rational) => left + t.div(maxTime).toNumber() * (right - left)
  const y = (amount: Rational) => bottom - amount.sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  return <div className="ms-graph-method">
    <div className="ms-axis-names"><span>{tr('Количество, {{0}}', 'Quantity ({{0}})', amountUnit)}{longTarget && tr(' · Цель {{0}}', ' · Target {{0}}', targetText)}</span><span>{tr('Время от начала опыта, {{0}}', 'Time since start ({{0}})', timeUnit)}</span></div>
    <svg viewBox="0 0 400 180" role="img" aria-label={tr('Количество в независимых опытах', 'Quantity over time in independent runs')}>
      <desc>{rows.map(row => tr('{{0}} — от {{1}} до {{2}} {{3}} за {{4}} {{5}}', '{{0}} — from {{1}} to {{2}} {{3}} in {{4}} {{5}}', row.name, exact(initial), exact(target), amountUnit, exact(row.elapsed), timeUnit)).join('. ')}</desc>
      {scale.ticks.map(tick => <g key={tick.toString()} className="ms-grid">
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)}/>
        {Math.abs(y(tick) - y(target)) >= 13 * labels &&
          <text x={left-7} y={y(tick)} textAnchor="end" dominantBaseline="middle">{compact(tick)}</text>}
      </g>)}
      {[q(0), maxTime.div(2), maxTime].map(t => <g key={t.toString()} className="ms-grid">
        <line x1={x(t)} x2={x(t)} y1={top} y2={bottom}/>
        <text x={x(t)} y={bottom+17*labels} textAnchor="middle">{compact(t)}</text>
      </g>)}
      <line x1={left} x2={right} y1={y(target)} y2={y(target)} className="ms-target"/>
      <text x={left-7} y={y(target)} textAnchor="end" dominantBaseline="middle" className="ms-value-label wc-target-label"
        aria-label={tr('Цель {{0}}', 'Target {{0}}', targetText)}>{guideText}</text>
      {rows.map(row => <g key={row.run} data-work-run={row.run}>
        <line x1={left} x2={x(row.elapsed)} y1={y(initial)} y2={y(target)} stroke={colors[row.run]} strokeWidth={2.6} strokeDasharray={dashes[row.run]}/>
        <circle cx={x(row.elapsed)} cy={y(target)} r={3.7} fill="var(--surface)" stroke={colors[row.run]} strokeWidth={2}/>
      </g>)}
    </svg>
  </div>
}

export function WorkComparisonFigure({lesson, analysis, method, replay}: {
  lesson:Lesson; analysis:ComparisonAnalysis; method:'table'|'graph'; replay?:(moment:ProofMoment) => void
}) {
  const {scene, question} = lesson
  if (question.kind !== 'stockTarget') return null
  const initial = resolveQuantity(scene.initialStock ?? '0',[],scene.unit)
  const target = resolveQuantity(question.target,[],scene.unit)
  const amountUnit = displayUnit(scene.unit, appLocale())
  const timeUnit = displayUnit(scene.period === 'hour' ? 'h' : 'min', appLocale())
  const visibleLesson = displayLesson(lesson)
  const rows = workRuns.flatMap(run => {
    const minutes = analysis.durations[run], rate = analysis.rates[run]
    return minutes && rate ? [{run, minutes, rate, name:workRunLabel(visibleLesson,run), elapsed:minutes.div(minutesPerPeriod(scene.period))}] : []
  })
  if (!rows.length) return null
  function runTime(row: RunRow) {
    const elapsed = exact(row.elapsed) + ' ' + timeUnit
    const caption = tr('Окончание опыта «{{0}}»', 'Completion of “{{0}}”', row.name)
    return replay ? <button type="button" className="wb-text" aria-label={tr('Показать опыт «{{0}}» на сцене · {{1}}', 'Show “{{0}}” in the scene · {{1}}', row.name, elapsed)}
      onClick={() => replay({minutes:row.minutes.toString(),workRun:row.run,caption})}>{elapsed}</button> : elapsed
  }
  return <div className="wc-proof cp-evidence-grid">
    {method === 'table' ? <div className="ms-table-scroll"><table aria-label={tr('Сравнение опытов', 'Comparison of runs')}>
      <thead><tr><th scope="col">{tr('Опыт', 'Run')}</th><th scope="col">{tr('Темп, {{0}}', 'Rate ({{0}})', displayUnit(sceneUnits(scene).rate, appLocale()))}</th><th scope="col">{tr('Время до цели', 'Time to target')}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.run} data-work-run={row.run}><th scope="row">{row.name}</th><td>{exact(row.rate)}</td><td>{runTime(row)}</td></tr>)}</tbody>
    </table></div> : <div><RunPlot rows={rows} initial={initial} target={target} amountUnit={amountUnit} timeUnit={timeUnit}/>
      <ul className="wc-legend" aria-label={tr('Опыты на графике', 'Runs shown in the graph')}>{rows.map(row => <li key={row.run}>
        <svg aria-hidden="true" width="32" height="12"><line x1="0" x2="32" y1="6" y2="6" stroke={colors[row.run]} strokeWidth="3" strokeDasharray={dashes[row.run]}/></svg>
        {row.name} · {runTime(row)}
      </li>)}</ul></div>}
    <div className="cp-evidence-reading"><p>{tr('В начале каждого опыта {{0}} {{1}}. До цели нужно прибавить {{2}} {{1}}.', 'Each run starts at {{0}} {{1}}. Reaching the target requires adding {{2}} {{1}}.', exact(initial), amountUnit, exact(target.sub(initial)))}</p>
      {method === 'graph' ? <p>{tr('Время отсчитывают от начала каждого опыта. Конец отрезка показывает, когда достигнута цель {{0}} {{1}}.', 'Time starts at zero in each run. Each line ends when the quantity reaches the target of {{0}} {{1}}.', exact(target), amountUnit)}</p>
        : <p>{tr('Делим оставшееся количество на темп выбранного опыта и получаем его время до цели.', 'Divide the remaining quantity by the rate in the selected run to find its time to target.')}</p>}
      {rows.length < workRuns.length && <p>{analysis.limitation?.message ?? tr('Для остальных опытов данных пока недостаточно.', 'There is insufficient information for the other runs.')}</p>}
    </div>
  </div>
}
