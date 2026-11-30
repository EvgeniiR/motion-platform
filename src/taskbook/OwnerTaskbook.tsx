import { tr } from '../i18n/messages';
import { reportTelemetry } from '../app/telemetry';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CloudError, isAccountChange, type Account } from '../cloud/client';
import type { LessonDocument } from '../library/storage';
import { documentForIndependentCopy } from '../content/builtinLocale';
import PublishPreview from '../sharing/PublishPreview';
import type { TaskSnapshot } from '../sharing/snapshot';
import LinkField from './LinkField';
import { taskUrl } from './links';
import { taskbookError, type OwnedTask, type TaskbookClient, type TaskPage } from './client';

type Change = { task: OwnedTask; action: 'revoke' | 'withdraw' };
type Review = { mode: 'share' | 'publish'; document: LessonDocument };

interface OwnerProps {
  client: TaskbookClient;
  document: LessonDocument;
  onRequestSignIn: () => void;
}

function recordStatus(task: OwnedTask): string {
  if (task.state === 'revoked') return tr('Ссылка отозвана', 'Link revoked');
  if (task.state === 'withdrawn') return tr('Убрана из задачника · доступна по ссылке', 'Removed from the problem book · available by link');
  return task.kind === 'task' ? tr('В задачнике', 'Published in the problem book') : tr('Копия по ссылке', 'Copy available by link');
}

export default function OwnerTaskbook({ client, document, onRequestSignIn }: OwnerProps) {
  const withdrawalHint = useId();
  const [account, setAccount] = useState<Account | null>();
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState<TaskPage<OwnedTask>>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Review>();
  const [title, setTitle] = useState('');
  const [byline, setByline] = useState('');
  const [linkToken, setLinkToken] = useState<string>();
  const [confirmation, setConfirmation] = useState<Change>();
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const running = useRef(false);
  const previousUid = useRef<string | undefined>(undefined);
  const attempt = useRef<{ key: string; id: string } | undefined>(undefined);

  async function verify() {
    const request = ++generation.current;
    setChecking(true);
    setError('');
    setStatus('');
    try {
      const user = await client.account();
      if (request !== generation.current) return;
      if (user?.uid !== previousUid.current) {
        previousUid.current = user?.uid;
        attempt.current = undefined;
        setReview(undefined);
        setLinkToken(undefined);
        setConfirmation(undefined);
      }
      setAccount(user);
      const next = user ? await client.listOwned(user) : undefined;
      if (request === generation.current) setPage(next);
    } catch (failure) {
      if (request !== generation.current) return;
      setAccount(undefined);
      setPage(undefined);
      setError(taskbookError(failure));
    } finally {
      if (request === generation.current) setChecking(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void verify();
    function checkOnReturn() {
      if (window.document.visibilityState === 'visible') void verify();
      else {
        generation.current += 1;
        setChecking(true);
      }
    }
    window.document.addEventListener('visibilitychange', checkOnReturn);
    window.addEventListener('focus', checkOnReturn);
    return () => {
      mounted.current = false;
      generation.current += 1;
      window.document.removeEventListener('visibilitychange', checkOnReturn);
      window.removeEventListener('focus', checkOnReturn);
    };
  }, [client]);

  useLayoutEffect(() => {
    if (!review && !checking) reviewTrigger.current?.focus();
  }, [review, checking]);

  function startReview(mode: Review['mode'], trigger: HTMLButtonElement) {
    if (running.current) return;
    reviewTrigger.current = trigger;
    setLinkToken(undefined);
    setStatus('');
    const copy = structuredClone(documentForIndependentCopy(document));
    setTitle(copy.lesson.title);
    setByline('');
    setReview({ mode, document: copy });
  }

  async function submit(snapshot: TaskSnapshot) {
    if (!account || !review || checking || running.current) {
      throw new Error(tr('Проверьте, что вы вошли в нужный аккаунт.', 'Check that you’re signed in to the right account.'));
    }
    const name = title.trim();
    if (!name || [...name].length > 160) throw new Error(tr('Введите название задачи длиной от 1 до 160 знаков.', 'Enter a problem title between 1 and 160 characters.'));
    const publicByline = review.mode === 'publish' ? byline.trim() || undefined : undefined;
    if (publicByline && [...publicByline].length > 100) throw new Error(tr('Имя автора должно содержать не более 100 знаков.', 'The author’s name can contain at most 100 characters.'));
    const key = JSON.stringify([account.uid, review.mode, publicByline, snapshot]);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const request = generation.current;
    running.current = true;
    setBusy(true);
    try {
      const record = await client.create(account, review.mode, attempt.current.id, snapshot, publicByline);
      if (request !== generation.current) throw new Error(tr('Не удалось подтвердить вход. Попробуйте ещё раз.', 'Couldn’t confirm sign-in. Try again.'));
      attempt.current = undefined;
      if (review.mode === 'share' && record.state === 'active') reportTelemetry('share-created');
      setReview(undefined);
      setLinkToken(record.state !== 'revoked' ? record.token : undefined);
      if (record.state === 'revoked') setStatus(tr('Ссылка на копию отозвана.', 'The link to the copy was revoked.'));
      else if (record.state === 'withdrawn') setStatus(tr('Задача убрана из задачника. Ссылка по-прежнему работает.', 'The problem was removed from the problem book. Its link still works.'));
      else setStatus(review.mode === 'publish' ? tr('Задача опубликована.', 'Problem published.') : tr('Ссылка на копию создана.', 'Link to the copy created.'));
      setPage(previous => ({ items: [record, ...(previous?.items ?? []).filter(item => item.token !== record.token)], nextCursor: previous?.nextCursor ?? null }));
    } catch (failure) {
      if (isAccountChange(failure)) void verify();
      if (failure instanceof CloudError && failure.code === 'request-id-conflict') attempt.current = undefined;
      const message = taskbookError(failure);
      throw new Error(message, { cause: failure });
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function update(action?: Change) {
    if (!account || running.current || checking) return;
    const after = action ? undefined : page?.nextCursor ?? undefined;
    if (!action && !after) return;
    const request = generation.current;
    running.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (action) await client.change(account, action.action, action.task);
      const next = await client.listOwned(account, after);
      if (request !== generation.current) return;
      setPage(previous => after && previous
        ? { items: [...new Map([...previous.items, ...next.items].map(item => [item.token, item])).values()], nextCursor: next.nextCursor }
        : next);
      if (action) {
        setConfirmation(undefined);
        if (action.action === 'revoke' && linkToken === action.task.token) setLinkToken(undefined);
        setStatus(action.action === 'revoke' ? tr('Ссылка отозвана.', 'Link revoked.') : tr('Задача убрана из задачника. Ссылка продолжит работать.', 'The problem was removed from the problem book. Its link will still work.'));
      }
    } catch (failure) {
      if (isAccountChange(failure)) void verify();
      else if (request === generation.current) setError(taskbookError(failure));
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const reviewDocument = useMemo(() => review && {
    ...review.document,
    lesson: { ...review.document.lesson, title: title.trim() || review.document.lesson.title },
  }, [review, title]);

  return <>
    <section className="taskbook-content" aria-label={tr('Мои публикации', 'My publications')} hidden={Boolean(review && account && !checking)}
      aria-busy={checking || busy}>
        {checking && <p role="status">{tr('Проверяем сеанс аккаунта…', 'Checking your account session…')}</p>}
        {!checking && error && <p role="alert" className="taskbook-error">{error}</p>}
        {!checking && account === undefined && <button type="button" className="wb-secondary" onClick={() => void verify()}>{tr('Проверить ещё раз', 'Check again')}</button>}
        {!checking && account === null && <>
          <p>{tr('Войдите в Math Platform, чтобы создавать ссылки и публиковать задачи.', 'Sign in to Math Platform to create links and publish problems.')}</p>
          <div className="taskbook-actions">
            <button type="button" className="wb-primary" onClick={onRequestSignIn}>{tr('Перейти ко входу', 'Go to sign-in')}</button>
          </div>
        </>}
        {!checking && account && <>
          <div className="taskbook-actions">
            <button type="button" className="wb-secondary" disabled={busy} onClick={event => startReview('share', event.currentTarget)}>{tr('Создать ссылку на копию', 'Create a link to a copy')}</button>
            <button type="button" className="wb-primary" disabled={busy} onClick={event => startReview('publish', event.currentTarget)}>{tr('Опубликовать задачу', 'Publish a problem')}</button>
          </div>
          {status && <p role="status">{status}</p>}
          <section className="taskbook-owner-section" aria-label={tr('Ваши ссылки и публикации', 'Your links and publications')}>
            {page?.items.length === 0 && <p>{tr('У вас пока нет ссылок и публикаций.', 'You haven’t created any links or publications yet.')}</p>}
            {page && page.items.length > 0 && <ul className="taskbook-list">
              {page.items.map((task, index) => <li className="taskbook-record" key={task.token}>
                <strong>{task.title}</strong>
                <span className="taskbook-meta">{recordStatus(task)}{task.byline && ' · ' + task.byline}</span>
                <div className="taskbook-actions">
                  {task.state !== 'revoked' && <button type="button" className="wb-secondary" disabled={busy}
                    aria-expanded={linkToken === task.token}
                    onClick={() => setLinkToken(linkToken === task.token ? undefined : task.token)}>
                    {linkToken === task.token ? tr('Скрыть ссылку', 'Hide link') : tr('Показать ссылку', 'Show link')}
                  </button>}
                  {task.state === 'active' && task.kind === 'copy' && <button type="button" className="wb-secondary" disabled={busy}
                    onClick={() => setConfirmation({ action: 'revoke', task })}>{tr('Отозвать ссылку', 'Revoke link')}</button>}
                  {task.state === 'active' && task.kind === 'task' && <button type="button" className="wb-secondary" disabled={busy}
                    aria-describedby={withdrawalHint + '-' + index}
                    onClick={() => setConfirmation({ action: 'withdraw', task })}>{tr('Убрать из задачника', 'Remove from the problem book')}</button>}
                </div>
                {task.state === 'active' && task.kind === 'task' && <p id={withdrawalHint + '-' + index} className="taskbook-meta">
                  {tr('Если убрать задачу из задачника, её прямая ссылка продолжит работать.', 'The direct link will still work if you remove the problem from the problem book.')}
                </p>}
                {linkToken === task.token && task.state !== 'revoked' && <LinkField url={taskUrl(task, window.location.origin)}/>}
                {task.state === 'active' && confirmation?.task.token === task.token && <section className="taskbook-preview" aria-label={tr('Подтверждение', 'Confirmation')}>
                  <p>{confirmation.action === 'revoke' ? tr('Ссылка перестанет работать. Копии, которые уже сохранили получатели, останутся у них.', 'The link will stop working. Recipients will keep any copies they’ve already saved.') : tr('Задача исчезнет из списка и поиска по задачнику. Прямая ссылка продолжит работать.', 'The problem will disappear from the list and search results. The direct link will still work.')}</p>
                  <div className="taskbook-actions">
                    <button type="button" className="wb-secondary" disabled={busy} onClick={() => setConfirmation(undefined)}>{tr('Отмена', 'Cancel')}</button>
                    <button type="button" className="wb-primary" disabled={busy} onClick={() => void update(confirmation)}>
                      {confirmation.action === 'revoke' ? tr('Да, отозвать ссылку', 'Yes, revoke link') : tr('Да, убрать из задачника', 'Yes, remove from the problem book')}
                    </button>
                  </div>
                </section>}
              </li>)}
            </ul>}
            {page?.nextCursor && <button type="button" className="wb-secondary" disabled={busy} onClick={() => void update()}>{tr('Показать ещё', 'Show more')}</button>}
          </section>
        </>}
    </section>
    {review && reviewDocument && account && <div hidden={checking}><PublishPreview document={reviewDocument} mode={review.mode}
      onClose={() => setReview(undefined)} onSubmit={submit}>
      <label className="taskbook-field">
        {tr('Название задачи', 'Problem title')}
        <input required maxLength={320} value={title} onChange={event => setTitle(event.target.value)}/>
      </label>
      {review.mode === 'publish' && <label className="taskbook-field">
        {tr('Имя автора (необязательно)', 'Author’s name (optional)')}
        <input maxLength={200} value={byline} onChange={event => setByline(event.target.value)}/>
      </label>}
    </PublishPreview></div>}
  </>;
}
