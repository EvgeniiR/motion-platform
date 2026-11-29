import { useState, type FormEvent } from 'react';
import { Dialog } from '../app/ui';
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (needsConfirmation && !confirmed)) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm({ removeCopies, removeGuest: removeCopies && removeGuest });
    } catch (failure) {
      setError(failure instanceof LessonStorageError
        ? 'Не удалось оставить последние правки. ' + storageErrorMessage(failure)
        : 'Выход не подтверждён. ' + cloudErrorMessage(failure));
      setBusy(false);
    }
  }

  return <Dialog title="Выход из аккаунта" onClose={() => { if (!busy) onClose(); }}>
    <form className="wb-dialog-form wb-sign-out" onSubmit={event => void submit(event)} aria-busy={busy}>
      <p>Аккаунт <strong>{account.email}</strong></p>
      <fieldset disabled={busy}>
        <legend>Копии уроков в этом браузере</legend>
        <label><input type="radio" name="account-device" checked={removeCopies} onChange={() => {
          setRemoveCopies(true);
          setConfirmed(false);
        }}/><span><strong>Общее устройство</strong><small>Удалить локальные копии этого аккаунта. Уроки в аккаунте и другие уроки на устройстве сохранятся.</small></span></label>
        <label><input type="radio" name="account-device" checked={!removeCopies} onChange={() => {
          setRemoveCopies(false);
          setConfirmed(false);
        }}/><span><strong>Личный компьютер</strong><small>Оставить копии на устройстве до следующего входа в этот аккаунт.</small></span></label>
      </fieldset>
      {removeCopies && legacy && <label><input type="checkbox" checked={removeGuest} disabled={busy} onChange={event => {
        setRemoveGuest(event.target.checked);
        setConfirmed(false);
      }}/>Убрать также открытый локальный черновик «{legacy.lesson.title}»</label>}
      {current && (needsConfirmation || !currentSaved) && <div role="group" aria-label={'Локальный черновик аккаунта «' + current.lesson.title + '»'}>
        <LessonFileDownload doc={current}/>
      </div>}
      {needsConfirmation && <>
        <p>Перед выходом сохраните нужные правки в аккаунте или скачайте урок на личный носитель. Проверьте открытые вкладки.</p>
        {removeGuest && legacy && <div role="group" aria-label={'Локальный черновик «' + legacy.lesson.title + '»'}>
          <LessonFileDownload doc={legacy}/>
        </div>}
        <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>
          Подтверждаю удаление локальных копий с правками</label>
      </>}
      {error && <p className="wb-error" role="alert">{error}</p>}
      <div className="wb-dialog-actions">
        <button type="button" className="wb-secondary" disabled={busy} onClick={onClose}>Отмена</button>
        <button className="wb-primary" disabled={busy || (needsConfirmation && !confirmed)}>
          {busy ? 'Выходим…' : removeCopies ? 'Выйти и удалить копии' : 'Выйти и оставить копии'}
        </button>
      </div>
    </form>
  </Dialog>;
}
