import { readLessonLink } from '../app/lessonLinks';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { generateStatement } from '../content/catalog';
import { saveLesson, type LessonDocument } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import Taskbook from '../taskbook/Taskbook';
import { CloudError, createCloudClient, isAccountChange,
  type Account, type CloudCapabilities, type CloudMutation, type LessonPage, type RemoteLesson } from './client';
import './cloudLibrary.css';

const cloudEnabled = import.meta.env.VITE_MOTION_CLOUD === 'true';
const providerNames = { google: 'Google', yandex: 'Яндекс ID' } as const;
const providers = (Object.keys(providerNames) as (keyof typeof providerNames)[]).filter(provider =>
  import.meta.env.VITE_MOTION_AUTH_PROVIDERS?.split(',').map((name: string) => name.trim()).includes(provider));
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

type Client = ReturnType<typeof createCloudClient>;
type LessonTarget = { kind: 'draft' } | { kind: 'lesson'; id: string };
type Selected = LessonTarget & { record: RemoteLesson };
type Collection = LessonPage & { draft: RemoteLesson | null };
type Pending = { mutation: CloudMutation; conflict: boolean };

interface CloudLibraryProps {
  document: LessonDocument;
  onOpen: (document: LessonDocument) => void;
}

function cloudErrorMessage(error: unknown): string {
  if (error instanceof CloudError) {
    if (error.code === 'invalid-document') return 'Этот урок нельзя открыть в данной версии приложения.';
    if (error.code === 'login-unverified') return 'Сеанс входа не подтверждён. Попробуйте войти ещё раз.';
    if (error.code === 'bad-email' || error.code === 'bad-credentials') return 'Проверьте почту и пароль.';
    if (error.code === 'conflict') return 'Версия в аккаунте изменилась. Обновите список, чтобы увидеть её.';
    if (error.code === 'not-found') return 'Этот урок больше недоступен в аккаунте.';
    if (error.status === 413) return 'Этот урок слишком большой для сохранения в аккаунте.';
    if (error.status === 429) return 'Слишком много запросов. Попробуйте чуть позже.';
    if (error.code === 'offline' || (error.status !== undefined && error.status >= 500)) {
      return 'Связь с аккаунтом прервалась. Попробуйте ещё раз.';
    }
  }
  return 'Не удалось завершить действие в аккаунте. Проверьте подключение и попробуйте ещё раз.';
}

function preserveOnDevice(document: LessonDocument): void {
  try {
    saveLesson(document);
  } catch (error) {
    throw new Error(storageErrorMessage(error), { cause: error });
  }
}

export default function CloudLibrary(props: CloudLibraryProps) {
  const [connection, setConnection] = useState<{ client: Client; capabilities: CloudCapabilities }>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!cloudEnabled) return;
    const candidate = createCloudClient();
    let stopped = false;
    const discover = () => {
      void candidate.discover().then(capabilities => {
        if (capabilities && !stopped) setConnection({ client: candidate, capabilities });
      });
    };
    discover();
    window.addEventListener('online', discover);
    return () => {
      stopped = true;
      window.removeEventListener('online', discover);
    };
  }, []);

  useEffect(() => {
    const closeOnLessonLink = () => {
      if (readLessonLink(new URL(window.location.href))) setOpen(false);
    };
    window.addEventListener('popstate', closeOnLessonLink);
    return () => window.removeEventListener('popstate', closeOnLessonLink);
  }, []);

  if (!connection) return null;
  return (
    <>
      {connection.capabilities.taskbook && <Taskbook transport={connection.client} {...props}
        onRequestSignIn={() => setOpen(true)}/>}
      <button type="button" className="wb-library-link motion-account-button"
        aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Аккаунт
      </button>
      {createPortal(
        <CloudDialog {...props} {...connection} open={open} onClose={() => setOpen(false)} />,
        window.document.body,
      )}
    </>
  );
}

function CloudDialog({ document, onOpen, open, client, capabilities, onClose }:
  CloudLibraryProps & { open: boolean; client: Client; capabilities: CloudCapabilities; onClose: () => void }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef(false);
  const verifiedAccount = useRef<Account | null | undefined>(undefined);
  const verification = useRef<'check' | 'refresh' | undefined>(undefined);
  const viewGeneration = useRef(0);
  const [checking, setChecking] = useState(false);
  const [paused, setPaused] = useState(false);
  const currentDocument = useRef(document);
  const [account, setAccount] = useState<Account | null>();
  const [collection, setCollection] = useState<Collection>();
  const [selected, select] = useState<Selected>();
  const [pendingByAccount, setPendingByAccount] = useState(() => new Map<string, Pending>());
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    currentDocument.current = document;
  }, [document]);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      if (!paused) queueVerification('refresh');
      if (!element.open) element.showModal();
    } else {
      element.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || paused) return;
    function verifyOnReturn() {
      if (window.document.visibilityState === 'visible') queueVerification('check');
    }
    window.addEventListener('focus', verifyOnReturn);
    window.document.addEventListener('visibilitychange', verifyOnReturn);
    return () => {
      window.removeEventListener('focus', verifyOnReturn);
      window.document.removeEventListener('visibilitychange', verifyOnReturn);
    };
  }, [open, paused]);

  function updateAccount(user?: Account | null) {
    verifiedAccount.current = user;
    setAccount(user);
  }

  function forgetView() {
    updateAccount();
    setCollection(undefined);
    select(undefined);
    setConfirmDelete(false);
    setNewTitle('');
  }

  // Keep previous-account data hidden while a request finishes and the queued check runs.
  function queueVerification(kind: 'check' | 'refresh') {
    viewGeneration.current += 1;
    if (verification.current !== 'refresh') verification.current = kind;
    setChecking(true);
    void run();
  }

  async function verifyQueuedSession() {
    while (verification.current) {
      const kind = verification.current;
      verification.current = undefined;
      const previous = verifiedAccount.current;
      try {
        const user = await client.account();
        const changed = previous !== undefined && user?.uid !== previous?.uid;
        if (kind === 'refresh' || previous === undefined || changed) await showAccount(user);
        if (changed) {
          setMessage('');
          setError('Сеанс аккаунта изменился. Проверьте, в какой аккаунт вы вошли.');
        }
      } catch (failure) {
        forgetView();
        setError(cloudErrorMessage(failure));
      }
    }
    setChecking(false);
  }

  async function loadCollection(user: Account) {
    const [draft, page] = await Promise.all([client.getDraft(user), client.listLessons(user)]);
    setCollection({ draft, ...page });
  }

  async function showAccount(user: Account | null) {
    forgetView();
    updateAccount(user);
    if (user) await loadCollection(user);
  }

  async function refresh() {
    forgetView();
    await showAccount(await client.account());
  }

  function close() {
    viewGeneration.current += 1;
    forgetView();
    onClose();
  }

  function pause() {
    viewGeneration.current += 1;
    forgetView();
    setError('');
    setMessage('');
    setPaused(true);
  }

  async function run(task?: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await task?.();
    } catch (failure) {
      if (isAccountChange(failure)) {
        forgetView();
        try {
          await refresh();
        } catch {
          forgetView();
        }
        setError('Сеанс аккаунта изменился. Проверьте, в какой аккаунт вы вошли.');
      } else {
        setError(cloudErrorMessage(failure));
      }
    } finally {
      await verifyQueuedSession();
      active.current = false;
      setBusy(false);
      if (verification.current) void run();
    }
  }

  function remember(user: Account, value?: Pending) {
    setPendingByAccount(previous => {
      const next = new Map(previous);
      if (value) next.set(user.uid, value);
      else next.delete(user.uid);
      return next;
    });
  }

  async function save(user: Account, mutation: CloudMutation) {
    remember(user, { mutation, conflict: false });
    try {
      await client.mutate(user, mutation);
    } catch (failure) {
      if (failure instanceof CloudError && failure.code === 'conflict') {
        remember(user, { mutation, conflict: true });
        select(undefined);
        setConfirmDelete(false);
      }
      throw failure;
    }
    remember(user);
    select(undefined);
    setConfirmDelete(false);
    setMessage(mutation.kind === 'delete' ? 'Урок удалён из аккаунта.' : 'Версия сохранена в аккаунте.');
    await loadCollection(user);
  }

  function preview(user: Account, target: LessonTarget) {
    void run(async () => {
      await client.verifyAccount(user);
      const record = target.kind === 'draft' ? await client.getDraft(user) : await client.getLesson(user, target.id);
      setConfirmDelete(false);
      select(record ? { ...target, record } : undefined);
      if (!record) {
        await loadCollection(user);
        throw new CloudError('not-found');
      }
    });
  }

  function openOnDevice(user: Account, item: Selected) {
    const generation = viewGeneration.current;
    void run(async () => {
      await client.verifyAccount(user);
      if (generation !== viewGeneration.current || !dialog.current?.open) return;
      try {
        if (JSON.stringify(currentDocument.current) !== JSON.stringify(item.record.document)) {
          preserveOnDevice(currentDocument.current);
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : storageErrorMessage(failure));
        return;
      }
      onOpen(item.record.document);
      close();
    });
  }

  function loadMore(user: Account, cursor: string) {
    void run(async () => {
      const page = await client.listLessons(user, cursor);
      setCollection(previous => previous && {
        draft: previous.draft,
        nextCursor: page.nextCursor,
        lessons: [...new Map([...previous.lessons, ...page.lessons].map(item => [item.id, item])).values()],
      });
    });
  }

  const pending = account ? pendingByAccount.get(account.uid) : undefined;
  const pendingDocument = pending?.mutation.kind !== 'delete' ? pending?.mutation.document : undefined;
  const draft = collection?.draft;
  const nextCursor = collection?.nextCursor;
  const lessonDate = (record: RemoteLesson) => dateFormat.format(new Date(record.updatedAt));

  return (
    <dialog ref={dialog} className="motion-cloud" aria-labelledby={title}
      onCancel={event => { event.preventDefault(); close(); }}>
      <header className="motion-cloud__heading">
        <h2 id={title}>Уроки в аккаунте</h2>
        <button type="button" className="motion-cloud__close" aria-label="Закрыть аккаунт" onClick={close}>×</button>
      </header>
      <div className="motion-cloud__body" aria-busy={busy}>
        {error && <p role="alert" className="motion-cloud__error">{error}</p>}
        {message && <p role="status">{message}</p>}
        {paused && <section aria-label="Доступ к аккаунту приостановлен">
          <p>Доступ к урокам в этой вкладке приостановлен. Сеанс Math Platform остаётся открытым.</p>
          <button type="button" onClick={() => {
            setPaused(false);
            queueVerification('refresh');
          }}>Возобновить доступ к аккаунту</button>
        </section>}
        {!paused && (checking || account === undefined) && (
          <p>{busy ? 'Проверяем сеанс…' : 'Сеанс аккаунта недоступен.'}</p>
        )}
        {!paused && account === undefined && !busy && (
          <button type="button" onClick={() => void run(refresh)}>Проверить ещё раз</button>
        )}
        {account === null && <SignIn busy={busy} onSignIn={(email, password) => void run(async () => {
          const user = await client.signIn(email, password).catch(failure => {
            if (failure instanceof CloudError && failure.status === 401) throw new CloudError('bad-credentials');
            throw failure;
          });
          await showAccount(user);
        })} />}
        {account && !checking && (
          <>
            <div className="motion-cloud__account">
              <p><strong>{account.email}</strong></p>
              <div className="motion-cloud__actions">
                <button type="button" disabled={busy} onClick={() => void run(refresh)}>Обновить</button>
                {capabilities.scopedLogout ? (
                  <button type="button" disabled={busy} onClick={() => void run(async () => {
                    forgetView();
                    try {
                      await client.signOut(account);
                    } finally {
                      await refresh();
                    }
                  })}>Выйти из аккаунта</button>
                ) : (
                  <button type="button" disabled={busy} onClick={pause}>Приостановить доступ в этой вкладке</button>
                )}
              </div>
            </div>
            <p>Уроки и черновик в аккаунте доступны вам на других устройствах.</p>
            {pending && (
              <section className="motion-cloud__pending" aria-label="Незавершённое действие">
                <p>{pending.conflict
                  ? 'В аккаунте есть более новая версия.'
                  : 'У предыдущего действия нет подтверждения.'}</p>
                <div className="motion-cloud__actions">
                  {!pending.conflict && <button type="button" disabled={busy}
                    onClick={() => void run(() => save(account, pending.mutation))}>Повторить действие</button>}
                  {pending.conflict && pendingDocument && <button type="button" disabled={busy}
                    onClick={() => void run(() => save(account, {
                      kind: 'lesson', id: crypto.randomUUID(), revision: null, document: pendingDocument,
                    }))}>Сохранить отдельным уроком в аккаунте</button>}
                  {pendingDocument && <button type="button" disabled={busy} onClick={() => {
                    try {
                      preserveOnDevice(pendingDocument);
                      setError('');
                      setMessage('Версия сохранена в библиотеке на устройстве.');
                    } catch (failure) {
                      setError(failure instanceof Error ? failure.message : storageErrorMessage(failure));
                    }
                  }}>Сохранить эту версию на устройстве</button>}
                  <button type="button" disabled={busy} onClick={() => {
                    remember(account);
                    setError('');
                  }}>Отменить эту попытку</button>
                </div>
              </section>
            )}
            {collection && !selected && (
              <>
                <section aria-label="Черновик в аккаунте">
                  <h3>Черновик в аккаунте</h3>
                  {draft ? (
                    <div className="motion-cloud__record">
                      <div><strong>{draft.document.lesson.title}</strong><time dateTime={draft.updatedAt}>{lessonDate(draft)}</time></div>
                      <button type="button" disabled={busy} onClick={() => preview(account, { kind: 'draft' })}>
                        Просмотреть черновик
                      </button>
                    </div>
                  ) : (
                    <button type="button" disabled={busy || Boolean(pending)}
                      onClick={() => void run(() => save(account, { kind: 'draft', revision: null, document }))}>
                      Сохранить текущий урок как черновик
                    </button>
                  )}
                </section>
                <section aria-label="Библиотека в аккаунте">
                  <h3>Библиотека в аккаунте</h3>
                  <form className="motion-cloud__new" onSubmit={event => {
                    event.preventDefault();
                    if (!newTitle.trim()) return;
                    const named = { ...document, lesson: { ...document.lesson, title: newTitle.trim() } };
                    void run(() => save(account, { kind: 'lesson', id: crypto.randomUUID(), revision: null, document: named }));
                  }}>
                    <label>Название нового урока
                      <input required value={newTitle} onChange={event => setNewTitle(event.target.value)}
                        placeholder={document.lesson.title} />
                    </label>
                    <button type="submit" disabled={busy || Boolean(pending)}>Сохранить текущий урок в аккаунте</button>
                  </form>
                  {collection.lessons.length === 0 && <p>Сохранённых уроков в аккаунте пока нет.</p>}
                  <ul className="motion-cloud__records">
                    {collection.lessons.map(item => (
                      <li className="motion-cloud__record" key={item.id}>
                        <div><strong>{item.title}</strong>
                          <time dateTime={item.updatedAt}>{dateFormat.format(new Date(item.updatedAt))}</time></div>
                        <button type="button" aria-label={'Просмотреть урок «' + item.title + '»'}
                          disabled={busy} onClick={() => preview(account, { kind: 'lesson', id: item.id })}>Просмотреть</button>
                      </li>
                    ))}
                  </ul>
                  {nextCursor && <button type="button" disabled={busy}
                    onClick={() => loadMore(account, nextCursor)}>Показать ещё уроки</button>}
                </section>
              </>
            )}
            {selected && (
              <section className="motion-cloud__preview" aria-label="Предпросмотр версии в аккаунте">
                <div><button type="button" disabled={busy} onClick={() => {
                  select(undefined);
                  setConfirmDelete(false);
                }}>К списку уроков</button></div>
                <h3>{selected.record.document.lesson.title}</h3>
                <time dateTime={selected.record.updatedAt}>{lessonDate(selected.record)}</time>
                <p>{selected.record.document.statementOverride ?? generateStatement(selected.record.document.lesson)}</p>
                <p>При открытии текущий урок останется отдельной копией в библиотеке устройства.</p>
                <div className="motion-cloud__actions">
                  <button type="button" disabled={busy} onClick={() => openOnDevice(account, selected)}>
                    Открыть в редакторе на этом устройстве
                  </button>
                  <button type="button" disabled={busy || Boolean(pending)} onClick={() => void run(() =>
                    save(account, selected.kind === 'draft'
                      ? { kind: 'draft', revision: selected.record.revision, document }
                      : { kind: 'lesson', id: selected.id, revision: selected.record.revision, document }))}>
                    Заменить показанную версию текущим уроком
                  </button>
                  {selected.kind === 'lesson' && !confirmDelete && (
                    <button type="button" disabled={busy || Boolean(pending)} onClick={() => setConfirmDelete(true)}>
                      Удалить урок из аккаунта
                    </button>
                  )}
                </div>
                {selected.kind === 'lesson' && confirmDelete && (
                  <div className="motion-cloud__actions">
                    <p>Удалить «{selected.record.document.lesson.title}» из аккаунта?</p>
                    <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>Отмена</button>
                    <button type="button" disabled={busy || Boolean(pending)} onClick={() => void run(() =>
                      save(account, { kind: 'delete', id: selected.id, revision: selected.record.revision }))}>
                      Удалить
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

function SignIn({ busy, onSignIn }: { busy: boolean; onSignIn: (email: string, password: string) => void }) {
  return (
    <section aria-label="Вход в Math Platform">
      <p>Войдите с тем же аккаунтом Math Platform, который вы используете для стереометрии.</p>
      <form className="motion-cloud__sign-in" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        onSignIn(String(values.get('email')), String(values.get('password')));
        form.reset();
      }}>
        <label>Почта<input name="email" type="email" required autoComplete="username" /></label>
        <label>Пароль<input name="password" type="password" required autoComplete="current-password" /></label>
        <button type="submit" disabled={busy}>Войти</button>
      </form>
      {providers.length > 0 && <div className="motion-cloud__actions motion-cloud__providers">
        {providers.map(provider => <a key={provider} href={'/api/auth/' + provider + '?next=%2Fmotion%2F'}>
          Войти через {providerNames[provider]}
        </a>)}
      </div>}
    </section>
  );
}
