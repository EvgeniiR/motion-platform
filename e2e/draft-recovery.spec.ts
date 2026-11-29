import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { displayBuiltinTitle } from '../src/content/builtinLocale';
import { catalog } from '../src/content/catalog';
import { DRAFT_BACKUP_PREFIX, DRAFT_STORAGE_KEY } from '../src/library/storage';

const downloadName = 'Скачать исходный черновик';
const continueName = 'Сохранить копию и продолжить';

async function seed(page: Page, raw: string) {
  await page.addInitScript(({ key, raw }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
  }, { key: DRAFT_STORAGE_KEY, raw });
  await page.goto('/motion/');
  const recovery = page.getByRole('region', { name: 'Не удалось открыть черновик' });
  await expect(recovery).toBeVisible();
  return recovery;
}

async function readActiveDraft(page: Page) {
  return page.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY);
}

test('downloads a future draft from the board and its library backup after continuing', async ({ page }) => {
  const raw = JSON.stringify({
    version: 99,
    lesson: { ...catalog[1], title: 'Черновик из новой версии' },
    notes: [{ id: 'note', text: '  Текст ученика\n   Строка 2.  ' }],
  }, null, 2) + '\n';
  const recovery = await seed(page, raw);
  const downloadButton = recovery.getByRole('button', { name: downloadName });
  const pendingDownload = page.waitForEvent('download');
  await downloadButton.press('Enter');
  const original = await pendingDownload;
  expect(original.suggestedFilename()).toBe('motion-draft-backup.json');
  expect(await readFile(await original.path(), 'utf8')).toBe(raw);
  expect(await readActiveDraft(page)).toBe(raw);

  await recovery.getByRole('button', { name: continueName }).press('Enter');
  await expect(recovery).toHaveCount(0);
  const heading = page.getByRole('heading', { name: displayBuiltinTitle(catalog[0].id, catalog[0].title), exact: true });
  await expect(heading).toBeFocused();
  await expect(page.getByText('Черновик сохранён на устройстве', { exact: true })).toBeVisible();
  expect(JSON.parse((await readActiveDraft(page))!).lesson.id).toBe(catalog[0].id);

  await page.reload();
  await expect(heading).toBeVisible();
  await expect(recovery).toHaveCount(0);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click();
  const backups = library.getByRole('region', { name: 'Копии черновиков, которые не удалось открыть' });
  await expect(backups).toBeVisible();
  const pendingBackup = page.waitForEvent('download');
  await backups.getByRole('button', { name: downloadName }).click();
  expect(await readFile(await (await pendingBackup).path(), 'utf8')).toBe(raw);
});

test('keeps malformed text downloadable when quota prevents the backup', async ({ page }) => {
  const raw = '{ повреждённый черновик \n';
  const recovery = await seed(page, raw);
  await page.evaluate(prefix => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith(prefix)) throw new DOMException('Storage quota reached', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
  }, DRAFT_BACKUP_PREFIX);

  await recovery.getByRole('button', { name: continueName }).click();
  await expect(recovery.getByText('На устройстве закончилось место для сохранения уроков.')).toBeVisible();
  expect(await readActiveDraft(page)).toBe(raw);
  const pendingDownload = page.waitForEvent('download');
  await recovery.getByRole('button', { name: downloadName }).click();
  const original = await pendingDownload;
  expect(original.suggestedFilename()).toBe('motion-draft-backup.txt');
  expect(await readFile(await original.path(), 'utf8')).toBe(raw);

  await page.reload();
  await expect(recovery).toBeVisible();
  await recovery.getByRole('button', { name: continueName }).click();
  await expect(recovery).toHaveCount(0);
  await expect(page.getByText('Черновик сохранён на устройстве', { exact: true })).toBeVisible();
});

test('keeps the first recovered draft when a second tab tries to continue', async ({ page, context }) => {
  const raw = '{"version":99}';
  const first = await seed(page, raw);
  const anotherPage = await context.newPage();
  const second = await seed(anotherPage, raw);
  await first.getByRole('button', { name: continueName }).click();
  await expect(first).toHaveCount(0);
  const recovered = await readActiveDraft(page);

  await second.getByRole('button', { name: continueName }).click();
  await expect(second.getByText(/Черновик на устройстве изменился в другой вкладке/)).toBeVisible();
  expect(await readActiveDraft(anotherPage)).toBe(recovered);
  expect(await anotherPage.evaluate(prefix => Object.keys(localStorage)
    .filter(key => key.startsWith(prefix)).map(key => localStorage.getItem(key)), DRAFT_BACKUP_PREFIX)).toEqual([raw]);
});

test('preserves malformed Unicode code units when exporting damaged text', async ({ page }) => {
  const raw = '⛵\n\uD800';
  const recovery = await seed(page, raw);
  const pendingDownload = page.waitForEvent('download');
  await recovery.getByRole('button', { name: downloadName }).click();
  const original = await pendingDownload;
  expect(original.suggestedFilename()).toBe('motion-draft-backup.txt');
  expect(await readFile(await original.path())).toEqual(Buffer.from('\uFEFF' + raw, 'utf16le'));
});
