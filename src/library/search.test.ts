import { expect, it } from 'vitest';
import { catalog } from '../content/catalog';
import { displayLesson } from '../content/builtinLocale';
import { withAppLocale } from '../i18n/locale';
import { mathTopics } from '../content/catalogTopics';
import { builtinDocument, taskbookMetadataFor } from '../content/taskbookMetadata';
import { filterReadyTasks, indexReadyTasks, matchReadyTasks, offeredMathTopics } from './search';

const index = indexReadyTasks(catalog);

it('offers multiple distinct ready tasks for each curated mathematical topic', () => {
  expect(offeredMathTopics(index)).toEqual(mathTopics);
  expect(index.every(entry => entry.topics.length > 0)).toBe(true);
  for (const { id } of mathTopics) {
    const matching = filterReadyTasks(index, '', id);
    expect(new Set(matching.map(lesson => lesson.id)).size).toBeGreaterThanOrEqual(2);
  }
});

it('classifies staged passage and encounters in current under more than one topic', () => {
  const ids = (topic: Parameters<typeof filterReadyTasks>[2]) =>
    filterReadyTasks(index, '', topic).map(lesson => lesson.id);

  expect(ids('math:passage')).toContain('train-pole-slowdown');
  expect(ids('math:stages')).toContain('train-pole-slowdown');
  expect(ids('math:opposite')).toContain('river-raft-meeting');
  expect(ids('math:current')).toContain('river-raft-meeting');
  expect(ids('math:current')).not.toContain('lake-return-stop');
  expect(ids('math:pursuit')).not.toContain('ring-repeated-meetings');
});

it('searches mathematical names as well as titles and keeps environment IDs unchanged', () => {
  expect(filterReadyTasks(index, 'ВСТРЕЧНОЕ ДВИЖЕНИЕ', '').map(lesson => lesson.id))
    .toEqual(expect.arrayContaining(['road-meeting-stop', 'river-raft-meeting']));
  expect(filterReadyTasks(index, 'Производительность', 'tank').map(lesson => lesson.id))
    .toEqual(expect.arrayContaining(['tank-valves', 'tank-fill-and-drain', 'tank-compared-inlets']));
  expect(filterReadyTasks(index, 'Вдогонку', 'road').map(lesson => lesson.id))
    .toContain('cyclist-pursuit');
});


it('combines separate environment and mathematical filters with words from the displayed task', () => {
  const source = { url: 'https://example.org/problem', label: 'Источник №42' };
  const enriched = indexReadyTasks(catalog, {
    metadataFor: id => id === 'river-raft-meeting' ? {
      family: 'Путь по реке', source, attribution: 'По мотивам', origin: 'authored', difficulty: 'Профильный',
    } : undefined,
    documentFor: lesson => ({
      lesson, version: 2, notes: [],
      statementOverride: lesson.id === 'river-raft-meeting' ? 'Вёл наблюдения рулевой.' : undefined,
    }),
  });
  expect(matchReadyTasks(enriched, {
    query: 'ВЕЛ источник №42', topic: 'math:opposite', environment: 'river', difficulty: 'Профильный',
  }).map(entry => entry.lesson.id)).toEqual(['river-raft-meeting']);
  expect(matchReadyTasks(enriched, {
    query: 'рулевой', topic: 'math:opposite', environment: 'road',
  })).toHaveLength(0);
});

it('indexes English display titles and leaves the original lessons available to open', () => withAppLocale('en', () => {
  const original = catalog.find(lesson => lesson.id === 'cyclist-pursuit')!;
  const authored = { ...original, title: 'Догонка в нашем классе' };
  const title = displayLesson(original).title;
  expect(title).not.toBe(original.title);
  const english = indexReadyTasks([original, authored], {
    documentFor: lesson => ({
      lesson, version: 2, notes: [],
      statementOverride: lesson === authored ? 'Авторское условие для класса' : undefined,
    }),
  });

  expect(matchReadyTasks(english, { query: title.toUpperCase(), environment: 'road' }).map(item => item.lesson)).toEqual([original]);
  expect(matchReadyTasks(english, { query: 'АВТОРСКОЕ УСЛОВИЕ' }).map(item => item.title)).toEqual([authored.title]);
}));

it.each([
  ['ru', 'море и воздух', 'озеро'],
  ['en', 'sea and air', 'lake'],
] as const)('uses the published setting to find a source model in %s', (locale, seaAir, lake) => withAppLocale(locale, () => {
  const indexed = indexReadyTasks(catalog, { documentFor:builtinDocument, metadataFor:taskbookMetadataFor });
  const id = 'fipi-mr2026-basic-20.1';
  const entry = indexed.find(row => row.lesson.id === id)!;
  expect(entry.setting).toBe('sea-air');
  expect(entry.lesson.scene.environment).toBe('lake');
  expect(entry.text).not.toContain(lake);
  expect(filterReadyTasks(indexed, seaAir, 'sea-air').map(lesson => lesson.id)).toEqual([id]);
  expect(filterReadyTasks(indexed, '', 'lake').map(lesson => lesson.id)).not.toContain(id);
  expect(filterReadyTasks(indexed, '', 'sea').map(lesson => lesson.id)).toContain('sea-cargo-overtaking');
}));
