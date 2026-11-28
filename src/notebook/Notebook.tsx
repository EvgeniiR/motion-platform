import { useId, useLayoutEffect, useRef } from 'react';
import type { Lesson, WorkRun } from '../domain/model';
import type { Rational } from '../domain/rational';
import type { SceneEvent } from '../domain/simulation';
import Bookmark, { type CurrentTime } from './Bookmark';
import { GraphEditor, TableEditor } from './DataEditors';
import { newStep, type NotebookKind, type NotebookStep } from './model';
import './notebook.css';

export interface NotebookProps {
  notes: readonly NotebookStep[];
  onChange: (notes: NotebookStep[]) => void;
  lesson: Lesson;
  events?: readonly SceneEvent[];
  currentTime?: CurrentTime;
  run?: WorkRun;
  onSeek: (time: string | Rational, run?: WorkRun) => void;
}

const addLabels: Record<NotebookKind, string> = {
  text: 'Добавить шаг',
  formula: 'Добавить формулу',
  table: 'Добавить таблицу',
  graph: 'Добавить график',
};

function formulaPreview(formula: string): string {
  return formula.replaceAll('<=', '≤').replaceAll('>=', '≥').replaceAll('!=', '≠').replaceAll('*', '·');
}

export default function Notebook({ notes, onChange, lesson, events, currentTime, onSeek, run }: NotebookProps) {
  const titleId = useId();
  const focusStep = useRef<string>(undefined);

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
        <div className="notebook-actions" role="group" aria-label="Добавить материал решения">
          {(Object.keys(addLabels) as NotebookKind[]).map((kind) => (
            <button type="button" key={kind} onClick={() => add(kind)}>{addLabels[kind]}</button>
          ))}
        </div>
      </header>
      <ol className="notebook-steps">
        {notes.map((step, index) => {
          const textId = `${titleId}-${step.id}`;
          return (
            <li className="notebook-step" key={step.id}>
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
              {step.kind === 'graph' && <GraphEditor graph={step.graph} onChange={(graph) => update({ ...step, graph })} />}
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
    </section>
  );
}
