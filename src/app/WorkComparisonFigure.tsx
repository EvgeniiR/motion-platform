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
  const guideText = longTarget ? 'Цель' : targetText
  const left = Math.max(guideText.length * 7 * labels + 10, Math.min(104, Math.max(36, ...scale.ticks.map(t => compact(t).length * 7 * labels + 10))))
  const right = 400 - 28 * labels, top = 12 * labels, bottom = 180 - 25 * labels
  const x = (t: Rational) => left + t.div(maxTime).toNumber() * (right - left)
  const y = (amount: Rational) => bottom - amount.sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  return <div className="ms-graph-method">
    <div className="ms-axis-names"><span>Количество, {amountUnit}{longTarget && ' · Цель ' + targetText}</span><span>Время от начала опыта, {timeUnit}</span></div>
    <svg viewBox="0 0 400 180" role="img" aria-label="Количество в независимых опытах">
      <desc>{rows.map(row => row.name + ' — от ' + exact(initial) + ' до ' + exact(target) + ' ' + amountUnit + ' за ' + exact(row.elapsed) + ' ' + timeUnit).join('. ')}</desc>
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
        aria-label={'Цель ' + targetText}>{guideText}</text>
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
  const amountUnit = displayUnit(scene.unit)
  const timeUnit = scene.period === 'hour' ? 'ч' : 'мин'
  const rows = workRuns.flatMap(run => {
    const minutes = analysis.durations[run], rate = analysis.rates[run]
    return minutes && rate ? [{run, minutes, rate, name:workRunLabel(lesson,run), elapsed:minutes.div(minutesPerPeriod(scene.period))}] : []
  })
  if (!rows.length) return null
  function runTime(row: RunRow) {
    const elapsed = exact(row.elapsed) + ' ' + timeUnit
    const caption = 'Окончание опыта «' + row.name + '»'
    return replay ? <button type="button" className="wb-text" aria-label={'Показать опыт «' + row.name + '» на сцене · ' + elapsed}
      onClick={() => replay({minutes:row.minutes.toString(),workRun:row.run,caption})}>{elapsed}</button> : elapsed
  }
  return <div className="wc-proof cp-evidence-grid">
    {method === 'table' ? <div className="ms-table-scroll"><table aria-label="Сравнение опытов">
      <thead><tr><th scope="col">Опыт</th><th scope="col">Темп, {displayUnit(sceneUnits(scene).rate)}</th><th scope="col">Время до цели</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.run} data-work-run={row.run}><th scope="row">{row.name}</th><td>{exact(row.rate)}</td><td>{runTime(row)}</td></tr>)}</tbody>
    </table></div> : <div><RunPlot rows={rows} initial={initial} target={target} amountUnit={amountUnit} timeUnit={timeUnit}/>
      <ul className="wc-legend" aria-label="Опыты на графике">{rows.map(row => <li key={row.run}>
        <svg aria-hidden="true" width="32" height="12"><line x1="0" x2="32" y1="6" y2="6" stroke={colors[row.run]} strokeWidth="3" strokeDasharray={dashes[row.run]}/></svg>
        {row.name} · {runTime(row)}
      </li>)}</ul></div>}
    <div className="cp-evidence-reading"><p>В начале каждого опыта {exact(initial)} {amountUnit}. До цели нужно прибавить {exact(target.sub(initial))} {amountUnit}.</p>
      {method === 'graph' ? <p>Время отсчитывают от начала каждого опыта. Конец отрезка показывает, когда достигнута цель {exact(target)} {amountUnit}.</p>
        : <p>Делим оставшееся количество на темп выбранного опыта и получаем его время до цели.</p>}
      {rows.length < workRuns.length && <p>{analysis.limitation?.message ?? 'Для остальных опытов данных пока недостаточно.'}</p>}
    </div>
  </div>
}
