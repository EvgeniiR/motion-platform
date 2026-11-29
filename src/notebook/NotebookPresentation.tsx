import { useRef } from 'react';
import { ScrollableTable } from '../app/ScrollableTable';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import GraphPlot from './GraphPlot';
import { predictionHeading } from './prediction';
import { ComparePredictionButton, PredictionComparisonStatus, type PredictionComparison } from './PredictionComparison';
import type { NotebookStep, NotebookTable } from './model';

export type NotebookReading = { mode: 'whole' } | { mode: 'steps'; stepId?: string };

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

function ReadingStep({ step, number, guided, lesson, onSeek, onOpenObservation, comparisonFor }: {
  step: NotebookStep;
  guided: boolean;
  onOpenObservation?: (step:NotebookStep) => void;
  number: number;
  lesson: Lesson;
  onSeek: (at: string, run?: WorkRun) => void;
  comparisonFor?: (step:Extract<NotebookStep,{kind:'graph'}>) => PredictionComparison | undefined;
}) {
  const comparison = step.kind === 'graph' ? comparisonFor?.(step) : undefined;
  const heading = step.kind === 'graph' ? predictionHeading(step.graph, lesson) : undefined;
  return <li className="notebook-reading-step" data-note-id={step.id}>
    <h3 className="notebook-visually-hidden">Шаг {number}</h3>
    <span className="notebook-reading-number" aria-hidden="true">{number}</span>
    <div className="notebook-reading-content">
      {step.text && <p>{step.text}</p>}
      {step.kind === 'formula' && step.formula.trim() && <div className="notebook-formula">{formulaPreview(step.formula)}</div>}
      {step.kind === 'table' && <ReadingTable table={step.table} />}
      {step.kind === 'graph' && <figure className="notebook-reading-graph">
        {heading ? <figcaption className="notebook-prediction-caption">
          {heading.label}
          {heading.caption && <span className="notebook-authored-caption">{heading.caption}</span>}
        </figcaption> : step.graph.caption && <figcaption>{step.graph.caption}</figcaption>}
        <GraphPlot graph={step.graph} label={heading?.label} comparison={comparison?.points}/>
        {comparison && <div className="notebook-actions notebook-presentation-compare">
          <ComparePredictionButton graph={step.graph} comparison={comparison}/>
        </div>}
        <PredictionComparisonStatus comparison={comparison}/>
      </figure>}
      {step.observation && onOpenObservation && <ObservationLink step={step} open={onOpenObservation}/>}
      {step.at !== undefined && (!onOpenObservation || step.at !== step.observation?.time || step.workRun !== step.observation?.workRun) && <button type="button" className="notebook-time-link"
        disabled={Boolean(step.workRun) !== Boolean(lesson.workComparison)}
        onClick={() => onSeek(step.at!, step.workRun)}>
        К моменту {step.at} мин{step.workRun && ' · ' + workRunLabel(lesson, step.workRun)}
      </button>}
      {guided && step.at === undefined && !step.observation &&
        <small className="notebook-reading-frame-status">Кадр для этого шага не задан.</small>}
    </div>
  </li>;
}

export function NotebookPresentation({ notes, lesson, reading, onStepChange, onSeek, onOpenObservation, comparisonFor }: {
  notes: readonly NotebookStep[];
  lesson: Lesson;
  reading: NotebookReading;
  comparisonFor?: (step:Extract<NotebookStep,{kind:'graph'}>) => PredictionComparison | undefined;
  onStepChange: (stepId: string) => void;
  onOpenObservation?: (step:NotebookStep) => void;
  onSeek: (at: string, run?: WorkRun) => void;
}) {
  const stepSelect = useRef<HTMLSelectElement>(null);
  const guided = reading.mode === 'steps';
  const index = guided ? Math.max(0, notes.findIndex(step => step.id === reading.stepId)) : 0;
  const visible = guided ? notes.slice(index, index + 1) : notes;

  function move(to: number) {
    const step = notes[to];
    if (!step) return;
    onStepChange(step.id);
    stepSelect.current?.focus({ preventScroll: true });
  }

  return <section aria-label="Показ своего решения">
    {guided && notes.length > 0 && <div className="notebook-actions notebook-reading-nav" role="group" aria-label="Шаги своего решения">
      <button type="button" disabled={index === 0} onClick={() => move(index - 1)}>
        <span aria-hidden="true">←</span> Назад
      </button>
      <select ref={stepSelect} aria-label="Перейти к шагу своего решения" value={index} onChange={event => move(Number(event.target.value))}>
        {notes.map((step, i) => <option key={step.id} value={i}>Шаг {i + 1} из {notes.length}</option>)}
      </select>
      <button type="button" disabled={index === notes.length - 1} onClick={() => move(index + 1)}>
        Далее <span aria-hidden="true">→</span>
      </button>
    </div>}
    <ol className="notebook-steps notebook-reading-steps" start={index + 1}
      aria-label={guided ? 'Текущий шаг' : 'Все шаги'} aria-live={guided ? 'polite' : undefined}>
      {visible.map((step, offset) => <ReadingStep key={step.id} {...{ step, guided, lesson, onSeek, onOpenObservation, comparisonFor }} number={index + offset + 1} />)}
    </ol>
  </section>;
}
