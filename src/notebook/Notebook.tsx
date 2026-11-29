import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Lesson, WorkRun } from '../domain/model';
import type { Rational } from '../domain/rational';
import type { SceneEvent } from '../domain/simulation';
import { Icon } from '../app/ui';
import { formulaPreview, NotebookPresentation, ObservationLink, type NotebookReading } from './NotebookPresentation';
import Bookmark, { type CurrentTime } from './Bookmark';
import type { PredictionComparison } from './PredictionComparison';
import { GraphEditor, TableEditor } from './DataEditors';
import { newStep, type GraphPoint, type NotebookGraph, type NotebookKind, type NotebookStep } from './model';
import './notebook.css';

export interface NotebookProps {
  notes: readonly NotebookStep[];
  onChange: (notes: NotebookStep[]) => void;
  lesson: Lesson;
  events?: readonly SceneEvent[];
  currentTime?: CurrentTime;
  run?: WorkRun;
  onSeek: (time: string | Rational, run?: WorkRun) => void;
  onOpenObservation?: (step: NotebookStep) => void;
  presentation?: NotebookReading;
  onPresentationChange: (reading?: NotebookReading) => void;
  loadComparison?: (graph:NotebookGraph) => GraphPoint[] | undefined;
}

const addLabels: Record<NotebookKind, string> = {
  text: 'Добавить шаг',
  formula: 'Добавить формулу',
  table: 'Добавить таблицу',
  graph: 'Добавить график',
};

const materials = [
  ['formula', 'Формула', 'layers'],
  ['table', 'Таблица', 'table'],
  ['graph', 'График', 'graph'],
] as const;

export default function Notebook({ notes, onChange, lesson, events, currentTime, onSeek, onOpenObservation, run,
  presentation, onPresentationChange, loadComparison }: NotebookProps) {
  const titleId = useId();
  const focusStep = useRef<string>(undefined);
  const presentationToggle = useRef<HTMLButtonElement>(null);
  const guidedToggle = useRef<HTMLButtonElement>(null);
  const [comparisons, setComparisons] = useState<{lesson:Lesson; graphs:Map<string,GraphPoint[] | undefined>}>();
  function comparisonFor(step: Extract<NotebookStep,{kind:'graph'}>): PredictionComparison | undefined {
    if (!step.graph.prediction || !loadComparison) return;
    const opened = comparisons?.lesson === lesson ? comparisons.graphs : undefined;
    const points = opened?.get(step.id);
    return {
      points, unavailable: !!opened?.has(step.id) && points === undefined,
      toggle: () => {
        const graphs = new Map(opened);
        if (points) graphs.delete(step.id);
        else graphs.set(step.id, loadComparison(step.graph));
        setComparisons({lesson, graphs});
      },
    };
  }
  function changePresentation(next?: NotebookReading) {
    const target = !next && presentation?.mode === 'steps' ? guidedToggle : presentationToggle;
    onPresentationChange(next);
    requestAnimationFrame(() => target.current?.focus());
  }

  useLayoutEffect(() => {
    if (!focusStep.current) return;
    const text = document.getElementById(`${titleId}-${focusStep.current}`);
    const input = text?.closest('li')?.querySelector<HTMLInputElement>('.notebook-data input') ?? text;
    input?.focus();
    focusStep.current = undefined;
  }, [notes, titleId]);

  function update(step: NotebookStep) {
    onChange(notes.map((item) => item.id === step.id ? step : item));
  }

  function add(kind: NotebookKind) {
    const step = newStep(kind);
    focusStep.current = step.id;
    onChange([...notes, step]);
  }

  function move(index: number, offset: number) {
    const next = [...notes];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  return (
    <section className="notebook" aria-labelledby={titleId}>
      <header className="notebook-heading">
        <h2 id={titleId}>Своё решение</h2>
        {presentation ? <button ref={presentationToggle} type="button" className="notebook-present" data-note-entry="true"
          onClick={() => changePresentation()}><Icon name="edit"/>Редактировать</button>
          : notes.length > 0 && <div className="notebook-actions" role="group" aria-label="Показать своё решение">
            <button ref={presentationToggle} type="button" className="notebook-present"
              onClick={() => changePresentation({ mode: 'whole' })}><Icon name="expand"/>Показать классу</button>
            <button ref={guidedToggle} type="button" className="notebook-present notebook-present-guided"
              onClick={() => changePresentation({ mode: 'steps' })}>По шагам</button>
          </div>}
      </header>
      {presentation && <NotebookPresentation notes={notes} lesson={lesson} reading={presentation} onSeek={onSeek} comparisonFor={comparisonFor} onOpenObservation={onOpenObservation}
        onStepChange={stepId => onPresentationChange({ mode: 'steps', stepId })}/>}
      <div hidden={!!presentation}>
        <div className="notebook-actions notebook-add" role="group" aria-label="Добавить материал решения">
          <button type="button" className="notebook-add-step" data-note-entry="true" onClick={() => add('text')}><Icon name="plus"/>{addLabels.text}</button>
          {materials.map(([kind, label, icon]) => <button type="button" key={kind} aria-label={addLabels[kind]}
            onClick={() => add(kind)}><Icon name={icon}/>{label}</button>)}
        </div>
        <ol className="notebook-steps">
          {notes.map((step, index) => {
            const textId = `${titleId}-${step.id}`;
            return (
              <li className="notebook-step" data-note-id={step.id} key={step.id}>
                <div className="notebook-step-heading">
                  <label htmlFor={textId}>Шаг {index + 1}</label>
                  <div className="notebook-actions" role="group" aria-label={`Действия для шага ${index + 1}`}>
                    <button type="button" className="notebook-icon" aria-label={`Поднять шаг ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}>
                      <span aria-hidden="true">↑</span>
                    </button>
                    <button type="button" className="notebook-icon" aria-label={`Опустить шаг ${index + 1}`} disabled={index === notes.length - 1} onClick={() => move(index, 1)}>
                      <span aria-hidden="true">↓</span>
                    </button>
                    <button type="button" className="notebook-icon notebook-delete" aria-label={`Удалить шаг ${index + 1}`} onClick={() => onChange(notes.filter(({ id }) => id !== step.id))}>
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                </div>
                <textarea id={textId} rows={2} value={step.text} onChange={(event) => update({ ...step, text: event.target.value })} />
                {step.kind === 'formula' && (
                  <fieldset className="notebook-data">
                    <legend>Формула</legend>
                    <label className="notebook-field">
                      Запись формулы
                      <input autoComplete="off" spellCheck={false} value={step.formula} onChange={(event) => update({ ...step, formula: event.target.value })} />
                    </label>
                    {step.formula.trim() && <div className="notebook-formula" role="group" aria-label="Предпросмотр формулы">{formulaPreview(step.formula)}</div>}
                  </fieldset>
                )}
                {step.kind === 'table' && <TableEditor table={step.table} onChange={(table) => update({ ...step, table })} />}
                {step.kind === 'graph' && <GraphEditor graph={step.graph} lesson={lesson} comparison={comparisonFor(step)} onChange={(graph) => update({ ...step, graph })} />}
                {step.observation && onOpenObservation && <ObservationLink step={step} open={onOpenObservation}/>}
                <Bookmark
                  step={step}
                  lesson={lesson}
                  events={events}
                  currentTime={currentTime}
                  onChange={(at, stage) => update({ ...step, at, stage, workRun: at === undefined ? undefined : run })}
                  onSeek={onSeek}
                />
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
