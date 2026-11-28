import { useState } from 'react';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import type { Rational } from '../domain/rational';
import type { SceneEvent } from '../domain/simulation';
import { checkStageBookmark, parseBookmarkTime, type NotebookStage, type NotebookStep } from './model';

export type CurrentTime = string | Rational | (() => string | Rational);

interface BookmarkProps {
  step: NotebookStep;
  lesson: Lesson;
  events?: readonly SceneEvent[];
  currentTime?: CurrentTime;
  onChange: (at?: string, stage?: NotebookStage) => void;
  onSeek: (at: string, run?: WorkRun) => void;
}

export default function Bookmark({ step, lesson, events, currentTime, onChange, onSeek }: BookmarkProps) {
  const [edit, setEdit] = useState<{ value: string; from?: string }>();
  const time = edit && edit.from === step.at ? edit.value : step.at ?? '';
  const [outsideLesson, setOutsideLesson] = useState(false);
  const unavailable = currentTime === undefined;
  const stageState = checkStageBookmark(step, unavailable ? undefined : events);
  const stageMoved = stageState?.status === 'moved';
  const stageMissing = stageState?.status === 'missing';
  const valid = parseBookmarkTime(time);

  function stageLabel({actorId, stageId}: Pick<NotebookStage, 'actorId' | 'stageId'>) {
    const actor = lesson.scene.actors.find(({ id }) => id === actorId);
    if (!actor) return;
    const index = actor.stages.findIndex(({ id }) => id === stageId);
    if (index >= 0) return `${actor.name} · этап ${index + 1}`;
  }

  function attachStage(event: SceneEvent) {
    const label = stageLabel(event);
    if (!label) return;
    setEdit(undefined);
    onChange(event.time.toString(), { actorId: event.actorId, stageId: event.stageId, label });
  }

  function applyTime() {
    if (!valid || unavailable) return;
    setEdit(undefined);
    onChange(time);
  }

  return (
    <details className="notebook-bookmark">
      <summary>
        Привязка ко времени
        {step.at !== undefined && <span> · {step.at} мин</span>}
        {step.workRun && <span> · Опыт «{workRunLabel(lesson, step.workRun)}»</span>}
        {stageMoved && <strong> · Время этапа изменилось</strong>}
        {stageMissing && <strong> · Этап недоступен</strong>}
      </summary>
      {unavailable && <p className="notebook-hint">Привязка доступна, когда открыта шкала времени.</p>}
      <div className="notebook-actions notebook-bookmark-input">
        <label className="notebook-field">
          Время, мин
          <input
            value={time}
            disabled={unavailable}
            aria-invalid={Boolean(time && !valid)}
            autoComplete="off"
            onChange={(event) => setEdit({ value: event.target.value, from: step.at })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyTime();
              }
            }}
          />
        </label>
        <button type="button" disabled={!valid || unavailable} onClick={applyTime}>Записать время</button>
        <button
          type="button"
          disabled={unavailable}
          onClick={() => {
            if (currentTime === undefined) return;
            const value = typeof currentTime === 'function' ? currentTime() : currentTime;
            if (parseBookmarkTime(value.toString())?.cmp(lesson.scene.duration) === 1) {
              setOutsideLesson(true);
              return;
            }
            setOutsideLesson(false);
            setEdit(undefined);
            onChange(value.toString());
          }}
        >Текущее время</button>
      </div>
      {outsideLesson && <p role="status" className="notebook-hint">Для привязки выберите момент в пределах шкалы урока, до {lesson.scene.duration} мин.</p>}
      {time && !valid && <p className="notebook-hint">Введите число минут от нуля. Дробь можно записать как 7/3.</p>}
      {step.stage && <p className="notebook-hint">{stageLabel(step.stage) ?? step.stage.label}</p>}
      {stageMoved && <p className="notebook-hint">Начало этапа теперь на {stageState.event.time.toString()} мин. В записи осталось прежнее время.</p>}
      {stageMissing && <p className="notebook-hint">В записи остались название этапа и прежнее время.</p>}
      {!unavailable && events && events.length > 0 && (
        <label className="notebook-field notebook-stage">
          Привязать к этапу
          <select
            value=""
            onChange={(event) => {
              const selected = events.find(({ id }) => id === event.target.value);
              if (selected) attachStage(selected);
            }}
          >
            <option value="">Выберите этап</option>
            {lesson.scene.actors.flatMap((actor) => actor.stages.map((stage, index) => {
              const event = events.find(({ actorId, stageId }) => actorId === actor.id && stageId === stage.id);
              if (!event) return null;
              return <option key={event.id} value={event.id}>{actor.name} · этап {index + 1} · {event.time.toString()} мин</option>;
            }))}
          </select>
        </label>
      )}
      {(step.at !== undefined || stageMoved) && (
        <div className="notebook-actions">
          {stageMoved && <button type="button" onClick={() => attachStage(stageState.event)}>Обновить привязку</button>}
          {step.at !== undefined && (
            <>
              <button type="button" disabled={unavailable || (!!step.workRun && !lesson.workComparison) || (!!lesson.workComparison && !step.workRun)} onClick={() => { if (step.at !== undefined) onSeek(step.at, step.workRun); }}>Перейти к моменту</button>
              <button type="button" onClick={() => { setEdit(undefined); onChange(); }}>Убрать привязку</button>
            </>
          )}
        </div>
      )}
    </details>
  );
}
