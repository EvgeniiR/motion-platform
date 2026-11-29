import { tr } from '../i18n/messages';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { authProviders, CloudError, isAccountChange, type Account, type AuthCapabilities, type createCloudClient,
  type SessionIdentity } from './client';
import { providerSignInUrl, rememberAccountReturn, type AccountReturn, type AccountLink, type ProviderReturn } from './accountLink';

const legacyProviders = authProviders.filter(provider =>
  import.meta.env.VITE_MOTION_AUTH_PROVIDERS?.split(',').some((name: string) => name.trim() === provider));

type Mode = 'sign-in' | 'register' | 'recover' | 'sent' | 'confirm' | 'reset'
  | 'expired' | 'verify' | 'unverified' | 'change';

const titles = {
  'sign-in': ['Вход в Math Platform', 'Sign in to Math Platform'],
  register: ['Создать аккаунт', 'Create an account'],
  recover: ['Восстановить доступ', 'Reset your password'],
  sent: ['Проверьте почту', 'Check your email'],
  confirm: ['Подтвердите почту', 'Confirm your email'],
  reset: ['Задайте новый пароль', 'Set a new password'],
  expired: ['Ссылка недействительна', 'This link is invalid'],
  verify: ['Проверка сеанса', 'Checking your session'],
  unverified: ['Не удалось подтвердить вход', 'Couldn’t confirm sign-in'],
  change: ['Изменить пароль', 'Change password'],
} as const satisfies Record<Mode, readonly [string, string]>;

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
    if (failure.code === 'bad-email') return tr('Проверьте адрес электронной почты.', 'Check your email address.');
    if (failure.code === 'bad-credentials') return mode === 'change'
      ? tr('Текущий пароль введён неверно.', 'Your current password is incorrect.')
      : tr('Проверьте адрес почты и пароль.', 'Check your email address and password.');
    if (failure.code === 'weak-password' || failure.code === 'bad-password') {
      return tr('Введите пароль длиной от 6 до 200 символов.', 'Use a password of 6 to 200 characters.');
    }
    if (failure.code === 'session-check-failed') return tr('Не удалось подтвердить вход. Попробуйте ещё раз.', 'Couldn’t confirm sign-in. Try again.');
    if (failure.code === 'email-unavailable') return tr('Отправка писем сейчас недоступна. Попробуйте позже.', 'Email delivery is unavailable. Try again later.');
    if (failure.code === 'offline') return tr('Связь с платформой прервалась. Попробуйте ещё раз.', 'The connection to Math Platform was lost. Try again.');
    if (failure.status === 429) return tr('Слишком много попыток. Попробуйте чуть позже.', 'Too many attempts. Try again in a moment.');
  }
  return tr('Не удалось завершить действие. Попробуйте ещё раз.', 'This action could not be completed. Try again.');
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
    ? tr('Вход отменён. Вы можете выбрать другой способ входа.', 'Sign-in was cancelled. You can choose another way to sign in.')
    : providerOutcome === 'failed' ? tr('Не удалось завершить вход. Попробуйте ещё раз или войдите по почте и паролю.', 'Couldn’t complete sign-in. Try again or sign in with your email and password.') : '');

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
    'sign-in': tr('Войти', 'Sign in'),
    register: tr('Отправить ссылку для подтверждения', 'Send confirmation link'),
    recover: tr('Отправить ссылку', 'Send link'),
    confirm: tr('Подтвердить почту', 'Confirm email'),
    reset: tr('Сохранить пароль и войти', 'Save password and sign in'),
    change: tr('Сохранить новый пароль', 'Save new password'),
  };
  const [titleRu, titleEn] = titles[mode];
  const formMode = mode === 'sent' || mode === 'expired' || mode === 'verify' || mode === 'unverified' ? undefined : mode;

  return (
    <section className="motion-auth" aria-labelledby={headingId}>
      <h3 ref={heading} id={headingId} tabIndex={-1}>{mode === 'change' && account?.hasPassword === false ? tr('Задать пароль', 'Set password') : tr(titleRu, titleEn)}</h3>
      {mode === 'sign-in' && returnTo.destination === 'save' && <p>{tr('После входа вы вернётесь к сохранению и сможете проверить название версии и аккаунт.', 'After signing in, you can review the version name and account before saving.')}</p>}
      {mode === 'sign-in' && returnTo.destination !== 'save' && <p>{tr('Один аккаунт для «Движения и работы» и «Стереометрии». Войдите, чтобы сохранять уроки в аккаунте и открывать их на других устройствах.', 'Motion and Work uses the same Math Platform account as Stereometry. Sign in to save lessons to your account and open them on other devices.')}</p>}
      {mode === 'register' && <p>{tr('Чтобы создать аккаунт Math Platform, подтвердите адрес почты по ссылке из письма.', 'We’ll email you a link to confirm your address and finish setting up your Math Platform account.')}</p>}
      {mode === 'recover' && <p>{tr('Мы пришлём ссылку на почту, чтобы вы могли задать новый пароль.', 'We’ll email you a link to set a new password.')}</p>}
      {mode === 'confirm' && <p>{tr('Подтвердите адрес из письма, чтобы войти в свой аккаунт.', 'Confirm the email address from the message to sign in.')}</p>}
      {mode === 'reset' && <p>{elsewhere
        ? tr('Ссылка открыта в другом браузере. Задайте пароль, чтобы подтвердить почту и войти.', 'This link was opened in a different browser. Set a password to confirm your email and sign in.')
        : tr('Задайте пароль для аккаунта Math Platform.', 'Set a password for your Math Platform account.')}</p>}
      {mode === 'change' && <p>{tr('Пароль для аккаунта', 'The password for')} <strong>{account?.email}</strong>{' '}
        {tr('действует во всех разделах Math Platform. После смены пароля потребуется заново войти на других устройствах.', 'applies across Math Platform. After changing it, you’ll need to sign in again on other devices.')}</p>}
      {error && <p className="motion-cloud__error" role="alert">{error}</p>}
      {busy && <p className="motion-auth__status" role="status">{mode === 'verify' ? tr('Проверяем сеанс…', 'Checking your session…') : tr('Подождите…', 'Working…')}</p>}
      {callbackWaiting && <p role="status">{discoveryPending
        ? tr('Проверяем доступ к аккаунту…', 'Checking account access…')
        : tr('Сейчас не удаётся открыть ссылку. Проверьте подключение или откройте письмо снова чуть позже.', 'This link cannot be opened right now. Check your connection or open the email again later.')}</p>}
      {mailWaiting && <p role="status">{tr('Отправка писем сейчас недоступна. Попробуйте позже.', 'Email delivery is unavailable. Try again later.')}</p>}
      {formMode && !callbackWaiting && !mailWaiting && (
        <form className="motion-auth__form" onSubmit={submit}>
          {formHasEmail && <label>{tr('Почта', 'Email')}
            <input ref={emailInput} name="email" type="email" required autoComplete="username" autoCapitalize="none"
              spellCheck={false} value={email} readOnly={busy} onChange={event => setEmail(event.target.value)} />
          </label>}
          {mode === 'sign-in' && <label>{tr('Пароль', 'Password')}
            <input name="password" type="password" required autoComplete="current-password" readOnly={busy} />
          </label>}
          {mode === 'change' && <input type="hidden" name="email" autoComplete="username" value={account?.email ?? ''} />}
          {mode === 'change' && account?.hasPassword === true && <label>{tr('Текущий пароль', 'Current password')}
            <input name="current-password" type="password" required autoComplete="current-password" readOnly={busy} />
          </label>}
          {formHasNewPassword && <div className="motion-auth__password">
            <label>{mode === 'register' ? tr('Пароль', 'Password') : tr('Новый пароль', 'New password')}
              <input ref={newPasswordInput} key={mode} name="new-password" type="password" required readOnly={busy}
                autoComplete="new-password" aria-describedby={passwordHintId} />
            </label>
            <p className="motion-auth__hint" id={passwordHintId}>{tr('От 6 до 200 символов.', '6 to 200 characters.')}</p>
          </div>}
          <button className="motion-auth__primary" type="submit" disabled={busy}>{submitLabel[formMode]}</button>
        </form>
      )}
      {mode === 'sent' && <>
        <p className="motion-auth__mail">{tr('Адрес электронной почты', 'Email address')}<strong>{email}</strong></p>
        <p role="status">{tr('Откройте ссылку из письма. Если оно не появилось через несколько минут, проверьте папку «Спам» и адрес почты.', 'Open the link in the email. If it hasn’t arrived after a few minutes, check your spam folder and email address.')}</p>
      </>}
      {mode === 'expired' && <p>{tr('Ссылка могла устареть или уже быть использована. Можно запросить новую ссылку для смены пароля.', 'The link may have expired or already been used. You can request a new link to reset your password.')}</p>}
      {mode === 'unverified' && <p>{tr('Попробуйте войти с вашим паролем.', 'Try signing in with your password.')}</p>}
      {mode === 'verify' && !busy && identity && (
        <button type="button" onClick={() => void perform(() => verify(identity))}>{tr('Проверить ещё раз', 'Check again')}</button>
      )}
      <div className="motion-cloud__actions motion-auth__options">
        {mode === 'sign-in' && mailAvailable && <>
          <button type="button" disabled={busy} onClick={() => navigate('register')}>{tr('Создать аккаунт', 'Create an account')}</button>
          <button type="button" disabled={busy} onClick={() => navigate('recover')}>{tr('Забыли пароль?', 'Forgot password?')}</button>
        </>}
        {mode === 'sent' && <>
          <button type="button" disabled={busy} onClick={() => navigate(sentFrom, 'email')}>{tr('Изменить адрес', 'Change email address')}</button>
          {sentFrom === 'register' ? (
            <button type="button" disabled={busy} onClick={() => navigate('register', 'password')}>{tr('Отправить письмо ещё раз', 'Send another confirmation email')}</button>
          ) : (
            <button type="button" disabled={busy} onClick={() => void perform(() => sendMail('recover', email))}>{tr('Запросить письмо ещё раз', 'Send another email')}</button>
          )}
        </>}
        {mode === 'expired' && mailAvailable && <button type="button" onClick={() => navigate('recover')}>{tr('Запросить новую ссылку', 'Request a new link')}</button>}
        {callbackWaiting && !discoveryPending && <button type="button" onClick={retryDiscovery}>{tr('Проверить подключение', 'Check connection')}</button>}
        {mode !== 'sign-in' && mode !== 'change' && !busy && (
          <button type="button" onClick={account ? onClose : returnToSignIn}>{account ? tr('К урокам в аккаунте', 'Back to your account lessons') : tr('Вернуться ко входу', 'Back to sign-in')}</button>
        )}
        {mode === 'change' && <button type="button" disabled={busy} onClick={onClose}>{tr('Отмена', 'Cancel')}</button>}
      </div>
      {mode === 'sign-in' && providers.length > 0 && <div className="motion-cloud__actions motion-auth__providers">
        {providers.map(provider => <a key={provider} href={providerSignInUrl(provider)}
          aria-disabled={busy} onClick={event => {
            if (busy) event.preventDefault();
            else rememberAccountReturn('provider', returnTo);
          }}>{tr('Войти через {{0}}', 'Sign in with {{0}}', provider === 'google' ? 'Google' : tr('Яндекс ID', 'Yandex ID'))}</a>)}
      </div>}
    </section>
  );
}
