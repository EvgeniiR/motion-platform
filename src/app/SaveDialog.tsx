import { tr } from '../i18n/messages';
import { useId, useRef, useState, type FormEvent } from 'react';
import { displayBuiltinTitle } from '../content/builtinLocale';
import { cloudErrorMessage, type CloudConnection } from '../cloud/CloudLibrary';
import { isAccountChange } from '../cloud/client';
import { LessonFileDownload } from '../library/LessonFiles';
import { saveLesson, saveLessonCopy, type AccountDeviceWorkspace, type LessonDocument } from '../library/storage';
import { storageErrorMessage } from '../library/storageMessages';
import { TextField } from './Fields';
import { Dialog } from './ui';
import './workspaceNavigation.css';

type Destination = 'device' | 'account';

export interface SaveFields {
  name: string;
  destination: Destination;
}

// A retry of the same named copy uses the same create-only request in the current tab.
export type SaveAttempts = WeakMap<LessonDocument, Map<string, string>>;

interface SaveProps {
  doc: LessonDocument;
  deviceWorkspace?: AccountDeviceWorkspace;
  cloud: CloudConnection;
  initial?: SaveFields;
  conflict?: boolean;
  attempts: SaveAttempts;
  onClose: () => void;
  onSignIn: (title: string) => void;
  onSaved: (destination: Destination) => void;
  onDownloaded?: () => void;
}

export default function SaveDialog({
  doc, deviceWorkspace, cloud, initial, conflict, attempts, onClose, onSignIn, onSaved, onDownloaded,
}: SaveProps) {
  const originalTitle = doc.lesson.title;
  const displayedTitle = displayBuiltinTitle(doc.lesson.id, originalTitle);
  const [name, setName] = useState(initial && initial.name !== originalTitle ? initial.name : displayedTitle);
  const [destination, setDestination] = useState<Destination>(initial?.destination ?? 'device');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const radioId = useId();
  const { connection, session, paused } = cloud;
  const proposedTitle = name.trim();
  const usesDefaultTitle = proposedTitle === displayedTitle;
  const title = usesDefaultTitle ? originalTitle : proposedTitle;

  function choose(next: Destination) {
    setDestination(next);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    setError('');
    if (!title) { setError(tr('Введите название версии.', 'Enter a name for this version.')); return; }
    const named = { ...doc, lesson: { ...doc.lesson, title } };
    if (destination === 'device') {
      saving.current = true;
      if (conflict) setBusy(true);
      try {
        if (conflict) await saveLessonCopy(named);
        else saveLesson(named, undefined, deviceWorkspace);
        onSaved('device');
      } catch (error) {
        setError(storageErrorMessage(error));
      } finally {
        saving.current = false;
        if (conflict) setBusy(false);
      }
      return;
    }
    if (!connection || !session || paused) {
      onSignIn(usesDefaultTitle ? originalTitle : name);
      return;
    }

    saving.current = true;
    setBusy(true);
    try {
      const pending = attempts.get(doc) ?? new Map<string, string>();
      const key = JSON.stringify([session.uid, title]);
      const id = pending.get(key) ?? crypto.randomUUID();
      pending.set(key, id);
      attempts.set(doc, pending);

      await connection.client.mutate(session, { kind: 'lesson', id, revision: null, document: named });
      pending.delete(key);
      onSaved('account');
    } catch (failure) {
      if (isAccountChange(failure)) {
        setError(tr('Вы вошли заново или сменили аккаунт. Проверьте, в каком аккаунте сохранится версия.', 'Your sign-in changed. Check which account will receive the saved version.'));
        void cloud.checkAccount().catch(() => {});
      } else {
        setError(cloudErrorMessage(failure));
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const fileDocument = { ...doc, lesson: { ...doc.lesson, title: title || originalTitle } };
  return <Dialog title={tr('Сохранить урок', 'Save lesson')} onClose={() => { if (!saving.current) onClose(); }}>
    <form className="wb-dialog-form wb-save-form" onSubmit={event => void submit(event)} aria-busy={busy || undefined}>
      <fieldset className="wb-save-fields" disabled={busy}>
        <TextField label={tr('Название версии', 'Version name')} value={name} set={setName}/>
        {(connection || destination === 'account') && <fieldset className="wb-save-destinations">
          <legend>{tr('Куда сохранить', 'Where to save')}</legend>
          <div className="wb-save-choices">
            <label>
              <input type="radio" name={radioId} checked={destination === 'device'} onChange={() => choose('device')}/>
              {tr('На устройстве', 'On this device')}
            </label>
            <label>
              <input type="radio" name={radioId} checked={destination === 'account'} onChange={() => choose('account')}/>
              {tr('В аккаунте', 'In my account')}
            </label>
          </div>
        </fieldset>}
      </fieldset>
      <p className="wb-hint wb-save-destination-note">
        {destination === 'device' ? (deviceWorkspace
          ? tr('Локальная копия будет доступна после входа в этот аккаунт.', 'The local copy will be available after signing back in to this account.')
          : conflict
          ? tr('Сохраните правки этой вкладки отдельной версией в библиотеке.', 'Save this tab’s changes as a separate version in your library.')
          : tr('Условие и решение сохранятся в библиотеке этого браузера.', 'The problem and solution will be saved in this browser’s library.'))
          : !connection ? (cloud.checking ? tr('Проверяем хранилище аккаунта…', 'Checking account storage…') : tr('Хранилище аккаунта сейчас недоступно.', 'Account storage is currently unavailable.'))
          : paused ? tr('Откройте настройки аккаунта и возобновите доступ, чтобы сохранить версию.', 'Open your account and resume access to save this version.')
          : session ? <>{tr('Личная версия в аккаунте', 'Private version in the account')} <strong>{session.email}</strong>.</>
          : tr('Войдите в Math Platform, чтобы сохранить версию в аккаунте.', 'Sign in to Math Platform to save a version in your account.')}
      </p>
      {error && <p role="alert" className="wb-error">{error}</p>}
      <div className="wb-dialog-actions">
        <button type="button" className="wb-secondary" disabled={busy} onClick={onClose}>{tr('Отмена', 'Cancel')}</button>
        <button className="wb-primary" disabled={busy || (destination === 'account' && !connection)}>
          {busy ? tr('Сохраняем…', 'Saving…') : destination === 'account' && paused ? tr('Открыть аккаунт', 'Open account')
            : destination === 'account' && !session ? tr('Войти в аккаунт', 'Sign in') : tr('Сохранить версию', 'Save version')}
        </button>
      </div>
    </form>
    <LessonFileDownload className="wb-save-file" doc={fileDocument} onDownload={onDownloaded} />
  </Dialog>;
}
