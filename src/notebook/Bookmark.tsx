import { useId, useState } from 'react';
import { tr } from '../i18n/messages';
import { displayLesson } from '../content/builtinLocale';
import { usePendingLanguageEdit } from '../display/DisplayPreferences';
import { workRunLabel } from '../content/workComparisonText';
import type { Lesson, WorkRun } from '../domain/model';
import { q, type Rational } from '../domain/rational';
import { displayUnit } from '../domain/units';
import { editableTimeUnit, minutesFromTimeUnit, sceneTimeReading, sceneTimeUnit, timeInUnit } from '../timeline/labels';
import type { SceneEvent } from '../domain/simulation';
import { checkStageBookmark, parseBookmarkTime, type NotebookStage, type NotebookStep } from './model';

export type CurrentTime = string | Rational | (() => string | Rational);
export type BookmarkEnd = (run?: WorkRun) => string | undefined;

export function bookmarkUnit(lesson: Lesson) {
  return editableTimeUnit(sceneTimeUnit(lesson));
}

export function bookmarkIssue(step: NotebookStep, lesson: Lesson, bookmarkEnd?: BookmarkEnd) {
  if (step.at === undefined) return;
  const end = bookmarkEnd ? bookmarkEnd(step.workRun) : lesson.scene.duration;
  if (end === undefined || Boolean(step.workRun) !== Boolean(lesson.workComparison))
    return tr('Шкала этой привязки недоступна в текущей сцене.', 'This bookmark’s timeline is unavailable in the current scene.');
  if (!parseBookmarkTime(step.at, end))
    return tr('За пределами шкалы 0–{{0}}', 'Outside the timeline of 0–{{0}}', sceneTimeReading(end, bookmarkUnit(lesson)));
}

interface BookmarkProps {
  step: NotebookStep;
  lesson: Lesson;
  events?: readonly SceneEvent[];
  currentTime?: CurrentTime;
  bookmarkEnd?: BookmarkEnd;
  onChange: (at?: string, stage?: NotebookStage) => void;
  onSeek: (at: string, run?: WorkRun) => void;
}

export default function Bookmark({ step, lesson, events, currentTime, bookmarkEnd, onChange, onSeek }: BookmarkProps) {
  const unit = bookmarkUnit(lesson);
  const savedTime = unit === 'd' && step.at !== undefined ? timeInUnit(q(step.at), unit).toString() : step.at ?? '';
  const [edit, setEdit] = useState<{ value: string; from: string; unit: typeof unit }>();
  const draft = edit?.unit === unit && edit.from === savedTime ? edit.value : undefined;
  const time = draft ?? savedTime;
  usePendingLanguageEdit(time !== savedTime);
  const shownLesson = displayLesson(lesson);
  const [outsideLesson, setOutsideLesson] = useState(false);
  const unavailable = currentTime === undefined;
  const stageState = checkStageBookmark(step, unavailable ? undefined : events);
  const stageMoved = stageState?.status === 'moved';
  const stageMissing = stageState?.status === 'missing';
  const valid = parseBookmarkTime(time, timeInUnit(q(lesson.scene.duration), unit).toString());
  const issue = bookmarkIssue(step, lesson, bookmarkEnd);
  const hintId = useId();
  const invalid = Boolean(time && !valid && (draft !== undefined || issue));

  function stageLabel({actorId, stageId}: Pick<NotebookStage, 'actorId' | 'stageId'>, canonical = false) {
    const actor = (canonical ? lesson : shownLesson).scene.actors.find(({ id }) => id === actorId);
    if (!actor) return;
    const index = actor.stages.findIndex(({ id }) => id === stageId);
    if (index >= 0) return canonical ? `${actor.name} · этап ${index + 1}`
      : tr('{{0}} · этап {{1}}', '{{0}} · stage {{1}}', actor.name, index + 1);
  }

  function attachStage(event: SceneEvent) {
    const label = stageLabel(event, true);
    if (!label) return;
    setOutsideLesson(false);
    setEdit(undefined);
    onChange(event.time.toString(), { actorId: event.actorId, stageId: event.stageId, label });
  }

  function applyTime() {
    if (!valid || unavailable) return;
    setOutsideLesson(false);
    setEdit(undefined);
    onChange(unit === 'd' ? minutesFromTimeUnit(valid, unit).toString() : time);
  }

  return (
    <details className="notebook-bookmark">
      <summary>
        {tr('Привязка ко времени', 'Scene bookmark')}
        {step.at !== undefined && <span> · {sceneTimeReading(step.at, unit)}</span>}
        {step.workRun && <span> · {tr('Опыт «{{0}}»', 'Trial: {{0}}', workRunLabel(shownLesson, step.workRun))}</span>}
        {stageMoved && <strong> · {tr('Время этапа изменилось', 'Stage time changed')}</strong>}
        {stageMissing && <strong> · {tr('Этап недоступен', 'Stage unavailable')}</strong>}
        {issue && <strong> · {issue}</strong>}
      </summary>
      {unavailable && <p className="notebook-hint">{tr('Привязка доступна, когда открыта шкала времени.', 'Open the timeline to add a scene bookmark.')}</p>}
      <div className="notebook-actions notebook-bookmark-input">
        <label className="notebook-field">
          {tr('Время, {{0}}', 'Time, {{0}}', displayUnit(unit))}
          <input
            value={time}
            disabled={unavailable}
            aria-invalid={invalid}
            aria-describedby={invalid ? hintId : undefined}
            autoComplete="off"
            onChange={(event) => {
              setOutsideLesson(false);
              setEdit({ value: event.target.value, from: savedTime, unit });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyTime();
              }
            }}
          />
        </label>
        <button type="button" disabled={!valid || unavailable} onClick={applyTime}>{tr('Записать время', 'Save time')}</button>
        <button
          type="button"
          disabled={unavailable}
          onClick={() => {
            if (currentTime === undefined) return;
            const value = typeof currentTime === 'function' ? currentTime() : currentTime;
            if (!parseBookmarkTime(value.toString(), lesson.scene.duration)) {
              setOutsideLesson(true);
              return;
            }
            setOutsideLesson(false);
            setEdit(undefined);
            onChange(value.toString());
          }}
        >{tr('Текущее время', 'Use current time')}</button>
      </div>
      {(outsideLesson || invalid) && <p id={hintId} role="status" className="notebook-hint">{tr('Введите время от 0 до {{0}}. Можно использовать дробь.', 'Enter a time from 0 to {{0}}. You can use a fraction.', sceneTimeReading(lesson.scene.duration, unit))}</p>}
      {step.stage && <p className="notebook-hint">{stageLabel(step.stage) ?? step.stage.label}</p>}
      {stageMoved && <p className="notebook-hint">{tr('Теперь этап начинается при t = {{0}}. В записи осталось прежнее время.', 'The stage now starts at {{0}}. The bookmark still uses the original time.', sceneTimeReading(stageState.event.time, unit))}</p>}
      {stageMissing && <p className="notebook-hint">{tr('В записи остались название этапа и прежнее время.', 'The bookmark still shows the original stage name and time.')}</p>}
      {!unavailable && events && events.length > 0 && (
        <label className="notebook-field notebook-stage">
          {tr('Привязать к этапу', 'Bookmark a stage')}
          <select
            value=""
            onChange={(event) => {
              const selected = events.find(({ id }) => id === event.target.value);
              if (selected) attachStage(selected);
            }}
          >
            <option value="">{tr('Выберите этап', 'Select a stage')}</option>
            {shownLesson.scene.actors.flatMap((actor) => actor.stages.map((stage, index) => {
              const event = events.find(({ actorId, stageId }) => actorId === actor.id && stageId === stage.id);
              if (!event) return null;
              return <option key={event.id} value={event.id}>{tr('{{0}} · этап {{1}} · {{2}}', '{{0}} · stage {{1}} · {{2}}', actor.name, index + 1, sceneTimeReading(event.time, unit))}</option>;
            }))}
          </select>
        </label>
      )}
      {(step.at !== undefined || stageMoved) && (
        <div className="notebook-actions">
          {stageMoved && <button type="button" onClick={() => attachStage(stageState.event)}>{tr('Обновить привязку', 'Update bookmark')}</button>}
          {step.at !== undefined && (
            <>
              <button type="button" disabled={unavailable || !!issue} onClick={() => { if (step.at !== undefined) onSeek(step.at, step.workRun); }}>{tr('Перейти к моменту', 'Go to bookmarked time')}</button>
              <button type="button" onClick={() => { setOutsideLesson(false); setEdit(undefined); onChange(); }}>{tr('Убрать привязку', 'Remove bookmark')}</button>
            </>
          )}
        </div>
      )}
    </details>
  );
}
