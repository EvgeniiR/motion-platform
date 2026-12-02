import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { useId, useState } from 'react';
import { Icon } from '../app/ui';
import { downloadDraftBackup, lessonFileErrorMessage } from './lessonFile';
import type { listDraftBackups } from './storage';
import './draftRecovery.css';

function DraftDownload({ raw, describedBy }: { raw: string; describedBy?: string }) {
  const [error, setError] = useState('');
  function download() {
    try {
      downloadDraftBackup(raw);
      setError('');
    } catch (failure) {
      setError(lessonFileErrorMessage(failure));
    }
  }

  return <>
    <button className="wb-secondary" type="button" aria-describedby={describedBy} onClick={download}>
      <Icon name="file" />{tr('Скачать исходный черновик', 'Download original draft')}
    </button>
    {error && <p className="draft-recovery-error" role="alert">{error}</p>}
  </>;
}

export function DraftRecovery({ raw, error, continuing, onContinue }: {
  raw: string;
  error: string;
  continuing: boolean;
  onContinue: () => void;
}) {
  const title = useId();
  return <section className="draft-recovery" aria-labelledby={title}>
    <div className="draft-recovery__summary">
      <h2 id={title}>{tr('Не удалось открыть черновик', 'Couldn’t open the draft')}</h2>
      <p role="alert">{tr(
        'Эта версия приложения не может открыть черновик. Можно сохранить его копию в разделе «Мои задачи» и продолжить с открытым уроком.',
        'This version of the app can’t open the draft. You can back it up in My lessons and continue with the lesson that is open.',
      )}</p>
    </div>
    <div className="draft-recovery__actions">
      <DraftDownload raw={raw} />
      <button className="wb-primary" type="button" disabled={continuing} onClick={onContinue}>{tr('Сохранить копию и продолжить', 'Save a copy and continue')}</button>
      {error && <p className="draft-recovery-error" role="alert">{error}</p>}
    </div>
  </section>;
}

export interface DraftConflict {
  persisted: boolean;
  wasPersisted: boolean;
  copy?: 'device' | 'account' | 'file';
  error?: string;
}

export function UnsavedDraftRecovery({ error, onRetry, onDownload }: {
  error: string;
  onRetry: () => void;
  onDownload: () => void;
}) {
  const title = useId();
  return <section className="draft-recovery" aria-labelledby={title}>
    <div className="draft-recovery__summary">
      <h2 id={title}>{tr('Правки черновика не сохранены', 'Draft changes are unsaved')}</h2>
      <p role="alert">{error && error + ' '}{tr(
        'Последние правки останутся в этой вкладке до её закрытия или перезагрузки.',
        'Your latest changes are only available in this tab until you close or reload it.',
      )}</p>
    </div>
    <div className="draft-recovery__actions">
      <button className="wb-primary" type="button" onClick={onRetry}>{tr('Повторить сохранение', 'Retry saving')}</button>
      <button className="wb-secondary" type="button" onClick={onDownload}><Icon name="file" />{tr('Скачать файл урока', 'Download lesson file')}</button>
    </div>
  </section>;
}

export function DraftConflictRecovery({ conflict, onSave, onDownload, onOpenDraft }: {
  conflict: DraftConflict;
  onSave: () => void;
  onDownload: () => void;
  onOpenDraft: () => void;
}) {
  const title = useId();
  const copyMessage = {
    device: tr('Копия сохранена в разделе «Мои задачи».', 'Copy saved in My lessons.'),
    account: tr('Копия сохранена в аккаунте.', 'Copy saved to your account.'),
    file: tr('Дождитесь скачивания файла и затем откройте черновик на устройстве.', 'Wait for the download to finish, then open the draft on this device.'),
  };
  return <section className="draft-recovery draft-conflict" aria-labelledby={title}>
    <div className="draft-recovery__summary">
      <h2 id={title}>{tr('Черновик изменился в другой вкладке', 'The draft changed in another tab')}</h2>
      <p role="alert">{conflict.persisted
        ? tr('Ваши правки восстановятся при перезагрузке этой вкладки.', 'Reloading this tab will restore your edits.')
        : tr('Браузер не смог сохранить правки этой вкладки. Сохраните копию или скачайте файл перед перезагрузкой.', 'The browser couldn’t save this tab’s edits. Save a copy or download the file before reloading.')}</p>
      {conflict.copy && <p role="status">{copyMessage[conflict.copy]}</p>}
    </div>
    <div className="draft-recovery__actions">
      <button className="wb-primary" type="button" onClick={onSave}>{tr('Сохранить копию', 'Save a copy')}</button>
      <button className="wb-secondary" type="button" onClick={onDownload}><Icon name="file" />{tr('Скачать файл урока', 'Download lesson file')}</button>
      {conflict.copy && <button className="wb-secondary" type="button" onClick={onOpenDraft}>{tr('Открыть черновик на устройстве', 'Open the draft on this device')}</button>}
      {conflict.error && <p className="draft-recovery-error" role="alert">{conflict.error}</p>}
    </div>
  </section>;
}

export function DraftBackups({ backups }: { backups: ReturnType<typeof listDraftBackups> }) {
  const title = useId();
  if (!backups.length) return null;
  return <section className="draft-backups" aria-labelledby={title}>
    <h3 id={title}>{tr('Копии черновиков, которые не удалось открыть', 'Backups of drafts that couldn’t be opened')}</h3>
    <ul>
      {backups.map(backup => <DraftBackup key={backup.id} backup={backup} />)}
    </ul>
  </section>;
}

function DraftBackup({ backup }: { backup: ReturnType<typeof listDraftBackups>[number] }) {
  const label = useId();
  const dateFormat = new Intl.DateTimeFormat(appLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  return <li>
    <span id={label}>{tr('Копия от {{0}}', 'Backup from {{0}}', dateFormat.format(backup.savedAt))}</span>
    <DraftDownload raw={backup.raw} describedBy={label} />
  </li>;
}
