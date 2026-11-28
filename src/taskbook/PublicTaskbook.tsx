import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { environmentLabels } from '../app/labels';
import StatementPreview from '../library/StatementPreview';
import { type LessonDocument, saveLesson } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { openTaskCopy } from '../sharing/snapshot';
import { type TaskbookClient, type TaskPage, type PublicTask, type TaskDetails, isUnavailableTaskLink, taskbookError } from './client';
import type { TaskLink } from './links';

interface BrowseProps {
  client: TaskbookClient;
  initialQuery: string;
  onQuery: (text: string) => void;
  onInspect: (target: TaskLink) => void;
}

export function BrowseTasks({ client, initialQuery, onQuery, onInspect }: BrowseProps) {
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState({ text: initialQuery });
  const [page, setPage] = useState<TaskPage<PublicTask>>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const generation = useRef(0);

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
      }}>
        <label className="taskbook-field">
          Поиск задач учителей
          <input type="search" maxLength={120} value={text} onChange={event => setText(event.target.value)}/>
        </label>
        <button className="wb-primary" type="submit">Найти</button>
      </form>
      <section className="taskbook-results" aria-label="Опубликованные задачи" aria-busy={busy}>
        {page && page.items.length > 0 && <ul className="taskbook-list">
          {page.items.map(item => <li key={item.token}>
            <button type="button" className="taskbook-card" aria-label={item.title}
              onClick={() => onInspect({ kind: 'task', token: item.token })}>
              <span className="taskbook-title">{item.title}</span>
              {item.byline && <span className="taskbook-meta">{item.byline}</span>}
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
  target: TaskLink | 'invalid';
  document: LessonDocument;
  onOpen: (copy: LessonDocument) => void;
  onClose: () => void;
  onBack?: () => void;
}

export function PreviewTask({ client, target, document, onOpen, onClose, onBack }: PreviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [record, setRecord] = useState<TaskDetails>();
  const [error, setError] = useState<{ message: string; unavailable?: boolean }>();
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(target !== 'invalid');

  useEffect(() => {
    if (target === 'invalid') return;
    let current = true;
    setRecord(undefined);
    setError(undefined);
    setLoading(true);
    void client.read(target).then(
      value => { if (current) setRecord(value); },
      failure => {
        if (current) setError({ message: taskbookError(failure), unavailable: isUnavailableTaskLink(failure) });
      },
    ).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [client, target, retry]);

  function openCopy() {
    if (!record) return;
    try {
      const copy = openTaskCopy(record.snapshot);
      saveLesson(document);
      onOpen(copy);
    } catch (failure) {
      setError({ message: storageErrorMessage(failure) });
    }
  }

  const snapshot = record?.snapshot;
  useLayoutEffect(() => {
    if (snapshot) heading.current?.focus();
  }, [snapshot]);

  const unavailable = target === 'invalid' || error?.unavailable;
  const message = target === 'invalid' ? 'Эта ссылка больше недоступна.' : error?.message;
  return <section className="taskbook-content" aria-label="Предпросмотр задачи" aria-busy={loading}>
      {loading && <p role="status">Загружаем задачу…</p>}
      {message && <p role="alert" className="taskbook-error">{message}</p>}
      {snapshot && <article className="taskbook-preview" aria-label="Условие задачи">
        <p className="taskbook-meta">{environmentLabels[snapshot.lesson.scene.environment]}{record?.byline && ' · ' + record.byline}</p>
        <h3 tabIndex={-1} ref={heading}>{snapshot.lesson.title}</h3>
        <StatementPreview subject={snapshot} className="taskbook-statement" />
        {snapshot.notes?.length ? <p className="taskbook-meta">В копии доступны авторские записи.</p> : null}
      </article>}
      <div className="taskbook-actions">
        {onBack && !unavailable && <button type="button" className="wb-secondary" onClick={onBack}>К списку задач</button>}
        {unavailable && <button type="button" className="wb-secondary" aria-label="Закрыть предпросмотр" onClick={onClose}>Закрыть</button>}
        {error && !unavailable && !snapshot && <button type="button" className="wb-secondary" onClick={() => setRetry(n => n + 1)}>Повторить загрузку</button>}
        {snapshot && <button type="button" className="wb-primary" onClick={openCopy}>Открыть копию</button>}
      </div>
  </section>;
}
