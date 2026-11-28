import { expect, it } from 'vitest';
import { catalog } from '../content/catalog';
import { mathTopics } from '../content/catalogTopics';
import { filterReadyTasks, indexReadyTasks, offeredMathTopics } from './search';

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
    .toEqual(['tank-valves', 'tank-fill-and-drain', 'tank-compared-inlets']);
  expect(filterReadyTasks(index, 'Догонка', 'road').map(lesson => lesson.id))
    .toEqual(['cyclist-pursuit']);
});
