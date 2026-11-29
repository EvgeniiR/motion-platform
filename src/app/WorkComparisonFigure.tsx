import { GapComparison } from './GapComparison'
import { tr } from '../i18n/messages'
import { displayLesson } from '../content/builtinLocale'
import { appLocale } from '../i18n/locale'
import { comparisonSoloSubject, workRunLabel } from '../content/workComparisonText'
import { minutesPerPeriod, workRuns, type Lesson, type WorkRun } from '../domain/model'
import { q, type Rational } from '../domain/rational'
import { displayQuantityUnit, displayUnit, resolveQuantity, sceneUnits } from '../domain/units'
import { useDisplayLabelScale } from '../display/DisplayPreferences'
import type { ProofMoment } from '../solver/evidence'
import type { ComparisonAnalysis } from '../solver/workComparison'
import { chartScale } from '../timeline/chart'
import { compact, exact } from '../timeline/labels'

const colors = {first:'var(--teal)',second:'var(--terra)',together:'var(--ink)'}
const dashes = {first:undefined,second:'9 5',together:'2 4'}
interface RunRow {run:WorkRun; name:string; minutes:Rational; elapsed:Rational; rate:Rational}
interface PlotProps {rows:RunRow[]; initial:Rational; target:Rational; amountUnit:string; timeUnit:string; sample:Rational}

function RunPlot({rows, initial, target, amountUnit, timeUnit, sample}: PlotProps) {
  const labels = useDisplayLabelScale()
  const scale = chartScale([initial,target])
  const maxTime = rows.reduce((max,row) => max.cmp(row.elapsed) < 0 ? row.elapsed : max, rows[0].elapsed)
  const targetText = exact(target) + ' ' + displayQuantityUnit(amountUnit,target)
  const longTarget = targetText.length * 7 * labels > 110
  const guideText = longTarget ? tr('Цель', 'Target') : targetText
  const left = Math.max(guideText.length * 7 * labels + 10, Math.min(104, Math.max(36, ...scale.ticks.map(t => compact(t).length * 7 * labels + 10))))
  const right = 400 - 28 * labels, top = 12 * labels, bottom = 180 - 25 * labels
  const x = (t: Rational) => left + t.div(maxTime).toNumber() * (right - left)
  const y = (amount: Rational) => bottom - amount.sub(scale.min).div(scale.max.sub(scale.min)).toNumber() * (bottom - top)
  const ticks = [q(0), maxTime]
  for (const elapsed of [sample,...rows.map(row => row.elapsed)]) {
    const width = exact(elapsed).length * 7 * labels
    if (ticks.every(t => Math.abs(x(t)-x(elapsed)) > (width + exact(t).length * 7 * labels)/2 + 5)) ticks.push(elapsed)
  }
  return <div className="ms-graph-method">
    <div className="ms-axis-names"><span>{tr('Количество, {{0}}', 'Quantity ({{0}})', amountUnit)}{longTarget && tr(' · Цель {{0}}', ' · Target {{0}}', targetText)}</span><span>{tr('Время от начала опыта, {{0}}', 'Time since start ({{0}})', timeUnit)}</span></div>
    <svg viewBox="0 0 400 180" role="img" aria-label={tr('Как меняется количество в каждом опыте', 'How the amount changes in each trial')}>
      <desc>{rows.map(row => tr('{{0}} — от {{1}} до {{2}} {{3}} за {{4}} {{5}}', '{{0}} — from {{1}} to {{2}} {{3}} in {{4}} {{5}}', row.name, exact(initial), exact(target), displayQuantityUnit(amountUnit,target), exact(row.elapsed), timeUnit)).join('. ')}</desc>
      {scale.ticks.map(tick => <g key={tick.toString()} className="ms-grid">
        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)}/>
        {Math.abs(y(tick) - y(target)) >= 13 * labels &&
          <text x={left-7} y={y(tick)} textAnchor="end" dominantBaseline="middle">{compact(tick)}</text>}
      </g>)}
      {ticks.map(t => <g key={t.toString()} className="ms-grid">
        <line x1={x(t)} x2={x(t)} y1={top} y2={bottom}/>
        <text x={x(t)} y={bottom+17*labels} textAnchor="middle">{compact(t)}</text>
      </g>)}
      <line x1={left} x2={right} y1={y(target)} y2={y(target)} className="ms-target"/>
      <text x={left-7} y={y(target)} textAnchor="end" dominantBaseline="middle" className="ms-value-label wc-target-label"
        aria-label={tr('Цель {{0}}', 'Target {{0}}', targetText)}>{guideText}</text>
      {rows.map(row => <g key={row.run} data-work-run={row.run}>
        <line x1={left} x2={x(row.elapsed)} y1={y(initial)} y2={y(target)} stroke={colors[row.run]} strokeWidth={2.6} strokeDasharray={dashes[row.run]}/>
        {sample.cmp(row.elapsed) < 0 && <rect x={-2.6} y={-2.6} width={5.2} height={5.2} fill={colors[row.run]}
          transform={`translate(${x(sample)} ${y(initial.add(row.rate.mul(sample)))}) rotate(45)`}>
          <title>{exact(sample)+' '+timeUnit+' · '+exact(initial.add(row.rate.mul(sample)))+' '+displayQuantityUnit(amountUnit,initial.add(row.rate.mul(sample)))}</title></rect>}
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
  const amountUnit = displayQuantityUnit(scene.unit)
  const targetUnit = displayQuantityUnit(scene.unit,target)
  const remaining = target.sub(initial)
  const timeUnit = displayUnit(scene.period === 'hour' ? 'h' : 'min', appLocale())
  const visibleLesson = displayLesson(lesson)
  const asked = lesson.workComparison!.questionRun
  const rows = workRuns.flatMap(run => {
    const minutes = analysis.durations[run], rate = analysis.rates[run]
    return minutes && rate ? [{run, minutes, rate, name:workRunLabel(visibleLesson,run), elapsed:minutes.div(minutesPerPeriod(scene.period))}] : []
  })
  if (!rows.length) return null
  const selected = rows.find(row => row.run === asked)
  function runTime(row: RunRow) {
    const elapsed = exact(row.elapsed) + ' ' + timeUnit
    const caption = tr('Конец опыта «{{0}}»', 'End of the “{{0}}” trial', row.name)
    return replay ? <button type="button" className="wb-text" aria-label={tr('Показать опыт «{{0}}» на сцене · {{1}}', 'Show “{{0}}” in the scene · {{1}}', row.name, elapsed)}
      onClick={() => replay({minutes:row.minutes.toString(),workRun:row.run,caption})}>{elapsed}</button> : elapsed
  }
  const facts = lesson.workComparison!.facts
  const gapFact = facts.find(f => f.kind === 'difference')
  const joint = rows.find(row => row.run === 'together')
  const longer = gapFact && rows.find(row => row.run === gapFact.longer)
  const shorter = gapFact && rows.find(row => row.run !== gapFact.longer && row.run !== 'together')
  if (analysis.soloEquation && gapFact && joint && longer && shorter && !facts.some(f => f.kind === 'completion' && f.run !== 'together')) {
    return <div className="cp-evidence-grid wc-gap-proof" style={{gridTemplateColumns:"minmax(0, 1fr)"}}><GapComparison water={scene.environment === 'tank'} equation={analysis.soloEquation} method={method} joint={joint.elapsed} gap={longer.elapsed.sub(shorter.elapsed)} solo={shorter.elapsed}
      shorter={comparisonSoloSubject(visibleLesson,gapFact.longer === 'first' ? 'second' : 'first')} longer={comparisonSoloSubject(visibleLesson,gapFact.longer)} timeUnit={timeUnit} amount={exact(remaining)+' '+displayQuantityUnit(scene.unit,remaining)}/>
      <ul className="wc-legend" aria-label={tr('Время каждого участника', 'Completion times')}>{rows.map(row => <li key={row.run}>{row.name} · {runTime(row)}</li>)}</ul></div>
  }
  // A common time gives an independent point on every line, even for the unmeasured run.
  const measured = rows.filter(row => facts.some(f => f.kind === 'completion' && f.run === row.run))
  const measuredMin = measured.reduce((min,row) => row.elapsed.cmp(min)<0 ? row.elapsed : min,measured[0].elapsed)
  const sample = measuredMin.div(2)
  const changes = measured.map(row => row.name+' · '+exact(remaining)+' × '+exact(sample)+' ÷ '+exact(row.elapsed)+' = '+exact(row.rate.mul(sample))+' '+displayQuantityUnit(scene.unit,row.rate.mul(sample)))
  const missing = rows.find(row => !measured.includes(row))
  const knownSolo = measured.find(row => row.run !== 'together')
  const construction = missing && measured.length === 2 && knownSolo ? (missing.run === 'together'
    ? exact(measured[0].rate.mul(sample))+' + '+exact(measured[1].rate.mul(sample))
    : exact(joint!.rate.mul(sample))+' − '+exact(knownSolo.rate.mul(sample))) + ' = ' + exact(missing.rate.mul(sample)) : undefined
  return <div className="wc-proof">
    {method === 'table' ? <ol>{analysis.steps.map((step,i) => <li key={i}><strong>{step.title}</strong><p>{step.body}</p></li>)}</ol> : <>
      <p>{tr('Все линии начинаются в одной точке (0; {{0}}). До цели нужно добавить {{1}}. Найдём, сколько прибавится за первые {{2}} {{3}} в каждом известном случае.',
        'All lines start at (0, {{0}}). The amount still needed is {{1}}. Use the measured times to find the increase in the first {{2}} {{3}} in each known case.',exact(initial),exact(remaining)+' '+displayQuantityUnit(scene.unit,remaining),exact(sample),timeUnit)}</p>
      <ul>{changes.map(change => <li key={change}>{change}</li>)}</ul>
      {construction ? <p>{tr('За одно и то же время совместный прирост складывается из двух отдельных. Для линии «{{0}}» прирост равен {{1}}. Вторая точка этой линии — ({{2}}; {{3}}).',
        'Over the same time, the two individual increases add up to the combined increase. For “{{0}}” the increase is {{1}}. The second point on this line is ({{2}}, {{3}}).',missing!.name,construction,exact(sample),exact(initial.add(missing!.rate.mul(sample))))}</p>
        : missing && <ol>{analysis.steps.map((step,i) => <li key={i}>{step.body}</li>)}</ol>}
      <p>{tr('При постоянном темпе количество меняется по прямой. Проведём каждую прямую из начальной точки через найденную точку до уровня {{0}}. Время читаем по горизонтальной оси.',
        'A constant rate gives a straight line. Draw each line from its starting point through the calculated point to the target level of {{0}}. Read the time on the horizontal axis.',exact(target)+' '+displayQuantityUnit(scene.unit,target))}</p>
    </>}
    <div className="cp-evidence-grid">

    {method === 'table' ? <div className="ms-table-scroll"><table aria-label={tr('Сравнение опытов', 'Compare trials')}>
      <thead><tr><th scope="col">{tr('Опыт', 'Trial')}</th><th scope="col">{tr('Темп, {{0}}', 'Rate ({{0}})', displayUnit(sceneUnits(scene).rate, appLocale()))}</th><th scope="col">{tr('Время до цели', 'Time to target')}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.run} data-work-run={row.run}><th scope="row">{row.name}</th><td>{exact(row.rate)}</td><td>{runTime(row)}</td></tr>)}</tbody>
    </table></div> : <div><RunPlot rows={rows} initial={initial} target={target} amountUnit={amountUnit} timeUnit={timeUnit} sample={sample}/>
      <ul className="wc-legend" aria-label={tr('Опыты на графике', 'Trials on the graph')}>{rows.map(row => <li key={row.run}>
        <svg aria-hidden="true" width="32" height="12"><line x1="0" x2="32" y1="6" y2="6" stroke={colors[row.run]} strokeWidth="3" strokeDasharray={dashes[row.run]}/></svg>
        {row.name} · {runTime(row)}
      </li>)}</ul></div>}
    <div className="cp-evidence-reading">
      {method === 'table' && <p>{tr('Для каждой строки разделим оставшийся объём на производительность или расход в этой строке. Так получим время до цели.', 'In each row, divide the remaining amount by that row’s rate to get the time needed.')}</p>}
      {selected && <p>{method === 'table'
        ? tr('Для опыта «{{0}}» делим {{1}} на {{2}}. Получаем {{3}} {{4}}.', 'For “{{0}}”, divide {{1}} by {{2}} to get {{3}} {{4}}.',
          selected.name,exact(target.sub(initial)),exact(selected.rate),exact(selected.elapsed),timeUnit)
        : tr('Выбираем линию «{{0}}». На уровне {{1}} {{2}} её конец соответствует времени {{3}} {{4}}.',
          'Follow the line for “{{0}}”. Its endpoint at {{1}} {{2}} corresponds to {{3}} {{4}}.', selected.name,exact(target),targetUnit,exact(selected.elapsed),timeUnit)}</p>}
      {rows.length < workRuns.length && <p>{analysis.limitation?.message ?? tr('Для остальных опытов данных недостаточно.', 'There isn’t enough information for the other trials.')}</p>}
    </div>
  </div></div>
}
