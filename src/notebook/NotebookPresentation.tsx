import { useRef } from 'react';
import { tr } from '../i18n/messages';
import { ScrollableTable } from '../app/ScrollableTable';
import { displayLesson } from '../content/builtinLocale';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import GraphPlot from './GraphPlot';
import { predictionAxes, predictionHeading } from './prediction';
import { ComparePredictionButton, PredictionComparisonStatus, type PredictionComparison } from './PredictionComparison';
import type { NotebookStep, NotebookTable } from './model';
import { bookmarkIssue, bookmarkUnit, type BookmarkEnd } from './Bookmark';
import { sceneTimeReading } from '../timeline/labels';

export type NotebookReading = { mode: 'whole' } | { mode: 'steps'; stepId?: string };

export function formulaPreview(formula: string): string {
  return formula.replaceAll('<=', '≤').replaceAll('>=', '≥').replaceAll('!=', '≠').replaceAll('*', '·');
}

function ReadingTable({ table }: { table: NotebookTable }) {
  const label = table.caption || tr('Таблица решения', 'Solution table');
  return <ScrollableTable className="notebook-table-scroll" label={label}>
    <table className="notebook-table notebook-reading-table">
      <caption>{label}</caption>
      <thead><tr>
        {table.columns.map(({ id, label, unit }, index) => (
          <th key={id} scope="col">{label || tr('Столбец {{0}}', 'Column {{0}}', index + 1)}{unit && <small>{unit}</small>}</th>
        ))}
      </tr></thead>
      <tbody>{table.rows.map(row =>
        <tr key={row.id}>{row.cells.map((cell, index) => <td key={table.columns[index].id}>{cell}</td>)}</tr>,
      )}</tbody>
    </table>
  </ScrollableTable>;
}

export function ObservationLink({step, open, lesson}: {step:NotebookStep; lesson:Lesson; open:(step:NotebookStep) => void}) {
  const observation = step.observation;
  if (!observation) return null;
  return <button type="button" className="notebook-time-link" data-review-observation={step.id} onClick={() => open(step)}>
    {observation.view === 'graph' ? tr('Сверить с графиком', 'Compare with graph') : tr('Сверить с таблицей', 'Compare with table')} · {sceneTimeReading(observation.time, bookmarkUnit(lesson))}
  </button>;
}

function ReadingStep({ step, number, guided, lesson, bookmarkEnd, onSeek, onOpenObservation, comparisonFor }: {
  step: NotebookStep;
  guided: boolean;
  onOpenObservation?: (step:NotebookStep) => void;
  number: number;
  lesson: Lesson;
  bookmarkEnd?: BookmarkEnd;
  onSeek: (at: string, run?: WorkRun) => void;
  comparisonFor?: (step:Extract<NotebookStep,{kind:'graph'}>) => PredictionComparison | undefined;
}) {
  const comparison = step.kind === 'graph' ? comparisonFor?.(step) : undefined;
  const heading = step.kind === 'graph' ? predictionHeading(step.graph, lesson) : undefined;
  const issue = bookmarkIssue(step, lesson, bookmarkEnd);
  return <li className="notebook-reading-step" data-note-id={step.id}>
    <h3 className="notebook-visually-hidden">{tr('Шаг {{0}}', 'Step {{0}}', number)}</h3>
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
        <GraphPlot graph={step.graph} axes={predictionAxes(step.graph, lesson)} label={heading?.label} comparison={comparison?.points}/>
        {comparison && <div className="notebook-actions notebook-presentation-compare">
          <ComparePredictionButton graph={step.graph} comparison={comparison}/>
        </div>}
        <PredictionComparisonStatus comparison={comparison}/>
      </figure>}
      {step.observation && onOpenObservation && <ObservationLink step={step} lesson={lesson} open={onOpenObservation}/>}
      {step.at !== undefined && (!onOpenObservation || step.at !== step.observation?.time || step.workRun !== step.observation?.workRun) && <button type="button" className="notebook-time-link"
        disabled={!!issue}
        onClick={() => onSeek(step.at!, step.workRun)}>
        {tr('К моменту {{0}}', 'Go to {{0}}', sceneTimeReading(step.at, bookmarkUnit(lesson)))}{step.workRun && ' · ' + workRunLabel(displayLesson(lesson), step.workRun)}
      </button>}
      {issue && <small className="notebook-reading-frame-status">{issue}</small>}
      {guided && step.at === undefined && !step.observation &&
        <small className="notebook-reading-frame-status">{tr('Для этого шага не выбрано время на шкале.', 'This step has no scene bookmark.')}</small>}
    </div>
  </li>;
}

export function NotebookPresentation({ notes, lesson, reading, bookmarkEnd, onStepChange, onSeek, onOpenObservation, comparisonFor }: {
  notes: readonly NotebookStep[];
  lesson: Lesson;
  bookmarkEnd?: BookmarkEnd;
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

  return <section aria-label={tr('Показ своего решения', 'Presenting your solution')}>
    {guided && notes.length > 0 && <div className="notebook-actions notebook-reading-nav" role="group" aria-label={tr('Шаги своего решения', 'Your solution steps')}>
      <button type="button" disabled={index === 0} onClick={() => move(index - 1)}>
        <span aria-hidden="true">←</span> {tr('Назад', 'Back')}
      </button>
      <select ref={stepSelect} aria-label={tr('Перейти к шагу своего решения', 'Go to a step in your solution')} value={index} onChange={event => move(Number(event.target.value))}>
        {notes.map((step, i) => <option key={step.id} value={i}>{tr('Шаг {{0}} из {{1}}', 'Step {{0}} of {{1}}', i + 1, notes.length)}</option>)}
      </select>
      <button type="button" disabled={index === notes.length - 1} onClick={() => move(index + 1)}>
        {tr('Далее', 'Next')} <span aria-hidden="true">→</span>
      </button>
    </div>}
    <ol className="notebook-steps notebook-reading-steps" start={index + 1}
      aria-label={guided ? tr('Текущий шаг', 'Current step') : tr('Все шаги', 'All steps')} aria-live={guided ? 'polite' : undefined}>
      {visible.map((step, offset) => <ReadingStep key={step.id} {...{ step, guided, lesson, bookmarkEnd, onSeek, onOpenObservation, comparisonFor }} number={index + offset + 1} />)}
    </ol>
  </section>;
}
