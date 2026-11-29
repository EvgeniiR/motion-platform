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
        'Эта версия приложения не может прочитать черновик. Продолжите с открытым уроком, чтобы сохранить исходные данные в разделе «Мои задачи».',
        'This version of the app can’t read the draft. Continue with the open lesson to save the original draft in My lessons.',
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
    file: tr('Файл передан браузеру. Дождитесь скачивания, прежде чем открыть черновик устройства.', 'The file was sent to your browser. Wait for the download before opening the draft on this device.'),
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
      {conflict.copy && <button className="wb-secondary" type="button" onClick={onOpenDraft}>{tr('Открыть черновик устройства', 'Open the draft on this device')}</button>}
      {conflict.error && <p className="draft-recovery-error" role="alert">{conflict.error}</p>}
    </div>
  </section>;
}

export function DraftBackups({ backups }: { backups: ReturnType<typeof listDraftBackups> }) {
  const title = useId();
  if (!backups.length) return null;
  return <section className="draft-backups" aria-labelledby={title}>
    <h3 id={title}>{tr('Копии непрочитанных черновиков', 'Backups of unreadable drafts')}</h3>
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
