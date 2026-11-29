import { tr } from '../i18n/messages';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { environmentLabels } from '../app/labels';
import StatementPreview from '../library/StatementPreview';
import type { LessonDocument } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { openTaskCopy } from '../sharing/snapshot';
import { type TaskbookClient, type TaskPage, type PublicTask, taskbookError } from './client';
import { useTaskPreview } from './useTaskPreview';
import type { TaskLink } from './links';

interface BrowseProps {
  client: TaskbookClient;
  initialQuery: string;
  onQuery: (text: string) => void;
  onInspect: (target: TaskLink, card: HTMLButtonElement) => void;
  selected?: TaskLink;
}

export function BrowseTasks({ client, initialQuery, onQuery, onInspect, selected }: BrowseProps) {
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState({ text: initialQuery });
  const [page, setPage] = useState<TaskPage<PublicTask>>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const results = useRef<HTMLElement>(null);

  async function search(text: string, after?: string) {
    const request = ++generation.current;
    setBusy(true);
    setError('');
    if (!after) setPage(undefined);
    try {
      const result = await client.listPublic(text, after);
      if (request !== generation.current) return;
      setPage(previous => ({
        items: after && previous ? [...new Map([...previous.items, ...result.items].map(item => [item.token, item])).values()] : result.items,
        nextCursor: result.nextCursor,
      }));
    } catch (failure) {
      if (request === generation.current) setError(taskbookError(failure));
    } finally {
      if (request === generation.current) setBusy(false);
    }
  }

  useEffect(() => {
    void search(query.text);
    return () => { generation.current += 1; };
  }, [client, query]);

  return <section className="taskbook-content" aria-label={tr('Задачи учителей', 'Problems from teachers')}>
      <form className="taskbook-search" onSubmit={event => {
        event.preventDefault();
        const term = text.trim();
        onQuery(term);
        setQuery({ text: term });
        if (results.current) results.current.scrollTop = 0;
      }}>
        <label className="taskbook-field">
          {tr('Поиск задач учителей', 'Search problems from teachers')}
          <input type="search" maxLength={120} value={text} onChange={event => setText(event.target.value)}/>
        </label>
        <button className="wb-primary" type="submit">{tr('Найти', 'Search')}</button>
      </form>
      <section ref={results} className="taskbook-results" aria-label={tr('Опубликованные задачи', 'Published problems')} aria-busy={busy}>
        {page && page.items.length > 0 && <ul className="taskbook-list">
          {page.items.map(item => <li key={item.token}>
            <button type="button" className="taskbook-card" aria-label={item.title}
              aria-pressed={selected?.token === item.token}
              onClick={event => onInspect({ kind: 'task', token: item.token }, event.currentTarget)}>
              <span className="taskbook-title">{item.title}</span>
              <span className="taskbook-meta">{item.byline ?? tr('Задача учителя', 'Teacher problem')}</span>
            </button>
          </li>)}
        </ul>}
        {busy && <p role="status">{tr('Загружаем задачи…', 'Loading problems…')}</p>}
        {error && <p role="alert" className="taskbook-error">{error}</p>}
        {page?.items.length === 0 && !busy && !error && <p>{query.text ? tr('По этому запросу задач нет.', 'No problems match this search.') : tr('Опубликованных задач пока нет.', 'There are no published problems yet.')}</p>}
        {!busy && page?.nextCursor && <button type="button" className="wb-secondary"
          onClick={() => void search(query.text, page.nextCursor!)}>{tr('Ещё задачи', 'More problems')}</button>}
      </section>
  </section>;
}

interface PreviewProps {
  client: TaskbookClient;
  target: TaskLink;
  onOpen: (copy: LessonDocument) => void;
  onBack: () => void;
}

export function PreviewTask({ client, target, onOpen, onBack }: PreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const { preview, reload } = useTaskPreview(client, target);
  const [openError, setOpenError] = useState('');
  const record = preview.kind === 'ready' ? preview.record : undefined;
  const snapshot = record?.snapshot;

  function openCopy() {
    if (!snapshot) return;
    try { onOpen(openTaskCopy(snapshot)); }
    catch (failure) { setOpenError(storageErrorMessage(failure)); }
  }

  useLayoutEffect(() => {
    if (snapshot) heading.current?.focus({ preventScroll: true });
  }, [snapshot]);

  useLayoutEffect(() => { back.current?.focus({ preventScroll: true }); }, []);

  return <section className="lesson-library__preview" aria-label={tr('Предпросмотр задачи', 'Problem preview')} aria-busy={preview.kind === 'loading'}>
    <header className="lesson-library__preview-header">
      <div className="lesson-library__preview-context">
        <button ref={back} type="button" className="wb-text lesson-library__back" onClick={onBack}>
          <span aria-hidden="true">←</span> {tr('К списку задач', 'Back to problems')}
        </button>
        {snapshot && <p className="lesson-library__preview-topic">
          {tr('Задача учителя', 'Teacher problem')} · {environmentLabels[snapshot.lesson.scene.environment]}{record?.byline && ' · ' + record.byline}
        </p>}
      </div>
      {snapshot && <h3 tabIndex={-1} ref={heading}>{snapshot.lesson.title}</h3>}
    </header>
    <div className="lesson-library__preview-reading" role="group" tabIndex={snapshot ? 0 : undefined} aria-label={tr('Условие задачи', 'Problem statement')}>
      {preview.kind === 'loading' && <p role="status">{tr('Загружаем задачу…', 'Loading problem…')}</p>}
      {preview.kind === 'error' && <p role="alert" className="taskbook-error">{preview.message}</p>}
      {snapshot && <>
        <StatementPreview subject={snapshot} className="lesson-library__statement" />
        {snapshot.notes?.length ? <p className="lesson-library__preview-notes">{tr('В копию входят записи из тетради автора.', 'The copy includes the author’s notebook entries.')}</p> : null}
      </>}
    </div>
    {(snapshot || (preview.kind === 'error' && preview.retryable)) && (
      <footer className="lesson-library__preview-footer">
        {openError && <p role="alert" className="taskbook-error">{openError}</p>}
        <div className="lesson-library__preview-actions">
          {preview.kind === 'error' && preview.retryable && <button type="button" className="wb-secondary" onClick={reload}>{tr('Повторить загрузку', 'Try loading again')}</button>}
          {snapshot && <button type="button" className="wb-primary" onClick={openCopy}>{tr('Открыть копию', 'Open a copy')}</button>}
        </div>
      </footer>
    )}
  </section>;
}
