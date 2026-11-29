import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { CloudError, isAccountChange, type Account, type AuthCapabilities, type createCloudClient,
  type SessionIdentity } from './client';
import { rememberAccountReturn, type AccountReturn, type AccountLink, type ProviderReturn } from './accountLink';

const providerNames = { google: 'Google', yandex: 'Яндекс ID' };
const legacyProviders = (Object.keys(providerNames) as (keyof typeof providerNames)[]).filter(provider =>
  import.meta.env.VITE_MOTION_AUTH_PROVIDERS?.split(',').some((name: string) => name.trim() === provider));

type Mode = 'sign-in' | 'register' | 'recover' | 'sent' | 'confirm' | 'reset'
  | 'expired' | 'verify' | 'unverified' | 'change';

const titles: Record<Mode, string> = {
  'sign-in': 'Вход в Math Platform',
  register: 'Создать аккаунт',
  recover: 'Восстановить доступ',
  sent: 'Проверьте почту',
  confirm: 'Подтвердите почту',
  reset: 'Задайте новый пароль',
  expired: 'Ссылка недействительна',
  verify: 'Проверка сеанса',
  unverified: 'Сеанс не подтверждён',
  change: 'Изменить пароль',
};

interface AccountAccessProps {
  client: ReturnType<typeof createCloudClient>;
  capabilities?: AuthCapabilities | null;
  discoveryPending?: boolean;
  retryDiscovery?: () => void;
  returnTo: AccountReturn;
  link?: AccountLink;
  providerOutcome?: ProviderReturn;
  account?: Account;
  onDiscardToken?: () => void;
  onAuthenticated: (account: Account) => void;
  onAccountChanged?: () => void;
  onWorking?: (working: boolean) => void;
  onClose?: () => void;
}

function failureMessage(failure: unknown, mode: Mode): string {
  if (failure instanceof CloudError) {
    if (failure.code === 'bad-email') return 'Проверьте адрес почты.';
    if (failure.code === 'bad-credentials') return mode === 'change'
      ? 'Текущий пароль не совпал.'
      : 'Проверьте адрес почты и пароль.';
    if (failure.code === 'weak-password' || failure.code === 'bad-password') {
      return 'Введите пароль из 6–200 символов.';
    }
    if (failure.code === 'session-check-failed') return 'Не удалось проверить сеанс. Попробуйте проверить ещё раз.';
    if (failure.code === 'email-unavailable') return 'Отправка писем сейчас недоступна. Попробуйте позже.';
    if (failure.code === 'offline') return 'Связь с платформой прервалась. Попробуйте ещё раз.';
    if (failure.status === 429) return 'Слишком много попыток. Попробуйте чуть позже.';
  }
  return 'Не удалось завершить действие. Попробуйте ещё раз.';
}

export default function AccountAccess({
  client, capabilities, discoveryPending, retryDiscovery, returnTo, link, providerOutcome,
  account, onDiscardToken, onAuthenticated, onAccountChanged, onWorking, onClose,
}: AccountAccessProps) {
  const headingId = useId();
  const passwordHintId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const newPasswordInput = useRef<HTMLInputElement>(null);
  const nextFocus = useRef<'email' | 'password'>(undefined);
  const mounted = useRef(false);
  const running = useRef(false);
  const [mode, setMode] = useState<Mode>(() => {
    if (link) return link.token ? link.kind : 'expired';
    return account ? 'change' : 'sign-in';
  });
  const [email, setEmail] = useState('');
  const [sentFrom, setSentFrom] = useState<'register' | 'recover'>('recover');
  const [elsewhere, setElsewhere] = useState(false);
  const [identity, setIdentity] = useState<SessionIdentity>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => providerOutcome === 'cancelled'
    ? 'Вход отменён. Вы можете выбрать другой способ входа.'
    : providerOutcome === 'failed' ? 'Не удалось войти через сервис. Попробуйте ещё раз.' : '');

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    const field = nextFocus.current === 'email' ? emailInput.current
      : nextFocus.current === 'password' ? newPasswordInput.current : undefined;
    nextFocus.current = undefined;
    (field ?? heading.current)?.focus();
  }, [mode]);

  const requireHeader = capabilities?.authAccountResponse === true;
  const mailAvailable = capabilities?.motionEmail === true && requireHeader;
  const providers = capabilities === null ? legacyProviders : (capabilities?.providers ?? []);
  const callbackWaiting = (mode === 'confirm' || mode === 'reset') && !requireHeader;
  const mailWaiting = (mode === 'register' || mode === 'recover') && !mailAvailable;
  const formHasEmail = mode === 'sign-in' || mode === 'register' || mode === 'recover';
  const formHasNewPassword = mode === 'register' || mode === 'reset' || mode === 'change';

  function navigate(next: Mode, focus?: 'email' | 'password') {
    nextFocus.current = focus;
    setError('');
    setMode(next);
  }

  async function verify(expected: SessionIdentity) {
    if (!mounted.current) return;
    setIdentity(expected);
    navigate('verify');
    const verified = await client.verifyAuthSession(expected);
    if (mounted.current) onAuthenticated(verified);
  }

  async function perform(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    onWorking?.(true);
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof CloudError && failure.code === 'reset-token') {
        onDiscardToken?.();
        navigate('expired');
      } else if (failure instanceof CloudError && failure.code === 'confirm-elsewhere') {
        setElsewhere(true);
        navigate('reset');
      } else if (account && (isAccountChange(failure)
        || (failure instanceof CloudError && failure.code === 'login-unverified'))) {
        onAccountChanged?.();
      } else if (failure instanceof CloudError && failure.code === 'login-unverified') {
        onDiscardToken?.();
        navigate('unverified');
      } else {
        setError(failureMessage(failure, mode));
      }
    } finally {
      running.current = false;
      onWorking?.(false);
      if (mounted.current) setBusy(false);
    }
  }

  async function sendMail(from: 'register' | 'recover', address: string, password?: string) {
    if (!mailAvailable) return;
    if (from === 'register') await client.register(address, password ?? '');
    else await client.sendRecoveryLink(address);
    if (!mounted.current) return;
    rememberAccountReturn('email', returnTo);
    setEmail(address);
    setSentFrom(from);
    navigate('sent');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const formEmail = String(values.get('email') ?? '');
    const password = String(values.get('password') ?? values.get('new-password') ?? '');
    const current = values.get('current-password');
    const token = link?.token;
    if (formHasEmail) setEmail(formEmail);
    void perform(async () => {
      switch (mode) {
        case 'sign-in':
          await verify(await client.loginWithPassword(formEmail, password, requireHeader));
          break;
        case 'register':
        case 'recover':
          await sendMail(mode, formEmail, password);
          break;
        case 'confirm':
        case 'reset': {
          if (!token || callbackWaiting) return;
          const expected = mode === 'confirm'
            ? await client.confirmEmail(token, requireHeader)
            : await client.resetPassword(token, password, requireHeader);
          if (!mounted.current) return;
          onDiscardToken?.();
          await verify(expected);
          break;
        }
        case 'change':
          if (account) await verify(await client.changePassword(account, typeof current === 'string' ? current : undefined, password, requireHeader));
          break;
      }
    });
  }

  function returnToSignIn() {
    onDiscardToken?.();
    navigate('sign-in');
  }

  const submitLabel = {
    'sign-in': 'Войти',
    register: 'Отправить письмо',
    recover: 'Отправить ссылку',
    confirm: 'Подтвердить почту',
    reset: 'Сохранить пароль и войти',
    change: 'Сохранить новый пароль',
  };
  const formMode = mode === 'sent' || mode === 'expired' || mode === 'verify' || mode === 'unverified' ? undefined : mode;

  return (
    <section className="motion-auth" aria-labelledby={headingId}>
      <h3 ref={heading} id={headingId} tabIndex={-1}>{mode === 'change' && account?.hasPassword === false ? 'Задать пароль' : titles[mode]}</h3>
      {mode === 'sign-in' && returnTo.destination === 'save' && <p>После входа вы вернётесь к сохранению и сможете проверить название версии и аккаунт.</p>}
      {mode === 'sign-in' && returnTo.destination !== 'save' && <p>Один аккаунт для «Движения и работы» и «Стереометрии». Войдите, чтобы открывать свои уроки на любом устройстве.</p>}
      {mode === 'register' && <p>Создайте аккаунт Math Platform. Мы пришлём на вашу почту ссылку для входа.</p>}
      {mode === 'recover' && <p>Мы пришлём ссылку на почту, чтобы вы могли задать новый пароль.</p>}
      {mode === 'confirm' && <p>Подтвердите адрес из письма, чтобы войти в свой аккаунт.</p>}
      {mode === 'reset' && <p>{elsewhere
        ? 'Ссылка открыта в другом браузере. Задайте пароль, чтобы подтвердить почту и войти.'
        : 'Задайте пароль для аккаунта Math Platform.'}</p>}
      {mode === 'change' && <p>Пароль для аккаунта <strong>{account?.email}</strong> действует во всех разделах Math Platform. После смены пароля потребуется заново войти на других устройствах.</p>}
      {error && <p className="motion-cloud__error" role="alert">{error}</p>}
      {busy && <p className="motion-auth__status" role="status">{mode === 'verify' ? 'Проверяем сеанс…' : 'Выполняем запрос…'}</p>}
      {callbackWaiting && <p role="status">{discoveryPending
        ? 'Проверяем доступ к аккаунту…'
        : 'Сейчас не удаётся открыть ссылку. Попробуйте проверить подключение или откройте письмо позже.'}</p>}
      {mailWaiting && <p role="status">Отправка писем сейчас недоступна. Попробуйте позже.</p>}
      {formMode && !callbackWaiting && !mailWaiting && (
        <form className="motion-auth__form" onSubmit={submit}>
          {formHasEmail && <label>Почта
            <input ref={emailInput} name="email" type="email" required autoComplete="username" autoCapitalize="none"
              spellCheck={false} value={email} readOnly={busy} onChange={event => setEmail(event.target.value)} />
          </label>}
          {mode === 'sign-in' && <label>Пароль
            <input name="password" type="password" required autoComplete="current-password" readOnly={busy} />
          </label>}
          {mode === 'change' && <input type="hidden" name="email" autoComplete="username" value={account?.email ?? ''} />}
          {mode === 'change' && account?.hasPassword === true && <label>Текущий пароль
            <input name="current-password" type="password" required autoComplete="current-password" readOnly={busy} />
          </label>}
          {formHasNewPassword && <div className="motion-auth__password">
            <label>{mode === 'register' ? 'Пароль' : 'Новый пароль'}
              <input ref={newPasswordInput} key={mode} name="new-password" type="password" required readOnly={busy}
                autoComplete="new-password" aria-describedby={passwordHintId} />
            </label>
            <p className="motion-auth__hint" id={passwordHintId}>От 6 до 200 символов.</p>
          </div>}
          <button className="motion-auth__primary" type="submit" disabled={busy}>{submitLabel[formMode]}</button>
        </form>
      )}
      {mode === 'sent' && <>
        <p className="motion-auth__mail">Адрес для письма<strong>{email}</strong></p>
        <p role="status">Откройте ссылку из письма. Если оно не появилось через несколько минут, проверьте папку «Спам» и адрес почты.</p>
      </>}
      {mode === 'expired' && <p>Срок действия ссылки мог истечь. Запросите новую ссылку, чтобы войти.</p>}
      {mode === 'unverified' && <p>Попробуйте войти с вашим паролем.</p>}
      {mode === 'verify' && !busy && identity && (
        <button type="button" onClick={() => void perform(() => verify(identity))}>Проверить ещё раз</button>
      )}
      <div className="motion-cloud__actions motion-auth__options">
        {mode === 'sign-in' && mailAvailable && <>
          <button type="button" disabled={busy} onClick={() => navigate('register')}>Создать аккаунт</button>
          <button type="button" disabled={busy} onClick={() => navigate('recover')}>Забыли пароль?</button>
        </>}
        {mode === 'sent' && <>
          <button type="button" disabled={busy} onClick={() => navigate(sentFrom, 'email')}>Изменить адрес</button>
          {sentFrom === 'register' ? (
            <button type="button" disabled={busy} onClick={() => navigate('register', 'password')}>Ввести пароль и повторить</button>
          ) : (
            <button type="button" disabled={busy} onClick={() => void perform(() => sendMail('recover', email))}>Запросить письмо ещё раз</button>
          )}
        </>}
        {mode === 'expired' && mailAvailable && <button type="button" onClick={() => navigate('recover')}>Запросить новую ссылку</button>}
        {callbackWaiting && !discoveryPending && <button type="button" onClick={retryDiscovery}>Проверить подключение</button>}
        {mode !== 'sign-in' && mode !== 'change' && !busy && (
          <button type="button" onClick={account ? onClose : returnToSignIn}>{account ? 'К урокам в аккаунте' : 'Вернуться ко входу'}</button>
        )}
        {mode === 'change' && <button type="button" disabled={busy} onClick={onClose}>Отмена</button>}
      </div>
      {mode === 'sign-in' && providers.length > 0 && <div className="motion-cloud__actions motion-auth__providers">
        {providers.map(provider => <a key={provider} href={'/api/auth/' + provider + '?next=%2Fmotion%2F'}
          aria-disabled={busy} onClick={event => {
            if (busy) event.preventDefault();
            else rememberAccountReturn('provider', returnTo);
          }}>Войти через {providerNames[provider]}</a>)}
      </div>}
    </section>
  );
}
