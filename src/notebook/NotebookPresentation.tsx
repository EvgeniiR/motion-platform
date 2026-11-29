import { ScrollableTable } from '../app/ScrollableTable';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import GraphPlot from './GraphPlot';
import type { NotebookStep, NotebookTable } from './model';

export function formulaPreview(formula: string): string {
  return formula.replaceAll('<=', '≤').replaceAll('>=', '≥').replaceAll('!=', '≠').replaceAll('*', '·');
}

function ReadingTable({ table }: { table: NotebookTable }) {
  const label = table.caption || 'Таблица решения';
  return <ScrollableTable className="notebook-table-scroll" label={label}>
    <table className="notebook-table notebook-reading-table">
      <caption>{label}</caption>
      <thead><tr>
        {table.columns.map(({ id, label, unit }, index) => (
          <th key={id} scope="col">{label || 'Столбец ' + (index + 1)}{unit && <small>{unit}</small>}</th>
        ))}
      </tr></thead>
      <tbody>{table.rows.map(row =>
        <tr key={row.id}>{row.cells.map((cell, index) => <td key={table.columns[index].id}>{cell}</td>)}</tr>,
      )}</tbody>
    </table>
  </ScrollableTable>;
}

export function ObservationLink({step, open}: {step:NotebookStep; open:(step:NotebookStep) => void}) {
  const observation = step.observation;
  if (!observation) return null;
  return <button type="button" className="notebook-time-link" data-review-observation={step.id} onClick={() => open(step)}>
    {observation.view === 'graph' ? 'Сверить с графиком' : 'Сверить с таблицей'} · {observation.time} мин
  </button>;
}

export function NotebookPresentation({ notes, lesson, onSeek, onOpenObservation }: {
  onOpenObservation?: (step:NotebookStep) => void;
  notes: readonly NotebookStep[];
  lesson: Lesson;
  onSeek: (at: string, run?: WorkRun) => void;
}) {
  return <ol className="notebook-steps notebook-reading-steps">
    {notes.map((step, index) => <li key={step.id} data-note-id={step.id} className="notebook-reading-step">
      <h3 className="notebook-visually-hidden">Шаг {index + 1}</h3>
      <span className="notebook-reading-number" aria-hidden="true">{index + 1}</span>
      <div className="notebook-reading-content">
        {step.text && <p>{step.text}</p>}
        {step.kind === 'formula' && step.formula.trim() && <div className="notebook-formula">{formulaPreview(step.formula)}</div>}
        {step.kind === 'table' && <ReadingTable table={step.table} />}
        {step.kind === 'graph' && <figure className="notebook-reading-graph">
          {step.graph.caption && <figcaption>{step.graph.caption}</figcaption>}
          <GraphPlot graph={step.graph} />
        </figure>}
        {step.observation && onOpenObservation && <ObservationLink step={step} open={onOpenObservation}/>}
        {step.at !== undefined && (!onOpenObservation || step.at !== step.observation?.time || step.workRun !== step.observation?.workRun) && <button type="button" className="notebook-time-link"
          disabled={Boolean(step.workRun) !== Boolean(lesson.workComparison)}
          onClick={() => onSeek(step.at!, step.workRun)}>
          К моменту {step.at} мин{step.workRun && ' · ' + workRunLabel(lesson, step.workRun)}
        </button>}
      </div>
    </li>)}
  </ol>;
}
