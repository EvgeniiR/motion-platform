import { expect, it } from 'vitest';
import { catalog } from '../content/catalog';
import { solve } from '../solver/solve';
import { decodeLessonFile, encodeLessonFile, readLessonFile } from './lessonFile';
import { LATEST_LESSON_DOCUMENT_VERSION, type LessonDocument } from './storage';

const legacy: LessonDocument = {
  version: 1,
  lesson: catalog[0],
  notes: [{ id: 'note', text: '  Первое решение\n', at: '2/7' }],
  statementOverride: ' Авторское условие\n',
};

it('reads earlier Motion documents and preserves exact authored wording', async () => {
  const file = new File([JSON.stringify(legacy)], 'legacy.json');
  const current = { ...legacy, version: 2 };
  expect(await readLessonFile(file)).toEqual(current);
  expect(decodeLessonFile(JSON.parse(await encodeLessonFile(legacy).text()))).toEqual(current);
});

it('distinguishes newer files and rejects public snapshots', () => {
  const envelope = { format: 'motion-lesson-file', version: 1, document: legacy };
  expect(() => decodeLessonFile({ ...envelope, version: 2 })).toThrow('более новой версии');
  expect(() => decodeLessonFile({ ...envelope, document: { ...legacy, version: LATEST_LESSON_DOCUMENT_VERSION + 1 } })).toThrow('более новой версии');
  expect(() => decodeLessonFile({ ...legacy, format: 'motion-task-snapshot' })).toThrow('Выберите файл урока');
});

it('rejects a file with decreasing authored stage times before preview', () => {
  const lesson = structuredClone(catalog[0]);
  lesson.scene.actors[0].stages.push({ id: 'later', rate: '0', start: { kind: 'time', minutes: '1' } });
  lesson.scene.actors[0].stages.push({ id: 'earlier', rate: '0', start: { kind: 'time', minutes: '0' } });
  expect(() => decodeLessonFile({ ...legacy, lesson })).toThrow('Данные урока повреждены');
});

it('rejects oversized and invalid UTF-8 files', async () => {
  const large = new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.json');
  await expect(readLessonFile(large)).rejects.toThrow('не больше 4 МБ');
  const broken = new File([Uint8Array.of(255)], 'broken.json');
  await expect(readLessonFile(broken)).rejects.toThrow('Не удалось прочитать файл');
});

it('keeps private event measurements and the original trial value through a file', async () => {
  const lesson = structuredClone(catalog.find(item => item.id === 'river-current-from-return')!);
  const trial = lesson.parameters.find(item => !item.given)!;
  trial.value = '777/200';
  const source: LessonDocument = { ...legacy, version: 2, lesson, statementOverride: undefined };
  const file = new File([await encodeLessonFile(source).text()], 'event-lesson.json');
  await expect(readLessonFile(file)).resolves.toEqual({ ...source, version: 4 });
  const opened = await readLessonFile(file);
  expect(solve(opened.lesson)).toMatchObject({ status: 'solved', answer: '3 км/ч' });
  const invalid = new File([JSON.stringify(source)], 'wrong-version.json');
  await expect(readLessonFile(invalid)).rejects.toThrow('Данные урока повреждены');
});
