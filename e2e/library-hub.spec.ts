import { expect, test } from '@playwright/test';

test('the library filters ready tasks and keeps device tasks in their own section', async ({ page }) => {
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const topics = library.getByRole('combobox', { name: 'Тема', exact: true });
  const ready = library.getByRole('list', { name: 'Готовые задачи', exact: true });
  const search = library.getByRole('searchbox', { name: 'Поиск готовых задач', exact: true });
  await topics.selectOption('math:opposite');
  await expect(ready.getByRole('button', { name: 'Встреча после остановки', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Погоня велосипедистов', exact: true })).toHaveCount(0);
  await topics.selectOption('math:current');
  await expect(ready.getByRole('button', { name: 'Встреча катера с плотом', exact: true })).toBeVisible();
  await topics.selectOption('');
  await search.fill('догонка');
  await expect(ready.getByRole('button', { name: 'Встреча на круге', exact: true })).toBeVisible();
  await expect(ready.getByRole('button', { name: 'Погоня велосипедистов', exact: true })).toBeVisible();
  await search.clear();
  await topics.selectOption('tank');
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

test('a built-in link previews within the library and keeps unrelated URL parameters', async ({ page }) => {
  await page.goto('/motion/?lesson=tank-valves&view=classroom');
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await expect(library.getByRole('heading', { name: 'Наполнение бака', exact: true })).toBeVisible();
  await expect(library.getByRole('textbox', { name: 'Ссылка на готовый урок' })).toHaveValue(/\/motion\/\?lesson=tank-valves$/);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(library).toBeHidden();
  await expect(page).toHaveURL(/\/motion\/\?view=classroom$/);
  await expect(page.getByRole('heading', { name: 'Погоня велосипедистов', exact: true })).toBeVisible();

  await page.goto('/motion/?lesson=tank-valves&copy=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await expect(library.getByRole('alert')).toContainText('ссылка на готовый урок недействительна');
  await expect(library.getByRole('button', { name: 'Открыть урок' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
});
