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
