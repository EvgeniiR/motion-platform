import { tr } from '../i18n/messages'
import type { Solution } from '../solver/solve'
import { separationMoment, type PiecewiseEvidence, type ProofMoment, type ProofRow, type RouteEvidence, type TrainEvidence } from '../solver/evidence'
import { q } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { exact, sceneTimeReading, timeInUnit, type SceneTimeUnit } from '../timeline/labels'
import { EvidencePlot } from './EvidencePlot'
import { GraphSlopeFigure, TrainPassageGraph, TrainPassageReading, trainContactCaptions } from './SpecialGraphMethods'
import { VelocityAreaFigure } from './VelocityAreaFigure'
import { EncounterParameterGraph } from './EncounterParameterGraph'
import { PositionConstruction } from './PositionConstruction'
import { StockFigure } from './StockFigure'
import { MeetingConstruction, MeetingFigure, MeetingIntersection } from './MeetingFigure'
import { proofPositionLabel } from './proofPositionLabel'
import './solutionMethods.css'

interface Props { result: Solution; duration: string; onSeek?: (minutes: string) => void; onReplayProof?: (moment: ProofMoment) => void }
function proofReason(reason: ProofRow['reason']) {
  return {
    start:tr('Начало', 'Start'), pursuit:tr('Начало погони', 'Start of pursuit'), stage:tr('Смена этапа', 'Stage change'),
    after:tr('Граница отсчёта', 'Counting starts after this time'), meeting:tr('Встреча', 'Meeting'),
    bound:tr('Пустой или полный бак', 'Tank empty or full'), answer:tr('Ответ', 'Answer'),
  }[reason]
}
const n = (value: string) => exact(q(value))
function PositionColumns({evidence, names, separation = false, timeUnit = 'min'}: {
  evidence:{unit:string; coordinateOrigin?:string}; names:string[]; separation?:boolean; timeUnit?:SceneTimeUnit
}) {
  return <>
    <colgroup span={1}/><colgroup className="ms-position-columns" span={names.length}/>{separation && <colgroup span={1}/>}
    <thead>
      <tr>
        <th scope="col" rowSpan={2}>{tr('Время, {{0}}', 'Time, {{0}}', displayUnit(timeUnit))}</th>
        <th className="ms-coordinate-group" scope="colgroup" colSpan={names.length}>{proofPositionLabel(evidence)}</th>
        {separation && <th scope="col" rowSpan={2}>{tr('Расстояние между ними', 'Separation')}, {evidence.unit}</th>}
      </tr>
      <tr>{names.map((name,i) => <th scope="col" key={i}>{name}</th>)}</tr>
    </thead>
  </>
}

function MeetingTable({evidence, duration, onSeek, onReplayProof}: {evidence:Extract<PiecewiseEvidence,{kind:'catch'|'meeting'}>} & Pick<Props,'duration'|'onSeek'|'onReplayProof'>) {
  const {rows,series} = evidence
  function rowCaption(row:ProofRow) {
    if (row.reason === 'pursuit' && row.minutes === '0') {
      return row.values[0] === row.values[1] ? tr('В одной точке','At the same point') : proofReason('start')
    }
    return proofReason(row.reason)
  }
  return <div className="ms-table-method cp-evidence-grid">
    <div className="cp-evidence-figure"><div className="ms-table-scroll"><table aria-label={tr('Табличное решение', 'Solution table')}>
      <PositionColumns evidence={evidence} names={series.map(line => line.name)} separation/>
      <tbody>{rows.map(row => <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'answer' ? 'ms-final-row' : ''}>
        <th scope="row">
          {onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0) ? <button type="button" aria-label={tr('Показать на шкале {{0}} мин', 'Go to {{0}} min on the timeline', n(row.minutes))}
            onClick={() => onReplayProof ? onReplayProof({minutes:row.minutes,caption:rowCaption(row)}) : onSeek?.(row.minutes)}>{n(row.minutes)}</button> : n(row.minutes)}
          <small>{rowCaption(row)}</small>
        </th>
        {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}<td>{exact(q(row.values[0]).sub(row.values[1]).abs())}</td>
      </tr>)}</tbody>
    </table></div></div>
    <div className="cp-evidence-reading"><MeetingConstruction evidence={evidence} graph={false}/><p>{tr('Когда координаты равны, расстояние между участниками равно нулю.', 'When the positions are equal, the separation is zero.')}{' '}
      {evidence.kind === 'meeting' && evidence.ordinal > 1
        ? tr('После {{0}} мин ищем встречу № {{1}}.', 'After {{0}} min, look for meeting number {{1}}.',n(evidence.after),evidence.ordinal)
        : tr('Ищем первую такую строку после {{0}} мин.', 'Find the first such row after {{0}} min.',n(evidence.after))}</p>
      <MeetingIntersection evidence={evidence}/>
    </div>
  </div>
}

function TrainTable({evidence, duration, onSeek, onReplayProof}: {evidence: TrainEvidence} & Pick<Props,'duration'|'onSeek'|'onReplayProof'>) {
  const labels = {...trainContactCaptions(evidence), stage:proofReason('stage')}
  function navigate(row: TrainEvidence['rows'][number]) {
    if (onReplayProof) {
      const moment = row.reason === 'entry' ? evidence.entryMoment : row.reason === 'exit' ? evidence.exitMoment : {minutes:row.minutes, caption:labels.stage}
      onReplayProof(moment)
    } else onSeek?.(row.minutes)
  }
  return <div className="ms-table-method cp-evidence-grid">
    <div className="ms-table-scroll"><table aria-label={tr('Прохождение поезда', 'Train passage')}>
      <PositionColumns evidence={evidence} names={[tr('Левый конец', 'Left end'), tr('Правый конец', 'Right end')]} timeUnit="s"/>
      <tbody>{evidence.rows.map(row => <tr key={row.minutes} data-time={row.minutes} className={row.reason === 'exit' ? 'ms-final-row' : undefined}>
        <th scope="row">{onReplayProof || (onSeek && q(row.minutes).cmp(duration) <= 0)
          ? <button type="button" aria-label={row.reason === 'stage' ? tr('Показать смену этапа в {{0}}', 'Show the stage change at {{0}}', sceneTimeReading(row.minutes, 's')) :
            row.reason === 'entry' ? tr('Показать начало прохода', 'Go to the start of the passage') : tr('Показать конец прохода', 'Go to the end of the passage')}
            onClick={() => navigate(row)}>{exact(timeInUnit(q(row.minutes), 's'))}</button> : exact(timeInUnit(q(row.minutes), 's'))}
          <small>{labels[row.reason]}</small></th>
        {row.values.map((value,i) => <td key={i}>{n(value)}</td>)}
      </tr>)}</tbody>
    </table></div>
    <TrainPassageReading evidence={evidence}/>
  </div>
}

function RouteFigure({method,evidence,steps,duration,onReplayProof,onSeek}: {steps:Solution['steps']; method:'table'|'graph'; evidence:RouteEvidence} & Pick<Props,'duration'|'onReplayProof'|'onSeek'>) {
  const {rows,unit,name,target} = evidence
  const givenPositions = rows.filter(row => row.givenPosition)
  const positionLaw = method === 'graph' || givenPositions.length ? evidence.positionLaw : undefined
  // Two observations fix one straight line. Other constructions may also depend on a separate proof of the velocity.
  const fromObservations = positionLaw?.stages.length === 1 && givenPositions.length >= 2
  const construction = evidence.construction?.length ? evidence.construction : fromObservations ? undefined : steps.map(step => step.body)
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
        <EvidencePlot rows={knots} series={[{name}]} unit={unit} target={target} readPosition={evidence.quantity === 'position'} averageSpeed={evidence.quantity === 'averageSpeed'} description={last.caption + ': ' + reading}/>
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
    <div className="cp-evidence-reading">{construction && <ol>{construction.map((line,i) => <li key={i}>{line}</li>)}</ol>}
      {positionLaw && <PositionConstruction evidence={evidence} law={positionLaw} method={method} finalSegment={!givenPositions.length}/>}
      {method === 'graph' && evidence.quantity === 'position' && !positionLaw && <p>{tr('Отметьте начальную координату и координату в конце каждого участка. При постоянной скорости соедините соседние точки отрезком. Во время стоянки он горизонтален, на обратном пути наклон меняет знак.', 'Plot the starting position and the position at the end of each leg. Join adjacent points by a straight segment while the velocity is constant. A stop gives a horizontal segment and reversing changes the sign of the slope.')}</p>}
      {method === 'graph' && evidence.quantity !== 'position' && <p>{evidence.quantity === 'landmarkOffset'
        ? tr('Прибытие видно там, где линия подходит к нулю. Горизонтальный участок на нуле означает стоянку у отметки. Считаем каждое прибытие один раз.', 'An arrival occurs where the line reaches zero. A horizontal segment at zero means the participant stops at the landmark. Count each arrival once.')
        : evidence.quantity === 'averageSpeed' ? tr('Пунктир соединяет первую и последнюю точки. Его наклон равен средней скорости за промежуток в {{0}}/мин.',
          'The dashed line joins the first and last points. Its slope is the average speed over the interval in {{0}}/min.', unit)
        : target !== undefined ? tr('Ищем точки на уровне {{0}} {{1}} после указанного в вопросе момента и считаем их по порядку.',
          'Find the points at {{0}} {{1}} after the time stated in the question and count them in order.', n(target), unit)
        : tr('На каждом отрезке величина меняется равномерно. От заданного времени поднимаемся до графика и читаем значение по вертикальной оси.', 'The quantity changes at a constant rate along each segment. At the given time, trace up to the line and read the value from the vertical axis.')}</p>}
    </div>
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
  if (evidence.kind === 'graphSpeed') return <GraphSlopeFigure evidence={evidence} {...props}/>
  if (evidence.kind === 'velocityArea') return <VelocityAreaFigure evidence={evidence} steps={result.steps} {...props}/>
  if (evidence.kind === 'encounterParameter') return <EncounterParameterGraph evidence={evidence} {...props}/>
  if (evidence.kind === 'trainPassage') return method === 'table'
    ? <TrainTable evidence={evidence} {...props}/> : <TrainPassageGraph evidence={evidence} {...props}/>
  if (evidence.kind === 'route') return <RouteFigure method={method} steps={result.steps} evidence={evidence} {...props}/>
  if (evidence.kind === 'stock') return <StockFigure steps={result.steps} method={method} evidence={evidence} {...props}/>
  if (method === 'table') return <MeetingTable evidence={evidence} {...props}/>
  const replay = onReplayProof ?? (onSeek ? (cue:ProofMoment) => onSeek(cue.minutes) : undefined)
  return <MeetingFigure evidence={evidence} moment={result.moment} replay={replay} maxReplayTime={onReplayProof ? undefined : duration}/>
}
