import { tr } from '../i18n/messages'
import { q } from '../domain/rational'
import type { EncounterParameterEvidence } from '../solver/encounterParameter'
import { exact } from '../timeline/labels'
import { EvidencePlot } from './EvidencePlot'

export function EncounterParameterGraph({evidence}: {evidence:EncounterParameterEvidence}) {
  const {rows, series, reading, steps, unit} = evidence
  const end = rows[rows.length - 1]
  const start = series[reading.seriesIndex]
  const description = tr('Линии пересекаются в точке ({{0}} мин, {{1}} {{2}}).',
    'The lines intersect at ({{0}} min, {{1}} {{2}}).', exact(q(end.minutes)), exact(q(end.values[0])), unit)
  return <div className="ms-graph-method cp-evidence-grid">
    <div className="cp-evidence-figure">
      <div className="ms-axis-names"><span>{tr('Координата', 'Position')}, {unit}</span><span>{tr('Время, мин', 'Time, min')}</span></div>
      <EvidencePlot rows={rows} series={series} unit={unit} description={description}
        intervalFrom={reading.kind === 'interval' ? reading.fromMinutes : undefined}
        target={reading.kind === 'position' ? end.values[0] : undefined}
        slopeFrom={reading.kind === 'slope' ? {minutes:start.startMinutes, value:start.initial, seriesIndex:reading.seriesIndex} : undefined}/>
      <ul className="ms-lines">{series.map((line,i) => <li key={line.actorId}>
        <i style={{borderColor:i ? 'var(--terra)' : 'var(--teal)', borderTopStyle:i ? 'dashed' : 'solid'}}/>
        <span>{line.name}</span>
      </li>)}</ul>
    </div>
    <div className="cp-evidence-reading">{steps.map(step => <p key={step.title}><strong>{step.title}.</strong>{' '}{step.body}</p>)}</div>
  </div>
}
