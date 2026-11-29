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

  return <section className="taskbook-content" aria-label="Задачи учителей">
      <form className="taskbook-search" onSubmit={event => {
        event.preventDefault();
        const term = text.trim();
        onQuery(term);
        setQuery({ text: term });
        if (results.current) results.current.scrollTop = 0;
      }}>
        <label className="taskbook-field">
          Поиск задач учителей
          <input type="search" maxLength={120} value={text} onChange={event => setText(event.target.value)}/>
        </label>
        <button className="wb-primary" type="submit">Найти</button>
      </form>
      <section ref={results} className="taskbook-results" aria-label="Опубликованные задачи" aria-busy={busy}>
        {page && page.items.length > 0 && <ul className="taskbook-list">
          {page.items.map(item => <li key={item.token}>
            <button type="button" className="taskbook-card" aria-label={item.title}
              aria-pressed={selected?.token === item.token}
              onClick={event => onInspect({ kind: 'task', token: item.token }, event.currentTarget)}>
              <span className="taskbook-title">{item.title}</span>
              <span className="taskbook-meta">{item.byline ?? 'Задача учителя'}</span>
            </button>
          </li>)}
        </ul>}
        {busy && <p role="status">Загружаем задачи…</p>}
        {error && <p role="alert" className="taskbook-error">{error}</p>}
        {page?.items.length === 0 && !busy && !error && <p>{query.text ? 'По этому запросу задач нет.' : 'Опубликованных задач пока нет.'}</p>}
        {!busy && page?.nextCursor && <button type="button" className="wb-secondary"
          onClick={() => void search(query.text, page.nextCursor!)}>Ещё задачи</button>}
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

  return <section className="lesson-library__preview" aria-label="Предпросмотр задачи" aria-busy={preview.kind === 'loading'}>
    <header className="lesson-library__preview-header">
      <div className="lesson-library__preview-context">
        <button ref={back} type="button" className="wb-text lesson-library__back" onClick={onBack}>
          <span aria-hidden="true">←</span> К списку задач
        </button>
        {snapshot && <p className="lesson-library__preview-topic">
          Задача учителя · {environmentLabels[snapshot.lesson.scene.environment]}{record?.byline && ' · ' + record.byline}
        </p>}
      </div>
      {snapshot && <h3 tabIndex={-1} ref={heading}>{snapshot.lesson.title}</h3>}
    </header>
    <div className="lesson-library__preview-reading" role="group" tabIndex={snapshot ? 0 : undefined} aria-label="Условие задачи">
      {preview.kind === 'loading' && <p role="status">Загружаем задачу…</p>}
      {preview.kind === 'error' && <p role="alert" className="taskbook-error">{preview.message}</p>}
      {snapshot && <>
        <StatementPreview subject={snapshot} className="lesson-library__statement" />
        {snapshot.notes?.length ? <p className="lesson-library__preview-notes">В копии доступны авторские записи.</p> : null}
      </>}
    </div>
    {(snapshot || (preview.kind === 'error' && preview.retryable)) && (
      <footer className="lesson-library__preview-footer">
        {openError && <p role="alert" className="taskbook-error">{openError}</p>}
        <div className="lesson-library__preview-actions">
          {preview.kind === 'error' && preview.retryable && <button type="button" className="wb-secondary" onClick={reload}>Повторить загрузку</button>}
          {snapshot && <button type="button" className="wb-primary" onClick={openCopy}>Открыть копию</button>}
        </div>
      </footer>
    )}
  </section>;
}
