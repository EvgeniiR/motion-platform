import { useId, useState } from 'react'
import { q } from '../domain/rational'
import { displayUnit } from '../domain/units'
import { tr } from '../i18n/messages'
import type { ProofMoment, VelocityAreaEvidence } from '../solver/evidence'
import type { Step } from '../solver/facts'
import { exact } from '../timeline/labels'
import { ProofText } from './ProofText'
import { ProofGraphPaper } from './SpecialGraphMethods'
import './velocityAreaFigure.css'

const number = (value:string) => exact(q(value))

export function VelocityAreaFigure({evidence, steps, duration, onSeek, onReplayProof}: {
  evidence:VelocityAreaEvidence; steps:Step[]; duration:string
  onSeek?:(minutes:string) => void; onReplayProof?:(moment:ProofMoment) => void
}) {
  const {segments} = evidence
  const [choice, setChoice] = useState(0)
  const hatch = useId()
  const index = Math.min(choice, segments.length - 1)
  const selected = segments[index]
  if (!selected) return null
  const first = segments[0]
  const points = [{minutes:first.fromMinutes,value:first.fromVelocity},
    ...segments.map(s => ({minutes:s.toMinutes,value:s.toVelocity}))]
  const label = tr('Площади по графику скорости', 'Areas on the velocity graph')
  const backwards = points.some(p => q(p.value).cmp(0) < 0)
  const explanation = backwards
    ? tr('Ниже оси времени движение направлено в обратную сторону. Площади по обе стороны оси прибавляем к пройденному пути.',
      'Below the time axis the motion is in the opposite direction. The areas on both sides add to the distance travelled.')
    : tr('Площадь между графиком скорости и осью времени равна пройденному пути.',
      'The area between the velocity graph and the time axis gives the distance travelled.')
  const model = steps.find(step => step.methodKey === 'velocityAreas')?.model
  const row = model?.rows.find(r => r.moment?.minutes === selected.toMinutes)
  const total = steps.find(step => step.methodKey === 'velocityAreaTotal')
  const average = steps.find(step => step.methodKey === 'velocityAreaAverage')
  const interval = (s:typeof selected) => number(s.fromMinutes) + '–' + number(s.toMinutes) + ' ' + displayUnit('min')
  const distanceUnit = displayUnit(evidence.distanceUnit)
  const speedUnit = displayUnit(evidence.speedUnit)
  const caption = (s:typeof selected) => interval(s) + ' · ' + number(s.distance) + ' ' + distanceUnit
  const canReplay = onReplayProof || (onSeek && q(selected.toMinutes).cmp(duration) <= 0)
  return <figure className="ms-graph-method velocity-area-figure" aria-label={label}>
    <ProofGraphPaper label={label}
      points={[...points, {minutes:first.fromMinutes,value:'0'}]}
      readings={[{minutes:selected.fromMinutes,value:selected.fromVelocity}, {minutes:selected.toMinutes,value:selected.toVelocity},
        points[0], points[points.length - 1]]}
      ordinate={(backwards ? tr('Проекция скорости v', 'Signed velocity v') : tr('Скорость v', 'Speed v')) + ', ' + speedUnit}
      description={evidence.name + '. ' + explanation + ' ' + segments.map(caption).join('. ')}
      draw={axis => <>
        <defs><pattern id={hatch} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="var(--selected)"/>
          <path d="M-2 2L2 -2 M0 8L8 0 M6 10L10 6" stroke="var(--teal)" strokeWidth="1.7"/>
        </pattern></defs>
        {segments.map((s,i) => {
          const left = axis.x(q(s.fromMinutes)), right = axis.x(q(s.toMinutes)), zero = axis.y(q(0))
          const y1 = axis.y(q(s.fromVelocity)), y2 = axis.y(q(s.toVelocity))
          const active = index === i
          return <g key={s.fromMinutes} onClick={() => setChoice(i)} className="va-segment">
            <title>{caption(s)}</title>
            <rect x={left} y={axis.top} width={right-left} height={axis.bottom-axis.top} fill="transparent"/>
            <path data-area-from={s.fromMinutes} data-area-to={s.toMinutes} data-selected={active}
              fill={active ? 'url(#' + hatch + ')' : 'var(--selected)'}
              d={`M ${left} ${zero} V ${y1} L ${right} ${y2} V ${zero} Z`}/>
            <line x1={left} y1={y1} x2={right} y2={y2} className="special-line"/>
            {active && <><circle cx={left} cy={y1} r="4"/><circle cx={right} cy={y2} r="4"/></>}
          </g>
        })}
      </>}/>
    <figcaption>
      <p>{explanation}</p>
      <div className="va-controls">
        <label>{tr('Участок графика', 'Graph segment')}
          <select value={index} onChange={event => setChoice(Number(event.target.value))}>
            {segments.map((s,i) => <option key={s.fromMinutes} value={i}>{interval(s)}</option>)}
          </select>
        </label>
        {canReplay && <button type="button" className="cp-replay" data-proof-knot={selected.toMinutes}
          onClick={() => onReplayProof ? onReplayProof({minutes:selected.toMinutes,caption:caption(selected)}) : onSeek?.(selected.toMinutes)}>
          {tr('На сцене · {{0}} мин', 'Show in scene · {{0}} min', number(selected.toMinutes))}
        </button>}
      </div>
      {row && model && <dl className="va-calculation">{model.columns.map((column,i) => <div key={column}>
        <dt>{column}</dt><dd><ProofText text={row.values[i]}/></dd>
      </div>)}</dl>}
      {total && <p><ProofText text={total.body}/></p>}
      {average && <p><ProofText text={average.body}/></p>}
    </figcaption>
  </figure>
}
