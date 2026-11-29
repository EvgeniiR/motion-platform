import { displayBuiltinTitle } from '../content/builtinLocale';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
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
const dateFormats = {
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }),
  ru: new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }),
};

function lessonDate(record: { updatedAt: string }): string {
  return dateFormats[appLocale()].format(new Date(record.updatedAt));
}

function lessonTitle({ lesson }: LessonDocument): string {
  return displayBuiltinTitle(lesson.id, lesson.title);
}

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
    if (error.code === 'account-paused') return tr('Доступ к аккаунту приостановлен в этой вкладке.', 'Account access is paused in this tab.');
    if (error.code === 'invalid-document') return tr('Не удалось прочитать данные урока. Возможно, урок создан в более новой версии приложения.', 'Couldn’t read the lesson. It may have been created in a newer version of the app.');
    if (error.code === 'conflict') return tr('Версия в аккаунте изменилась. Обновите список, чтобы увидеть её.', 'The version in your account has changed. Refresh the list to see it.');
    if (error.code === 'not-found') return tr('Этот урок больше недоступен в аккаунте.', 'This lesson is no longer available in your account.');
    if (error.status === 413) return tr('Этот урок слишком большой для сохранения в аккаунте.', 'This lesson is too large to save to your account.');
    if (error.status === 429) return tr('Слишком много запросов. Попробуйте чуть позже.', 'Too many requests. Try again in a moment.');
    if (error.code === 'offline' || (error.status !== undefined && error.status >= 500)) {
      return tr('Не удалось подключиться к аккаунту. Попробуйте ещё раз.', 'Couldn’t reach your account. Try again.');
    }
  }
  return tr('Не удалось завершить действие в аккаунте. Проверьте подключение и попробуйте ещё раз.', 'This account action could not be completed. Check your connection and try again.');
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
  cloud, link, returnTo, saveLabel, providerOutcome, waitingForProvider, onDiscardToken, onAuthenticated, onBackToSave,
}: {
  cloud: CloudConnection;
  link?: AccountLink;
  returnTo: AccountReturn;
  saveLabel?: string;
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
        {tr('Версия для сохранения в аккаунте', 'Version to save to your account')} <strong>{(saveLabel ?? returnTo.title)?.trim()}</strong>
      </p>}
      {waiting ? <p role="status">{tr('Проверяем сеанс аккаунта…', 'Checking your account session…')}</p> : cloud.paused && !link ? (
        <div className="motion-auth__resume">
          <p>{tr('Доступ к аккаунту приостановлен в этой вкладке.', 'Account access is paused in this tab.')}</p>
          <button type="button" onClick={cloud.resumeAccount}>{tr('Возобновить доступ к аккаунту', 'Resume account access')}</button>
        </div>
      ) : !link && cloud.session ? (
        <div className="motion-auth__resume">
          <p role="status">{tr('Вы вошли в аккаунт', 'Signed in as')} <strong>{cloud.session.email}</strong>.</p>
        </div>
      ) : <AccountAccess client={cloud.client} capabilities={cloud.authCapabilities} discoveryPending={cloud.authChecking}
        retryDiscovery={cloud.retryAuth} link={link} returnTo={returnTo} providerOutcome={providerOutcome}
        onDiscardToken={onDiscardToken} onAuthenticated={account => {
          cloud.acceptAccount(account);
          onAuthenticated(account);
        }}/>}
    </div>
    {onBackToSave && <div className="motion-cloud motion-auth-dialog__back">
      <button type="button" onClick={onBackToSave}>{tr('Вернуться к сохранению', 'Back to save options')}</button>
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
          setError(tr('Сеанс аккаунта изменился. Проверьте, в какой аккаунт вы вошли.', 'Your account session changed. Check which account you’re signed in to.'));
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
        setError(tr('Сеанс аккаунта изменился. Проверьте, в какой аккаунт вы вошли.', 'Your account session changed. Check which account you’re signed in to.'));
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
    setMessage(mutation.kind === 'delete' ? tr('Урок удалён из аккаунта.', 'The lesson was deleted from your account.') : tr('Версия сохранена в аккаунте.', 'The version was saved to your account.'));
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
  const currentTitle = lessonTitle(document);
  const selectedTitle = selected ? lessonTitle(selected.record.document) : '';
  const draft = collection?.draft;
  const nextCursor = collection?.nextCursor;

  return (
    <section className="motion-cloud lesson-library__wide" hidden={!open} aria-label={tr('Уроки в аккаунте', 'Account lessons')}>
      <div className="motion-cloud__body" data-signed-in={account ? 'true' : undefined} aria-busy={busy}>
        {error && <p role="alert" className="motion-cloud__error">{error}</p>}
        {message && <p role="status">{message}</p>}
        {paused && <section aria-label={tr('Доступ к аккаунту приостановлен', 'Account access paused')}>
          <p>{tr('Доступ к урокам в этой вкладке приостановлен. Вы по-прежнему в аккаунте Math Platform.', 'Access to lessons is paused in this tab. You’re still signed in to Math Platform.')}</p>
          <button type="button" onClick={() => {
            sessionControl.resumeAccount();
            queueVerification('refresh');
          }}>{tr('Возобновить доступ к аккаунту', 'Resume account access')}</button>
        </section>}
        {!paused && (checking || account === undefined) && (
          <p>{busy ? tr('Проверяем сеанс…', 'Checking your session…') : tr('Не удалось проверить вход в аккаунт.', 'Couldn’t check whether you’re signed in.')}</p>
        )}
        {!paused && account === undefined && !busy && (
          <button type="button" onClick={() => void run(refresh)}>{tr('Проверить ещё раз', 'Check again')}</button>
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
            setMessage(tr('Пароль изменён.', 'Password changed.'));
          }} />}
        {account && !checking && !changingPassword && (
          <>
            <div className="motion-cloud__account">
              <p><strong>{account.email}</strong></p>
              <div className="motion-cloud__actions">
                <button type="button" disabled={busy} onClick={() => void run(refresh)}>{tr('Обновить', 'Refresh')}</button>
                {sessionControl.authCapabilities?.passwordAccountScope && account.hasPassword !== undefined && (
                  <button type="button" disabled={busy} onClick={() => {
                    setMessage('');
                    setError('');
                    setChangingPassword(true);
                  }}>{account.hasPassword ? tr('Изменить пароль', 'Change password') : tr('Задать пароль', 'Set password')}</button>
                )}
                {capabilities.scopedLogout ? (
                  <button type="button" disabled={busy} onClick={() => onRequestSignOut(account)}>{tr('Выйти из аккаунта', 'Sign out')}</button>
                ) : (
                  <button type="button" disabled={busy} onClick={pause}>{tr('Приостановить доступ в этой вкладке', 'Pause access in this tab')}</button>
                )}
              </div>
            </div>
            {onResumeDeviceDraft && <div className="motion-cloud__actions">
              <button type="button" disabled={busy} onClick={onResumeDeviceDraft}>{tr('Открыть черновик аккаунта на этом устройстве', 'Open the account draft on this device')}</button>
            </div>}
            {pending && (
              <section className="motion-cloud__pending" aria-label={tr('Незавершённое действие', 'Pending action')} data-conflict={pending.conflict}>
                {pending.conflict ? <>
                  <div role="alert">
                    <h3 ref={conflictHeading} tabIndex={-1}>{tr('Версия в аккаунте изменилась', 'The version in your account changed')}</h3>
                    <p>{pending.title && <>{tr('«{{0}}» · ', '“{{0}}” · ', pending.title)}</>}{tr('В аккаунте уже есть более новая версия.', 'Your account already has a newer version.')}</p>
                  </div>
                  {pendingDocument && <p>{tr('Вашу версию «{{0}}» можно сохранить отдельно.', 'You can save your version “{{0}}” separately.', lessonTitle(pendingDocument))}</p>}
                </> : <h3>{tr('Не удалось подтвердить последнее действие', 'Couldn’t confirm the last action')}</h3>}
                <div className="motion-cloud__actions">
                  {pending.conflict && pendingTarget && <button type="button" disabled={busy}
                    onClick={() => preview(account, pendingTarget, true)}>{tr('Посмотреть версию в аккаунте', 'View the version in your account')}</button>}
                  {!pending.conflict && <button type="button" className="motion-cloud__primary" disabled={busy}
                    onClick={() => void run(() => save(account, pending.mutation, pending.title))}>{tr('Повторить действие', 'Retry')}</button>}
                  {pending.conflict && pendingDocument && <button type="button" className="motion-cloud__primary" disabled={busy}
                    onClick={() => void run(() => save(account, {
                      kind: 'lesson', id: crypto.randomUUID(), revision: null, document: pendingDocument,
                    }))}>{tr('Сохранить отдельным уроком в аккаунте', 'Save as a separate lesson in your account')}</button>}
                  {pendingDocument && <button type="button" disabled={busy} onClick={() => {
                    try {
                      preserveOnDevice(pendingDocument, account);
                      setError('');
                      setMessage(tr('Версия сохранена на этом устройстве.', 'Version saved on this device.'));
                    } catch (failure) {
                      setError(failure instanceof Error ? failure.message : storageErrorMessage(failure));
                    }
                  }}>{tr('Сохранить эту версию на устройстве', 'Save this version on this device')}</button>}
                  <button type="button" disabled={busy} onClick={() => {
                    remember(account);
                    setError('');
                  }}>{tr('Закрыть уведомление', 'Dismiss')}</button>
                </div>
              </section>
            )}
            {collection && !selected && (
              <>
                <section aria-label={tr('Черновик в аккаунте', 'Account draft')}>
                  <h3>{tr('Черновик в аккаунте', 'Account draft')}</h3>
                  {draft ? (
                    <div className="motion-cloud__record">
                      <div><strong>{lessonTitle(draft.document)}</strong><time dateTime={draft.updatedAt}>{lessonDate(draft)}</time></div>
                      <button type="button" disabled={busy} onClick={() => preview(account, { kind: 'draft' })}>
                        {tr('Просмотреть черновик', 'Preview draft')}
                      </button>
                    </div>
                  ) : (
                    <button type="button" disabled={busy || Boolean(pending)}
                      onClick={() => void run(() => save(account, { kind: 'draft', revision: null, document }))}>
                      {tr('Сохранить текущий урок как черновик в аккаунте', 'Save the current lesson as an account draft')}
                    </button>
                  )}
                </section>
                <section aria-label={tr('Библиотека в аккаунте', 'Account library')}>
                  <h3>{tr('Библиотека в аккаунте', 'Account library')}</h3>
                  <form className="motion-cloud__new" onSubmit={event => {
                    event.preventDefault();
                    if (!newTitle.trim()) return;
                    const named = { ...document, lesson: { ...document.lesson, title: newTitle.trim() } };
                    void run(() => save(account, { kind: 'lesson', id: crypto.randomUUID(), revision: null, document: named }));
                  }}>
                    <label>{tr('Название нового урока', 'New lesson title')}
                      <input required value={newTitle} onChange={event => setNewTitle(event.target.value)}
                        placeholder={currentTitle} />
                    </label>
                    <button type="submit" disabled={busy || Boolean(pending)}>{tr('Сохранить текущий урок в аккаунте', 'Save the current lesson to your account')}</button>
                  </form>
                  {collection.lessons.length === 0 && <p>{tr('Сохранённых уроков в аккаунте пока нет.', 'No lessons have been saved to your account yet.')}</p>}
                  <ul className="motion-cloud__records">
                    {collection.lessons.map(item => (
                      <li className="motion-cloud__record" key={item.id}>
                        <div><strong>{item.title}</strong>
                          <time dateTime={item.updatedAt}>{lessonDate(item)}</time></div>
                        <button type="button" aria-label={tr('Просмотреть урок «{{0}}»', 'Preview lesson “{{0}}”', item.title)}
                          disabled={busy} onClick={() => preview(account, { kind: 'lesson', id: item.id })}>{tr('Просмотреть', 'Preview')}</button>
                      </li>
                    ))}
                  </ul>
                  {nextCursor && <button type="button" disabled={busy}
                    onClick={() => loadMore(account, nextCursor)}>{tr('Показать ещё уроки', 'Show more lessons')}</button>}
                </section>
              </>
            )}
            {selected && (
              <section className="motion-cloud__preview" aria-labelledby={previewId}>
                <div><button type="button" disabled={busy} onClick={() => {
                  select(undefined);
                  setConfirmation(undefined);
                }}>{tr('К списку уроков', 'Back to lessons')}</button></div>
                <h3 id={previewId} ref={previewHeading} tabIndex={-1}>{selectedTitle}</h3>
                <time dateTime={selected.record.updatedAt}>{lessonDate(selected.record)}</time>
                <div className="motion-cloud__actions">
                  <button type="button" className="motion-cloud__primary" disabled={busy} onClick={() => openOnDevice(account, selected)}>
                    {tr('Открыть на этом устройстве', 'Open on this device')}
                  </button>
                </div>
                <p className="motion-cloud__hint">{tr('Правки в редакторе сохраняются на этом устройстве. Сохранить новую версию в аккаунте можно отдельно.', 'Edits in the editor are saved on this device. You can save a new version to your account separately.')}</p>
                <StatementPreview subject={selected.record.document} />
                <LessonFileDownload doc={selected.record.document} />
                <section className="motion-cloud__manage" aria-label={tr('Управление версией в аккаунте', 'Manage the version in your account')}>
                  <h4>{tr('Версия в аккаунте', 'Version in your account')}</h4>
                  {confirmation ? (
                    <section className="motion-cloud__confirmation" aria-labelledby={confirmationId}>
                      <h4 id={confirmationId} ref={confirmationHeading} tabIndex={-1}>
                        {confirmation === 'delete' ? tr('Удалить урок из аккаунта?', 'Delete this lesson from your account?') : tr('Заменить версию в аккаунте?', 'Replace the version in your account?')}
                      </h4>
                      <p>{confirmation === 'delete'
                        ? tr('«{{0}}» исчезнет из библиотеки аккаунта.', '“{{0}}” will be removed from your account library.', selectedTitle)
                        : tr('Текущий урок «{{1}}» заменит «{{0}}» в аккаунте. Вместе с уроком сохранятся записи из тетради.', 'The current lesson “{{1}}” will replace “{{0}}” in your account, including the current notebook entries.', selectedTitle, currentTitle)}
                      </p>
                      <div className="motion-cloud__actions">
                        <button type="button" disabled={busy} onClick={() => setConfirmation(undefined)}>{tr('Отмена', 'Cancel')}</button>
                        <button type="button" className="motion-cloud__destructive" disabled={busy || Boolean(pending)}
                          onClick={() => applyPreviewAction(account, selected)}>
                          {confirmation === 'delete' ? tr('Удалить', 'Delete') : tr('Заменить версию', 'Replace version')}
                        </button>
                      </div>
                    </section>
                  ) : <div className="motion-cloud__actions">
                    <button type="button" disabled={busy || Boolean(pending)} onClick={() => setConfirmation('replace')}>
                      {tr('Заменить эту версию текущим уроком', 'Replace this version with the current lesson')}
                    </button>
                    {selected.kind === 'lesson' && <button type="button" className="motion-cloud__destructive"
                      disabled={busy || Boolean(pending)} onClick={() => setConfirmation('delete')}>
                      {tr('Удалить урок из аккаунта', 'Delete lesson from your account')}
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
