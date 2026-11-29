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
      <Icon name="file" />Скачать исходный черновик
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
      <h2 id={title}>Не удалось открыть черновик</h2>
      <p role="alert">Эта версия приложения не может прочитать черновик. Продолжите с открытым уроком, чтобы сохранить исходные данные в разделе «Мои задачи».</p>
    </div>
    <div className="draft-recovery__actions">
      <DraftDownload raw={raw} />
      <button className="wb-primary" type="button" disabled={continuing} onClick={onContinue}>Сохранить копию и продолжить</button>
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
    device: 'Копия сохранена в разделе «Мои задачи».',
    account: 'Копия сохранена в аккаунте.',
    file: 'Файл передан браузеру. Дождитесь скачивания, прежде чем открыть черновик устройства.',
  };
  return <section className="draft-recovery draft-conflict" aria-labelledby={title}>
    <div className="draft-recovery__summary">
      <h2 id={title}>Черновик изменился в другой вкладке</h2>
      <p role="alert">{conflict.persisted
        ? 'Ваши правки восстановятся при перезагрузке этой вкладки.'
        : 'Браузер не смог сохранить правки этой вкладки. Сохраните копию или скачайте файл перед перезагрузкой.'}</p>
      {conflict.copy && <p role="status">{copyMessage[conflict.copy]}</p>}
    </div>
    <div className="draft-recovery__actions">
      <button className="wb-primary" type="button" onClick={onSave}>Сохранить копию</button>
      <button className="wb-secondary" type="button" onClick={onDownload}><Icon name="file" />Скачать файл урока</button>
      {conflict.copy && <button className="wb-secondary" type="button" onClick={onOpenDraft}>Открыть черновик устройства</button>}
      {conflict.error && <p className="draft-recovery-error" role="alert">{conflict.error}</p>}
    </div>
  </section>;
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function DraftBackups({ backups }: { backups: ReturnType<typeof listDraftBackups> }) {
  const title = useId();
  if (!backups.length) return null;
  return <section className="draft-backups" aria-labelledby={title}>
    <h3 id={title}>Копии непрочитанных черновиков</h3>
    <ul>
      {backups.map(backup => <DraftBackup key={backup.id} backup={backup} />)}
    </ul>
  </section>;
}

function DraftBackup({ backup }: { backup: ReturnType<typeof listDraftBackups>[number] }) {
  const label = useId();
  return <li>
    <span id={label}>Копия от {dateFormat.format(backup.savedAt)}</span>
    <DraftDownload raw={backup.raw} describedBy={label} />
  </li>;
}
