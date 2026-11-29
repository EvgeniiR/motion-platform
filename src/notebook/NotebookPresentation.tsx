import { ScrollableTable } from '../app/ScrollableTable';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import GraphPlot from './GraphPlot';
import { ComparePredictionButton, PredictionComparisonStatus, type PredictionComparison } from './PredictionComparison';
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

export function NotebookPresentation({ notes, lesson, onSeek, comparisonFor }: {
  notes: readonly NotebookStep[];
  lesson: Lesson;
  onSeek: (at: string, run?: WorkRun) => void;
  comparisonFor?: (step:Extract<NotebookStep,{kind:'graph'}>) => PredictionComparison | undefined;
}) {
  return <ol className="notebook-steps notebook-reading-steps">
    {notes.map((step, index) => {
      const comparison = step.kind === 'graph' ? comparisonFor?.(step) : undefined;
      return <li key={step.id} className="notebook-reading-step">
        <h3 className="notebook-visually-hidden">Шаг {index + 1}</h3>
        <span className="notebook-reading-number" aria-hidden="true">{index + 1}</span>
        <div className="notebook-reading-content">
          {step.text && <p>{step.text}</p>}
          {step.kind === 'formula' && step.formula.trim() && <div className="notebook-formula">{formulaPreview(step.formula)}</div>}
          {step.kind === 'table' && <ReadingTable table={step.table} />}
          {step.kind === 'graph' && <figure className="notebook-reading-graph">
            {step.graph.caption && <figcaption>{step.graph.caption}</figcaption>}
            <GraphPlot graph={step.graph} comparison={comparison?.points}/>
            {comparison && <div className="notebook-actions notebook-presentation-compare">
              <ComparePredictionButton graph={step.graph} comparison={comparison}/>
            </div>}
            <PredictionComparisonStatus comparison={comparison}/>
          </figure>}
          {step.at !== undefined && <button type="button" className="notebook-time-link"
            disabled={Boolean(step.workRun) !== Boolean(lesson.workComparison)}
            onClick={() => onSeek(step.at!, step.workRun)}>
            К моменту {step.at} мин{step.workRun && ' · ' + workRunLabel(lesson, step.workRun)}
          </button>}
        </div>
      </li>;
    })}
  </ol>;
}
