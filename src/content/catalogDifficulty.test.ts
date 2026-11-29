import { expect, it } from 'vitest';
import { withAppLocale } from '../i18n/locale';
import { catalog } from './catalog';
import { catalogDifficultyByLesson, catalogDifficultyFor, catalogDifficultyLevels } from './catalogDifficulty';

it('assigns a recognized editorial difficulty to every built-in lesson and has no stale assignments', () => {
  expect(new Set(Object.keys(catalogDifficultyByLesson))).toEqual(new Set(catalog.map(lesson => lesson.id)));
  const used = new Set(catalog.map(lesson => catalogDifficultyFor(lesson.id)));
  expect(used).toEqual(new Set(catalogDifficultyLevels.map(level => level.id)));
  expect(catalogDifficultyFor('teacher-created-trial')).toBeUndefined();
});

it.each([
  ['train-bridge', 'basic'],
  ['ege-rail-passage-05', 'basic'],
  ['exercise-opposing-cars', 'basic'],
  ['exercise-acceleration-distance', 'basic'],
  ['cyclist-pursuit', 'intermediate'],
  ['fipi-mr2026-basic-20.4', 'intermediate'],
  ['fipi-mr2025-profile-10.1', 'intermediate'],
  ['inverse-shared-order', 'advanced'],
  ['exercise-ships-arrive-first-2', 'advanced'],
  ['exercise-braking-time', 'advanced'],
])('classifies %s by the reasoning in its condition', (id, level) => {
  expect(catalogDifficultyFor(id)).toBe(level);
});

it('distinguishes a first circular encounter from a later encounter in the same series', () => {
  expect(catalogDifficultyFor('ege-ring-pursuit-01')).toBe('basic');
  expect(catalogDifficultyFor('ege-ring-pursuit-02')).toBe('intermediate');
  expect(catalogDifficultyFor('ege-ring-observed-overtakes-01')).toBe('advanced');
});

it('localizes level names while preserving their filter values', () => {
  const options = () => catalogDifficultyLevels.map(({id, label}) => [id, label]);
  expect(withAppLocale('ru', options)).toEqual([
    ['basic', 'Базовый'], ['intermediate', 'Средний'], ['advanced', 'Сложный'],
  ]);
  expect(withAppLocale('en', options)).toEqual([
    ['basic', 'Basic'], ['intermediate', 'Intermediate'], ['advanced', 'Challenging'],
  ]);
});
