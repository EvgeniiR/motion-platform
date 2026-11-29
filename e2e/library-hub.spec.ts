import { expect, test } from '@playwright/test';

test('the library filters ready tasks and keeps device tasks in their own section', async ({ page }) => {
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const topics = library.getByRole('combobox', { name: 'Тема', exact: true });
  const environments = library.getByRole('combobox', { name: 'Среда', exact: true });
  const ready = library.getByRole('list', { name: 'Готовые задачи', exact: true });
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач', exact: true });
  await topics.selectOption('math:opposite');
  await expect(ready.getByRole('button', { name: 'Встреча после остановки', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Погоня велосипедистов', exact: true })).toHaveCount(0);
  await environments.selectOption('river');
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Встреча после остановки', exact: true })).toHaveCount(0);
  await environments.selectOption('');
  await topics.selectOption('math:current');
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await topics.selectOption('');
  await search.fill('догонка');
  await expect(ready.getByRole('button', { name: 'Встреча на круге', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Погоня велосипедистов', exact: true })).toBeVisible();
  await search.clear();
  await environments.selectOption('tank');
  await expect(ready.getByRole('button', { name: 'Наполнение бака', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Погоня велосипедистов', exact: true })).toHaveCount(0);
  await search.fill('НЕСУЩЕСТВУЮЩАЯ ЗАДАЧА');
  await expect(library.getByRole('status')).toContainText('задач нет');
  await search.fill('бака');
  await expect(ready.getByRole('button', { name: 'Наполнение бака', exact: true })).toBeVisible();
  await ready.getByRole('button', { name: 'Наполнение бака', exact: true }).click();
  await expect(library.getByRole('region', { name: 'Предпросмотр урока' })).toContainText('Наполнение бака');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click();
  await expect(library.getByRole('button', { name: 'На устройстве', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(ready).toHaveCount(0);
  await library.getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Погоня велосипедистов', exact: true })).toBeVisible();
});

test('a built-in handout keeps the task statement and actions in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/motion/?lesson=tank-valves&view=classroom#tools');
  const handout = page.getByRole('dialog', { name: 'Предпросмотр урока', exact: true });
  await expect(handout.getByRole('heading', { name: 'Наполнение бака', exact: true })).toBeFocused();
  const open = handout.getByRole('button', { name: 'Открыть урок', exact: true });
  await expect(open).toBeInViewport({ ratio: 1 });
  await expect(handout.getByRole('button', { name: 'К редактору', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(handout.getByRole('button', { name: 'Задачник', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(handout).toBeHidden();
  await expect(page).toHaveURL(/\/motion\/\?view=classroom#tools$/);
  await expect(page.getByRole('heading', { name: 'Погоня велосипедистов', exact: true })).toBeFocused();

  await page.goto('/motion/?lesson=tank-valves&copy=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await expect(handout.getByRole('alert')).toContainText('ссылка на готовый урок недействительна');
  await expect(open).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('wide browse uses the library width and preserves the filtered selection when returning', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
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
  expect(visibleCards).toBeGreaterThanOrEqual(10);
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач' });
  const listing = library.locator('.lesson-library__listing');
  await listing.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => listing.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(search).toBeInViewport({ ratio: 1 });
  const theme = library.getByRole('combobox', { name: 'Тема', exact: true });
  await theme.selectOption('math:opposite');
  const card = ready.getByRole('button', { name: 'Встреча после остановки', exact: true });
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(library.getByRole('heading', { name: 'Встреча после остановки', exact: true })).toBeFocused();
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(library.getByRole('button', { name: 'Открыть урок', exact: true })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Tab');
  const back = library.getByRole('button', { name: 'К списку', exact: false });
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(theme).toHaveValue('math:opposite');
  await expect(card).toBeFocused();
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
  const card = ready.getByRole('button', { name: 'Поезд у столба', exact: true });
  await expect(card).toContainText('Условие');
  await card.scrollIntoViewIfNeeded();
  await expect(search).toBeInViewport({ ratio: 1 });
  await card.click();
  const preview = library.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('heading', { name: 'Поезд у столба' })).toBeFocused();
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
