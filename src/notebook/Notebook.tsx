import { useId, useLayoutEffect, useRef, useState } from 'react';
import { tr } from '../i18n/messages';
import type { Lesson, WorkRun } from '../domain/model';
import type { Rational } from '../domain/rational';
import type { SceneEvent } from '../domain/simulation';
import { Icon } from '../app/ui';
import { formulaPreview, NotebookPresentation, ObservationLink, type NotebookReading } from './NotebookPresentation';
import Bookmark, { type BookmarkEnd, type CurrentTime } from './Bookmark';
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
  bookmarkEnd?: BookmarkEnd;
  run?: WorkRun;
  onSeek: (time: string | Rational, run?: WorkRun) => void;
  onOpenObservation?: (step: NotebookStep) => void;
  presentation?: NotebookReading;
  onPresentationChange: (reading?: NotebookReading) => void;
  loadComparison?: (graph:NotebookGraph) => GraphPoint[] | undefined;
}

export default function Notebook({ notes, onChange, lesson, events, currentTime, bookmarkEnd, onSeek, onOpenObservation, run,
  presentation, onPresentationChange, loadComparison }: NotebookProps) {
  const titleId = useId();
  const materials = [
    ['formula', tr('Формула', 'Formula'), tr('Добавить формулу', 'Add formula'), 'layers'],
    ['table', tr('Таблица', 'Table'), tr('Добавить таблицу', 'Add table'), 'table'],
    ['graph', tr('График', 'Graph'), tr('Добавить график', 'Add graph'), 'graph'],
  ] as const;
  const focusStep = useRef<string>(undefined);
  const presentationToggle = useRef<HTMLButtonElement>(null);
  const guidedToggle = useRef<HTMLButtonElement>(null);
  const [deletedStep, setDeletedStep] = useState<{ step: NotebookStep; index: number }>();
  const restoreButton = useRef<HTMLButtonElement>(null);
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

  function remove(step: NotebookStep, index: number) {
    setDeletedStep({ step, index });
    onChange(notes.filter(item => item.id !== step.id));
  }

  useLayoutEffect(() => {
    if (deletedStep) restoreButton.current?.focus();
  }, [deletedStep]);

  function restore() {
    if (!deletedStep) return;
    const next = [...notes];
    next.splice(deletedStep.index, 0, deletedStep.step);
    focusStep.current = deletedStep.step.id;
    setDeletedStep(undefined);
    onChange(next);
  }

  return (
    <section className="notebook" aria-labelledby={titleId}>
      <header className="notebook-heading">
        <h2 id={titleId}>{tr('Своё решение', 'Your solution')}</h2>
        {presentation ? <button ref={presentationToggle} type="button" className="notebook-present" data-note-entry="true"
          onClick={() => changePresentation()}><Icon name="edit"/>{tr('Редактировать', 'Edit')}</button>
          : notes.length > 0 && <div className="notebook-actions" role="group" aria-label={tr('Показать своё решение', 'Present your solution')}>
            <button ref={presentationToggle} type="button" className="notebook-present"
              onClick={() => changePresentation({ mode: 'whole' })}><Icon name="expand"/>{tr('Показать классу', 'Present to class')}</button>
            <button ref={guidedToggle} type="button" className="notebook-present notebook-present-guided"
              onClick={() => changePresentation({ mode: 'steps' })}>{tr('По шагам', 'Step by step')}</button>
          </div>}
      </header>
      {presentation && <NotebookPresentation notes={notes} lesson={lesson} bookmarkEnd={bookmarkEnd} reading={presentation} onSeek={onSeek} comparisonFor={comparisonFor} onOpenObservation={onOpenObservation}
        onStepChange={stepId => onPresentationChange({ mode: 'steps', stepId })}/>}
      <div hidden={!!presentation}>
        <div className="notebook-actions notebook-add" role="group" aria-label={tr('Добавить материал решения', 'Add to your solution')}>
          <button type="button" className="notebook-add-step" data-note-entry="true" onClick={() => add('text')}><Icon name="plus"/>{tr('Добавить шаг', 'Add step')}</button>
          {materials.map(([kind, label, action, icon]) => <button type="button" key={kind} aria-label={action}
            onClick={() => add(kind)}><Icon name={icon}/>{label}</button>)}
        </div>
        {deletedStep && <button type="button" ref={restoreButton} onClick={restore}>{tr('Вернуть удалённый шаг', 'Restore deleted step')}</button>}
        <ol className="notebook-steps">
          {notes.map((step, index) => {
            const textId = `${titleId}-${step.id}`;
            return (
              <li className="notebook-step" data-note-id={step.id} key={step.id}>
                <div className="notebook-step-heading">
                  <label htmlFor={textId}>{tr('Шаг {{0}}', 'Step {{0}}', index + 1)}</label>
                  <div className="notebook-actions" role="group" aria-label={tr('Действия для шага {{0}}', 'Actions for step {{0}}', index + 1)}>
                    <button type="button" className="notebook-icon" aria-label={tr('Поднять шаг {{0}}', 'Move step {{0}} up', index + 1)} disabled={index === 0} onClick={() => move(index, -1)}>
                      <span aria-hidden="true">↑</span>
                    </button>
                    <button type="button" className="notebook-icon" aria-label={tr('Опустить шаг {{0}}', 'Move step {{0}} down', index + 1)} disabled={index === notes.length - 1} onClick={() => move(index, 1)}>
                      <span aria-hidden="true">↓</span>
                    </button>
                    <button type="button" className="notebook-icon notebook-delete" aria-label={tr('Удалить шаг {{0}}', 'Delete step {{0}}', index + 1)} onClick={() => remove(step, index)}>
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                </div>
                <textarea id={textId} rows={2} value={step.text} onChange={(event) => update({ ...step, text: event.target.value })} />
                {step.kind === 'formula' && (
                  <fieldset className="notebook-data">
                    <legend>{tr('Формула', 'Formula')}</legend>
                    <label className="notebook-field">
                      {tr('Запись формулы', 'Formula')}
                      <input autoComplete="off" spellCheck={false} value={step.formula} onChange={(event) => update({ ...step, formula: event.target.value })} />
                    </label>
                    {step.formula.trim() && <div className="notebook-formula" role="group" aria-label={tr('Предпросмотр формулы', 'Formula preview')}>{formulaPreview(step.formula)}</div>}
                  </fieldset>
                )}
                {step.kind === 'table' && <TableEditor table={step.table} onChange={(table) => update({ ...step, table })} />}
                {step.kind === 'graph' && <GraphEditor graph={step.graph} lesson={lesson} comparison={comparisonFor(step)} onChange={(graph) => update({ ...step, graph })} />}
                {step.observation && onOpenObservation && <ObservationLink step={step} lesson={lesson} open={onOpenObservation}/>}
                <Bookmark
                  step={step}
                  lesson={lesson}
                  events={events}
                  currentTime={currentTime}
                  bookmarkEnd={bookmarkEnd}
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
