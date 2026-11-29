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
          setStatus(tr('Файл передан браузеру для скачивания.', 'The file was sent to your browser for download.'));
          onDownload?.();
        } catch (err) {
          setError(lessonFileErrorMessage(err));
        }
      }}>{tr('Скачать файл урока', 'Download lesson file')}</button>
      <p className="lesson-file-hint" id={hint}>{tr(
        'Личный файл содержит условие, сцену с пробными значениями и все записи в тетради.',
        'A lesson file includes the problem, the scene with its trial values, and all notebook entries.',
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
