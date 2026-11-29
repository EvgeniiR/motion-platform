import { builtinDocument, taskbookMetadataFor } from '../content/taskbookMetadata'
import { GivenMotionFigures } from '../graphAuthoring/GivenMotionFigures'
import { useLayoutEffect, useRef, useState } from 'react';
import { resolveStatement } from '../content/statementBindings';
import { Brand, Icon } from '../app/ui';
import { environmentLabels } from '../app/labels';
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

function Handout({ onOpen, onClose, hasDraft, subject, byline, source, reference, loading, message, onRetry, makeDocument, copy }: HandoutProps & {
  subject?: Preview;
  byline?: string | null;
  source: string;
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
    aria-label={copy ? 'Предпросмотр задачи' : 'Предпросмотр урока'}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="lesson-handout__brand">
      <Brand/>
      <span className="lesson-handout__product">Движение и работа</span>
    </header>
    <section className="lesson-handout__content" aria-label={copy ? 'Предпросмотр задачи' : 'Предпросмотр урока'}>
      <div className="lesson-handout__reading" aria-busy={loading || undefined}>
        <p className="lesson-handout__source">{source}{subject && <> <span aria-hidden="true">·</span> {environmentLabels[subject.lesson.scene.environment]}</>}</p>
        <h1 tabIndex={-1} ref={heading}>{subject?.lesson.title ?? (loading ? 'Загружаем задачу…' : 'Урок недоступен')}</h1>
        {reference && <p className="lesson-handout__byline"><a href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a></p>}
        {byline && <p className="lesson-handout__byline">{byline}</p>}
        {message && <p className="lesson-handout__message" role="alert">{message}</p>}
        {subject && <p className="lesson-handout__statement">{resolveStatement(subject).text}</p>}
        {subject && <GivenMotionFigures lesson={subject.lesson}/>}
        {copy && Boolean(subject?.notes?.length) && <p className="lesson-handout__byline">В копии доступны авторские записи.</p>}
        {subject && copy && <p className="lesson-handout__byline">Вы откроете свою копию урока.</p>}
      </div>
      <footer className="lesson-handout__footer">
        {openError && <p role="alert" className="wb-error">{openError}</p>}
        <div className="lesson-handout__actions">
          <button className="wb-secondary" type="button" onClick={onClose}>{hasDraft ? 'К моему уроку' : 'К редактору'}</button>
          {subject && <PrintLessonButton subject={subject}/>}
          {onRetry && <button className="wb-primary" type="button" onClick={onRetry}>Повторить загрузку</button>}
          {makeDocument && <button className="wb-primary" type="button" onClick={accept}>
            {copy ? 'Открыть копию' : 'Открыть урок'} <Icon name="arrowRight"/>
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
  const source = target === 'invalid' ? 'Урок по ссылке' : target.kind === 'task' ? 'Задача учителя' : 'Копия по ссылке';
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
    return <Handout {...props} source="Готовый урок" message="Эта ссылка на готовый урок недействительна."/>;
  }
  const doc = builtinDocument(link.builtin.lesson);
  const metadata = taskbookMetadataFor(doc.lesson.id)
  return <Handout {...props} source={metadata?.attribution ?? 'Готовый урок'} reference={metadata?.source} subject={doc} makeDocument={() => structuredClone(doc)}/>;
}
