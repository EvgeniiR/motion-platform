import { displayBuiltinTitle } from '../content/builtinLocale';
import { tr } from '../i18n/messages';
import { compileScene } from '../domain/simulation';
import { decodeLessonDocument, LATEST_LESSON_DOCUMENT_VERSION, serializeLessonDocument, type LessonDocument } from './storage';

const format = 'motion-lesson-file';
const version = 1;
const maxBytes = 4 * 1024 * 1024;
const utf8 = 'application/json;charset=utf-8';

type FileIssue = 'unreadable' | 'format' | 'newer' | 'invalid' | 'too-large' | 'download';

const messages: Record<FileIssue, readonly [string, string]> = {
  unreadable: [
    'Не удалось прочитать файл. Выберите файл .json, скачанный из «Движение и работа».',
    'Couldn’t read the file. Choose a .json file downloaded from Motion and Work.',
  ],
  format: [
    'Выберите файл урока .json, скачанный из «Движение и работа».',
    'Choose a .json lesson file downloaded from Motion and Work.',
  ],
  newer: [
    'Файл создан в более новой версии приложения. Откройте его в обновлённой версии.',
    'This file was created in a newer version of the app. Update the app to open it.',
  ],
  invalid: ['Данные урока повреждены или неполны.', 'The lesson data is corrupt or incomplete.'],
  'too-large': ['Размер файла урока должен быть не больше 4 МБ.', 'Lesson files must be 4 MB or smaller.'],
  download: [
    'Не удалось скачать файл. Проверьте настройки загрузки в браузере.',
    'Couldn’t download the file. Check your browser’s download settings.',
  ],
};

class LessonFileError extends Error {
  constructor(readonly issue: FileIssue) {
    super(tr(...messages[issue]));
    this.name = 'LessonFileError';
  }
}

export function lessonFileErrorMessage(error: unknown): string {
  return tr(...messages[error instanceof LessonFileError ? error.issue : 'unreadable']);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validatePortableColors(doc: LessonDocument): void {
  for (const { color } of doc.lesson.scene.actors) {
    // The color picker authors hexadecimal values. SVG paint must not load resources from a file.
    if (!/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) {
      throw new LessonFileError('invalid');
    }
  }
}

function checkedVersion(input: unknown, latest: number): void {
  if (typeof input === 'number' && Number.isSafeInteger(input) && input > latest) {
    throw new LessonFileError('newer');
  }
}

export function decodeLessonFile(input: unknown): LessonDocument {
  if (!isRecord(input)) throw new LessonFileError('format');
  let payload: unknown;
  if (input.format === format) {
    checkedVersion(input.version, version);
    if (input.version !== version) throw new LessonFileError('format');
    payload = input.document;
  } else if (input.format === undefined && 'version' in input && 'lesson' in input && 'notes' in input) {
    // Earlier Motion documents, for example a draft backed up from device storage.
    payload = input;
  } else {
    throw new LessonFileError('format');
  }
  if (isRecord(payload)) checkedVersion(payload.version, LATEST_LESSON_DOCUMENT_VERSION);
  try {
    const doc = decodeLessonDocument(payload);
    validatePortableColors(doc);
    compileScene(doc.lesson);
    return doc;
  } catch {
    throw new LessonFileError('invalid');
  }
}

export async function readLessonFile(file: File): Promise<LessonDocument> {
  if (file.size > maxBytes) throw new LessonFileError('too-large');
  let raw: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    raw = JSON.parse(text);
  } catch {
    throw new LessonFileError('unreadable');
  }
  return decodeLessonFile(raw);
}

export function encodeLessonFile(doc: LessonDocument): Blob {
  let text: string;
  try {
    const document = serializeLessonDocument(doc);
    validatePortableColors(document);
    text = JSON.stringify({ format, version, document });
  } catch {
    throw new LessonFileError('invalid');
  }
  const blob = new Blob([text], { type: utf8 });
  if (blob.size > maxBytes) throw new LessonFileError('too-large');
  return blob;
}

function filename(title: string): string {
  const safeTitle = title.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  const shortTitle = Array.from(safeTitle).slice(0, 56).join('').replace(/[ .]+$/g, '');
  return shortTitle ? 'motion-' + shortTitle + '.json' : 'motion-lesson.json';
}

export function downloadLessonFile(doc: LessonDocument): void {
  downloadFile(encodeLessonFile(doc), filename(displayBuiltinTitle(doc.lesson.id, doc.lesson.title)));
}

export function downloadDraftBackup(raw: string): void {
  if (/[\uD800-\uDFFF]/u.test(raw)) {
    // UTF-8 encoding would replace unpaired UTF-16 code units in corrupted data.
    const bytes = new Uint8Array((raw.length + 1) * 2);
    const codeUnits = new DataView(bytes.buffer);
    codeUnits.setUint16(0, 0xFEFF, true);
    for (let index = 0; index < raw.length; index += 1) {
      codeUnits.setUint16((index + 1) * 2, raw.charCodeAt(index), true);
    }
    downloadFile(new Blob([bytes], { type: 'text/plain;charset=utf-16le' }), 'motion-draft-backup.txt');
    return;
  }
  let json = true;
  try { JSON.parse(raw); } catch { json = false; }
  const type = json ? utf8 : 'text/plain;charset=utf-8';
  downloadFile(new Blob([raw], { type }), json ? 'motion-draft-backup.json' : 'motion-draft-backup.txt');
}

function downloadFile(blob: Blob, name: string): void {
  const link = document.createElement('a');
  let url: string | undefined;
  try {
    url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
  } catch {
    throw new LessonFileError('download');
  } finally {
    link.remove();
    // Allow the browser time to start reading the download before freeing the URL.
    const downloadUrl = url;
    if (downloadUrl) window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  }
}
