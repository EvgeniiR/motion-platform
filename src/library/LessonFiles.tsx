import { useId, useRef, useState, type RefObject } from 'react';
import { downloadLessonFile, lessonFileErrorMessage } from './lessonFile';
import type { LessonDocument } from './storage';
import './lessonFiles.css';

const personalFileContents =
  'Личный файл содержит условие, сцену с пробными значениями и все записи в тетради.';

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
          setStatus('Файл передан браузеру для скачивания.');
          onDownload?.();
        } catch (err) {
          setError(lessonFileErrorMessage(err));
        }
      }}>Скачать файл урока</button>
      <p className="lesson-file-hint" id={hint}>{personalFileContents}</p>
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
        Открыть файл урока
      </button>
      <input type="file" accept=".json,application/json" aria-label="Файл урока" ref={input} hidden onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onFile(file);
      }} />
      <p className="lesson-file-status" role="status">{status}</p>
      {error && <p className="lesson-library__notice" role="alert">{error}</p>}
    </div>
  );
}
