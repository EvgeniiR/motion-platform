import { useState } from 'react';
import { tr } from '../i18n/messages';
import { displayLesson } from '../content/builtinLocale';
import { usePendingLanguageEdit } from '../display/DisplayPreferences';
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
  usePendingLanguageEdit(edit?.from === step.at && time !== (step.at ?? ''));
  const shownLesson = displayLesson(lesson);
  const [outsideLesson, setOutsideLesson] = useState(false);
  const unavailable = currentTime === undefined;
  const stageState = checkStageBookmark(step, unavailable ? undefined : events);
  const stageMoved = stageState?.status === 'moved';
  const stageMissing = stageState?.status === 'missing';
  const valid = parseBookmarkTime(time);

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
        {tr('Привязка ко времени', 'Scene bookmark')}
        {step.at !== undefined && <span> · {tr('{{0}} мин', '{{0}} min', step.at)}</span>}
        {step.workRun && <span> · {tr('Опыт «{{0}}»', 'Trial: {{0}}', workRunLabel(shownLesson, step.workRun))}</span>}
        {stageMoved && <strong> · {tr('Время этапа изменилось', 'Stage time changed')}</strong>}
        {stageMissing && <strong> · {tr('Этап недоступен', 'Stage unavailable')}</strong>}
      </summary>
      {unavailable && <p className="notebook-hint">{tr('Привязка доступна, когда открыта шкала времени.', 'Open the timeline to add a scene bookmark.')}</p>}
      <div className="notebook-actions notebook-bookmark-input">
        <label className="notebook-field">
          {tr('Время, мин', 'Time, min')}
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
        <button type="button" disabled={!valid || unavailable} onClick={applyTime}>{tr('Записать время', 'Save time')}</button>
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
        >{tr('Текущее время', 'Use current time')}</button>
      </div>
      {outsideLesson && <p role="status" className="notebook-hint">{tr('Для привязки выберите момент в пределах шкалы урока, до {{0}} мин.', 'Choose a time on the lesson timeline, up to {{0}} min.', lesson.scene.duration)}</p>}
      {time && !valid && <p className="notebook-hint">{tr('Введите неотрицательное число минут. Дробь можно записать как 7/3.', 'Enter a non-negative number of minutes. You can enter a fraction such as 7/3.')}</p>}
      {step.stage && <p className="notebook-hint">{stageLabel(step.stage) ?? step.stage.label}</p>}
      {stageMoved && <p className="notebook-hint">{tr('Теперь этап начинается при t = {{0}} мин. В записи осталось прежнее время.', 'The stage now starts at {{0}} min. The bookmark still uses the original time.', stageState.event.time.toString())}</p>}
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
              return <option key={event.id} value={event.id}>{tr('{{0}} · этап {{1}} · {{2}} мин', '{{0}} · stage {{1}} · {{2}} min', actor.name, index + 1, event.time.toString())}</option>;
            }))}
          </select>
        </label>
      )}
      {(step.at !== undefined || stageMoved) && (
        <div className="notebook-actions">
          {stageMoved && <button type="button" onClick={() => attachStage(stageState.event)}>{tr('Обновить привязку', 'Update bookmark')}</button>}
          {step.at !== undefined && (
            <>
              <button type="button" disabled={unavailable || (!!step.workRun && !lesson.workComparison) || (!!lesson.workComparison && !step.workRun)} onClick={() => { if (step.at !== undefined) onSeek(step.at, step.workRun); }}>{tr('Перейти к моменту', 'Go to bookmarked time')}</button>
              <button type="button" onClick={() => { setEdit(undefined); onChange(); }}>{tr('Убрать привязку', 'Remove bookmark')}</button>
            </>
          )}
        </div>
      )}
    </details>
  );
}
