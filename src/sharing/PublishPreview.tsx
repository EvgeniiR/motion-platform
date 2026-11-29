import { isPrivatePrediction } from '../notebook/model';
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { IllustrationNotice } from '../app/RelationFields';
import { ReadingChoice } from '../app/ReadingChoice';
import { SceneBasis } from '../app/SceneBasis';
import { relativeSource } from '../scene/relativeReadings';
import { offersReadingChoice, statedReadings } from '../scene/statedReadings';
import { presentScene } from '../app/scenePresentation';
import { resolveStatement, type ResolvedStatement } from '../content/statementBindings';
import { describeDomainError, DomainError } from '../domain/errors';
import { q } from '../domain/rational';
import { displayUnit } from '../domain/units';
import type { LessonDocument, NotebookStep } from '../library/storage';
import GraphPlot from '../notebook/GraphPlot';
import '../notebook/notebook.css';
import SceneView from '../scene/SceneView';
import { resolveScene } from '../solver/sceneInference';
import { exact } from '../timeline/labels';
import { createTaskSnapshot, PublicIllustrationError, type TaskSnapshot } from './snapshot';
import './publishPreview.css';

export interface PublishPreviewProps {
  document: LessonDocument;
  mode: 'share' | 'publish';
  onClose: () => void;
  onSubmit: (snapshot: TaskSnapshot) => void | Promise<void>;
  children?: ReactNode;
}

function NoteContent({ note }: { note: NotebookStep }) {
  return (
    <>
      {note.text && <p>{note.text}</p>}
      {note.kind === 'formula' && <p className="notebook-formula">{note.formula}</p>}
      {note.kind === 'table' && (
        <div className="notebook-table-scroll" tabIndex={0} role="region" aria-label={note.table.caption || 'Таблица решения'}>
          <table className="notebook-table">
            {note.table.caption && <caption>{note.table.caption}</caption>}
            <thead>
              <tr>{note.table.columns.map(({ id, label, unit }) => <th scope="col" key={id}>{label}{unit && <span> · {unit}</span>}</th>)}</tr>
            </thead>
            <tbody>{note.table.rows.map(({ id, cells }) => (
              <tr key={id}>{cells.map((cell, i) => <td key={note.table.columns[i].id}>{cell}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {note.kind === 'graph' && (
        <>
          {note.graph.caption && <p>{note.graph.caption}</p>}
          <GraphPlot graph={note.graph} />
          {note.graph.points.length > 0 && (
            <p>{note.graph.points.map(({ x, y }) => `(${x}; ${y})`).join(', ')}</p>
          )}
        </>
      )}
    </>
  );
}

type Review =
  | { snapshot: TaskSnapshot; statement: ResolvedStatement }
  | { error: string; waiting?: true };

function reviewSnapshot(doc: LessonDocument, samples: Record<string, string>, includeNotes: boolean): Review {
  try {
    const snapshot = createTaskSnapshot(doc, { includeNotes, publicIllustrations: samples });
    return { snapshot, statement: resolveStatement(snapshot) };
  } catch (error) {
    if (error instanceof PublicIllustrationError) {
      const label = doc.lesson.parameters.find(({ id }) => id === error.parameterId)?.label;
      if (error.issue === 'missing') return { error: 'Введите публичные значения для всех неизвестных величин, чтобы увидеть сцену.', waiting: true };
      if (error.issue === 'invalid') return { error: `Введите число или дробь для величины «${label}».` };
      return { error: `Публичное значение величины «${label}» должно укладываться в её границы.` };
    }
    if (error instanceof DomainError) return { error: describeDomainError(error) };
    return { error: 'Проверьте данные урока, чтобы подготовить публичную копию.' };
  }
}

function PublicScene({ lesson }: { lesson: TaskSnapshot['lesson'] }) {
  const [measured, setMeasured] = useState(false);
  const [trial, setTrial] = useState(false);
  const proof = useMemo(() => resolveScene(lesson), [lesson]);
  const display = useMemo(() => presentScene(lesson, proof, trial), [lesson, proof, trial]);
  const { basis, simulation } = display;
  const relative = useMemo(() => proof.kind === 'relative' ? relativeSource(lesson,proof.referenceActorId) : undefined, [lesson,proof]);
  const canChoose = !trial && offersReadingChoice(lesson, proof, relative);
  const givens = useMemo(() => canChoose && !measured ? statedReadings(lesson,simulation,undefined,true,relative) : undefined, [canChoose, measured, lesson, simulation, relative]);
  const frame = simulation.stateAt(0);
  const shown = basis === 'absolute' || basis === 'relative' || basis === 'trial';
  return (
    <div className="publish-scene" data-scene-basis={basis}>
      <SceneBasis readingChoice={canChoose && <ReadingChoice measured={measured} change={setMeasured}/>} lesson={lesson} proof={proof} trial={trial} toggle={() => setTrial(value => !value)} publicPreview />
      {shown && <SceneView lesson={display.lesson} simulation={simulation} frame={frame} givens={givens} alwaysShowWaterSpeeds={trial}
        schematic relative={basis === 'relative'} />}
      {trial && <IllustrationNotice lesson={lesson} simulation={simulation} />}
    </div>
  );
}

export default function PublishPreview({ document: doc, mode, onClose, onSubmit, children }: PublishPreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const substitutionsHeading = useId();
  const [samples, setSamples] = useState<Record<string, string>>({});
  const [includeNotes, setIncludeNotes] = useState(false);
  const [confirmed, setConfirmed] = useState<TaskSnapshot>();
  const [pending, setPending] = useState(false);
  const [requestError, setRequestError] = useState<string>();
  const review = useMemo(() => reviewSnapshot(doc, samples, includeNotes), [doc, samples, includeNotes]);
  const hidden = doc.lesson.parameters.filter(({ given }) => !given);
  const snapshot = 'snapshot' in review ? review.snapshot : undefined;
  const publicValues = snapshot?.lesson.parameters.filter(({ given }) => !given);
  const consentRequired = Boolean(snapshot?.notes?.length || publicValues?.length);
  const canSubmit = snapshot !== undefined && (!consentRequired || confirmed === snapshot);
  const action = mode === 'share' ? 'Создать ссылку' : 'Опубликовать';
  const title = mode === 'share' ? 'Поделиться копией' : 'Опубликовать в задачнике';

  useLayoutEffect(() => { heading.current?.focus(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !snapshot || !canSubmit) return;
    setPending(true);
    setRequestError(undefined);
    try {
      await onSubmit(snapshot);
    } catch (error) {
      setRequestError(error instanceof Error && error.message ? error.message : 'Не удалось отправить копию. Попробуйте ещё раз.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-label={title}>
      <form className="publish-preview" onSubmit={submit} aria-busy={pending}>
        <h3 className="publish-preview-title" tabIndex={-1} ref={heading}>{title}</h3>
        <div className="publish-preview-content">
          {mode === 'publish' ? (
            <p className="publish-access">Снятие с публикации уберёт задачу из задачника. По прямой ссылке её можно будет открыть и после снятия. Сохранённые копии будут доступны своим владельцам.</p>
          ) : (
            <p className="publish-access">Любой получатель ссылки сможет открыть и сохранить копию урока.</p>
          )}
          {hidden.length > 0 && (
            <fieldset className="publish-samples" disabled={pending}>
              <legend>Публичные значения для иллюстрации</legend>
              <p>Получатели смогут увидеть эти числа в сцене. В условии эти величины останутся неизвестными.</p>
              <div className="publish-sample-grid">
                {hidden.map(({ id, label, unit }) => (
                  <label className="publish-field" key={id}>
                    <span>Публичное значение · {label}{unit && <small> ({displayUnit(unit)})</small>}</span>
                    <input
                      value={Object.hasOwn(samples, id) ? samples[id] : ''}
                      onChange={(event) => setSamples({ ...samples, [id]: event.target.value })}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <section className="publish-review" aria-label="Предпросмотр публичной копии">
            <div className="publish-review-header">
              <h3>{snapshot?.lesson.title ?? doc.lesson.title}</h3>
              <p>Предпросмотр публичной копии</p>
            </div>
            {'snapshot' in review ? (
              <>
                {review.statement.mode !== 'automatic' && (
                  <p className="publish-access">Авторское условие. Формулировка может отличаться от настроек урока.</p>
                )}
                {review.statement.missing > 0 && (
                  <p className="publish-access">В условии остались недоступные ссылки на настройки.</p>
                )}
                <GivenMotionFigures lesson={review.snapshot.lesson}/>
                <p className="publish-statement">{review.statement.text}</p>
                {review.snapshot.lesson.scene.actors.length > 0 && <PublicScene lesson={review.snapshot.lesson} />}
                {review.snapshot.lesson.parameters.some(({ given }) => given) && (
                  <dl className="publish-quantities" aria-label="Известные величины">
                    {review.snapshot.lesson.parameters.filter(({ given }) => given).map(({ id, label, value, unit }) => (
                      <div key={id}><dt>{label}</dt><dd>{value} {displayUnit(unit)}</dd></div>
                    ))}
                  </dl>
                )}
              </>
            ) : <p className="publish-review-message" role={review.waiting ? undefined : 'status'}>{review.error}</p>}
          </section>
          {doc.notes.some(note => !isPrivatePrediction(note)) && (
            <>
              <label className="publish-check">
                <input type="checkbox" checked={includeNotes} disabled={pending} onChange={(event) => setIncludeNotes(event.target.checked)} />
                Включить авторские шаги
              </label>
              {snapshot?.notes && (
                <section className="publish-notes" aria-label="Шаги в публичной копии">
                  <h3>Шаги в публичной копии</h3>
                  <p>В копию войдут написанные тексты, формулы, таблицы и графики.</p>
                  <ol>{snapshot.notes.map((note) => <li key={note.id}><NoteContent note={note} /></li>)}</ol>
                </section>
              )}
            </>
          )}
          {children}
          {consentRequired && snapshot && (
            <div className="publish-confirmation">
              {!!publicValues?.length && (
                <section className="publish-substitutions" aria-labelledby={substitutionsHeading}>
                  <h4 id={substitutionsHeading}>Публичные значения для иллюстрации</h4>
                  <dl className="publish-quantities">
                    {publicValues.map(({ id, label, value, unit }) => (
                      <div key={id}><dt>{label}</dt><dd>{exact(q(value))}{unit && ' ' + displayUnit(unit)}</dd></div>
                    ))}
                  </dl>
                </section>
              )}
              <label className="publish-check publish-consent">
                <input type="checkbox" checked={confirmed === snapshot} disabled={pending} onChange={(event) => setConfirmed(event.target.checked ? snapshot : undefined)} />
                Подтверждаю содержание публичной копии
              </label>
            </div>
          )}
        </div>
        <div className="publish-preview-footer">
          {requestError && <p role="alert">{requestError}</p>}
          <div className="publish-preview-actions">
            <button type="button" className="wb-secondary" onClick={onClose}>Отмена</button>
            <button type="submit" className="wb-primary" disabled={!canSubmit || pending}>{pending ? 'Отправляем…' : action}</button>
          </div>
        </div>
      </form>
    </section>
  );
}
