import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lessonLinkUrl } from '../app/lessonLinks';
import type { Lesson } from '../domain/model';
import { describeDomainError, DomainError } from '../domain/validation';
import StatementPreview from './StatementPreview';
import { environmentLabels } from '../app/labels';
import { installLessonFile, listLessons, loadLesson, SAVED_LESSON_PREFIX, type LessonDocument } from './storage';
import LinkField from '../taskbook/LinkField';
import type { BuiltinLink } from './builtinLinks';
import CloudLibrary, { CallbackAccount, type CloudConnection } from '../cloud/CloudLibrary';
import type { AccountDestination, AccountLink, ProviderReturn } from '../cloud/accountLink';
import { BrowseTasks, PreviewTask } from '../taskbook/PublicTaskbook';
import OwnerTaskbook from '../taskbook/OwnerTaskbook';
import { createTaskbookClient } from '../taskbook/client';
import type { TaskLink } from '../taskbook/links';
import { filterReadyTasks, indexReadyTasks, offeredMathTopics, type ReadyTopic } from './search';
import '../taskbook/taskbook.css';
import { storageErrorMessage } from './storageMessages';
import './library.css';
import { LessonFileDownload, LessonFilePicker } from './LessonFiles';
import { lessonFileErrorMessage, readLessonFile } from './lessonFile';

export type LibraryLink = { builtin: BuiltinLink } | { snapshot: TaskLink | 'invalid' };
type Section = 'taskbook' | 'mine' | 'publications';

interface LibraryProps {
  catalog: readonly Lesson[];
  document: LessonDocument;
  open: boolean;
  initialLink?: LibraryLink;
  cloud: CloudConnection;
  accountDestination?: AccountDestination;
  accountLink?: AccountLink;
  accountLinkRevision?: number;
  providerReturn?: boolean;
  providerOutcome?: ProviderReturn;
  onDiscardAccountToken: () => void;
  onFinishAccountLink: () => void;
  onOpen: (doc: LessonDocument, source: 'built-in' | 'saved') => void;
  onClearLink: () => void;
  onClose: () => void;
}

type LibraryPreview =
  | { id: string; doc: LessonDocument; installed?: string }
  | { fromFile: true; doc: LessonDocument };

interface LibraryListing {
  lessons: ReturnType<typeof listLessons>;
  unreadable: number;
  error?: string;
}

function previewBuiltin(lesson: Lesson): { id: string; doc: LessonDocument } {
  return { id: lesson.id, doc: { version: 2, lesson, notes: [] } };
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
const plural = new Intl.PluralRules('ru');
const noteLabels: Record<Intl.LDMLPluralRule, string> = {
  zero: 'шагов решения',
  one: 'шаг решения',
  two: 'шага решения',
  few: 'шага решения',
  many: 'шагов решения',
  other: 'шагов решения',
};

function readListing(): LibraryListing {
  let unreadable = 0;
  try {
    const lessons = listLessons((count) => { unreadable = count; });
    return { lessons, unreadable };
  } catch (error) {
    return { lessons: [], unreadable, error: storageErrorMessage(error) };
  }
}

export default function Library({
  catalog, document, open, initialLink, cloud, accountDestination, accountLink, accountLinkRevision,
  providerReturn, providerOutcome, onDiscardAccountToken, onFinishAccountLink, onOpen, onClearLink, onClose,
}: LibraryProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const fileButton = useRef<HTMLButtonElement>(null);
  const fileRequest = useRef(0);
  const lastCard = useRef<HTMLButtonElement>(null);
  const teacherCard = useRef<HTMLElement | null>(null);
  const goToPublicationsAfterSignIn = useRef(false);
  const [section, setSection] = useState<Section>('taskbook');
  const [source, setSource] = useState<'ready' | 'teachers'>('ready');
  const [personal, setPersonal] = useState<'device' | 'account'>('device');
  const [linked, setLinked] = useState(false);
  const [snapshot, setSnapshot] = useState<TaskLink | 'invalid'>();
  const [query, setQuery] = useState('');
  const [teacherQuery, setTeacherQuery] = useState('');
  const [topic, setTopic] = useState<ReadyTopic>('');
  const [listing, setListing] = useState<LibraryListing>({ lessons: [], unreadable: 0 });
  const [preview, setPreview] = useState<LibraryPreview>();
  const [readingFile, setReadingFile] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const [installingFile, setInstallingFile] = useState(false);
  const [previewError, setPreviewError] = useState<string>();
  const [openError, setOpenError] = useState<string>();
  const { connection, checking } = cloud;
  const transport = connection?.capabilities.taskbook ? connection.client : undefined;
  const taskbook = useMemo(() => transport && createTaskbookClient(transport), [transport]);
  const readyIndex = useMemo(() => indexReadyTasks(catalog), [catalog]);
  const ready = useMemo(() => filterReadyTasks(readyIndex, query, topic), [readyIndex, query, topic]);
  const mathTopics = useMemo(() => offeredMathTopics(readyIndex), [readyIndex]);
  const environments = useMemo(() => [...new Set(catalog.map(lesson => lesson.scene.environment))], [catalog]);
  const collection = section === 'mine' ? 'saved' : 'built-in';
  const showLocal = (section === 'taskbook' && source === 'ready') || (section === 'mine' && personal === 'device');
  const showAccount = open && !accountLink && section === 'mine' && personal === 'account';
  const showTeachers = open && section === 'taskbook' && source === 'teachers';

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    element.showModal();
    return () => {
      fileRequest.current += 1;
      element.close();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    resetPreview();
    setLinked(Boolean(initialLink));
    setSection(accountDestination ? 'mine' : 'taskbook');
    setSource(initialLink && 'snapshot' in initialLink ? 'teachers' : 'ready');
    setPersonal(accountDestination ? 'account' : 'device');
    setQuery('');
    setTeacherQuery('');
    setTopic('');
    goToPublicationsAfterSignIn.current = accountDestination === 'publications';
    if (initialLink && 'builtin' in initialLink) {
      const link = initialLink.builtin;
      if (link.kind === 'found') setPreview(previewBuiltin(link.lesson));
      else setPreviewError('Эта ссылка на готовый урок недействительна.');
    } else if (initialLink) {
      setSnapshot(initialLink.snapshot);
    }
  }, [open, initialLink, accountDestination, accountLinkRevision]);

  useEffect(() => {
    if (!open || !providerReturn || providerOutcome || accountDestination !== 'publications' || !cloud.session) return;
    goToPublicationsAfterSignIn.current = false;
    setSection('publications');
  }, [open, providerReturn, providerOutcome, accountDestination, cloud.session]);

  useLayoutEffect(() => {
    if (!open) return;
    if (preview && ('fromFile' in preview || preview.installed || linked || window.matchMedia('(max-width: 640px)').matches)) {
      previewHeading.current?.focus();
    } else if (!preview) lastCard.current?.focus();
  }, [open, preview]);

  useEffect(() => {
    if (!open || section !== 'mine' || personal !== 'device') return;
    setListing(readListing());
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(SAVED_LESSON_PREFIX)) setListing(readListing());
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [open, section, personal]);

  function clearFileRead() {
    fileRequest.current += 1;
    setReadingFile(false);
    setInstallingFile(false);
    setFileError(undefined);
  }

  function resetPreview() {
    clearFileRead();
    lastCard.current = null;
    teacherCard.current = null;
    setPreview(undefined);
    setSnapshot(undefined);
    setPreviewError(undefined);
    setOpenError(undefined);
  }

  function clearDirectLink() {
    if (!linked) return;
    setLinked(false);
    onClearLink();
  }

  function changeSection(next: Section) {
    if (next === section) return;
    clearDirectLink();
    resetPreview();
    goToPublicationsAfterSignIn.current = false;
    setSection(next);
  }

  function changeSource(next: typeof source) {
    if (next === source) return;
    clearDirectLink();
    resetPreview();
    setSource(next);
  }

  function changePersonal(next: typeof personal) {
    if (next === personal) return;
    resetPreview();
    goToPublicationsAfterSignIn.current = false;
    setPersonal(next);
  }

  function goToSignIn() {
    changeSection('mine');
    setPersonal('account');
    goToPublicationsAfterSignIn.current = true;
  }

  function backToTeachers() {
    clearDirectLink();
    setSnapshot(undefined);
    requestAnimationFrame(() => teacherCard.current?.focus());
  }

  function dismissSnapshot() {
    if (linked) onClose();
    else backToTeachers();
  }

  async function previewFile(file: File) {
    clearFileRead();
    const request = fileRequest.current;
    lastCard.current = fileButton.current;
    setPreview(undefined);
    setPreviewError(undefined);
    setOpenError(undefined);
    setReadingFile(true);
    try {
      const doc = await readLessonFile(file);
      if (request !== fileRequest.current) return;
      setPreview({ fromFile: true, doc });
    } catch (error) {
      if (request === fileRequest.current) setFileError(lessonFileErrorMessage(error));
    } finally {
      if (request === fileRequest.current) setReadingFile(false);
    }
  }

  async function addFile(doc: LessonDocument) {
    const request = fileRequest.current;
    setOpenError(undefined);
    setInstallingFile(true);
    try {
      const { id, added } = await installLessonFile(doc);
      setListing(readListing());
      if (request !== fileRequest.current) return;
      const installed = added ? 'Урок добавлен на это устройство.' : 'Такая версия урока уже есть на этом устройстве.';
      setPreview({ id, doc, installed });
    } catch (error) {
      if (request === fileRequest.current) setOpenError(storageErrorMessage(error));
    } finally {
      if (request === fileRequest.current) setInstallingFile(false);
    }
  }

  function previewSaved(id: string) {
    setPreviewError(undefined);
    try {
      const doc = loadLesson(id);
      if (doc) {
        setPreview({ id, doc });
      } else {
        setPreview(undefined);
        setPreviewError('Этот урок больше недоступен на устройстве.');
        setListing(readListing());
      }
    } catch (error) {
      setPreview(undefined);
      setPreviewError(storageErrorMessage(error));
      setListing(readListing());
    }
  }

  function openPreview(doc: LessonDocument) {
    setOpenError(undefined);
    try {
      onOpen(structuredClone(doc), collection);
    } catch (error) {
      setOpenError(error instanceof DomainError ? describeDomainError(error) : storageErrorMessage(error));
    }
  }

  const filePreview = preview && 'fromFile' in preview ? preview : undefined;
  const savedPreview = preview && 'id' in preview ? preview : undefined;

  const cards = collection === 'built-in'
    ? ready.map((lesson) => ({ id: lesson.id, title: lesson.title, detail: environmentLabels[lesson.scene.environment], lesson }))
    : listing.lessons.map(({ id, title, updated }) => ({ id, title, detail: dateFormat.format(new Date(updated)), lesson: undefined }));

  return (
    <dialog
      ref={dialog}
      className="lesson-library"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="lesson-library__header">
        <h2 id={titleId}>Библиотека</h2>
        <button className="lesson-library__close" type="button" onClick={onClose} aria-label="Закрыть библиотеку">
          <span aria-hidden="true">×</span>
        </button>
      </header>
      {open && accountLink ? <CallbackAccount key={accountLinkRevision} cloud={cloud} link={accountLink}
        destination={accountDestination ?? 'account'} onDiscardToken={onDiscardAccountToken} onAuthenticated={() => {
          onFinishAccountLink();
          if (goToPublicationsAfterSignIn.current) changeSection('publications');
        }}/> : <>
      <div className="lesson-library__collections" role="group" aria-label="Раздел библиотеки">
        <button type="button" aria-pressed={section === 'taskbook'} onClick={() => changeSection('taskbook')}>Задачник</button>
        <button type="button" aria-pressed={section === 'mine'} onClick={() => changeSection('mine')}>Мои задачи</button>
        <button type="button" aria-pressed={section === 'publications'} onClick={() => changeSection('publications')}>Мои публикации</button>
      </div>
      {section === 'taskbook' && (
        <div className="lesson-library__collections lesson-library__sources" role="group" aria-label="Источник задач">
          <button type="button" aria-pressed={source === 'ready'} onClick={() => changeSource('ready')}>Готовые задачи</button>
          <button type="button" aria-pressed={source === 'teachers'} onClick={() => changeSource('teachers')}>Задачи учителей</button>
        </div>
      )}
      {section === 'mine' && (
        <div className="lesson-library__collections lesson-library__sources" role="group" aria-label="Где сохранены задачи">
          <button type="button" aria-pressed={personal === 'device'} onClick={() => changePersonal('device')}>На устройстве</button>
          <button type="button" aria-pressed={personal === 'account'} onClick={() => changePersonal('account')}>В аккаунте</button>
        </div>
      )}
      {open && showLocal && (
      <div className="lesson-library__body" data-preview={Boolean(preview)}>
        <div className="lesson-library__listing">
          {collection === 'built-in' && (
            <div className="lesson-library__filters">
              <label>Поиск готовых задач
                <input type="search" value={query} onChange={event => {
                  resetPreview();
                  clearDirectLink();
                  setQuery(event.target.value);
                }} />
              </label>
              <label>Тема
                <select value={topic} onChange={event => {
                  resetPreview();
                  clearDirectLink();
                  setTopic(event.target.value as ReadyTopic);
                }}>
                  <option value="">Все темы</option>
                  <optgroup label="Математический сюжет">
                    {mathTopics.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </optgroup>
                  <optgroup label="Среда">
                    {environments.map(item => <option key={item} value={item}>{environmentLabels[item]}</option>)}
                  </optgroup>
                </select>
              </label>
            </div>
          )}
          {collection === 'saved' && (
            <>
              <LessonFilePicker button={fileButton} onFile={previewFile}
                status={readingFile ? 'Читаем файл…' : ''} error={fileError} />
              {listing.error && <p className="lesson-library__notice" role="alert">{listing.error}</p>}
              {listing.unreadable > 0 && (
                <p className="lesson-library__notice" role="status">
                  Некоторые уроки не открываются в этой версии. Их данные сохранены на устройстве.
                </p>
              )}
            </>
          )}
          {previewError && <p className="lesson-library__notice" role="alert">{previewError}</p>}
          {cards.length > 0 ? (
            <ul className="lesson-library__cards" aria-label={collection === 'built-in' ? 'Готовые задачи' : 'Мои задачи на устройстве'}>
              {cards.map(({ id, title, detail, lesson }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={title}
                    aria-pressed={savedPreview?.id === id}
                    onClick={(event) => {
                      clearDirectLink();
                      clearFileRead();
                      lastCard.current = event.currentTarget;
                      setOpenError(undefined);
                      if (lesson) {
                        setPreviewError(undefined);
                        setPreview(previewBuiltin(lesson));
                      } else {
                        previewSaved(id);
                      }
                    }}
                  >
                    <span className="lesson-library__card-title">{title}</span>
                    <span className="lesson-library__card-detail">{detail}</span>
                    <span className="lesson-library__card-arrow" aria-hidden="true">→</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : collection === 'saved' && !listing.error && !listing.unreadable ? (
            <p className="lesson-library__empty">Именованные уроки, сохранённые на этом устройстве, появятся здесь.</p>
          ) : collection === 'built-in' && (
            <p className="lesson-library__empty" role="status">По выбранной теме и запросу задач нет.</p>
          )}
        </div>
        <section className="lesson-library__preview" aria-label="Предпросмотр урока">
          {preview ? (
            <>
              {!filePreview && <button className="lesson-library__back" type="button" onClick={() => {
                clearFileRead();
                setPreview(undefined);
                setOpenError(undefined);
                clearDirectLink();
              }}>
                <span aria-hidden="true">←</span> Назад к списку
              </button>}
              <p className="lesson-library__preview-topic">{environmentLabels[preview.doc.lesson.scene.environment]}{filePreview && ' · Из файла'}</p>
              <h3 ref={previewHeading} tabIndex={-1}>{preview.doc.lesson.title}</h3>
              <StatementPreview subject={preview.doc} className="lesson-library__statement" />
              {preview.doc.notes.length > 0 && (
                <p className="lesson-library__preview-notes">
                  {preview.doc.notes.length} {noteLabels[plural.select(preview.doc.notes.length)]}
                </p>
              )}
              {openError && <p className="lesson-library__notice" role="alert">{openError}</p>}
              {filePreview ? (
                <>
                  <p className="lesson-file-hint">
                    Записи тетради и пробные значения войдут в копию. Черновик останется открытым.
                  </p>
                  <div className="lesson-file-actions">
                    <button className="lesson-library__open" type="button" disabled={installingFile}
                      onClick={() => addFile(preview.doc)}>
                      {installingFile ? 'Добавляем…' : 'Добавить на устройство'}
                    </button>
                    <button className="wb-secondary" type="button" disabled={installingFile} onClick={() => {
                      clearFileRead();
                      setPreview(undefined);
                      setOpenError(undefined);
                    }}>Отмена</button>
                  </div>
                </>
              ) : (
                <>
                  {savedPreview?.installed && <p className="lesson-file-status" role="status">{savedPreview.installed}</p>}
                  <button className="lesson-library__open" type="button" onClick={() => openPreview(preview.doc)}>
                    Открыть урок <span aria-hidden="true">→</span>
                  </button>
                  {collection === 'saved' && savedPreview && <LessonFileDownload key={savedPreview.id} doc={preview.doc} />}
                </>
              )}
              {collection === 'built-in' && savedPreview && (
                <div className="lesson-library__link">
                  <p>По ссылке открывается готовый оригинал урока.</p>
                  <LinkField
                    key={savedPreview.id}
                    url={lessonLinkUrl('lesson', savedPreview.id, window.location.origin)}
                    label="Ссылка на готовый урок"
                  />
                </div>
              )}
            </>
          ) : (
            <p className="lesson-library__empty">Выберите урок, чтобы прочитать условие.</p>
          )}
        </section>
      </div>
      )}
      {showTeachers && (
        <div className="lesson-library__wide">
          {taskbook ? (
            <>
              {(!snapshot || !linked) && (
                <div hidden={Boolean(snapshot)}>
                  <BrowseTasks client={taskbook} initialQuery={teacherQuery} onQuery={setTeacherQuery} onInspect={target => {
                    const focused = window.document.activeElement;
                    teacherCard.current = focused instanceof HTMLElement ? focused : null;
                    setSnapshot(target);
                  }} />
                </div>
              )}
              {snapshot && <PreviewTask key={snapshot === 'invalid' ? snapshot : snapshot.token} client={taskbook}
                document={document} target={snapshot} onClose={dismissSnapshot}
                onBack={backToTeachers}
                onOpen={copy => onOpen(copy, 'saved')} />}
            </>
          ) : snapshot && !checking ? (
            <section aria-label="Предпросмотр задачи">
              <p role="alert">{snapshot === 'invalid' ? 'Эта ссылка больше недоступна.' : 'Эту ссылку сейчас не удаётся открыть. Для загрузки нужна подключённая версия платформы.'}</p>
              <button type="button" className="wb-secondary" onClick={dismissSnapshot}>Закрыть предпросмотр</button>
            </section>
          ) : <ConnectionNotice checking={checking}>Задачи учителей доступны при подключении к платформе.</ConnectionNotice>}
        </div>
      )}
      {showAccount && !connection && (
        <div className="lesson-library__wide">
          <ConnectionNotice checking={checking}>Хранилище аккаунта сейчас недоступно. Сохранённые на устройстве задачи можно открыть здесь же.</ConnectionNotice>
        </div>
      )}
      {open && section === 'publications' && (
        <div className="lesson-library__wide">
          {taskbook
            ? <OwnerTaskbook client={taskbook} document={document} onRequestSignIn={goToSignIn} />
            : <ConnectionNotice checking={checking}>Для создания ссылок и управления публикациями нужно подключение к платформе.</ConnectionNotice>}
        </div>
      )}
      </>}
      {connection && <CloudLibrary document={document} open={showAccount} {...connection} sessionControl={cloud}
        destination={goToPublicationsAfterSignIn.current ? 'publications' : (accountDestination ?? 'account')}
        providerOutcome={providerOutcome} onOpen={copy => onOpen(copy, 'saved')} onSignedIn={() => {
          if (goToPublicationsAfterSignIn.current) changeSection('publications');
        }}/>}
    </dialog>
  );
}

function ConnectionNotice({ checking, children }: { checking: boolean; children: string }) {
  return <p role="status" className="lesson-library__empty">{checking ? 'Проверяем подключение…' : children}</p>;
}
