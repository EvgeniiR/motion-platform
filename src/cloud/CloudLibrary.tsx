import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { LessonFileDownload } from '../library/LessonFiles';
import StatementPreview from '../library/StatementPreview';
import { accountDeviceWorkspace, LessonStorageError, saveLesson, type AccountDeviceWorkspace, type LessonDocument } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { CloudError, createCloudClient, isAccountChange,
  type Account, type AuthCapabilities, type CloudCapabilities, type CloudMutation, type LessonPage, type RemoteLesson } from './client';
import AccountAccess from './AccountAccess';
import type { AccountDestination, AccountLink, AccountReturn, ProviderReturn } from './accountLink';
import './cloudLibrary.css';

const cloudEnabled = import.meta.env.VITE_MOTION_CLOUD === 'true';
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

type Client = ReturnType<typeof createCloudClient>;
type LessonTarget = { kind: 'draft' } | { kind: 'lesson'; id: string };
type Selected = LessonTarget & { record: RemoteLesson };
type Collection = LessonPage & { draft: RemoteLesson | null };
type Pending = { mutation: CloudMutation; conflict: boolean; title?: string };
type PreviewAction = 'replace' | 'delete';

interface CloudLibraryProps {
  document: LessonDocument;
  onOpen: (document: LessonDocument, workspace: AccountDeviceWorkspace) => void;
  onRequestSignOut: (user: Account) => void;
  onResumeDeviceDraft?: () => void;
}

export function cloudErrorMessage(error: unknown): string {
  if (error instanceof CloudError) {
    if (error.code === 'account-paused') return 'Доступ к аккаунту приостановлен в этой вкладке.';
    if (error.code === 'invalid-document') return 'Этот урок нельзя открыть в данной версии приложения.';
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

function preserveOnDevice(document: LessonDocument, account: Account): void {
  try {
    saveLesson(document, undefined, accountDeviceWorkspace(account.uid));
  } catch (error) {
    throw new Error(storageErrorMessage(error), { cause: error });
  }
}

export function useCloudConnection(forceAuthDiscovery = false) {
  const [client] = useState(createCloudClient);
  const [connection, setConnection] = useState<{ client: Client; capabilities: CloudCapabilities }>();
  const [checking, setChecking] = useState(cloudEnabled);
  const [authCapabilities, setAuthCapabilities] = useState<AuthCapabilities | null>();
  const [authChecking, setAuthChecking] = useState(cloudEnabled || forceAuthDiscovery);
  const [session, setSession] = useState<Account | null>();
  const [paused, setPaused] = useState(false);
  const accessPaused = useRef(false);
  const authCheck = useRef(0);
  const sessionCheck = useRef(0);

  const retryAuth = useCallback(() => {
    const check = ++authCheck.current;
    setAuthChecking(true);
    void client.discoverAuth().then(capabilities => {
      if (check !== authCheck.current) return;
      setAuthCapabilities(capabilities);
      setAuthChecking(false);
    });
  }, [client]);

  const checkAccount = useCallback(async () => {
    if (accessPaused.current) throw new CloudError('account-paused');
    const check = ++sessionCheck.current;
    try {
      const account = await client.account();
      if (check === sessionCheck.current) setSession(account);
      return account;
    } catch (failure) {
      if (check === sessionCheck.current) setSession(undefined);
      throw failure;
    }
  }, [client]);

  const resumeAccount = useCallback(() => {
    accessPaused.current = false;
    setPaused(false);
  }, []);

  const pauseAccount = useCallback(() => {
    accessPaused.current = true;
    sessionCheck.current += 1;
    setSession(undefined);
    setPaused(true);
  }, []);

  const acceptAccount = useCallback((account: Account | null) => {
    resumeAccount();
    sessionCheck.current += 1;
    setSession(account);
  }, [resumeAccount]);

  useEffect(() => {
    if (!cloudEnabled && !forceAuthDiscovery) return;
    retryAuth();
    window.addEventListener('online', retryAuth);
    return () => {
      authCheck.current += 1;
      window.removeEventListener('online', retryAuth);
    };
  }, [forceAuthDiscovery, retryAuth]);

  useEffect(() => {
    if (!cloudEnabled) return;
    let stopped = false;
    const discover = () => {
      setChecking(true);
      void client.discover().then(capabilities => {
        if (stopped) return;
        if (capabilities) setConnection({ client, capabilities });
        setChecking(false);
      });
    };
    discover();
    window.addEventListener('online', discover);
    return () => {
      stopped = true;
      window.removeEventListener('online', discover);
    };
  }, [client]);

  const connected = connection !== undefined;
  useEffect(() => {
    if (!connected || paused) return;
    function verify() {
      if (window.document.visibilityState === 'visible') void checkAccount().catch(() => {});
    }
    verify();
    window.addEventListener('focus', verify);
    window.document.addEventListener('visibilitychange', verify);
    return () => {
      sessionCheck.current += 1;
      window.removeEventListener('focus', verify);
      window.document.removeEventListener('visibilitychange', verify);
    };
  }, [connected, checkAccount, paused]);

  return {
    connection, checking, client, authCapabilities, authChecking, retryAuth,
    session, checkAccount, acceptAccount, paused, pauseAccount, resumeAccount,
  };
}

export type CloudConnection = ReturnType<typeof useCloudConnection>;

export function AccountPanel({
  cloud, link, returnTo, providerOutcome, waitingForProvider, onDiscardToken, onAuthenticated, onBackToSave,
}: {
  cloud: CloudConnection;
  link?: AccountLink;
  returnTo: AccountReturn;
  providerOutcome?: ProviderReturn;
  waitingForProvider?: boolean;
  onDiscardToken: () => void;
  onAuthenticated: (account: Account) => void;
  onBackToSave?: () => void;
}) {
  const waiting = waitingForProvider && cloud.session === undefined && cloud.checking;
  return <>
    <div className="motion-cloud motion-auth-dialog__body">
      {returnTo.destination === 'save' && <p className="motion-auth__save-context">
        Приватная версия <strong>{returnTo.title?.trim()}</strong>
      </p>}
      {waiting ? <p role="status">Проверяем сеанс аккаунта…</p> : cloud.paused && !link ? (
        <div className="motion-auth__resume">
          <p>Доступ к аккаунту приостановлен в этой вкладке.</p>
          <button type="button" onClick={cloud.resumeAccount}>Возобновить доступ к аккаунту</button>
        </div>
      ) : !link && cloud.session ? (
        <div className="motion-auth__resume">
          <p role="status">Выполнен вход в аккаунт <strong>{cloud.session.email}</strong>.</p>
        </div>
      ) : <AccountAccess client={cloud.client} capabilities={cloud.authCapabilities} discoveryPending={cloud.authChecking}
        retryDiscovery={cloud.retryAuth} link={link} returnTo={returnTo} providerOutcome={providerOutcome}
        onDiscardToken={onDiscardToken} onAuthenticated={account => {
          cloud.acceptAccount(account);
          onAuthenticated(account);
        }}/>}
    </div>
    {onBackToSave && <div className="motion-cloud motion-auth-dialog__back">
      <button type="button" onClick={onBackToSave}>К сохранению урока</button>
    </div>}
  </>;
}

export default function CloudLibrary({
  document, onOpen, onRequestSignOut, onResumeDeviceDraft, open, client, capabilities, sessionControl, destination = 'account', providerOutcome, onSignedIn,
}: CloudLibraryProps & {
  open: boolean;
  client: Client;
  capabilities: CloudCapabilities;
  sessionControl: CloudConnection;
  destination?: AccountDestination;
  providerOutcome?: ProviderReturn;
  onSignedIn: (account: Account) => void;
}) {
  const active = useRef(false);
  const authWorking = useRef(false);
  const verifiedAccount = useRef<Account | null | undefined>(undefined);
  const verification = useRef<'check' | 'refresh' | undefined>(undefined);
  const viewGeneration = useRef(0);
  const [checking, setChecking] = useState(false);
  const { paused } = sessionControl;
  const [account, setAccount] = useState<Account | null>();
  const [collection, setCollection] = useState<Collection>();
  const [selected, select] = useState<Selected>();
  const [pendingByAccount, setPendingByAccount] = useState(() => new Map<string, Pending>());
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<PreviewAction>();
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const conflictHeading = useRef<HTMLHeadingElement>(null);
  const previewId = useId();
  const confirmationId = useId();
  const [message, setMessage] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    if (open) {
      if (!paused) queueVerification('refresh');
    } else {
      viewGeneration.current += 1;
      forgetView();
    }
  }, [open]);

  useEffect(() => {
    if (!open || paused) return;
    function verifyOnReturn() {
      if (window.document.visibilityState === 'visible' && !authWorking.current) queueVerification('check');
    }
    window.addEventListener('focus', verifyOnReturn);
    window.document.addEventListener('visibilitychange', verifyOnReturn);
    return () => {
      window.removeEventListener('focus', verifyOnReturn);
      window.document.removeEventListener('visibilitychange', verifyOnReturn);
    };
  }, [open, paused]);

  function setAuthWorking(working: boolean) {
    authWorking.current = working;
  }

  function updateAccount(user?: Account | null) {
    verifiedAccount.current = user;
    setAccount(user);
  }

  function forgetView() {
    updateAccount();
    setCollection(undefined);
    select(undefined);
    setConfirmation(undefined);
    setNewTitle('');
    setChangingPassword(false);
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
        const user = await sessionControl.checkAccount();
        const changed = previous !== undefined && user?.uid !== previous?.uid;
        if (kind === 'refresh' || previous === undefined || changed) await showAccount(user);
        else updateAccount(user);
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
    await showAccount(await sessionControl.checkAccount());
  }

  function pause() {
    viewGeneration.current += 1;
    forgetView();
    setError('');
    setMessage('');
    sessionControl.pauseAccount();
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

  async function save(user: Account, mutation: CloudMutation, title?: string) {
    remember(user, { mutation, conflict: false, title });
    try {
      await client.mutate(user, mutation);
    } catch (failure) {
      if (failure instanceof CloudError && failure.code === 'conflict') {
        remember(user, { mutation, conflict: true, title });
        select(undefined);
        setConfirmation(undefined);
        return;
      }
      throw failure;
    }
    remember(user);
    select(undefined);
    setConfirmation(undefined);
    setMessage(mutation.kind === 'delete' ? 'Урок удалён из аккаунта.' : 'Версия сохранена в аккаунте.');
    await loadCollection(user);
  }

  function preview(user: Account, target: LessonTarget, refreshCollection = false) {
    void run(async () => {
      await client.verifyAccount(user);
      const record = target.kind === 'draft' ? await client.getDraft(user) : await client.getLesson(user, target.id);
      setConfirmation(undefined);
      if (refreshCollection || !record) await loadCollection(user);
      select(record ? { ...target, record } : undefined);
      if (!record) throw new CloudError('not-found');
    });
  }

  function applyPreviewAction(user: Account, item: Selected) {
    const { revision } = item.record;
    const title = item.record.document.lesson.title;
    const mutation: CloudMutation = confirmation === 'delete' && item.kind === 'lesson'
      ? { kind: 'delete', id: item.id, revision }
      : item.kind === 'draft' ? { kind: 'draft', revision, document }
        : { kind: 'lesson', id: item.id, revision, document };
    void run(() => save(user, mutation, title));
  }

  function openOnDevice(user: Account, item: Selected) {
    const generation = viewGeneration.current;
    void run(async () => {
      await client.verifyAccount(user);
      if (generation !== viewGeneration.current) return;
      try {
        onOpen(item.record.document, accountDeviceWorkspace(user.uid));
      } catch (failure) {
        setError(failure instanceof LessonStorageError ? storageErrorMessage(failure) : cloudErrorMessage(failure));
      }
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
  const pendingTarget = pending?.mutation.kind === 'draft' ? { kind: 'draft' } as const
    : pending ? { kind: 'lesson', id: pending.mutation.id } as const : undefined;

  useLayoutEffect(() => { previewHeading.current?.focus(); }, [selected]);
  useLayoutEffect(() => {
    const heading = confirmationHeading.current;
    heading?.closest('section')?.scrollIntoView({ block: 'nearest' });
    heading?.focus({ preventScroll: true });
  }, [confirmation]);
  useLayoutEffect(() => { conflictHeading.current?.focus(); }, [pending?.conflict]);
  const draft = collection?.draft;
  const nextCursor = collection?.nextCursor;
  const lessonDate = (record: RemoteLesson) => dateFormat.format(new Date(record.updatedAt));

  return (
    <section className="motion-cloud lesson-library__wide" hidden={!open} aria-label="Уроки в аккаунте">
      <div className="motion-cloud__body" data-signed-in={account ? 'true' : undefined} aria-busy={busy}>
        {error && <p role="alert" className="motion-cloud__error">{error}</p>}
        {message && <p role="status">{message}</p>}
        {paused && <section aria-label="Доступ к аккаунту приостановлен">
          <p>Доступ к урокам в этой вкладке приостановлен. Сеанс Math Platform остаётся открытым.</p>
          <button type="button" onClick={() => {
            sessionControl.resumeAccount();
            queueVerification('refresh');
          }}>Возобновить доступ к аккаунту</button>
        </section>}
        {!paused && (checking || account === undefined) && (
          <p>{busy ? 'Проверяем сеанс…' : 'Сеанс аккаунта недоступен.'}</p>
        )}
        {!paused && account === undefined && !busy && (
          <button type="button" onClick={() => void run(refresh)}>Проверить ещё раз</button>
        )}
        {open && account === null && <AccountAccess client={client} capabilities={sessionControl.authCapabilities}
          returnTo={{ destination }} providerOutcome={providerOutcome} onWorking={setAuthWorking} onAuthenticated={user => {
            sessionControl.acceptAccount(user);
            if (active.current) queueVerification('refresh');
            else void run(() => showAccount(user));
            onSignedIn(user);
          }} />}
        {open && account && changingPassword && <AccountAccess client={client} account={account}
          capabilities={sessionControl.authCapabilities} returnTo={{ destination }} onWorking={setAuthWorking}
          onClose={() => {
            setChangingPassword(false);
            queueVerification('refresh');
          }} onAccountChanged={() => {
            queueVerification('refresh');
            setChangingPassword(false);
          }} onAuthenticated={user => {
            sessionControl.acceptAccount(user);
            updateAccount(user);
            setChangingPassword(false);
            setMessage('Пароль изменён.');
          }} />}
        {account && !checking && !changingPassword && (
          <>
            <div className="motion-cloud__account">
              <p><strong>{account.email}</strong></p>
              <div className="motion-cloud__actions">
                <button type="button" disabled={busy} onClick={() => void run(refresh)}>Обновить</button>
                {sessionControl.authCapabilities?.passwordAccountScope && account.hasPassword !== undefined && (
                  <button type="button" disabled={busy} onClick={() => {
                    setMessage('');
                    setError('');
                    setChangingPassword(true);
                  }}>{account.hasPassword ? 'Изменить пароль' : 'Задать пароль'}</button>
                )}
                {capabilities.scopedLogout ? (
                  <button type="button" disabled={busy} onClick={() => onRequestSignOut(account)}>Выйти из аккаунта</button>
                ) : (
                  <button type="button" disabled={busy} onClick={pause}>Приостановить доступ в этой вкладке</button>
                )}
              </div>
            </div>
            {onResumeDeviceDraft && <div className="motion-cloud__actions">
              <button type="button" disabled={busy} onClick={onResumeDeviceDraft}>Продолжить локальный черновик</button>
            </div>}
            {pending && (
              <section className="motion-cloud__pending" aria-label="Незавершённое действие" data-conflict={pending.conflict}>
                {pending.conflict ? <>
                  <div role="alert">
                    <h3 ref={conflictHeading} tabIndex={-1}>Версия в аккаунте изменилась</h3>
                    <p>{pending.title && <>«{pending.title}» · </>}Более новая версия сохранена в аккаунте.</p>
                  </div>
                  {pendingDocument && <p>Вашу версию «{pendingDocument.lesson.title}» можно сохранить отдельно.</p>}
                </> : <h3>У предыдущего действия нет подтверждения</h3>}
                <div className="motion-cloud__actions">
                  {pending.conflict && pendingTarget && <button type="button" disabled={busy}
                    onClick={() => preview(account, pendingTarget, true)}>Посмотреть версию в аккаунте</button>}
                  {!pending.conflict && <button type="button" className="motion-cloud__primary" disabled={busy}
                    onClick={() => void run(() => save(account, pending.mutation, pending.title))}>Повторить действие</button>}
                  {pending.conflict && pendingDocument && <button type="button" className="motion-cloud__primary" disabled={busy}
                    onClick={() => void run(() => save(account, {
                      kind: 'lesson', id: crypto.randomUUID(), revision: null, document: pendingDocument,
                    }))}>Сохранить отдельным уроком в аккаунте</button>}
                  {pendingDocument && <button type="button" disabled={busy} onClick={() => {
                    try {
                      preserveOnDevice(pendingDocument, account);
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
              <section className="motion-cloud__preview" aria-labelledby={previewId}>
                <div><button type="button" disabled={busy} onClick={() => {
                  select(undefined);
                  setConfirmation(undefined);
                }}>К списку уроков</button></div>
                <h3 id={previewId} ref={previewHeading} tabIndex={-1}>{selected.record.document.lesson.title}</h3>
                <time dateTime={selected.record.updatedAt}>{lessonDate(selected.record)}</time>
                <div className="motion-cloud__actions">
                  <button type="button" className="motion-cloud__primary" disabled={busy} onClick={() => openOnDevice(account, selected)}>
                    Открыть в редакторе на этом устройстве
                  </button>
                </div>
                <p className="motion-cloud__hint">Урок откроется в локальном редакторе этого аккаунта.</p>
                <StatementPreview subject={selected.record.document} />
                <LessonFileDownload doc={selected.record.document} />
                <section className="motion-cloud__manage" aria-label="Управление версией в аккаунте">
                  <h4>Версия в аккаунте</h4>
                  {confirmation ? (
                    <section className="motion-cloud__confirmation" aria-labelledby={confirmationId}>
                      <h4 id={confirmationId} ref={confirmationHeading} tabIndex={-1}>
                        {confirmation === 'delete' ? 'Удалить урок из аккаунта?' : 'Заменить версию в аккаунте?'}
                      </h4>
                      <p>{confirmation === 'delete'
                        ? <>«{selected.record.document.lesson.title}» исчезнет из библиотеки аккаунта.</>
                        : <>На место «{selected.record.document.lesson.title}» будет записан текущий урок «{document.lesson.title}» с условием и решением из редактора.</>}
                      </p>
                      <div className="motion-cloud__actions">
                        <button type="button" disabled={busy} onClick={() => setConfirmation(undefined)}>Отмена</button>
                        <button type="button" className="motion-cloud__destructive" disabled={busy || Boolean(pending)}
                          onClick={() => applyPreviewAction(account, selected)}>
                          {confirmation === 'delete' ? 'Удалить' : 'Заменить версию'}
                        </button>
                      </div>
                    </section>
                  ) : <div className="motion-cloud__actions">
                    <button type="button" disabled={busy || Boolean(pending)} onClick={() => setConfirmation('replace')}>
                      Заменить показанную версию текущим уроком
                    </button>
                    {selected.kind === 'lesson' && <button type="button" className="motion-cloud__destructive"
                      disabled={busy || Boolean(pending)} onClick={() => setConfirmation('delete')}>
                      Удалить урок из аккаунта
                    </button>}
                  </div>}
                </section>
              </section>
            )}
          </>
        )}
      </div>
    </section>
  );
}
