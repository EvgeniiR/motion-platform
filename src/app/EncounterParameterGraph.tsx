import { tr } from '../i18n/messages'
import { q } from '../domain/rational'
import type { EncounterParameterEvidence } from '../solver/encounterParameter'
import { exact } from '../timeline/labels'
import type { ProofMoment } from '../solver/evidence'
import { Icon } from './ui'
import { EvidencePlot } from './EvidencePlot'
import { proofPositionLabel } from './proofPositionLabel'

interface Props {
  evidence:EncounterParameterEvidence
  duration:string
  onReplayProof?:(cue:ProofMoment) => void
  onSeek?:(minutes:string) => void
}

export function EncounterParameterGraph({evidence,duration,onReplayProof,onSeek}: Props) {
  const {rows, series, reading, steps, unit} = evidence
  const end = rows[rows.length - 1]
  const start = series[reading.seriesIndex]
  const reference = evidence.givenMeetingPosition
  const other = series[reading.seriesIndex === 0 ? 1 : 0]
  const givenSpan = reference && reference.origin === other.initial && q(reference.distance).cmp(0)>0
    ? {from:reference.origin,distance:reference.distance,subject:other.name} : undefined
  const replay = onReplayProof ? () => onReplayProof(evidence.moment) :
    onSeek && q(end.minutes).cmp(duration) <= 0 ? () => onSeek(end.minutes) : undefined
  const description = tr('Линии пересекаются в точке ({{0}} мин, {{1}} {{2}}).',
    'The lines intersect at ({{0}} min, {{1}} {{2}}).', exact(q(end.minutes)), exact(q(end.values[0])), unit)
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure">
      <div className="ms-axis-names"><span>{proofPositionLabel(evidence)}</span><span>{tr('Время, мин', 'Time, min')}</span></div>
      <EvidencePlot rows={rows} series={series} unit={unit} description={description} givenSpan={givenSpan}
        intervalFrom={reading.kind === 'interval' ? reading.fromMinutes : undefined}
        target={reading.kind === 'position' ? end.values[0] : undefined}
        slopeFrom={reading.kind === 'slope' ? {minutes:start.startMinutes, value:start.initial, seriesIndex:reading.seriesIndex} : undefined}/>
      <ul className="ms-lines">{series.map((line,i) => <li key={line.actorId}>
        <i style={{borderColor:i ? 'var(--terra)' : 'var(--teal)', borderTopStyle:i ? 'dashed' : 'solid'}}/>
        <span>{line.name}</span>
      </li>)}{givenSpan && <li><span className="ms-span-key" aria-hidden="true">↕</span>{tr('Путь до встречи · {{0}} · {{1}} {{2}}', 'Distance to the meeting · {{0}} · {{1}} {{2}}',givenSpan.subject,exact(q(givenSpan.distance)),unit)}</li>}</ul>
      {replay && <button type="button" className="cp-replay" data-proof-knot={end.minutes}
        title={evidence.moment.caption} onClick={replay}><Icon name="compass" size={18}/>
        {tr('Показать встречу на сцене', 'Show the meeting in the scene')}
      </button>}
    </div>
    <div className="cp-evidence-reading">{steps.map(step => <p key={step.title}><strong>{step.title}.</strong>{' '}{step.body}</p>)}</div>
  </div>
}
