import { useId, useRef, useState, type FormEvent } from 'react';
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
  const [name, setName] = useState(initial?.name ?? doc.lesson.title);
  const [destination, setDestination] = useState<Destination>(initial?.destination ?? 'device');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const radioId = useId();
  const { connection, session, paused } = cloud;

  function choose(next: Destination) {
    setDestination(next);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const title = name.trim();
    setError('');
    if (!title) { setError('Введите название версии.'); return; }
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
    if (!connection || !session || paused) { onSignIn(name); return; }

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
        setError('Сеанс аккаунта изменился. Проверьте аккаунт перед сохранением.');
        void cloud.checkAccount().catch(() => {});
      } else {
        setError(cloudErrorMessage(failure));
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const title = name.trim() || doc.lesson.title;
  const fileDocument = { ...doc, lesson: { ...doc.lesson, title } };
  return <Dialog title="Сохранить урок" onClose={() => { if (!saving.current) onClose(); }}>
    <form className="wb-dialog-form wb-save-form" onSubmit={event => void submit(event)} aria-busy={busy || undefined}>
      <fieldset className="wb-save-fields" disabled={busy}>
        <TextField label="Название версии" value={name} set={setName}/>
        {(connection || destination === 'account') && <fieldset className="wb-save-destinations">
          <legend>Куда сохранить</legend>
          <div className="wb-save-choices">
            <label>
              <input type="radio" name={radioId} checked={destination === 'device'} onChange={() => choose('device')}/>
              На устройстве
            </label>
            <label>
              <input type="radio" name={radioId} checked={destination === 'account'} onChange={() => choose('account')}/>
              В аккаунте
            </label>
          </div>
        </fieldset>}
      </fieldset>
      <p className="wb-hint wb-save-destination-note">
        {destination === 'device' ? (deviceWorkspace
          ? 'Локальная копия будет доступна после входа в этот аккаунт.'
          : conflict
          ? 'Сохраните правки этой вкладки отдельной версией в библиотеке.'
          : 'Условие и решение сохранятся в библиотеке этого браузера.')
          : !connection ? (cloud.checking ? 'Проверяем хранилище аккаунта…' : 'Хранилище аккаунта сейчас недоступно.')
          : paused ? 'Возобновите доступ к аккаунту, чтобы сохранить версию.'
          : session ? <>Приватная версия в аккаунте <strong>{session.email}</strong>.</>
          : 'Войдите в Math Platform, чтобы сохранить приватную версию.'}
      </p>
      {error && <p role="alert" className="wb-error">{error}</p>}
      <div className="wb-dialog-actions">
        <button type="button" className="wb-secondary" disabled={busy} onClick={onClose}>Отмена</button>
        <button className="wb-primary" disabled={busy || (destination === 'account' && !connection)}>
          {busy ? 'Сохраняем…' : destination === 'account' && paused ? 'К аккаунту'
            : destination === 'account' && !session ? 'Войти в аккаунт' : 'Сохранить версию'}
        </button>
      </div>
    </form>
    <LessonFileDownload className="wb-save-file" doc={fileDocument} onDownload={onDownloaded} />
  </Dialog>;
}
