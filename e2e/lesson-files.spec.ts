import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { catalog } from '../src/content/catalog';
import { DISPLAY_KEY } from '../src/display/preferences';
import { DRAFT_STORAGE_KEY, SAVED_LESSON_PREFIX, type LessonDocument } from '../src/library/storage';

const authored = (): LessonDocument => {
  const lesson = structuredClone(catalog.find(item => item.id === 'river-turn')!);
  lesson.id = 'teacher-portable-river';
  lesson.title = 'Катер на школьной доске';
  const flow = lesson.parameters.find(param => param.id === 'flow')!;
  Object.assign(flow, { given: false, value: '7/3', unit: 'km/h' });
  const speed = lesson.parameters.find(param => param.id === 'boat-speed')!;
  Object.assign(speed, { value: '25/6', unit: 'm/s' });
  return {
    version: 3,
    lesson,
    statement: {
      version: 1,
      nodes: [
        { id: 'intro', kind: 'text', text: '  До отметки Б: ' },
        { id: 'mark', kind: 'reference', reference: { kind: 'landmark', markId: 'b', field: 'coordinate' } },
        { id: 'question', kind: 'text', text: '\nСравните два этапа.  ' },
      ],
    },
    notes: [
      { id: 'formula', kind: 'formula', text: 'Черновые вычисления', formula: '  v = 25/6  ' },
      {
        id: 'table', kind: 'table', text: '', at: '5/3',
        stage: { actorId: 'boat', stageId: 'boat-turn', label: 'Катер · разворот' },
        table: {
          caption: 'Измерения ученика',
          columns: [{ id: 'x', label: 'Расстояние', unit: 'км' }],
          rows: [{ id: 'first', cells: [' 2/7 '] }],
        },
      },
    ],
  };
};

const filePayload = (content: unknown) => ({
  name: 'lesson.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(content)),
});

async function seed(page: Page, draft: LessonDocument) {
  await page.addInitScript(({ draft, draftKey, displayKey }) => {
    if (!localStorage.getItem(draftKey)) localStorage.setItem(draftKey, JSON.stringify(draft));
    localStorage.setItem(displayKey, JSON.stringify({ version: 1, theme: 'dark', size: 'larger' }));
  }, { draft, draftKey: DRAFT_STORAGE_KEY, displayKey: DISPLAY_KEY });
  await page.goto('/motion/');
  await expect(page.getByRole('heading', { name: draft.lesson.title, exact: true })).toBeVisible();
}

async function libraryOnDevice(page: Page) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click();
  return library;
}

async function readDraftAndSaves(page: Page) {
  return page.evaluate(({ draftKey, savedPrefix }) => ({
    draft: JSON.parse(localStorage.getItem(draftKey)!),
    saves: Object.keys(localStorage)
      .filter(key => key.startsWith(savedPrefix))
      .map(key => JSON.parse(localStorage.getItem(key)!).doc),
  }), { draftKey: DRAFT_STORAGE_KEY, savedPrefix: SAVED_LESSON_PREFIX });
}

const priorDraft: LessonDocument = {
  version: 2,
  lesson: { ...catalog[0], title: 'Открытый урок класса' },
  notes: [{ id: 'class-note', text: 'Решение с доски' }],
};

test('downloads an editable saved lesson and imports it on a second device with the network offline', async ({ page, browser }, testInfo) => {
  const source = authored();
  await seed(page, source);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить урок' });
  const versionName = save.getByRole('textbox', { name: 'Название версии' });
  const fileTitle = 'Версия для класса';
  await versionName.fill(fileTitle);
  const currentDownload = page.waitForEvent('download');
  await save.getByRole('button', { name: 'Скачать файл урока' }).click();
  const currentFile = await currentDownload;
  expect(currentFile.suggestedFilename()).toBe('motion-' + fileTitle + '.json');
  expect(JSON.parse(await readFile(await currentFile.path(), 'utf8'))).toEqual({
    format: 'motion-lesson-file', version: 1, document: { ...source, lesson: { ...source.lesson, title: fileTitle } },
  });
  expect(await readDraftAndSaves(page)).toEqual({ draft: source, saves: [] });
  await versionName.fill(source.lesson.title);
  await save.getByRole('button', { name: 'Сохранить версию' }).click();

  const library = await libraryOnDevice(page);
  await library.getByRole('button', { name: source.lesson.title, exact: true }).click();
  const downloadControl = library.getByRole('button', { name: 'Скачать файл урока' });
  await expect(downloadControl).toHaveAccessibleDescription(/пробными значениями, записи в тетради/);
  const evidence = process.env.MOTION_QA_DIR;
  if (evidence) await library.screenshot({ path: join(evidence, 'lesson-file-device-download.png') });
  const downloadEvent = page.waitForEvent('download');
  await downloadControl.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('motion-' + source.lesson.title + '.json');
  const path = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(path);
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
    format: 'motion-lesson-file', version: 1, document: source,
  });

  const boardContext = await browser.newContext({
    baseURL: new URL(page.url()).origin, viewport: { width: 375, height: 780 }, hasTouch: true, isMobile: true,
  });
  try {
    const board = await boardContext.newPage();
    await seed(board, priorDraft);
    await boardContext.setOffline(true);
    const boardLibrary = await libraryOnDevice(board);
    const picker = boardLibrary.getByRole('button', { name: 'Открыть файл урока' });
    const chooserEvent = board.waitForEvent('filechooser');
    await picker.press('Enter');
    await (await chooserEvent).setFiles(path);
    const preview = boardLibrary.getByRole('region', { name: 'Предпросмотр урока' });
    await expect(preview.getByRole('heading', { name: source.lesson.title })).toBeFocused();
    await expect(preview).toContainText(/До отметки Б: 9\s*км/);
    await expect(preview).toContainText('2 шага решения');
    if (evidence) await boardLibrary.screenshot({ path: join(evidence, 'lesson-file-phone-preview.png') });
    expect(await readDraftAndSaves(board)).toEqual({ draft: priorDraft, saves: [] });
    await preview.getByRole('button', { name: 'Отмена', exact: true }).tap();
    await expect(picker).toBeFocused();
    expect(await readDraftAndSaves(board)).toEqual({ draft: priorDraft, saves: [] });

    const input = boardLibrary.locator('input[type=file]');
    await input.setInputFiles(path);
    await preview.getByRole('button', { name: 'Добавить на устройство' }).tap();
    await expect(preview.getByRole('status').filter({ hasText: 'Урок добавлен' })).toBeVisible();
    expect(await readDraftAndSaves(board)).toEqual({ draft: priorDraft, saves: [source] });
    await expect(board.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(board.locator('html')).toHaveAttribute('data-display-size', 'larger');
    await preview.getByRole('button', { name: 'К списку' }).tap();
    await input.setInputFiles(path);
    await preview.getByRole('button', { name: 'Добавить на устройство' }).tap();
    await expect(preview).toContainText('Такая версия урока уже есть на этом устройстве.');
    expect(await readDraftAndSaves(board)).toEqual({ draft: priorDraft, saves: [source] });
    await preview.getByRole('button', { name: 'Открыть урок', exact: true }).tap();
    await expect(board.getByRole('heading', { name: source.lesson.title, exact: true })).toBeVisible();
    await expect(board.getByTestId('statement').locator('[data-reference-id="mark"]')).toHaveText(/9\s*км/);
    expect((await readDraftAndSaves(board)).draft).toEqual(source);

    await board.getByRole('button', { name: /Координата причала Б/ }).tap();
    const settings = board.getByRole('dialog', { name: 'Настроить сцену' });
    await settings.getByTestId('parameter-pier-b').getByLabel('Значение', { exact: true }).fill('8');
    await settings.getByRole('button', { name: 'Применить', exact: true }).click();
    await expect(board.getByTestId('statement').locator('[data-reference-id="mark"]')).toHaveText(/8\s*км/);
    const edited = await readDraftAndSaves(board);
    expect(edited.draft.lesson.parameters).toContainEqual({ id: 'pier-b', label: 'Координата причала Б', unit: 'km', value: '8', given: true });
    expect(edited.saves).toContainEqual(source);
  } finally {
    await boardContext.close();
  }
});

test('keeps the current draft and only installs on a successful retry after a full device store', async ({ page }) => {
  await seed(page, priorDraft);
  const library = await libraryOnDevice(page);
  const input = library.locator('input[type=file]');
  const source = authored();
  const envelope = { format: 'motion-lesson-file', version: 1, document: source };
  await input.setInputFiles({ ...filePayload(null), buffer: Buffer.from('{ incomplete') });
  await expect(library.getByRole('alert')).toContainText('Не удалось прочитать файл');
  await input.setInputFiles(filePayload({ unrelated: true }));
  await expect(library.getByRole('alert')).toContainText('файл урока .json, скачанный из «Движение и работа»');
  await input.setInputFiles(filePayload({ ...envelope, version: 2 }));
  await expect(library.getByRole('alert')).toContainText('более новой версии');
  expect(await readDraftAndSaves(page)).toEqual({ draft: priorDraft, saves: [] });

  await page.evaluate(savedPrefix => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(savedPrefix)) throw new DOMException('Quota reached', 'QuotaExceededError');
      return write.call(this, key, value);
    };
    window.addEventListener('restore-storage-for-file-test', () => {
      Storage.prototype.setItem = write;
    }, { once: true });
  }, SAVED_LESSON_PREFIX);
  await input.setInputFiles(filePayload(envelope));
  const add = library.getByRole('button', { name: 'Добавить на устройство' });
  await add.click();
  await expect(library.getByRole('alert')).toContainText('закончилось место');
  expect(await readDraftAndSaves(page)).toEqual({ draft: priorDraft, saves: [] });
  await page.evaluate(() => window.dispatchEvent(new Event('restore-storage-for-file-test')));
  await add.click();
  await expect(library.getByText('Урок добавлен на это устройство.')).toBeVisible();
  expect(await readDraftAndSaves(page)).toEqual({ draft: priorDraft, saves: [source] });
});
