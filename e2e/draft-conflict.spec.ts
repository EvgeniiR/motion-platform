import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { DISPLAY_KEY } from '../src/display/preferences';
import { CONFLICTING_DRAFT_KEY, DRAFT_STORAGE_KEY, SAVED_LESSON_PREFIX } from '../src/library/storage';

const sharedText = 'Первая вкладка: доказательство по графику.';
const tabText = 'Вторая вкладка: проверили скорость по таблице.';
const panelName = 'Черновик изменился в другой вкладке';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const step = (page: Page) => page.getByRole('textbox', { name: 'Шаг 1', exact: true });

async function notebook(page: Page) {
  if (!await step(page).isVisible()) await button(page, 'Решение').click();
}

async function openTabs(first: Page, context: BrowserContext, prepareSecond?: (page: Page) => Promise<void>) {
  await first.goto('/motion/');
  await notebook(first);
  await button(first, 'Добавить шаг').click();
  await step(first).fill('Общая запись до редактирования.');

  const second = await context.newPage();
  await prepareSecond?.(second);
  await second.goto('/motion/');
  await notebook(second);
  await expect(step(second)).toHaveValue('Общая запись до редактирования.');

  await step(first).fill(sharedText);
  const original = await first.evaluate(key => localStorage.getItem(key), DRAFT_STORAGE_KEY);
  await step(second).fill(tabText);
  return { second, original, panel: second.getByRole('region', { name: panelName }) };
}

async function deviceData(page: Page) {
  return page.evaluate(({ draftKey, savedPrefix }) => ({
    active: localStorage.getItem(draftKey),
    saved: Object.keys(localStorage)
      .filter(key => key.startsWith(savedPrefix))
      .map(key => JSON.parse(localStorage.getItem(key)!).doc),
  }), { draftKey: DRAFT_STORAGE_KEY, savedPrefix: SAVED_LESSON_PREFIX });
}

test('keeps both tabs’ authored steps across reload, portable export, and a retried named copy', async ({ page, context }) => {
  const { second, panel, original } = await openTabs(page, context);
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Ваши правки восстановятся при перезагрузке этой вкладки.')).toBeVisible();

  await second.reload();
  await expect(panel).toBeVisible();
  await notebook(second);
  await expect(step(second)).toHaveValue(tabText);
  const finalText = tabText + ' Добавили обоснование.';
  await step(second).fill(finalText);
  expect((await deviceData(second)).active).toBe(original);

  const download = second.waitForEvent('download');
  await panel.getByRole('button', { name: 'Скачать файл урока' }).press('Enter');
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(file.format).toBe('motion-lesson-file');
  expect(file.document.notes).toMatchObject([{ text: finalText }]);
  expect((await deviceData(second)).active).toBe(original);

  await panel.getByRole('button', { name: 'Сохранить копию' }).click();
  const save = second.getByRole('dialog', { name: 'Сохранить урок' });
  await save.getByRole('textbox', { name: 'Название версии' }).fill('Запись со второй вкладки');
  await save.getByRole('button', { name: 'Сохранить версию' }).click();
  await expect(panel.getByText('Копия сохранена в разделе «Мои задачи».')).toBeVisible();

  await second.reload();
  await expect(panel).toBeVisible();
  await notebook(second);
  await expect(step(second)).toHaveValue(finalText);
  await button(second, 'Сохранить').click();
  await save.getByRole('textbox', { name: 'Название версии' }).fill('Запись со второй вкладки');
  await save.getByRole('button', { name: 'Сохранить версию' }).click();
  await expect(panel.getByText('Копия сохранена в разделе «Мои задачи».')).toBeVisible();
  const data = await deviceData(second);
  expect(data.active).toBe(original);
  expect(data.saved).toMatchObject([{ lesson: { title: 'Запись со второй вкладки' }, notes: [{ text: finalText }] }]);

  await panel.getByRole('button', { name: 'Открыть черновик на устройстве' }).press('Enter');
  await expect(panel).toHaveCount(0);
  await notebook(second);
  await expect(step(second)).toHaveValue(sharedText);
  await second.reload();
  await expect(panel).toHaveCount(0);
  await notebook(second);
  await expect(step(second)).toHaveValue(sharedText);
  await expect(step(page)).toHaveValue(sharedText);
  expect(await deviceData(second)).toEqual(data);
});

test('warns before reload when tab storage is full and lets the teacher download the unsaved edits', async ({ page, context }) => {
  const { second, panel, original } = await openTabs(page, context, async second => {
    await second.setViewportSize({ width: 375, height: 780 });
    await second.addInitScript(({ conflictKey, savedPrefix, displayKey }) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === conflictKey || key.startsWith(savedPrefix)) {
          throw new DOMException('Storage quota reached', 'QuotaExceededError');
        }
        setItem.call(this, key, value);
      };
      localStorage.setItem(displayKey, JSON.stringify({ version: 1, theme: 'dark', size: 'larger' }));
    }, { conflictKey: CONFLICTING_DRAFT_KEY, savedPrefix: SAVED_LESSON_PREFIX, displayKey: DISPLAY_KEY });
  });

  await expect(panel.getByText(/Сохраните копию или скачайте файл перед перезагрузкой/)).toBeVisible();
  expect(await second.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const pendingWarning = second.waitForEvent('dialog');
  const reload = second.evaluate(() => location.reload());
  const warning = await pendingWarning;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await reload;
  await expect(step(second)).toHaveValue(tabText);

  await panel.getByRole('button', { name: 'Сохранить копию' }).click();
  const save = second.getByRole('dialog', { name: 'Сохранить урок' });
  await save.getByRole('button', { name: 'Сохранить версию' }).click();
  await expect(save.getByRole('alert')).toHaveText('На устройстве закончилось место для сохранения уроков.');
  const download = second.waitForEvent('download');
  await save.getByRole('button', { name: 'Скачать файл урока' }).click();
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(file.document.notes).toMatchObject([{ text: tabText }]);
  await save.getByRole('button', { name: 'Отмена' }).click();
  await panel.getByRole('button', { name: 'Открыть черновик на устройстве' }).click();
  await expect(panel).toHaveCount(0);
  await notebook(second);
  await expect(step(second)).toHaveValue(sharedText);
  expect(await deviceData(second)).toEqual({ active: original, saved: [] });
});

test('changing language keeps a stale tab’s draft and the newer device draft', async ({ page, context }) => {
  await page.goto('/motion/?lang=ru');
  await notebook(page);
  await button(page, 'Добавить шаг').click();
  await step(page).fill(sharedText);

  const other = await context.newPage();
  await other.goto('/motion/?lang=ru');
  await notebook(other);
  await expect(step(other)).toHaveValue(sharedText);
  await step(other).fill(tabText);
  const durable = await deviceData(other);

  await expect(step(page)).toHaveValue(sharedText);
  await button(page, 'Вид').click();
  await page.getByRole('radio', { name: 'English', exact: true }).click();

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const recovery = page.getByRole('region', { name: 'The draft changed in another tab' });
  await expect(recovery).toBeVisible();
  await button(page, 'Solution').click();
  await expect(page.getByRole('textbox', { name: 'Step 1', exact: true })).toHaveValue(sharedText);
  expect(await deviceData(page)).toEqual(durable);
  await expect(step(other)).toHaveValue(tabText);
});

test('a device draft written after the language check does not displace the visible draft', async ({ page }) => {
  await page.goto('/motion/?lang=ru');
  await notebook(page);
  await button(page, 'Добавить шаг').click();
  await step(page).fill(sharedText);

  await page.evaluate(({ key, replacement }) => {
    const raw = JSON.parse(localStorage.getItem(key)!);
    raw.notes[0].text = replacement;
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      // Inject a competing write after App's validation when the preference is saved.
      if (this === localStorage && name === 'mathplatform.motion.locale') write.call(this, key, JSON.stringify(raw));
      return write.call(this, name, value);
    };
  }, { key: DRAFT_STORAGE_KEY, replacement: tabText });

  await button(page, 'Вид').click();
  await page.getByRole('radio', { name: 'English', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('region', { name: 'The draft changed in another tab' })).toBeVisible();
  await button(page, 'Solution').click();
  await expect(page.getByRole('textbox', { name: 'Step 1', exact: true })).toHaveValue(sharedText);
  expect(JSON.parse((await deviceData(page)).active!).notes[0].text).toBe(tabText);
});

test('a competing account draft stays active while the older tab is recovered privately across a language change', async ({ page }) => {
  test.skip(process.env.MOTION_E2E_CLOUD !== '1', 'The account workspace requires the opt-in frontend build');
  const account = { uid: 'language-recovery-teacher', email: 'language-teacher@example.test' };
  const prefix = 'mathplatform.motion.account-device.' + account.uid + '.00000000-0000-0000-0000-000000000000.';
  const draftKey = prefix + DRAFT_STORAGE_KEY;
  const versionPrefix = prefix + SAVED_LESSON_PREFIX;
  await page.route('**/motion/api/capabilities', route => route.fulfill({ json: { privateLibrary: true } }));
  await page.route('**/api/auth/me', route => route.fulfill({ json: account }));

  await page.goto('/motion/?lang=ru');
  await notebook(page);
  await button(page, 'Добавить шаг').click();
  await step(page).fill(sharedText);
  await page.evaluate(({ guestKey, accountKey, uid }) => {
    const doc = localStorage.getItem(guestKey)!;
    localStorage.setItem(accountKey, doc);
    localStorage.removeItem(guestKey);
    sessionStorage.setItem('mathplatform.motion.active-account-workspace', uid);
  }, { guestKey: DRAFT_STORAGE_KEY, accountKey: draftKey, uid: account.uid });
  await page.reload();
  await expect(page.getByText('Черновик аккаунта на этом устройстве', { exact: true })).toBeVisible();

  await button(page, 'Вид').click();
  await page.getByRole('radio', { name: 'English', exact: true }).click();
  await expect(page.getByText('Account draft on this device', { exact: true })).toBeVisible();
  const versions = () => page.evaluate(prefix => Object.keys(localStorage)
    .filter(key => key.startsWith(prefix))
    .map(key => JSON.parse(localStorage.getItem(key)!)), versionPrefix);
  expect(await versions()).toEqual([]);

  await page.evaluate(({ key, replacement }) => {
    const raw = JSON.parse(localStorage.getItem(key)!);
    raw.notes[0].text = replacement;
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === 'mathplatform.motion.locale') write.call(this, key, JSON.stringify(raw));
      return write.call(this, name, value);
    };
  }, { key: draftKey, replacement: tabText });
  await button(page, 'View').click();
  await page.getByRole('radio', { name: 'Русский', exact: true }).click();
  await expect(page.getByText('Предыдущий черновик аккаунта сохранён отдельной копией на устройстве.')).toBeVisible();
  await notebook(page);
  await expect(step(page)).toHaveValue(tabText);
  const copies = await versions();
  expect(copies).toHaveLength(1);
  expect(copies[0]).not.toHaveProperty('pendingLanguageReload');
  expect(copies[0].doc.notes[0].text).toBe(sharedText);
  expect((await deviceData(page)).active).toBeNull();
  const guestCopies = await page.evaluate(oldNote => Object.values(sessionStorage).some(value => value.includes(oldNote)), sharedText);
  expect(guestCopies).toBe(false);
});
