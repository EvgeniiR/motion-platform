import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lessonLinkUrl } from '../app/lessonLinks';
import type { Environment, Lesson } from '../domain/model';
import type { MathTopicId } from '../content/catalogTopics';
import { displayBuiltinTitle } from '../content/builtinLocale';
import { bankProblems, builtinDocument, difficultyLabel, taskbookMetadataFor } from '../content/taskbookMetadata';
import { describeDomainError, DomainError } from '../domain/validation';
import StatementPreview from './StatementPreview';
import { environmentLabels } from '../app/labels';
import { installLessonFile, listDraftBackups, listLessons, loadLesson,
  type AccountDeviceWorkspace, type LessonDocument } from './storage';
import type { Account } from '../cloud/client';
import { DraftBackups } from './DraftRecovery';
import LinkField from '../taskbook/LinkField';
import CloudLibrary, { type CloudConnection } from '../cloud/CloudLibrary';
import type { AccountDestination, ProviderReturn } from '../cloud/accountLink';
import { BrowseTasks, PreviewTask } from '../taskbook/PublicTaskbook';
import OwnerTaskbook from '../taskbook/OwnerTaskbook';
import type { TaskbookClient } from '../taskbook/client';
import type { TaskLink } from '../taskbook/links';
import { indexReadyTasks, matchReadyTasks, offeredMathTopics, type PracticeDifficulty } from './search';
import '../taskbook/taskbook.css';
import { storageErrorMessage } from './storageMessages';
import './library.css';
import { LessonFileDownload, LessonFilePicker } from './LessonFiles';
import { lessonFileErrorMessage, readLessonFile } from './lessonFile';
import CatalogToolbar from './CatalogToolbar';
import BankCatalog from './BankCatalog';

export type LibraryEntry = 'browse' | 'account' | 'publications';
type Section = 'taskbook' | 'mine' | 'publications';

interface LibraryProps {
  catalog: readonly Lesson[];
  document: LessonDocument;
  open: boolean;
  entry?: LibraryEntry;
  cloud: CloudConnection;
  taskbook?: TaskbookClient;
  onOpen: (doc: LessonDocument, workspace?: AccountDeviceWorkspace) => void;
  deviceWorkspace?: AccountDeviceWorkspace;
  onRequestSignOut: (user: Account) => void;
  onResumeDeviceDraft?: () => void;
  accountEntry?: AccountDestination;
  providerOutcome?: ProviderReturn;
  onSaveCurrent: () => void;
  onClose: () => void;
}

type LibraryPreview =
  | { id: string; doc: LessonDocument; installed?: string; comparedSourceId?: string; workspace?: AccountDeviceWorkspace }
  | { fromFile: true; doc: LessonDocument };

interface LibraryListing {
  lessons: (ReturnType<typeof listLessons>[number] & { workspace?: AccountDeviceWorkspace })[];
  draftBackups: ReturnType<typeof listDraftBackups>;
  unreadable: number;
  error?: string;
}

const russianPlural = new Intl.PluralRules('ru');
const difficultyOrder: readonly PracticeDifficulty[] = ['Базовый', 'Профильный', 'Сложный'];
const noteLabels: Record<Intl.LDMLPluralRule, string> = {
  zero: 'шагов решения',
  one: 'шаг решения',
  two: 'шага решения',
  few: 'шага решения',
  many: 'шагов решения',
  other: 'шагов решения',
};

function noteCount(count: number): string {
  return tr('{{0}} {{1}}', count === 1 ? '{{0}} solution step' : '{{0}} solution steps',
    count.toLocaleString(appLocale()), noteLabels[russianPlural.select(count)]);
}

const displayTitle = (lesson: Lesson) => displayBuiltinTitle(lesson.id, lesson.title);

function readListing(workspace?: AccountDeviceWorkspace): LibraryListing {
  let unreadable = 0;
  try {
    const reportUnreadable = (count: number) => { unreadable += count; };
    const lessons: LibraryListing['lessons'] = listLessons(reportUnreadable, undefined, displayTitle);
    const draftBackups = listDraftBackups();
    if (workspace) {
      lessons.push(...listLessons(reportUnreadable, workspace, displayTitle)
        .map(record => ({ ...record, workspace })));
      draftBackups.push(...listDraftBackups(workspace));
      lessons.sort((left, right) => right.updated.localeCompare(left.updated));
    }
    return { lessons, draftBackups, unreadable };
  } catch (error) {
    return { lessons: [], draftBackups: [], unreadable, error: storageErrorMessage(error) };
  }
}

export default function Library({ catalog, document, open, entry, cloud, taskbook, onOpen, deviceWorkspace, onRequestSignOut, onResumeDeviceDraft, accountEntry, providerOutcome, onSaveCurrent, onClose }: LibraryProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const fileButton = useRef<HTMLButtonElement>(null);
  const readySearch = useRef<HTMLInputElement>(null);
  const fileRequest = useRef(0);
  const detailPane = useRef<HTMLDivElement>(null);
  const listingPane = useRef<HTMLDivElement>(null);
  const lastCard = useRef<HTMLButtonElement>(null);
  const teacherCard = useRef<HTMLElement | null>(null);
  const goToPublicationsAfterSignIn = useRef(false);
  const [section, setSection] = useState<Section>('taskbook');
  const [source, setSource] = useState<'ready' | 'bank' | 'teachers'>('ready');
  const [personal, setPersonal] = useState<'device' | 'account'>('device');
  const [snapshot, setSnapshot] = useState<TaskLink>();
  const [query, setQuery] = useState('');
  const [teacherQuery, setTeacherQuery] = useState('');
  const [topic, setTopic] = useState<MathTopicId | ''>('');
  const [environment, setEnvironment] = useState<Environment | ''>('');
  const [difficulty, setDifficulty] = useState<PracticeDifficulty | ''>('');
  const [listing, setListing] = useState<LibraryListing>({ lessons: [], draftBackups: [], unreadable: 0 });
  const [preview, setPreview] = useState<LibraryPreview>();
  const [readingFile, setReadingFile] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const [installingFile, setInstallingFile] = useState(false);
  const [previewError, setPreviewError] = useState<string>();
  const [openError, setOpenError] = useState<string>();
  const { connection, checking } = cloud;
  const readyIndex = useMemo(() => indexReadyTasks(catalog, {
    documentFor: builtinDocument, metadataFor: taskbookMetadataFor,
  }), [catalog]);
  const ready = useMemo(() => matchReadyTasks(readyIndex, { query, topic, environment, difficulty }),
    [readyIndex, query, topic, environment, difficulty]);
  const difficulties = useMemo(() => difficultyOrder.filter(level =>
    readyIndex.some(({ metadata }) => metadata?.difficulty === level)), [readyIndex]);
  const mathTopics = useMemo(() => offeredMathTopics(readyIndex), [readyIndex]);
  const environments = useMemo(() => [...new Set(catalog.map(lesson => lesson.scene.environment))], [catalog]);
  const collection = section === 'mine' ? 'saved' : 'built-in';
  const showLocal = (section === 'taskbook' && source === 'ready') || (section === 'mine' && personal === 'device');
  const signInDestination = goToPublicationsAfterSignIn.current ? 'publications' : accountEntry ?? 'account';
  const showAccount = open && section === 'mine' && personal === 'account';
  const showTeachers = open && section === 'taskbook' && source === 'teachers';
  const showBank = section === 'taskbook' && source === 'bank';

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
    const accountEntry = entry === 'account';
    setSection(accountEntry ? 'mine' : entry === 'publications' ? 'publications' : 'taskbook');
    setPersonal(accountEntry ? 'account' : 'device');
    setSource('ready');
    setQuery('');
    setTeacherQuery('');
    setTopic('');
    setEnvironment('');
    setDifficulty('');
    goToPublicationsAfterSignIn.current = false;
  }, [open, entry]);

  useLayoutEffect(() => {
    if (!open) return;
    if (preview) {
      if (detailPane.current) detailPane.current.scrollTop = 0;
      if (lastCard.current?.offsetParent) lastCard.current.scrollIntoView({ block: 'nearest' });
      previewHeading.current?.focus({ preventScroll: true });
    } else if (lastCard.current) {
      lastCard.current.focus({ preventScroll: true });
      lastCard.current.scrollIntoView({ block: 'nearest' });
    }
  }, [open, preview]);

  useLayoutEffect(() => {
    if (!open || section !== 'mine' || personal !== 'device') return;
    if (preview && 'workspace' in preview && preview.workspace &&
      (preview.workspace.uid !== deviceWorkspace?.uid || preview.workspace.generation !== deviceWorkspace.generation)) {
      resetPreview();
    }
    setListing(readListing(deviceWorkspace));
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith('mathplatform.motion.')) {
        setListing(readListing(deviceWorkspace));
      }
    }
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [open, section, personal, deviceWorkspace]);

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

  function changeReadyFilter() {
    resetPreview();
    if (listingPane.current) listingPane.current.scrollTop = 0;
  }

  function resetReadyFilters() {
    changeReadyFilter();
    setQuery('');
    setTopic('');
    setEnvironment('');
    setDifficulty('');
  }

  function inspectReadyLesson(lesson: Lesson, comparedSourceId?: string) {
    setPreviewError(undefined);
    setPreview({ id: lesson.id, doc: builtinDocument(lesson), comparedSourceId });
  }

  function inspectBankLesson(lesson: Lesson, card: HTMLButtonElement, comparedSourceId?: string) {
    lastCard.current = card;
    setOpenError(undefined);
    inspectReadyLesson(lesson, comparedSourceId);
  }

  function changeSection(next: Section) {
    if (next === section) return;
    resetPreview();
    goToPublicationsAfterSignIn.current = false;
    setSection(next);
  }

  function changeSource(next: typeof source) {
    if (next === source) return;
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
    setSnapshot(undefined);
    requestAnimationFrame(() => teacherCard.current?.focus());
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
      setListing(readListing(deviceWorkspace));
      if (request !== fileRequest.current) return;
      const installed = added ? tr('Урок добавлен на это устройство.', 'Lesson added to this device.')
        : tr('Такая версия урока уже есть на этом устройстве.', 'This version of the lesson is already on this device.');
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
      const workspace = listing.lessons.find(record => record.id === id)?.workspace;
      const doc = loadLesson(id, workspace);
      if (doc) {
        setPreview({ id, doc, workspace });
      } else {
        setPreview(undefined);
        setPreviewError(tr('Этот урок больше недоступен на устройстве.', 'This lesson is no longer available on this device.'));
        setListing(readListing(deviceWorkspace));
      }
    } catch (error) {
      setPreview(undefined);
      setPreviewError(storageErrorMessage(error));
      setListing(readListing(deviceWorkspace));
    }
  }

  function openPreview(doc: LessonDocument, workspace?: AccountDeviceWorkspace) {
    setOpenError(undefined);
    try {
      onOpen(structuredClone(doc), workspace);
    } catch (error) {
      setOpenError(error instanceof DomainError ? describeDomainError(error) : storageErrorMessage(error));
    }
  }

  const filePreview = preview && 'fromFile' in preview ? preview : undefined;
  const indexedPreview = preview && 'id' in preview ? preview : undefined;

  const builtIn = collection === 'built-in';
  const previewMetadata = builtIn && indexedPreview ? taskbookMetadataFor(indexedPreview.id) : undefined;
  const comparedSource = indexedPreview?.comparedSourceId
    ? bankProblems.find(problem => problem.id === indexedPreview.comparedSourceId) : undefined;
  const previewSource = previewMetadata?.origin === 'source-model' ? tr('Модель с данными источника', 'Model with the source data')
    : previewMetadata ? tr('Практика к ЕГЭ', 'Exam practice') : builtIn ? tr('Готовая задача', 'Ready-to-use problem') : undefined;
  const selectedFilters = Boolean(query || topic || environment || difficulty);
  const dateFormat = new Intl.DateTimeFormat(appLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  const cards = builtIn
    ? ready.map(({ lesson, title, topics, metadata }) => ({
      id: lesson.id, title, lesson,
      detail: [
        environmentLabels[lesson.scene.environment],
        metadata?.difficulty && difficultyLabel(metadata.difficulty),
        metadata?.origin === 'source-model' && tr('Модель с данными источника', 'Model with the source data'),
      ].filter(Boolean).join(' · '),
      topic: metadata?.family ?? topics.find(item => item.id === topic)?.label ?? topics[0]?.label,
    }))
    : listing.lessons.map(({ id, title, updated, environment }) => ({
      id, title, detail: environmentLabels[environment] + ' · ' + dateFormat.format(new Date(updated)),
      lesson: undefined, topic: undefined,
    }));

  function closeLocalPreview() {
    clearFileRead();
    setPreview(undefined);
    setOpenError(undefined);
  }

  const localPreview = preview && (
    <section className="lesson-library__preview" aria-label={tr('Предпросмотр урока', 'Lesson preview')}>
      <header className="lesson-library__preview-header">
        <div className="lesson-library__preview-context">
          {!filePreview && (
            <button type="button" className="wb-text lesson-library__back" onClick={closeLocalPreview}>
              <span aria-hidden="true">←</span> {tr('К списку', 'Back to list')}
            </button>
          )}
          <p className="lesson-library__preview-topic">
            {previewSource && previewSource + ' · '}
            {environmentLabels[preview.doc.lesson.scene.environment]}{filePreview && tr(' · Из файла', ' · From a file')}
            {previewMetadata?.difficulty && ' · ' + difficultyLabel(previewMetadata.difficulty)}
          </p>
        </div>
        <h3 ref={previewHeading} tabIndex={-1}>{displayTitle(preview.doc.lesson)}</h3>
      </header>
      <div className="lesson-library__preview-reading" role="group" ref={detailPane} tabIndex={0} aria-label={tr('Условие и материалы урока', 'Problem and lesson materials')}>
        {indexedPreview?.installed && <p className="lesson-file-status" role="status">{indexedPreview.installed}</p>}
        <StatementPreview subject={preview.doc} className="lesson-library__statement" showAuthoredNotice={!previewMetadata} />
        {comparedSource && <p className="lesson-library__attribution">
          {tr('В похожей задаче свои числовые данные.', 'The related problem uses different numbers.')}{' '}
          <a href={comparedSource.url} target="_blank" rel="noreferrer">{tr('Условие из банка', 'Original problem')}</a>
        </p>}
        {previewMetadata && <p className="lesson-library__attribution">
          {previewMetadata.attribution} <span aria-hidden="true">·</span>{' '}
          <a href={previewMetadata.source.url} target="_blank" rel="noreferrer">{previewMetadata.source.label}</a>
        </p>}
        {preview.doc.notes.length > 0 && (
          <p className="lesson-library__preview-notes">
            {noteCount(preview.doc.notes.length)}
          </p>
        )}
        {filePreview && <p className="lesson-file-hint">
          {tr(
            'Записи тетради и пробные значения войдут в копию. Черновик останется открытым.',
            'The copy includes notebook entries and trial values. Your draft will stay open.',
          )}
        </p>}
        {collection === 'saved' && indexedPreview && <LessonFileDownload key={indexedPreview.id} doc={preview.doc} />}
      </div>
      <footer className="lesson-library__preview-footer">
        {openError && <p className="lesson-library__notice" role="alert">{openError}</p>}
        <div className="lesson-library__preview-actions">
          {filePreview ? (
            <>
              <button className="lesson-library__open" type="button" disabled={installingFile}
                onClick={() => addFile(preview.doc)}>
                {installingFile ? tr('Добавляем…', 'Adding…') : tr('Добавить на устройство', 'Add to this device')}
              </button>
              <button className="wb-secondary" type="button" disabled={installingFile} onClick={closeLocalPreview}>{tr('Отмена', 'Cancel')}</button>
            </>
          ) : (
            <>
              <button className="lesson-library__open" type="button" onClick={() => openPreview(preview.doc, indexedPreview?.workspace)}>
                {tr('Открыть урок', 'Open lesson')} <span aria-hidden="true">→</span>
              </button>
              {builtIn && indexedPreview && <LinkField compact
                key={indexedPreview.id}
                url={lessonLinkUrl('lesson', indexedPreview.id, window.location.origin)}
                label={tr('Ссылка на готовый урок', 'Link to this lesson')}
              />}
            </>
          )}
        </div>
      </footer>
    </section>
  );

  return (
    <dialog
      ref={dialog}
      className="lesson-library"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="lesson-library__header">
        <h2 id={titleId}>{tr('Библиотека', 'Library')}</h2>
        <div className="lesson-library__collections lesson-library__sections" role="group" aria-label={tr('Раздел библиотеки', 'Library section')}>
          <button type="button" aria-pressed={section === 'taskbook'} onClick={() => changeSection('taskbook')}>{tr('Задачник', 'Problem book')}</button>
          <button type="button" aria-pressed={section === 'mine'} onClick={() => changeSection('mine')}>{tr('Мои задачи', 'My lessons')}</button>
          <button type="button" aria-pressed={section === 'publications'} onClick={() => changeSection('publications')}>{tr('Мои публикации', 'My publications')}</button>
        </div>
        <button className="lesson-library__close" type="button" onClick={onClose} aria-label={tr('Закрыть библиотеку', 'Close library')}>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      {section === 'taskbook' && (
        <div className="lesson-library__collections lesson-library__sources" role="group" aria-label={tr('Источник задач', 'Problem source')}>
          <button type="button" aria-pressed={source === 'ready'} onClick={() => changeSource('ready')}>{tr('Готовые задачи', 'Ready-to-use problems')}</button>
          {bankProblems.length > 0 && (
            <button type="button" aria-pressed={source === 'bank'} onClick={() => changeSource('bank')}>{tr('Задания из банков', 'Exam-bank problems')}</button>
          )}
          <button type="button" aria-pressed={source === 'teachers'} onClick={() => changeSource('teachers')}>{tr('Задачи учителей', 'Teacher problems')}</button>
        </div>
      )}
      {section === 'mine' && (
        <div className="lesson-library__collections lesson-library__sources" role="group" aria-label={tr('Где сохранены задачи', 'Where lessons are saved')}>
          <button type="button" aria-pressed={personal === 'device'} onClick={() => changePersonal('device')}>{tr('На устройстве', 'On this device')}</button>
          <button type="button" aria-pressed={personal === 'account'} onClick={() => changePersonal('account')}>{tr('В аккаунте', 'In my account')}</button>
        </div>
      )}
      {open && bankProblems.length > 0 && (
        <BankCatalog problems={bankProblems} catalog={catalog} hidden={!showBank}
          preview={showBank ? localPreview : undefined} onFilter={resetPreview} onPreview={inspectBankLesson} />
      )}
      {open && showLocal && (
      <div className={builtIn ? 'lesson-library__body lesson-library__body--ready' : 'lesson-library__body'} data-preview={Boolean(preview)}>
        {builtIn && (
          <CatalogToolbar count={ready.length} extraControl={difficulties.length > 0}
            onReset={selectedFilters ? () => {
              readySearch.current?.focus();
              resetReadyFilters();
            } : undefined}>
            <label>{tr('Поиск', 'Search')}
              <input ref={readySearch} aria-label={tr('Поиск готовых задач', 'Search ready-to-use problems')}
                type="search" placeholder={tr('Название или условие', 'Title or problem statement')}
                value={query} onChange={event => {
                  changeReadyFilter();
                  setQuery(event.target.value);
                }} />
            </label>
            <label>{tr('Тема', 'Topic')}
              <select value={topic} onChange={event => {
                changeReadyFilter();
                setTopic(event.target.value as MathTopicId | '');
              }}>
                <option value="">{tr('Все темы', 'All topics')}</option>
                {mathTopics.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label>{tr('Среда', 'Setting')}
              <select value={environment} onChange={event => {
                changeReadyFilter();
                setEnvironment(event.target.value as Environment | '');
              }}>
                <option value="">{tr('Все среды', 'All settings')}</option>
                {environments.map(item => <option key={item} value={item}>{environmentLabels[item]}</option>)}
              </select>
            </label>
            {difficulties.length > 0 && <label>{tr('Уровень практики', 'Practice level')}
              <select value={difficulty} onChange={event => {
                changeReadyFilter();
                setDifficulty(event.target.value as PracticeDifficulty | '');
              }}>
                <option value="">{tr('Любой уровень', 'Any level')}</option>
                {difficulties.map(level => <option key={level} value={level}>{difficultyLabel(level)}</option>)}
              </select>
            </label>}
          </CatalogToolbar>
        )}
        <div className="lesson-library__listing" ref={listingPane}>
          {collection === 'saved' && (
            <>
              <LessonFilePicker button={fileButton} onFile={previewFile}
                status={readingFile ? tr('Читаем файл…', 'Reading the file…') : ''} error={fileError} />
              <DraftBackups backups={listing.draftBackups} />
              {listing.error && <p className="lesson-library__notice" role="alert">{listing.error}</p>}
              {listing.unreadable > 0 && (
                <p className="lesson-library__notice" role="status">
                  {tr(
                    'Некоторые уроки не открываются в этой версии. Их данные сохранены на устройстве.',
                    'Some lessons require a compatible version of the app. Their data is still saved on this device.',
                  )}
                </p>
              )}
            </>
          )}
          {previewError && <p className="lesson-library__notice" role="alert">{previewError}</p>}
          {cards.length > 0 ? (
            <ul className="lesson-library__cards" aria-label={builtIn ? tr('Готовые задачи', 'Ready-to-use problems') : tr('Мои задачи на устройстве', 'My lessons on this device')}>
              {cards.map(({ id, title, detail, lesson, topic }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={title}
                    aria-describedby={builtIn ? titleId + '-' + id : undefined}
                    aria-pressed={indexedPreview?.id === id}
                    onClick={(event) => {
                      clearFileRead();
                      lastCard.current = event.currentTarget;
                      setOpenError(undefined);
                      if (lesson) {
                        inspectReadyLesson(lesson);
                      } else {
                        previewSaved(id);
                      }
                    }}
                  >
                    <span className="lesson-library__card-title">{title}</span>
                    <span className="lesson-library__card-detail" id={builtIn ? titleId + '-' + id : undefined}>
                      {detail}{topic && <span>{topic}</span>}
                    </span>
                    <span className="lesson-library__card-action">
                      {builtIn && tr('Условие ', 'Problem ')}<span aria-hidden="true">→</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : collection === 'saved' && !listing.error && !listing.unreadable && (
            <div className="lesson-library__empty-device">
              <p className="lesson-library__empty">{tr('На этом устройстве пока нет сохранённых уроков.', 'There are no saved lessons on this device yet.')}</p>
              <button className="wb-primary" type="button" onClick={onSaveCurrent}>{tr('Сохранить текущий урок', 'Save current lesson')}</button>
            </div>
          )}
        </div>
        {localPreview}
      </div>
      )}
      {showTeachers && (
        <div className="lesson-library__body" data-preview={Boolean(snapshot)}>
          {taskbook ? (
            <>
              <div className="lesson-library__listing lesson-library__listing--teachers">
                <BrowseTasks client={taskbook} initialQuery={teacherQuery} selected={snapshot} onQuery={text => {
                  setTeacherQuery(text);
                  setSnapshot(undefined);
                  teacherCard.current = null;
                }} onInspect={(target, card) => {
                  teacherCard.current = card;
                  setSnapshot(target);
                }} />
              </div>
              {snapshot && <PreviewTask key={snapshot.token} client={taskbook}
                target={snapshot} onBack={backToTeachers} onOpen={onOpen}/>}
            </>
          ) : <div className="lesson-library__listing">
            <ConnectionNotice checking={checking}>
              {tr('Задачи учителей доступны при подключении к платформе.', 'Connect to Math Platform to browse teacher problems.')}
            </ConnectionNotice>
          </div>}
        </div>
      )}
      {connection && <CloudLibrary document={document} open={showAccount} {...connection}
        sessionControl={cloud} destination={signInDestination} providerOutcome={providerOutcome} onOpen={onOpen}
        onRequestSignOut={onRequestSignOut} onResumeDeviceDraft={onResumeDeviceDraft}
        onSignedIn={() => {
          if (signInDestination === 'publications') changeSection('publications');
        }}/>}
      {showAccount && !connection && (
        <div className="lesson-library__wide">
          <ConnectionNotice checking={checking}>
            {tr(
              'Хранилище аккаунта сейчас недоступно. Сохранённые на устройстве задачи можно открыть здесь же.',
              'Account storage is currently unavailable. You can still open lessons saved on this device.',
            )}
          </ConnectionNotice>
        </div>
      )}
      {open && section === 'publications' && (
        <div className="lesson-library__wide">
          {taskbook
            ? <OwnerTaskbook client={taskbook} document={document} onRequestSignIn={goToSignIn} />
            : <ConnectionNotice checking={checking}>
                {tr(
                  'Для создания ссылок и управления публикациями нужно подключение к платформе.',
                  'Connect to Math Platform to create links and manage publications.',
                )}
              </ConnectionNotice>}
        </div>
      )}
    </dialog>
  );
}

function ConnectionNotice({ checking, children }: { checking: boolean; children: string }) {
  return <p role="status" className="lesson-library__empty">{checking ? tr('Проверяем подключение…', 'Checking the connection…') : children}</p>;
}
