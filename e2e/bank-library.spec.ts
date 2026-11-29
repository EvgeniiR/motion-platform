import { expect, test } from '@playwright/test';
import { catalog } from '../src/content/catalog';
import { bankProblems } from '../src/content/taskbook/bank';
import { fipiExamples } from '../src/content/taskbook/fipi';

const sourceModelIds = new Set(fipiExamples.map(example => example.id));

test('bank filters identify outside sources and keep their search when browsing ready lessons', async ({ page }) => {
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека' });
  const bankTab = library.getByRole('button', { name: 'Задания из банков', exact: true });
  const readyTab = library.getByRole('button', { name: 'Готовые задачи', exact: true });
  await bankTab.click();
  const bank = library.getByRole('region', { name: 'Задания из банков', exact: true });
  const listing = bank.getByRole('list', { name: 'Ссылки на задания из банков' });
  await expect(listing.getByRole('listitem')).toHaveCount(bankProblems.length);
  const sample = bankProblems.find(problem => problem.publisher === 'ФИПИ')!;
  await bank.getByRole('combobox', { name: 'Источник' }).selectOption(sample.publisher);
  await bank.getByRole('combobox', { name: 'Среда' }).selectOption(sample.environment);
  const search = bank.getByRole('searchbox');
  await search.fill(sample.title);
  const source = listing.getByRole('link');
  await expect(source).toHaveCount(1);
  await expect(source).toContainText(sample.publisher);
  await expect(source).toContainText(sample.level);
  await expect(source).toHaveAttribute('href', sample.url);
  await expect(source).toHaveAttribute('target', '_blank');
  expect(await source.evaluate(link => {
    const title = link.querySelector('.lesson-library__card-title')?.getBoundingClientRect();
    const detail = link.querySelector('.lesson-library__card-detail')?.getBoundingClientRect();
    return title && detail && title.bottom <= detail.top;
  })).toBe(true);
  await expect(bank.getByRole('button', { name: 'Открыть урок', exact: true })).toHaveCount(0);
  await readyTab.click();
  await expect(bank).toBeHidden();
  await bankTab.click();
  await expect(search).toHaveValue(sample.title);
  await expect(source).toHaveCount(1);
});

test('a narrow bank result can preview a related authored lesson and return to the same result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sample = bankProblems.find(problem => problem.relatedLessonId && !sourceModelIds.has(problem.id))!;
  const relatedLesson = catalog.find(lesson => lesson.id === sample.relatedLessonId)!;
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека' });
  await library.getByRole('button', { name: 'Задания из банков', exact: true }).click();
  const bank = library.getByRole('region', { name: 'Задания из банков', exact: true });
  const search = bank.getByRole('searchbox');
  await search.fill(sample.title);
  await expect(bank.getByText(/свои числовые данные/)).toHaveCount(0);
  const related = bank.getByRole('button', { name: 'Похожая задача' });
  await related.click();
  const preview = bank.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('heading', { name: relatedLesson.title })).toBeFocused();
  await expect(preview.getByRole('button', { name: 'Открыть урок', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(preview).toContainText('В похожей задаче свои числовые данные.');
  await expect(preview.getByRole('link', { name: 'Условие из банка' })).toHaveAttribute('href', sample.url);
  await preview.getByRole('button', { name: 'К списку' }).click();
  await expect(search).toHaveValue(sample.title);
  await expect(related).toBeFocused();
});


test('a verified source scene retains its original numbers and still links to its publisher', async ({ page }) => {
  const sample = bankProblems.find(problem => sourceModelIds.has(problem.id))!;
  const sourceLesson = catalog.find(lesson => lesson.id === sample.id)!;
  await page.goto('/motion/');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека' });
  await library.getByRole('button', { name: 'Задания из банков', exact: true }).click();
  const bank = library.getByRole('region', { name: 'Задания из банков', exact: true });
  await bank.getByRole('searchbox').fill(sample.title);
  await expect(bank.getByRole('link', { name: /На сайт источника/ })).toHaveAttribute('href', sample.url);
  await expect(bank.getByText(/исходные числовые данные/)).toHaveCount(0);
  await expect(bank.getByRole('button', { name: 'Похожая задача' })).toHaveCount(0);
  await bank.getByRole('button', { name: 'Разобрать в песочнице' }).click();
  const preview = bank.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(preview.getByRole('heading', { name: sourceLesson.title })).toBeFocused();
  await expect(preview).toContainText('Интерактивная модель задачи ФИПИ с исходными данными');
  await preview.getByRole('button', { name: 'Открыть урок', exact: true }).click();
  await expect(library).toBeHidden();
  await expect(page.getByRole('heading', { name: sourceLesson.title, exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить урок', exact: true });
  const title = 'Личная версия примера ФИПИ';
  await save.getByRole('textbox', { name: 'Название версии' }).fill(title);
  await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click();
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await library.getByRole('button', { name: 'Мои задачи', exact: true }).click();
  await library.getByRole('button', { name: title, exact: true }).click();
  const privatePreview = library.getByRole('region', { name: 'Предпросмотр урока' });
  await expect(privatePreview.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(privatePreview).not.toContainText('Модель с данными источника');
});
