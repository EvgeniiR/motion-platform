import { tr } from '../i18n/messages';
import { useId, useRef, useState, type RefObject } from 'react';
import { downloadLessonFile, lessonFileErrorMessage } from './lessonFile';
import type { LessonDocument } from './storage';
import './lessonFiles.css';

export function LessonFileDownload({ doc, className, onDownload }: {
  doc: LessonDocument; className?: string; onDownload?: () => void;
}) {
  const hint = useId();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  return (
    <div className={['lesson-file-download', className].filter(Boolean).join(' ')}>
      <button className="wb-secondary" type="button" aria-describedby={hint} onClick={() => {
        setStatus('');
        setError('');
        try {
          downloadLessonFile(doc);
          setStatus(tr('Проверьте список загрузок в браузере.', 'Check your browser’s downloads.'));
          onDownload?.();
        } catch (err) {
          setError(lessonFileErrorMessage(err));
        }
      }}>{tr('Скачать файл урока', 'Download lesson file')}</button>
      <p className="lesson-file-hint" id={hint}>{tr(
        'В файле сохраняются условие, сцена с пробными значениями, записи в тетради и набор вариантов, если он есть.',
        'The file includes the problem statement, the scene with its trial values, notebook entries, and any saved set of variants.',
      )}</p>
      <p className="lesson-file-status" role="status">{status}</p>
      {error && <p className="lesson-library__notice" role="alert">{error}</p>}
    </div>
  );
}

export function LessonFilePicker({ button, onFile, status, error }: {
  button: RefObject<HTMLButtonElement | null>;
  onFile: (file: File) => void;
  status: string;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="lesson-file-picker">
      <button className="wb-secondary" type="button" ref={button}
        onClick={() => input.current?.click()}>
        {tr('Открыть файл урока', 'Open lesson file')}
      </button>
      <input type="file" accept=".json,application/json" aria-label={tr('Файл урока', 'Lesson file')} ref={input} hidden onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onFile(file);
      }} />
      <p className="lesson-file-status" role="status">{status}</p>
      {error && <p className="lesson-library__notice" role="alert">{error}</p>}
    </div>
  );
}
