import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { displayBuiltinTitle } from '../src/content/builtinLocale';
import { catalog } from '../src/content/catalog';
import { bankProblems } from '../src/content/taskbook/bank';
import { bankEnglish } from '../src/content/taskbook/bank.en';
import { withAppLocale } from '../src/i18n/locale';

const exactSource = bankProblems.find(problem => problem.id === 'fipi-mr2026-basic-20.3')!;
const relatedSource = bankProblems.find(problem => problem.id === 'reshu-profile-26578')!;
const sourceOnly = bankProblems.find(problem => problem.id === 'reshu-basic-506397')!;
const qa = process.env.MOTION_QA_DIR;
const copy = {
  ru: {
    library: 'Библиотека', bank: 'ФИПИ и «Решу ЕГЭ»', ready: 'Готовые задачи',
    listing: 'Задачи ФИПИ и «Решу ЕГЭ»', open: 'Открыть задачу', openLesson: 'Открыть урок',
    preview: 'Предпросмотр урока', back: 'К списку', external: /На сайте источника, в новой вкладке/,
  },
  en: {
    library: 'Library', bank: 'FIPI and Reshu EGE', ready: 'Ready-to-use problems',
    listing: 'FIPI and Reshu EGE problems', open: 'Open problem', openLesson: 'Open lesson',
    preview: 'Lesson preview', back: 'Back to list', external: /On the publisher’s site, in a new tab/,
  },
};

async function openBank(page: Page, lang: keyof typeof copy) {
  const words = copy[lang];
  await page.goto(`/motion/?lang=${lang}`);
  await page.getByRole('button', { name: words.library, exact: true }).click();
  const library = page.getByRole('dialog', { name: words.library });
  const bankTab = library.getByRole('button', { name: words.bank, exact: true });
  await bankTab.click();
  const bank = library.getByRole('region', { name: words.bank, exact: true });
  const listing = bank.getByRole('list', { name: words.listing, exact: true });
  return { library, bankTab, bank, listing, search: bank.getByRole('searchbox') };
}

async function capture(page: Page, name: string) {
  if (qa) await page.screenshot({ path: join(qa, name + '.png'), animations: 'disabled' });
}

test('bank filters identify outside sources and keep their search when browsing ready lessons', async ({ page }) => {
  const { library, bankTab, bank, listing, search } = await openBank(page, 'ru');
  await expect(listing.getByRole('listitem')).toHaveCount(bankProblems.length);
  await bank.getByRole('combobox', { name: 'Источник' }).selectOption(sourceOnly.publisher);
  await bank.getByRole('combobox', { name: 'Среда' }).selectOption(sourceOnly.environment!);
  await search.fill(sourceOnly.title);
  await expect(bank.getByRole('status')).toHaveText('1 задача');
  const source = listing.getByRole('link');
  await expect(source).toHaveCount(1);
  await expect(source).toContainText(sourceOnly.publisher);
  await expect(source).toContainText(sourceOnly.level);
  await expect(source).toHaveAttribute('href', sourceOnly.url);
  expect(await source.evaluate(link => {
    const title = link.querySelector('.lesson-library__card-title')?.getBoundingClientRect();
    const detail = link.querySelector('.lesson-library__card-detail')?.getBoundingClientRect();
    return title && detail && title.bottom <= detail.top;
  })).toBe(true);
  await library.getByRole('button', { name: copy.ru.ready, exact: true }).click();
  await expect(bank).toBeHidden();
  const practiceLesson = catalog.find(lesson => lesson.id === relatedSource.relatedLessonId)!;
  const practiceTitle = displayBuiltinTitle(practiceLesson.id, practiceLesson.title);
  await library.getByRole('searchbox').fill(practiceTitle);
  await expect(library.getByRole('button', { name: practiceTitle, exact: true })).toBeVisible();
  await bankTab.click();
  await expect(search).toHaveValue(sourceOnly.title);
  await expect(source).toHaveCount(1);
});

for (const lang of ['ru', 'en'] as const) {
  test(`bank topics distinguish simultaneous and staggered departures in ${lang}`, async ({ page }) => {
    const { bank, listing } = await openBank(page, lang);
    const topic = bank.getByRole('combobox', { name: lang === 'ru' ? 'Тема' : 'Topic' });
    await topic.selectOption({ label: lang === 'ru' ? 'Встречное движение при одновременном старте' : 'Meeting after simultaneous starts' });
    await expect(listing.getByRole('link', { name: /99588/u })).toBeVisible();
    await expect(listing.getByRole('button', { name: /20\.3/u })).toBeVisible();
    await expect(listing.getByRole('link', { name: /99591/u })).toHaveCount(0);

    await topic.selectOption({ label: lang === 'ru' ? 'Встречное движение при разном времени старта' : 'Meeting after staggered starts' });
    await expect(listing.getByRole('link', { name: /99591/u })).toBeVisible();
    await expect(listing.getByRole('link', { name: /99588/u })).toHaveCount(0);
    await expect(listing.getByRole('button', { name: /20\.3/u })).toHaveCount(0);

    await topic.selectOption('');
    const setting = bank.getByRole('combobox', { name: lang === 'ru' ? 'Среда' : 'Setting' });
    const seaAir = lang === 'ru' ? 'Море и воздух' : 'Sea and air';
    await setting.selectOption({ label: seaAir });
    await expect(listing.getByRole('listitem')).toHaveCount(2);
    await expect(listing.getByRole('button', { name: /20\.1/u })).toContainText(seaAir);
  });

  test(`the sea and air problem keeps its source setting across ${lang} previews`, async ({ page }) => {
    const words = copy[lang];
    const label = lang === 'ru' ? 'Море и воздух' : 'Sea and air';
    const { library, bank, listing } = await openBank(page, lang);
    await bank.getByRole('combobox', { name: lang === 'ru' ? 'Среда' : 'Setting' }).selectOption('sea-air');
    await listing.getByRole('button', { name: /20\.1/u }).click();
    await expect(bank.locator('.lesson-library__preview-topic')).toContainText(label);

    await library.getByRole('button', { name: words.ready, exact: true }).click();
    const settings = library.getByRole('combobox', { name: lang === 'ru' ? 'Среда' : 'Setting', exact: true });
    await settings.selectOption('sea-air');
    const ready = library.getByRole('list', { name: words.ready, exact: true });
    await expect(ready.getByRole('listitem')).toHaveCount(1);
    await expect(ready.getByRole('listitem').first()).toContainText(label);
    await ready.getByRole('button').click();
    await expect(library.locator('.lesson-library__preview-topic:visible')).toContainText(label);

    await page.goto(`/motion/?lesson=fipi-mr2026-basic-20.1&lang=${lang}`);
    const handout = page.getByRole('dialog', { name: words.preview });
    await expect(handout.locator('.lesson-handout__source')).toContainText(label);
    await expect(handout.locator('.lesson-handout__statement')).toContainText(lang === 'ru' ? 'пересёк море' : 'crossed the sea');
  });

  for (const width of [390, 1280]) {
    test(`${lang} bank cards open the exact task with one action at ${width}px`, async ({ page, context }) => {
      const words = copy[lang];
      await page.setViewportSize({ width, height: 844 });
      const { library, bank, listing, search } = await openBank(page, lang);
      const sourceLesson = catalog.find(lesson => lesson.id === exactSource.id)!;
      const expectedTitle = withAppLocale(lang, () => displayBuiltinTitle(sourceLesson.id, sourceLesson.title));
      await search.fill('20.3');
      const exact = listing.getByRole('listitem');
      await expect(exact).toHaveCount(1);
      const exactTitle = lang === 'ru' ? exactSource.title : bankEnglish[exactSource.id].title;
      const action = exact.getByRole('button', { name: `${words.open} ${exactTitle}`, exact: true });
      await expect(action).toBeVisible();
      await expect(exact.getByRole('button')).toHaveCount(1);
      await expect(exact.getByRole('link')).toHaveCount(0);
      await capture(page, `${lang}-bank-exact-card-${width}`);
      await action.focus();
      await action.press('Enter');
      const preview = bank.getByRole('region', { name: words.preview, exact: true });
      await expect(preview.getByRole('heading', { name: expectedTitle, exact: true })).toBeFocused();
      for (const given of ['320', '170']) await expect(preview.locator('.lesson-library__statement')).toContainText(given);
      await expect(preview.locator('.lesson-library__attribution').getByRole('link')).toHaveAttribute('href', exactSource.url);
      await expect(preview.getByRole('button', { name: words.openLesson, exact: true })).toBeInViewport({ ratio: 1 });
      await capture(page, `${lang}-bank-exact-preview-${width}`);
      await preview.getByRole('button', { name: words.back, exact: true }).click();
      await expect(search).toHaveValue('20.3');
      await expect(action).toBeFocused();

      expect(relatedSource.relatedLessonId).toBeTruthy();
      expect(sourceOnly.relatedLessonId).toBeUndefined();
      for (const [kind, problem] of [['related', relatedSource], ['source-only', sourceOnly]] as const) {
        const title = lang === 'ru' ? problem.title : bankEnglish[problem.id].title;
        await search.fill(title);
        const card = listing.getByRole('listitem');
        await expect(card).toHaveCount(1);
        await expect(card.getByRole('button')).toHaveCount(0);
        await expect(card.getByRole('link')).toHaveCount(1);
        const link = card.getByRole('link', { name: `${words.open} ${title}`, exact: true });
        await expect(link).toHaveAccessibleDescription(words.external);
        await expect(link).toHaveAttribute('href', problem.url);
        await expect(link).toHaveAttribute('target', '_blank');
        await capture(page, `${lang}-bank-${kind}-${width}`);
        await context.route(problem.url, route => route.fulfill({ contentType: 'text/plain', body: 'Publisher fixture' }));
        await link.focus();
        const [popup] = await Promise.all([page.waitForEvent('popup'), link.press('Enter')]);
        await expect(popup.locator('body')).toHaveText('Publisher fixture');
        expect(popup.url()).toBe(problem.url);
        expect(await popup.evaluate(() => window.opener)).toBeNull();
        await popup.close();
        await expect(preview).toHaveCount(0);
        await expect(library).toBeVisible();
        await expect(search).toHaveValue(title);
      }

      await search.fill('20.3');
      await action.click();
      await preview.getByRole('button', { name: words.openLesson, exact: true }).click();
      await expect(library).toBeHidden();
      await expect(page.getByRole('heading', { name: expectedTitle, exact: true })).toBeVisible();
    });
  }
}
