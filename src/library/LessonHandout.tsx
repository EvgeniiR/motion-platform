import { tr } from '../i18n/messages';
import { builtinDocument, taskbookMetadataFor, type BankSetting } from '../content/taskbookMetadata';
import { displayLesson } from '../content/builtinLocale';
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import { useLayoutEffect, useRef, useState } from 'react';
import { resolveStatement } from '../content/statementBindings';
import { Brand, Icon } from '../app/ui';
import { environmentLabels } from '../app/labels';
import { catalogSettingLabel } from './catalogSetting';
import { DomainError, describeDomainError } from '../domain/validation';
import { PrintLessonButton } from '../printing/PrintLessonButton';
import { openTaskCopy, type TaskSnapshot } from '../sharing/snapshot';
import type { TaskbookClient } from '../taskbook/client';
import type { TaskLink } from '../taskbook/links';
import { useTaskPreview } from '../taskbook/useTaskPreview';
import type { BuiltinLink } from './builtinLinks';
import type { LessonDocument } from './storage';
import { storageErrorMessage } from './storageMessages';
import './lessonHandout.css';

export type LessonLink = { builtin: BuiltinLink } | { snapshot: TaskLink | 'invalid' };

interface HandoutProps {
  onOpen: (doc: LessonDocument) => void;
  onClose: () => void;
  hasDraft: boolean;
}

type Preview = LessonDocument | TaskSnapshot;

function Handout({ onOpen, onClose, hasDraft, subject, byline, source, setting, reference, loading, message, onRetry, makeDocument, copy }: HandoutProps & {
  subject?: Preview;
  byline?: string | null;
  source: string;
  setting?: BankSetting;
  reference?: {label:string; url:string};
  loading?: boolean;
  message?: string;
  onRetry?: () => void;
  makeDocument?: () => LessonDocument;
  copy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [openError, setOpenError] = useState<string>();
  const lesson = subject && displayLesson(subject.lesson);
  const previewLabel = copy ? tr('Предпросмотр задачи', 'Problem preview') : tr('Предпросмотр урока', 'Lesson preview');

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => { element?.close(); };
  }, []);

  useLayoutEffect(() => {
    if (subject && !dialog.current?.contains(window.document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [subject]);

  function accept() {
    if (!makeDocument) return;
    setOpenError(undefined);
    try { onOpen(makeDocument()); }
    catch (error) {
      setOpenError(error instanceof DomainError ? describeDomainError(error) : storageErrorMessage(error));
    }
  }

  return <dialog ref={dialog} className="lesson-handout"
    aria-label={previewLabel}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="lesson-handout__brand">
      <Brand/>
      <span className="lesson-handout__product">{tr('Движение и работа', 'Motion and Work')}</span>
    </header>
    <section className="lesson-handout__content" aria-label={previewLabel}>
      <div className="lesson-handout__reading" aria-busy={loading || undefined}>
        <p className="lesson-handout__source">{source}{subject && <> <span aria-hidden="true">·</span> {setting ? catalogSettingLabel(setting) : environmentLabels[subject.lesson.scene.environment]}</>}</p>
        <h1 tabIndex={-1} ref={heading}>{lesson?.title ?? (loading ? tr('Загружаем задачу…', 'Loading problem…') : tr('Урок недоступен', 'Lesson unavailable'))}</h1>
        {reference && <p className="lesson-handout__byline"><a href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a></p>}
        {byline && <p className="lesson-handout__byline">{byline}</p>}
        {message && <p className="lesson-handout__message" role="alert">{message}</p>}
        {subject && <p className="lesson-handout__statement">{resolveStatement(subject).text}</p>}
        {lesson && <GivenMotionFigures lesson={lesson}/>}
        {copy && Boolean(subject?.notes?.length) && <p className="lesson-handout__byline">{tr('В копию входят записи из тетради автора.', 'The copy includes the author’s notebook entries.')}</p>}
        {subject && copy && <p className="lesson-handout__byline">{tr('Копию можно редактировать отдельно от оригинала.', 'You can edit your copy independently of the original.')}</p>}
      </div>
      <footer className="lesson-handout__footer">
        {openError && <p role="alert" className="wb-error">{openError}</p>}
        <div className="lesson-handout__actions">
          <button className="wb-secondary" type="button" onClick={onClose}>{hasDraft ? tr('К моему уроку', 'Back to my lesson') : tr('К редактору', 'Back to the editor')}</button>
          {subject && <PrintLessonButton subject={subject}/>}
          {onRetry && <button className="wb-primary" type="button" onClick={onRetry}>{tr('Повторить загрузку', 'Try loading again')}</button>}
          {makeDocument && <button className="wb-primary" type="button" onClick={accept}>
            {copy ? tr('Открыть копию', 'Open a copy') : tr('Открыть урок', 'Open lesson')} <Icon name="arrowRight"/>
          </button>}
        </div>
      </footer>
    </section>
  </dialog>;
}

function SnapshotHandout({ client, target, checking, ...props }: HandoutProps & {
  client?: TaskbookClient; target: TaskLink | 'invalid'; checking: boolean;
}) {
  const { preview, reload } = useTaskPreview(client, target, checking);
  const source = target === 'invalid' ? tr('Урок по ссылке', 'Linked lesson') : target.kind === 'task' ? tr('Задача учителя', 'Teacher problem') : tr('Копия по ссылке', 'Copy available by link');
  const record = preview.kind === 'ready' ? preview.record : undefined;
  return <Handout {...props} copy source={source} subject={record?.snapshot} byline={record?.byline}
    loading={preview.kind === 'loading'}
    message={preview.kind === 'error' ? preview.message : undefined}
    onRetry={preview.kind === 'error' && preview.retryable ? reload : undefined}
    makeDocument={record && (() => openTaskCopy(record.snapshot))}/>;
}

export default function LessonHandout({ link, client, checking, ...props }: HandoutProps & {
  link: LessonLink; client?: TaskbookClient; checking: boolean;
}) {
  if ('snapshot' in link) return <SnapshotHandout {...props} client={client} checking={checking} target={link.snapshot}/>;
  if (link.builtin.kind === 'invalid') {
    return <Handout {...props} source={tr('Готовый урок', 'Ready-to-use lesson')}
      message={tr('Эта ссылка на готовый урок недействительна.', 'This lesson link is invalid.')}/>;
  }
  const doc = builtinDocument(link.builtin.lesson);
  const metadata = taskbookMetadataFor(doc.lesson.id);
  return <Handout {...props} source={metadata?.attribution ?? tr('Готовый урок', 'Ready-to-use lesson')} setting={metadata?.setting ?? doc.lesson.scene.environment} reference={metadata?.source} subject={doc} makeDocument={() => structuredClone(doc)}/>;
}
