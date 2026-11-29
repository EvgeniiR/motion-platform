import { tr } from '../i18n/messages';
import { useState, type FormEvent } from 'react';
import { Dialog } from '../app/ui';
import { displayBuiltinTitle } from '../content/builtinLocale';
import { LessonFileDownload } from '../library/LessonFiles';
import { LessonStorageError, type LessonDocument } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { cloudErrorMessage } from './CloudLibrary';
import type { Account } from './client';

export interface SignOutChoice {
  removeCopies: boolean;
  removeGuest: boolean;
}

export function SignOutDialog({ account, current, currentSaved, legacy, onClose, onConfirm }: {
  account: Account;
  current?: LessonDocument;
  currentSaved: boolean;
  legacy?: LessonDocument;
  onClose: () => void;
  onConfirm: (choice: SignOutChoice) => Promise<void>;
}) {
  const [removeCopies, setRemoveCopies] = useState(true);
  const [removeGuest, setRemoveGuest] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsConfirmation = removeCopies;
  const draftTitle = legacy ? displayBuiltinTitle(legacy.lesson.id, legacy.lesson.title) : '';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (needsConfirmation && !confirmed)) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm({ removeCopies, removeGuest: removeCopies && removeGuest });
    } catch (failure) {
      setError(failure instanceof LessonStorageError
        ? tr('Не удалось оставить последние правки. {{0}}', 'Your latest edits could not be kept. {{0}}', storageErrorMessage(failure))
        : tr('Выход не подтверждён. {{0}}', 'Sign-out could not be confirmed. {{0}}', cloudErrorMessage(failure)));
      setBusy(false);
    }
  }

  return <Dialog title={tr('Выход из аккаунта', 'Sign out')} onClose={() => { if (!busy) onClose(); }}>
    <form className="wb-dialog-form wb-sign-out" onSubmit={event => void submit(event)} aria-busy={busy}>
      <p>{tr('Аккаунт', 'Account')} <strong>{account.email}</strong></p>
      <fieldset disabled={busy}>
        <legend>{tr('Копии уроков в этом браузере', 'Lesson copies in this browser')}</legend>
        <label><input type="radio" name="account-device" checked={removeCopies} onChange={() => {
          setRemoveCopies(true);
          setConfirmed(false);
        }}/><span><strong>{tr('Общее устройство', 'Shared device')}</strong><small>{tr('Удалить локальные копии этого аккаунта. Уроки в аккаунте и другие уроки на устройстве сохранятся.', 'Remove this account’s local copies. Lessons saved to your account and other lessons on this device will stay available.')}</small></span></label>
        <label><input type="radio" name="account-device" checked={!removeCopies} onChange={() => {
          setRemoveCopies(false);
          setConfirmed(false);
        }}/><span><strong>{tr('Личный компьютер', 'Personal device')}</strong><small>{tr('Оставить копии на устройстве до следующего входа в этот аккаунт.', 'Keep the copies on this device for the next time you sign in.')}</small></span></label>
      </fieldset>
      {removeCopies && legacy && <label><input type="checkbox" checked={removeGuest} disabled={busy} onChange={event => {
        setRemoveGuest(event.target.checked);
        setConfirmed(false);
      }}/>{tr('Убрать также открытый локальный черновик «{{0}}»', 'Also remove the open device draft “{{0}}”', draftTitle)}</label>}
      {current && (needsConfirmation || !currentSaved) && <div role="group" aria-label={tr('Локальный черновик аккаунта «{{0}}»', 'Account draft on this device “{{0}}”', displayBuiltinTitle(current.lesson.id, current.lesson.title))}>
        <LessonFileDownload doc={current}/>
      </div>}
      {needsConfirmation && <>
        <p>{tr('Перед выходом сохраните нужные правки в аккаунте или скачайте урок на личный носитель. Проверьте открытые вкладки.', 'Before signing out, save any edits you need to your account or download the lesson to a personal device. Check any other open tabs.')}</p>
        {removeGuest && legacy && <div role="group" aria-label={tr('Локальный черновик «{{0}}»', 'Draft on this device “{{0}}”', draftTitle)}>
          <LessonFileDownload doc={legacy}/>
        </div>}
        <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>
          {tr('Подтверждаю удаление локальных копий с правками', 'I confirm that local copies and their edits can be removed')}</label>
      </>}
      {error && <p className="wb-error" role="alert">{error}</p>}
      <div className="wb-dialog-actions">
        <button type="button" className="wb-secondary" disabled={busy} onClick={onClose}>{tr('Отмена', 'Cancel')}</button>
        <button className="wb-primary" disabled={busy || (needsConfirmation && !confirmed)}>
          {busy ? tr('Выходим…', 'Signing out…') : removeCopies ? tr('Выйти и удалить копии', 'Sign out and remove copies') : tr('Выйти и оставить копии', 'Sign out and keep copies')}
        </button>
      </div>
    </form>
  </Dialog>;
}
