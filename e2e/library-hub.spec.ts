import { expect, test } from '@playwright/test';
import { DRAFT_STORAGE_KEY } from '../src/library/storage';

test('the library filters ready tasks and keeps device tasks in their own section', async ({ page }) => {
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const topics = library.getByRole('combobox', { name: 'Тема', exact: true });
  const environments = library.getByRole('combobox', { name: 'Среда', exact: true });
  const ready = library.getByRole('list', { name: 'Готовые задачи', exact: true });
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач', exact: true });
  await topics.selectOption('math:opposite');
  await expect(ready.getByRole('button', { name: 'Встреча велосипедистов после остановки', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Велосипедисты едут вдогонку', exact: true })).toHaveCount(0);
  await environments.selectOption('river');
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Встреча велосипедистов после остановки', exact: true })).toHaveCount(0);
  await environments.selectOption('');
  await topics.selectOption('math:current');
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await topics.selectOption('');
  await search.fill('вдогонку');
  await expect(ready.getByRole('button', { name: 'Гонщики на кольцевой трассе', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Велосипедисты едут вдогонку', exact: true })).toBeVisible();
  await search.clear();
  await environments.selectOption('tank');
  await expect(ready.getByRole('button', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Велосипедисты едут вдогонку', exact: true })).toHaveCount(0);
  await search.fill('НЕСУЩЕСТВУЮЩАЯ ЗАДАЧА');
  await expect(library.getByRole('status')).toContainText('задач нет');
  await search.fill('бака');
  await expect(ready.getByRole('button', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeVisible();
  await ready.getByRole('button', { name: 'Наполнение бака с открытым сливом', exact: true }).click();
  await expect(library.getByRole('region', { name: 'Предпросмотр урока' })).toContainText('Наполнение бака с открытым сливом');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click();
  await expect(library.getByRole('button', { name: 'На устройстве', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(ready).toHaveCount(0);
  await library.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Велосипедисты едут вдогонку', exact: true })).toBeVisible();
});

test('a built-in handout keeps the task statement and actions in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/motion/?lesson=tank-valves&view=classroom#tools');
  const handout = page.getByRole('dialog', { name: 'Предпросмотр урока', exact: true });
  await expect(handout.getByRole('heading', { name: 'Наполнение бака с открытым сливом', exact: true })).toBeFocused();
  const open = handout.getByRole('button', { name: 'Открыть урок', exact: true });
  await expect(open).toBeInViewport({ ratio: 1 });
  await expect(handout.getByRole('button', { name: 'К редактору', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(handout.getByRole('button', { name: 'Задачник', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(handout).toBeHidden();
  await expect(page).toHaveURL(/\/motion\/\?view=classroom#tools$/);
  await expect(page.getByRole('heading', { name: 'Велосипедисты едут вдогонку', exact: true })).toBeFocused();

  await page.goto('/motion/?lesson=tank-valves&copy=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await expect(handout.getByRole('alert')).toContainText('ссылка на готовый урок недействительна');
  await expect(open).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('wide browse uses the library width and preserves the filtered selection when returning', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('Unavailable')) } });
  });
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const ready = library.getByRole('list', { name: 'Готовые задачи', exact: true });
  const visibleCards = await ready.getByRole('button').evaluateAll(cards => {
    const list = cards[0]?.closest('.lesson-library__listing')?.getBoundingClientRect();
    return list && cards.filter(card => {
      const rect = card.getBoundingClientRect();
      return rect.top >= list.top && rect.bottom <= list.bottom;
    }).length;
  });
  expect(visibleCards).toBeGreaterThanOrEqual(6);
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач' });
  const listing = library.locator('.lesson-library__listing:visible');
  await listing.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => listing.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(search).toBeInViewport({ ratio: 1 });
  const theme = library.getByRole('combobox', { name: 'Тема', exact: true });
  await theme.selectOption('math:opposite');
  const card = ready.getByRole('button', { name: 'Встреча велосипедистов после остановки', exact: true });
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(library.getByRole('heading', { name: 'Встреча велосипедистов после остановки', exact: true })).toBeFocused();
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(library.getByRole('group', { name: 'Подборки задач', exact: true })).toBeVisible();
  await expect(library.getByRole('button', { name: 'Открыть урок', exact: true })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Shift+Tab');
  const back = library.getByRole('button', { name: 'К списку', exact: false });
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(theme).toHaveValue('math:opposite');
  await expect(card).toBeFocused();

  await theme.selectOption('');
  await search.fill('Скорость велосипедиста по графику');
  const graphCard = ready.getByRole('button', { name: 'Скорость велосипедиста по графику', exact: true });
  await graphCard.click();
  const preview = library.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('img', { name: /Координата x/ })).toBeVisible();
  const listingWidth = await listing.evaluate(element => element.getBoundingClientRect().width);
  const previewWidth = await preview.evaluate(element => element.getBoundingClientRect().width);
  expect(previewWidth).toBeGreaterThan(listingWidth * 2);
  const opening = preview.getByRole('button', { name: 'Открыть урок', exact: true });
  await expect(opening).toBeInViewport({ ratio: 1 });
  await preview.getByRole('button', { name: 'Скопировать ссылку' }).click();
  const manualCopy = preview.getByRole('textbox', { name: 'Ссылка на готовый урок' });
  await expect(manualCopy).toBeFocused();
  await expect(manualCopy).toHaveValue(/lesson=road-graph-cyclist/);
  await expect(opening).toBeInViewport({ ratio: 1 });
});

test('ready cards show given context and the question with the same difficulty used in filtering', async ({ page }) => {
  await page.goto('/motion/');
  const libraryButton = page.getByRole('button', { name: 'Библиотека', exact: true });
  await libraryButton.press('Enter');
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const guide = library.getByRole('button', { name: 'Шкала сложности', exact: true });
  await guide.press('Enter');
  const explanation = library.getByRole('region', { name: 'Шкала сложности', exact: true });
  await expect(explanation).toBeVisible();
  await expect(explanation).toContainText('Одна основная зависимость');
  await expect(explanation).toContainText('Несколько связанных шагов');
  await expect(explanation).toContainText('нелинейное уравнение');
  await page.keyboard.press('Escape');
  await expect(explanation).toBeHidden();
  await expect(guide).toBeFocused();

  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач' });
  const topic = library.getByRole('combobox', { name: 'Тема', exact: true });
  const environment = library.getByRole('combobox', { name: 'Среда', exact: true });
  const level = library.getByRole('combobox', { name: 'Сложность', exact: true });
  await expect(level.locator('option')).toHaveText(['Любой уровень', 'Базовый', 'Средний', 'Сложный']);
  await topic.selectOption('math:current');
  await environment.selectOption('river');
  await level.selectOption('intermediate');
  await search.fill('между двумя причалами');

  const current = library.getByRole('button', { name: 'Рейс вахтового катера', exact: true });
  const stillWater = library.getByRole('button', { name: 'Съёмка берега', exact: true });
  await expect(current).toHaveAccessibleDescription(/Средний.*24 км.*Найдите скорость течения/u);
  await expect(stillWater).toHaveAccessibleDescription(/Средний.*18 км.*Найдите собственную скорость/u);
  await expect(current).toContainText('Речное течение');
  await level.selectOption('basic');
  await expect(current).toHaveCount(0);
  await level.selectOption('intermediate');
  await current.press('Enter');
  const preview = library.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('heading', { name: 'Рейс вахтового катера' })).toBeFocused();
  await expect(preview).toContainText('Река · Средний · По течению и против течения');
  await expect(current).toHaveAccessibleDescription('Средний Речное течение');
  await preview.getByRole('button', { name: 'К списку' }).press('Enter');
  await expect(current).toBeFocused();

  await current.press('Enter');
  await preview.getByRole('button', { name: 'Открыть урок' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Рейс вахтового катера' })).toBeFocused();
  await libraryButton.press('Enter');
  await expect(search).toHaveValue('между двумя причалами');
  await expect(level).toHaveValue('intermediate');
  await expect(topic).toHaveValue('math:current');
  await expect(environment).toHaveValue('river');
  await expect(stillWater).toBeVisible();
});

test('the English ready list and difficulty guide use the language of the problem', async ({ page }) => {
  await page.goto('/motion/?lang=en');
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Library', exact: true });
  const difficulty = library.getByRole('combobox', { name: 'Difficulty', exact: true });
  await expect(difficulty.locator('option')).toHaveText(['Any level', 'Basic', 'Intermediate', 'Challenging']);
  await difficulty.selectOption('intermediate');
  await library.getByRole('searchbox').fill('postal route');
  const card = library.getByRole('button', { name: 'The postal route', exact: true });
  await expect(card).toHaveAccessibleDescription(/Intermediate.*electric van.*Find the average speed.*stops/u);
  await library.getByRole('button', { name: 'Difficulty guide', exact: true }).click();
  const guide = library.getByRole('region', { name: 'Difficulty guide', exact: true });
  await expect(guide).toContainText('Build a model from independent constraints');
  await guide.getByRole('button', { name: 'Close difficulty guide', exact: true }).click();
  await card.click();
  const preview = library.getByRole('region', { name: 'Lesson preview' });
  await expect(preview).toContainText('Road · Intermediate');
  await expect(preview).toContainText('Give your answer in km/h.');
});

test('a narrow library keeps filters above results and returns from a preview to the task', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const topic = library.getByRole('combobox', { name: 'Тема', exact: true });
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач' });
  await topic.selectOption('math:stages');
  const ready = library.getByRole('list', { name: 'Готовые задачи', exact: true });
  const card = ready.getByRole('button', { name: 'Поезд замедляется у столба', exact: true });
  await expect(card).toContainText('Условие');
  await card.scrollIntoViewIfNeeded();
  await expect(search).toBeInViewport({ ratio: 1 });
  await card.click();
  const preview = library.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('heading', { name: 'Поезд замедляется у столба' })).toBeFocused();
  await expect(search).toBeHidden();
  await expect(preview.getByRole('button', { name: 'Открыть урок', exact: true })).toBeInViewport({ ratio: 1 });
  await preview.getByRole('button', { name: 'К списку' }).click();
  await expect(topic).toHaveValue('math:stages');
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect(card).toBeFocused();
  await library.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(topic).toHaveValue('');
  await expect(search).toBeFocused();
});


test('opening a library lesson moves focus after the draft is installed', async ({ page }) => {
  await page.goto('/motion/');
  const libraryButton = page.getByRole('button', { name: 'Библиотека', exact: true });
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const initialTitle = page.getByRole('heading', { level: 1, name: 'Велосипедисты едут вдогонку' });
  const card = library.getByRole('list', { name: 'Готовые задачи', exact: true })
    .getByRole('button', { name: 'Наполнение бака с открытым сливом', exact: true });
  await libraryButton.press('Enter');
  await card.press('Enter');
  await page.keyboard.press('Escape');
  await expect(library).toBeHidden();
  await expect(libraryButton).toBeFocused();
  await expect(initialTitle).toBeVisible();

  await page.keyboard.press('Enter');
  await card.press('Enter');
  const open = library.getByRole('button', { name: 'Открыть урок', exact: true });
  await page.evaluate(draftKey => {
    const originalWrite = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === draftKey) {
        Storage.prototype.setItem = originalWrite;
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      originalWrite.call(this, key, value);
    };
  }, DRAFT_STORAGE_KEY);
  await open.press('Enter');
  await expect(library.getByRole('alert')).toContainText('место');
  await expect(open).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(library).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Наполнение бака с открытым сливом' })).toBeFocused();

  await page.getByRole('button', { name: 'Сохранить', exact: true }).press('Enter');
  const save = page.getByRole('dialog', { name: 'Сохранить урок', exact: true });
  const savedTitle = 'Бак для следующего урока';
  await save.getByRole('textbox', { name: 'Название версии' }).fill(savedTitle);
  await save.getByRole('button', { name: 'Сохранить версию' }).press('Enter');
  await libraryButton.press('Enter');
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).press('Enter');
  await library.getByRole('button', { name: savedTitle, exact: true }).press('Enter');
  await open.press('Enter');
  await expect(library).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: savedTitle })).toBeFocused();
});

test('the narrow large-text preview keeps all lesson and link actions reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Вид', exact: true }).press('Enter');
  const display = page.getByRole('dialog', { name: 'Вид', exact: true });
  await display.getByRole('radio', { name: 'Тёмная', exact: true }).check();
  await display.getByRole('radio', { name: 'Крупный', exact: true }).check();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).press('Enter');
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const sources = library.getByRole('group', { name: 'Подборки задач', exact: true });
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач', exact: true });
  const environment = library.getByRole('combobox', { name: 'Среда', exact: true });
  const firstCard = library.getByRole('button', { name: 'Велосипедисты едут вдогонку', exact: true });
  await firstCard.scrollIntoViewIfNeeded();
  await expect(firstCard).toBeInViewport({ ratio: 0.55 });
  await expect(sources).toBeInViewport({ ratio: 1 });
  await search.fill('наполнение');
  await environment.selectOption('tank');
  const card = library.getByRole('button', { name: 'Наполнение бака с открытым сливом', exact: true });
  await card.press('Enter');
  const preview = library.getByRole('region', { name: 'Предпросмотр урока', exact: true });
  const open = preview.getByRole('button', { name: 'Открыть урок', exact: true });
  const copy = preview.getByRole('button', { name: 'Скопировать ссылку', exact: true });
  const link = preview.getByRole('link', { name: 'Открыть ссылку', exact: true });
  const reading = preview.getByRole('group', { name: 'Условие и материалы урока', exact: true });

  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 780 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect(sources).toBeHidden();
    expect(await reading.evaluate(element => element.clientHeight)).toBeGreaterThan(64);
    for (const action of [open, copy, link]) {
      await expect(action).toBeInViewport({ ratio: 1 });
      expect(await action.evaluate(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const target = document.elementFromPoint(x + width / 2, y + height / 2);
        return width >= 44 && height >= 56 && element.contains(target);
      })).toBe(true);
    }
  }

  await open.focus();
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await preview.getByRole('button', { name: 'К списку', exact: true }).press('Enter');
  await expect(library.getByRole('group', { name: 'Раздел библиотеки', exact: true })).toBeVisible();
  await expect(sources.getByRole('button', { name: 'Готовые задачи', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toBeVisible();
  await expect(search).toHaveValue('наполнение');
  await expect(environment).toHaveValue('tank');
  await expect(card).toBeFocused();
});
