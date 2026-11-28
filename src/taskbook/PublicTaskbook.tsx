import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../app/ui';
import { environmentLabels } from '../app/labels';
import { generateStatement } from '../content/catalog';
import { type LessonDocument, saveLesson } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { openTaskCopy } from '../sharing/snapshot';
import { type TaskbookClient, type TaskPage, type PublicTask, type TaskDetails, isUnavailableTaskLink, taskbookError } from './client';
import type { TaskLink } from './links';

interface BrowseProps {
  client: TaskbookClient;
  onClose: () => void;
  onInspect: (target: TaskLink) => void;
  onManage: () => void;
}

export function BrowseTasks({ client, onClose, onInspect, onManage }: BrowseProps) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState({ text: '' });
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

  return <Dialog title="Задачник движения и работы" onClose={onClose} wide>
    <div className="taskbook-content">
      <form className="taskbook-search" onSubmit={event => { event.preventDefault(); setQuery({ text: text.trim() }); }}>
        <label className="taskbook-field">
          Поиск задач
          <input type="search" maxLength={120} value={text} onChange={event => setText(event.target.value)}/>
        </label>
        <button className="wb-primary" type="submit">Найти</button>
      </form>
      <div className="taskbook-actions">
        <button type="button" className="wb-secondary" onClick={onManage}>Мои ссылки и публикации</button>
      </div>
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
    </div>
  </Dialog>;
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
  const unavailable = target === 'invalid' || error?.unavailable;
  const message = target === 'invalid' ? 'Эта ссылка больше недоступна.' : error?.message;
  return <Dialog title="Предпросмотр задачи" onClose={onClose} wide>
    <div className="taskbook-content" aria-busy={loading}>
      {loading && <p role="status">Загружаем задачу…</p>}
      {message && <p role="alert" className="taskbook-error">{message}</p>}
      {snapshot && <article className="taskbook-preview" aria-label="Условие задачи">
        <p className="taskbook-meta">{environmentLabels[snapshot.lesson.scene.environment]}{record?.byline && ' · ' + record.byline}</p>
        <h3>{snapshot.lesson.title}</h3>
        <p className="taskbook-statement">{snapshot.statementOverride ?? generateStatement(snapshot.lesson)}</p>
        {snapshot.notes?.length ? <p className="taskbook-meta">В копии доступны авторские записи.</p> : null}
      </article>}
      <div className="taskbook-actions">
        {onBack && !unavailable && <button type="button" className="wb-secondary" onClick={onBack}>К списку задач</button>}
        {unavailable && <button type="button" className="wb-secondary" aria-label="Закрыть предпросмотр" onClick={onClose}>Закрыть</button>}
        {error && !unavailable && !snapshot && <button type="button" className="wb-secondary" onClick={() => setRetry(n => n + 1)}>Повторить загрузку</button>}
        {snapshot && <button type="button" className="wb-primary" onClick={openCopy}>Открыть копию</button>}
      </div>
    </div>
  </Dialog>;
}
